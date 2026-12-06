using NAudio.Wave;
using RhythmAudioLab;

internal static class PlaybackStartTests
{
    internal static readonly (string, Action)[] Cases =
    [
        ("PCM16 attacks at 0, 20, 100 and 500 ms survive cold and repeated preview in A/B/C/D", PreserveAttacks),
        ("mid-song and loop boundaries keep their anti-click fade", BoundaryFades),
        ("WinMM queue waits for device progress and preserves PCM16 across buffer boundaries", VerifyDeviceGate),
    ];

    private static void PreserveAttacks()
    {
        const int rate = 48000, frames = rate * 3 / 4;
        int[] attacks = [0, 960, 4800, 24000];
        var samples = new float[frames];
        foreach (var frame in attacks) samples[frame] = .5f;
        var fixture = new AudioTrack("曲頭発音", rate, 1, samples);
        var path = Path.Combine(Path.GetTempPath(), $"lab-attacks-{Guid.NewGuid():N}.wav");
        try
        {
            WaveFiles.WritePcm16(path, fixture, 1);
            var original = WaveFiles.Read(path);
            var stemPcm = new float[frames];
            foreach (var frame in attacks) stemPcm[frame] = .125f;
            var stem = new AudioTrack("分離音源", rate, 1, stemPcm);
            var mix = Reconstructor.Build(original, new AlignedTarget(stem, stem.Extent, 0),
                attacks.Select((frame, i) => new ChartNote(i + 1, 1, frame, 4, 0, 0, 1)).ToArray(), new());
            var choices = new AudioTrack[] { mix.Original, mix.Background, mix.Auto, mix.Background };
            var compare = choices.Select((track, i) => new Audition($"ABCD"[i].ToString(), track)).ToArray();
            for (var take = 0; take < 2; take++)
            for (var i = 0; i < choices.Length; i++)
            {
                var track = choices[i];
                CheckPreview(new PreviewProvider(track, track.Extent, 1, i == 3 ? mix.Clips : null, 96, preserveSongStart: true), track, attacks);
                CheckPreview(new ComparePlayback(compare, track.Extent, 0, i, false, false, 1), track, attacks);
            }
        }
        finally { File.Delete(path); }
    }

    private static void CheckPreview(ISampleProvider source, AudioTrack track, int[] attacks)
    {
        const int leadFrames = 2880;
        var wave = new PreviewLeadIn(source, leadFrames);
        var buffer = new float[leadFrames + track.Frames];
        Array.Fill(buffer, 1);
        var offset = 0;
        while (offset < buffer.Length)
        {
            var read = wave.Read(buffer, offset, Math.Min(997, buffer.Length - offset));
            if (read <= 0) throw new InvalidOperationException("preview truncated");
            offset += read;
        }
        if (buffer.Take(leadFrames).Any(sample => sample != 0) || wave.ReachedSong(leadFrames - 1) || wave.SongFrames(leadFrames + 23) != 23)
            throw new InvalidOperationException("lead-in was not silent or not aligned with the song clock");
        foreach (var attack in attacks)
        {
            if (buffer[leadFrames + attack] != track.Samples[attack] || buffer[leadFrames + attack] == 0)
                throw new InvalidOperationException($"attack at {attack} was attenuated or shifted");
        }
    }

    private static void BoundaryFades()
    {
        var track = new AudioTrack("一定音量", 8000, 1, Enumerable.Repeat(.5f, 800).ToArray());
        var range = new FrameRange(100, 500);
        var preview = new PreviewProvider(track, range, 1, edgeFade: 16);
        var buffer = new float[801];
        preview.Read(buffer, 0, buffer.Length);
        if (buffer[0] != 0 || buffer[399] != 0 || buffer[16] != .5f)
            throw new InvalidOperationException("mid-song preview lost its edge fade");
        var comparison = new ComparePlayback([new("原曲", track)], track.Extent, 0, 0, true, false, 1);
        comparison.Read(buffer, 0, buffer.Length);
        if (buffer[0] != .5f || buffer[799] != 0 || buffer[800] != 0)
            throw new InvalidOperationException("first playback/loop fade changed unexpectedly");
    }

    private static void VerifyDeviceGate()
    {
        const int rate = 48000, frames = 4096, bufferFrames = 960;
        var samples = new float[frames * 2];
        foreach (var frame in new[] { 0, 959, 960, 961, 2400, 4095 })
            samples[frame * 2] = samples[frame * 2 + 1] = -.5f;
        var track = new AudioTrack("境界のPCM", rate, 2, samples);
        foreach (var silentBuffers in new[] { 3, 5 })
        {
            var input = new PreviewProvider(track, track.Extent, 1).ToWaveProvider16();
            var trace = new List<(string Event, long Frame)>();
            long clock = 0;
            var output = new DeviceStartPcm(input, () => clock, (evt, frame, _) => trace.Add((evt, frame)));
            var buffer = new byte[bufferFrames * input.WaveFormat.BlockAlign];
            for (var index = 0; index < silentBuffers; index++)
            {
                clock = index == 0 ? 0 : bufferFrames - 1;
                Array.Fill(buffer, (byte)42);
                if (output.Read(buffer, 0, buffer.Length) != buffer.Length || buffer.Any(value => value != 0) || output.ReachedSong(clock))
                    throw new InvalidOperationException("出力が進む前に曲のサンプルが供給されました。");
            }
            clock = bufferFrames;
            var expectedStart = silentBuffers * bufferFrames;
            using var received = new MemoryStream();
            int bytes;
            while ((bytes = output.Read(buffer, 0, buffer.Length)) > 0) received.Write(buffer, 0, bytes);
            var expected = new byte[samples.Length * sizeof(short)];
            var count = new PreviewProvider(track, track.Extent, 1).ToWaveProvider16().Read(expected, 0, expected.Length);
            if (output.SongStartFrame != expectedStart || output.ReachedSong(expectedStart - 1)
                || output.SongFrames(expectedStart + 960) != 960 || !received.ToArray().AsSpan().SequenceEqual(expected.AsSpan(0, count)))
                throw new InvalidOperationException("出力位置または先頭からのPCM16が一致しません。");
            if (!trace.Contains(("first-buffer-request", 0)) || !trace.Contains(("first-nonzero-pcm", expectedStart)))
                throw new InvalidOperationException("先頭PCMの診断位置が一致しません。");
        }
    }
}
