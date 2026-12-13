using NAudio.Wave;

namespace RhythmAudioLab;

public static class PreviewAudio
{
    public static int MapFrame(int frame, int fromRate, int toRate) =>
        (int)Math.Round(frame * (double)toRate / fromRate, MidpointRounding.AwayFromZero);

    public static AudioTrack Cut(AudioTrack source, FrameRange range, string name)
    {
        range.Validate(source.Frames);
        return source with { Name = name, Samples = source.Samples.AsSpan(range.Start * source.Channels, range.Length * source.Channels).ToArray() };
    }

    public static AudioTrack AdoptedOnly(Reconstruction mix)
    {
        var original = mix.Original;
        var signal = new float[original.Samples.Length];
        foreach (var clip in mix.Clips)
        {
            var range = clip.Playback.Intersect(original.Extent);
            for (var frame = range.Start; frame < range.End; frame++)
                for (var channel = 0; channel < original.Channels; channel++)
                    signal[frame * original.Channels + channel] += clip.Audio.Samples[(frame - clip.Playback.Start) * original.Channels + channel];
        }
        return original with { Name = "採用ノートのみ", Samples = signal };
    }

    public static AudioTrack PadClip(AudioTrack clip, float gain, int repeats)
    {
        if (repeats is not (1 or 3)) throw new ArgumentOutOfRangeException(nameof(repeats));
        var lead = clip.FramesFromMs(90);
        var tail = clip.FramesFromMs(160);
        var spacing = clip.FramesFromMs(280);
        var guard = Math.Clamp(clip.FramesFromMs(3), 1, Math.Min(lead, tail));
        var result = new float[(lead + tail + repeats * clip.Frames + (repeats - 1) * spacing) * clip.Channels];
        for (var repeat = 0; repeat < repeats; repeat++)
        {
            var first = lead + repeat * (clip.Frames + spacing);
            for (var i = 0; i < clip.Samples.Length; i++) result[first * clip.Channels + i] = clip.Samples[i] * gain;
            for (var channel = 0; channel < clip.Channels; channel++)
            {
                var headSample = result[first * clip.Channels + channel];
                var last = first + clip.Frames - 1;
                var tailSample = result[last * clip.Channels + channel];
                for (var i = 1; i <= guard; i++)
                {
                    var factor = .5f + .5f * MathF.Cos(MathF.PI * i / guard);
                    result[(first - i) * clip.Channels + channel] = headSample * factor;
                    result[(last + i) * clip.Channels + channel] = tailSample * factor;
                }
            }
        }
        return clip with { Samples = result };
    }

    public static void WriteDevicePcm(string path, AudioTrack track)
    {
        var pcm = new PreviewProvider(track, track.Extent, 1, preserveSongStart: true).ToWaveProvider16();
        WaveFileWriter.CreateWaveFile(path, pcm);
    }

    public static object Measure(AudioTrack track)
    {
        var level = SignalLevel.Measure(track.Samples);
        var nonZero = 0;
        var clipped = 0;
        var first = track.Frames;
        var last = -1;
        float jump = 0;
        for (var index = 0; index < track.Samples.Length; index++)
        {
            var sample = track.Samples[index];
            var frame = index / track.Channels;
            if (sample != 0) { nonZero++; first = Math.Min(first, frame); last = frame; }
            if (Math.Abs(sample) >= 1) clipped++;
            var previous = frame > 0 ? track.Samples[index - track.Channels] : 0;
            jump = Math.Max(jump, Math.Abs(sample - previous));
            if (frame == track.Frames - 1) jump = Math.Max(jump, Math.Abs(sample));
        }
        return new { rate = track.Rate, channels = track.Channels, frames = track.Frames, samples = track.Samples.Length,
            lengthMs = track.MsFromFrames(track.Frames), level.Peak, level.Rms, nonZero, clipped, maxSampleJump = jump,
            leadingSilenceFrames = first, trailingSilenceFrames = track.Frames - 1 - last };
    }
}
