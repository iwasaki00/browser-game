using NAudio.Dsp;
using NAudio.Dmo;
using NAudio.Wave;

namespace RhythmAudioLab;

public readonly record struct FrameRange(int Start, int End)
{
    public int Length => End - Start;

    public FrameRange Intersect(FrameRange other) => new(Math.Max(Start, other.Start), Math.Min(End, other.End));

    public void Validate(int frameCount)
    {
        if (Start < 0 || End > frameCount || End <= Start)
            throw new ArgumentOutOfRangeException(nameof(frameCount), "音源内の空でない範囲を指定してください。");
    }
}

public sealed record AudioTrack(string Name, int Rate, int Channels, float[] Samples)
{
    public const int MaxSeconds = 180;
    public const int MaxSamples = 18_000_000;
    public int Frames => Samples.Length / Channels;
    public FrameRange Extent => new(0, Frames);

    public string Format => $"{Rate:N0} Hz / {Channels} ch / {Frames / (double)Rate:F3} 秒";
    public int FramesFromMs(double milliseconds) => (int)Math.Round(milliseconds * Rate / 1000, MidpointRounding.AwayFromZero);
    public double MsFromFrames(int frames) => frames * 1000d / Rate;

    public int? FirstSignal(float threshold = 0.001f)
    {
        for (var i = 0; i < Samples.Length; i++)
            if (Math.Abs(Samples[i]) >= threshold) return i / Channels;
        return null;
    }
}

public sealed record AlignedTarget(AudioTrack Track, FrameRange Coverage, int OffsetFrames);

public static class WaveFiles
{
    public static bool RecommendedLimitExceeded(Header h) =>
        h.Frames > (long)h.Rate * AudioTrack.MaxSeconds || h.Frames > AudioTrack.MaxSamples / h.Channels;

    // Leave room for aligned stems, playback and reconstruction.
    public static void CheckBuffer(long frames, int channels)
    {
        long budget = Math.Min(512L << 20, GC.GetGCMemoryInfo().TotalAvailableMemoryBytes / 16);
        if (frames <= 0 || frames > Math.Min(Array.MaxLength, budget / sizeof(float)) / channels)
            throw new InvalidDataException("編集用PCMのメモリ予算を超えます。区間一覧から必要な部分だけ開いてください。");
    }

    public static AudioTrack Read(string path) => Read(path, default);
    public static AudioTrack Read(string path, CancellationToken token, IProgress<string>? progress = null)
    {
        using var reader = Open(path);
        var format = ValidateFormat(reader);
        var frames = reader.Length / format.BlockAlign;
        CheckBuffer(frames, format.Channels);
        return Decode(path, reader, format, 0, checked((int)frames), token, progress);
    }

    public sealed record Header(int Rate, int Channels, long Frames);

    public static Header Inspect(string path)
    {
        using var reader = Open(path);
        var format = ValidateFormat(reader);
        return new(format.SampleRate, format.Channels, reader.Length / format.BlockAlign);
    }

    public static AudioTrack ReadFrames(string path, long first, int frames, CancellationToken token)
    {
        using var reader = Open(path);
        var format = ValidateFormat(reader);
        if (first < 0 || frames <= 0
            || first > reader.Length / format.BlockAlign - frames)
            throw new InvalidDataException($"{Path.GetFileName(path)} の指定区間を読み込めません。WAVの長さを確認してください。");
        CheckBuffer(frames, format.Channels);
        return Decode(path, reader, format, first, frames, token);
    }

    private static AudioTrack Decode(string path, WaveFileReader reader, WaveFormat format, long first, int frames, CancellationToken token, IProgress<string>? progress = null)
    {
        token.ThrowIfCancellationRequested();
        reader.Position = first * format.BlockAlign;
        var channels = format.Channels;
        IWaveProvider bytes = new PcmWaveProvider(reader, format);
        var provider = bytes.ToSampleProvider();
        var samples = new float[checked(frames * channels)];
        var completed = 0;
        long reported = -1;
        while (completed < samples.Length)
        {
            token.ThrowIfCancellationRequested();
            var read = provider.Read(samples, completed, Math.Min(samples.Length - completed, 8192));
            if (read <= 0) throw new EndOfStreamException("宣言された長さより前でWAVが途切れています。");
            for (int i = completed; i < completed + read; i++)
                if (!float.IsFinite(samples[i]) || Math.Abs(samples[i]) > 256) throw new InvalidDataException("WAVに無効な浮動小数点振幅が含まれています。");
            completed += read;
            long percent = completed * 100L / samples.Length;
            if (reported != percent) progress?.Report($"{percent}%　{Path.GetFileName(path)}");
            reported = percent;
        }
        return new(Path.GetFileName(path), format.SampleRate, channels, samples);
    }

    internal static WaveFileReader Open(string path)
    {
        try { return new WaveFileReader(path); }
        catch (FileNotFoundException error)
        {
            throw new FileNotFoundException($"WAVが見つかりません。ファイルを選び直してください。{Path.GetFileName(path)}", path, error);
        }
        catch (FormatException error)
        {
            throw new FormatException($"{Path.GetFileName(path)} はWAVとして開けません。元のソフトから非圧縮WAVを再出力してください。", error);
        }
        catch (Exception error) when (error is InvalidDataException or EndOfStreamException)
        {
            throw new InvalidDataException($"{Path.GetFileName(path)} はWAVとして開けません。元のソフトから非圧縮WAVを再出力してください。", error);
        }
    }

    internal static WaveFormat ValidateFormat(WaveFileReader reader)
    {
        var native = reader.WaveFormat;
        if (native.Channels is < 1 or > 2 || native.SampleRate is < 8000 or > 192000 || native.BlockAlign <= 0)
            throw new NotSupportedException("モノラル／ステレオの8～192 kHz WAVを選んでください。");
        var format = ToPcmFormat(native);
        if (format.Encoding == WaveFormatEncoding.Pcm && format.BitsPerSample is not (8 or 16 or 24 or 32)
            || format.Encoding == WaveFormatEncoding.IeeeFloat && format.BitsPerSample != 32
            || format.Encoding is not (WaveFormatEncoding.Pcm or WaveFormatEncoding.IeeeFloat)
            || native.BlockAlign != native.Channels * (format.BitsPerSample / 8))
            throw new NotSupportedException("非圧縮PCMまたは32ビット IEEE FloatのWAVを選んでください。");
        if (reader.Length < native.BlockAlign || reader.Length % native.BlockAlign != 0)
            throw new InvalidDataException("WAVに完全な音声フレームがありません。元のソフトからWAVを再出力してください。");
        return format;
    }

    private static WaveFormat ToPcmFormat(WaveFormat format)
    {
        if (format.Encoding != WaveFormatEncoding.Extensible) return format;
        // WaveFileReader exposes the RIFF fmt payload as WAVEFORMATEX extra data.
        if (format is WaveFormatExtraData extra && extra.ExtraSize >= 22)
        {
            var subtype = new Guid(extra.ExtraData.AsSpan(6, 16));
            if (subtype == AudioMediaSubtypes.MEDIASUBTYPE_PCM)
                return new WaveFormat(format.SampleRate, format.BitsPerSample, format.Channels);
            if (subtype == AudioMediaSubtypes.MEDIASUBTYPE_IEEE_FLOAT && format.BitsPerSample == 32)
                return WaveFormat.CreateIeeeFloatWaveFormat(format.SampleRate, format.Channels);
        }
        return format;
    }

    public static void WritePcm16(string path, AudioTrack track, double gain)
    {
        using var writer = new WaveFileWriter(path, new WaveFormat(track.Rate, 16, track.Channels));
        WritePcm16(writer, track, gain);
    }

    internal static void WritePcm16(WaveFileWriter writer, AudioTrack track, double gain)
    {
        var bytes = new byte[8192];
        for (var i = 0; i < track.Samples.Length;)
        {
            var count = Math.Min(bytes.Length / 2, track.Samples.Length - i);
            for (var j = 0; j < count; j++)
            {
                var value = (short)Math.Round(Math.Clamp(track.Samples[i + j] * gain, -1, 32767d / 32768) * 32768);
                System.Buffers.Binary.BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(j * 2, 2), value);
            }
            writer.Write(bytes, 0, count * 2);
            i += count;
        }
    }

    private sealed class PcmWaveProvider(WaveFileReader reader, WaveFormat format) : IWaveProvider
    {
        public WaveFormat WaveFormat => format;
        public int Read(byte[] buffer, int offset, int count) => reader.Read(buffer, offset, count);
    }
}

public static class Alignment
{
    public static AlignedTarget Fit(AudioTrack original, AudioTrack source, int offset, CancellationToken token = default)
    {
        if (offset == 0 && original.Rate == source.Rate && original.Channels == source.Channels && original.Frames == source.Frames)
            return new(source, original.Extent, 0);
        var data = new float[original.Samples.Length];
        var first = Math.Clamp(offset, 0, original.Frames);
        var resampledLength = (long)Math.Round(source.Frames * (double)original.Rate / source.Rate, MidpointRounding.AwayFromZero);
        var end = (int)Math.Clamp((long)offset + resampledLength, first, original.Frames);
        var coverage = new FrameRange(first, end);
        if (coverage.Length == 0) return new(original with { Name = source.Name, Samples = data }, coverage, offset);

        ISampleProvider reader = new ArrayProvider(source, original.Channels);
        if (source.Rate != original.Rate) reader = new SincProvider(reader, original.Rate);
        var framesToSkip = first - offset;
        var scratch = new float[4096];
        while (framesToSkip > 0)
        {
            token.ThrowIfCancellationRequested();
            var needed = Math.Min(scratch.Length, framesToSkip * original.Channels);
            if (reader.Read(scratch, 0, needed) != needed) throw new InvalidDataException("リサンプリング中に音源が途切れました。");
            framesToSkip -= needed / original.Channels;
        }

        var position = first * original.Channels;
        while (position < end * original.Channels)
        {
            token.ThrowIfCancellationRequested();
            var needed = Math.Min(4096, end * original.Channels - position);
            var read = reader.Read(data, position, needed);
            if (read <= 0) throw new InvalidDataException("リサンプリング中に音源が途切れました。");
            position += read;
        }
        return new(original with { Name = source.Name, Samples = data }, coverage, offset);
    }

    private sealed class SincProvider : ISampleProvider
    {
        private readonly WdlResampler resampler = new();
        private readonly ISampleProvider source;
        public WaveFormat WaveFormat { get; }

        public SincProvider(ISampleProvider source, int outputRate)
        {
            this.source = source;
            WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(outputRate, source.WaveFormat.Channels);
            // A symmetric sinc filter avoids the frequency-dependent delay of the default IIR mode.
            resampler.SetMode(interp: true, filtercnt: 0, sinc: true, sinc_size: 64);
            resampler.SetRates(source.WaveFormat.SampleRate, outputRate);
        }

        public int Read(float[] buffer, int offset, int count)
        {
            var channels = WaveFormat.Channels;
            var frames = count / channels;
            var needed = resampler.ResamplePrepare(frames, channels, out var input, out var inputOffset);
            var read = source.Read(input, inputOffset, needed * channels);
            return resampler.ResampleOut(buffer, offset, read / channels, frames, channels) * channels;
        }
    }

    // The resampler sees zero padding beyond EOF for its filter. Fit crops output to the nominal duration.
    private sealed class ArrayProvider(AudioTrack source, int channels) : ISampleProvider
    {
        private int frame;
        public WaveFormat WaveFormat { get; } = WaveFormat.CreateIeeeFloatWaveFormat(source.Rate, channels);

        public int Read(float[] buffer, int offset, int count)
        {
            for (var i = 0; i < count; i += channels, frame++)
            {
                var index = frame * source.Channels;
                var left = frame < source.Frames ? source.Samples[index] : 0;
                var right = frame < source.Frames && source.Channels == 2 ? source.Samples[index + 1] : left;
                if (channels == 1) buffer[offset + i] = (left + right) * 0.5f;
                else
                {
                    buffer[offset + i] = left;
                    buffer[offset + i + 1] = right;
                }
            }
            return count;
        }
    }
}
