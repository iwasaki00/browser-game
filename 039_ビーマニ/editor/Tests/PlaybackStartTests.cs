using NAudio.Wave;
using RhythmAudioLab;

internal static class PlaybackStartTests
{
    internal static readonly (string, Action)[] Cases =
    [
        ("PCM16 attacks at 0, 20, 100 and 500 ms survive cold and repeated preview in A/B/C/D", PreserveAttacks),
        ("mid-song and loop boundaries keep their anti-click fade", BoundaryFades),
        ("WinMM queue waits for device progress and preserves PCM16 across buffer boundaries", VerifyDeviceGate),
        ("note audition distinguishes quiet, silent and two-frame clips, preserving PCM and headroom", VerifyNoteAudition),
        ("44.1 kHz mono source maps to 48 kHz stereo, guarded repeat and keys-only keep exact frames", VerifyPreviewSources),
    ];

    private static void VerifyPreviewSources()
    {
        var native = new AudioTrack("UVR fixture", 44100, 1, new float[44100 / 2]);
        for (var frame = 4410; frame < 6615; frame++) native.Samples[frame] = .35f * MathF.Sin((frame - 4410) * .1f);
        var original = new AudioTrack("original", 48000, 2, Enumerable.Repeat(.22f, 48000).ToArray());
        const int offset = 480;
        var aligned = Alignment.Fit(original, native, offset);
        var cut = new FrameRange(5280, 7680);
        if (PreviewAudio.MapFrame(cut.Start - offset, original.Rate, native.Rate) != 4410
            || aligned.Track.Channels != 2 || aligned.Track.Samples[10600] != aligned.Track.Samples[10601]
            || SignalLevel.Measure(aligned.Track.Samples.AsSpan(10600, 4096)).Peak < .25)
            throw new InvalidOperationException("native clock or stereo alignment changed");
        var first = new ChartNote(1, 1, cut.Start, cut.Length, 0, 0, 1);
        var second = first with { Id = 2, Lane = 2, Start = cut.Start + 480, CutStart = cut.Start, TimingOffset = -240 };
        var mixed = Reconstructor.Build(original, aligned, [first, second], new());
        var only = PreviewAudio.AdoptedOnly(mixed);
        for (var i = 0; i < only.Samples.Length; i++)
            if (Math.Abs(only.Samples[i] - (mixed.Auto.Samples[i] - mixed.Background.Samples[i])) > 0.000001)
                throw new InvalidOperationException("keys-only does not match the overlap in reconstruction");
        if (only.Samples[0] != 0 || SignalLevel.Measure(only.Samples).Peak <= 0) throw new InvalidOperationException("keys-only contains original or no keys");
        var impulse = new AudioTrack("two frames", 48000, 1, [.17f, .17f]);
        var padded = PreviewAudio.PadClip(impulse, 1, 3);
        var lead = impulse.FramesFromMs(90);
        var repeat = impulse.FramesFromMs(280) + impulse.Frames;
        if (padded.Samples[lead] != impulse.Samples[0] || padded.Samples[lead + repeat] != impulse.Samples[0]
            || padded.Samples[lead + repeat * 2] != impulse.Samples[0]
            || Math.Abs(padded.Samples[lead] - padded.Samples[lead - 1]) > .001 || padded.Samples[lead + repeat / 2] != 0)
            throw new InvalidOperationException("short-clip guards or continuous repeat alignment changed");
        try { PreviewAudio.Cut(native, new(-1, 5), "invalid"); }
        catch (ArgumentOutOfRangeException) { return; }
        throw new InvalidOperationException("invalid audio cut accepted");
    }

    private static void VerifyNoteAudition()
    {
        const int rate = 48000;
        var data = new float[rate / 10];
        data[51] = .00002f;
        var track = new AudioTrack("小音量の短い発音", rate, 1, data);
        var range = new FrameRange(50, 52);
        var candidate = new NoteCandidate(1, "stem", 0, 1, 51, range, .1, 1, 51, 0, 0, false, true);
        var clip = ChartAssist.Preview(track, candidate);
        var audition = new NoteAudition(track, clip, range, candidate.Onset, 0, 0, range.Start);
        if (audition.SourceLevel.Peak != data[51] || audition.ClipLevel.Peak != data[51]
            || audition.ClipLevel.Rms <= 0 || audition.Gain(true) != 4 || audition.Gain(false) != 1)
            throw new InvalidOperationException("quiet signal and gain could not be measured");
        var before = new AudioTrack("境界フェードの再現", rate, 1, new float[128]);
        before.Samples[^1] = .1f;
        var oldEdge = new PreviewProvider(before, before.Extent, 1, edgeFade: 96, preserveSongStart: true);
        var floats = new float[before.Frames];
        oldEdge.Read(floats, 0, floats.Length);
        if (floats[^1] != 0) throw new InvalidOperationException("the legacy end fade did not reproduce the lost edge attack");
        var pcm = new PreviewProvider(clip, clip.Extent, audition.Gain(true), preserveSongStart: true).ToWaveProvider16();
        var bytes = new byte[4];
        if (pcm.Read(bytes, 0, bytes.Length) != 4 || BitConverter.ToInt16(bytes, 0) != 0 || BitConverter.ToInt16(bytes, 2) == 0)
            throw new InvalidOperationException("boosted short signal lost at the exact source frame");
        var silent = ChartAssist.Preview(track, candidate with { Cut = new(52, 54) });
        if (new NoteAudition(track, silent, new(52, 54), null, 0, 0, 52).Gain(true) != 1 || silent.Samples.Any(sample => sample != 0))
            throw new InvalidOperationException("silence was changed by audition gain");
        var louderTrack = track with { Samples = Enumerable.Repeat(1f, track.Frames).ToArray() };
        var full = new NoteAudition(louderTrack, ChartAssist.Preview(louderTrack, candidate), range, 51, 0, 0, 50);
        if (SignalLevel.Measure(full.WithOriginal(louderTrack, new(40, 65), true).Samples).Peak > .950001f
            || full.Gain(true) * full.ClipLevel.Peak > .95f || audition.Clip.Samples[1] != .00002f)
            throw new InvalidOperationException("audition clipped or altered its underlying PCM");
    }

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
