using RhythmAudioLab;

internal static class StudyTests
{
    public static (string Name, Action Test)[] Cases =>
    [
        ("comparison switches at the same frame, loop and seek map to the audio cursor", SwitchAndSeek),
        ("comparison RMS matching attenuates and keeps silence stable", Normalize),
        ("independent note/cut frame, note removal, fade and range validation", NoteEditing),
        ("manual input log, physical-position/queue distinction, calibrated render and bins", ManualTake),
        ("alignment estimates a known offset and keeps the sign", Estimate),
        ("project settings restore positions, source identity and independent note parameters", Persist),
        ("demo PCM16 WAVs are re-read and separately measured against raw and auto", ExportVerification),
    ];

    private static AudioTrack Mono(float[] samples, int rate = 8000) => new("synthetic", rate, 1, samples);
    private static void Check(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static void Near(double value, double expected, double tolerance = 1e-7) => Check(Math.Abs(value - expected) <= tolerance, $"{value:R} != {expected:R}");

    private static void SwitchAndSeek()
    {
        var a = Mono(Enumerable.Range(0, 1600).Select(i => i / 2000f).ToArray());
        var b = Mono(a.Samples.Select(sample => -sample).ToArray());
        var c = Mono(a.Samples.Select(sample => sample * 0.25f).ToArray());
        var range = new FrameRange(100, 1000);
        var stream = new ComparePlayback([new("A", a), new("B", b), new("C", c)], range, 200, 0, true, false, 1);
        var buffer = new float[800];
        Check(stream.Read(buffer, 0, 100) == 100, "read before switch");
        Near(buffer[99], a.Samples[299]);
        stream.Switch(1);
        stream.Read(buffer, 0, 1);
        Near(buffer[0], a.Samples[300] * (118f / 120));
        stream.Read(buffer, 0, 20);
        var partial = buffer[19];
        stream.Switch(2);
        stream.Read(buffer, 0, 1);
        Check(Math.Abs(buffer[0] - partial) < 0.007, "rapid switches must blend from the currently audible mixture");
        stream.Read(buffer, 0, 120);
        Near(buffer[119], c.Samples[441]);
        Check(stream.PositionAt(800) == 100 && stream.PositionAt(805) == 105, "loop position after initial seek");
        stream.Read(buffer, 0, 560);
        Near(buffer[557], 0);
        Near(buffer[558], 0);
        var seek = new ComparePlayback([new("A", a)], range, 800, 0, false, false, 1);
        Check(seek.PositionAt(60) == 860 && seek.PositionAt(205) == 1000, "seek and playback position");
        Check(seek.Read(buffer, 0, 500) == 200, "non-looping read stops at range end");
        Near(buffer[40], a.Samples[840]);
    }

    private static void Normalize()
    {
        const int frames = 25 * 8000;
        var a = Mono(Enumerable.Repeat(0.8f, frames).ToArray());
        var b = Mono(Enumerable.Repeat(0.2f, frames).ToArray());
        var c = Mono(new float[frames]);
        var choices = new[] { new Audition("A", a), new Audition("B", b), new Audition("C", c) };
        var gains = ComparePlayback.MatchLevels(choices, a.Extent, true, 1);
        Near(gains[0], 0.25);
        Near(gains[1], 1);
        Near(gains[2], 1);
        var stats = SignalStats.Of(b, a.Extent, a);
        Near(stats.MaxDifference, 0.6);
        Near(stats.RmsDifference, 0.6);
    }

    private static void NoteEditing()
    {
        var raw = Mono(Enumerable.Repeat(0.75f, 32).ToArray());
        var target = Mono(Enumerable.Repeat(0.5f, 32).ToArray());
        var note = new ChartNote(1, 2, 13, 5, 1, 1, 1, -1, 2, 0.5f);
        var mix = Reconstructor.Build(raw, new(target, target.Extent, 0), [note], new());
        Near(mix.Background.Samples[2], 0.75);
        Near(mix.Background.Samples[3], 0.5);
        Near(mix.Auto.Samples[13], 1);
        Near(mix.ClipEdgePeak, 0);
        Near(mix.Compare(raw.Extent).MaxAbsoluteError, 0.25);
        var boundary = Reconstructor.Build(raw, new(target, target.Extent, 0), [note with { CutStart = 27 }], new());
        Near(boundary.Background.Samples[31], 0.75);
        try { Reconstructor.Build(raw, new(target, target.Extent, 0), [note with { CutStart = 28 }], new()); }
        catch (ArgumentOutOfRangeException) { return; }
        throw new InvalidOperationException("out-of-bound cut was accepted");
    }

    private static void ManualTake()
    {
        var samples = new float[2000];
        samples[801] = 0.5f;
        var raw = Mono(samples);
        var mix = Reconstructor.Build(raw, new(raw, raw.Extent, 0), [new(1, 1, 800, 4, 0, 0, 1)], new());
        var live = new PreviewProvider(mix.Background, raw.Extent, 1, mix.Clips);
        live.Read(new float[960], 0, 960);
        var recorded = live.RecordHit(1, 820, -160, 100.4);
        Check(recorded is { ReferenceFrame: 800, WriteFrame: 960, DeviceFrame: 820, LiveFrame: 960, EventElapsedMs: 100.4 }, "input clocks were not kept separately");
        Check(live.RecordHit(1, 830, 0, 102).NoteId is null, "repeat note must not be replayed");
        Near(ManualReview.Render(mix, raw.Extent, [recorded], 0).Samples[961], 0.5);
        Near(ManualReview.Render(mix, raw.Extent, [recorded], -160).Samples[801], 0.5);
        Check(ManualReview.Distribution([-105, -100, -50, -20, 20, 50, 100]).All(count => count == 1), "histogram bounds");
    }

    private static void Estimate()
    {
        const int rate = 16000;
        var random = new Random(7721);
        float lowPass = 0;
        var source = Mono(Enumerable.Range(0, rate * 2).Select(_ => lowPass = (float)(0.97 * lowPass + 0.03 * (random.NextDouble() - 0.5))).ToArray(), rate);
        foreach (var expected in new[] { 137, -209 })
        {
            var raw = Mono(new float[rate * 2], rate);
            var shifted = Alignment.Fit(raw, source, expected).Track.Samples;
            for (var i = 0; i < raw.Frames; i++) raw.Samples[i] = shifted[i] * 0.65f + (float)(0.03 * Math.Sin(i / 9.9));
            var estimate = AlignmentAnalysis.Estimate(raw, source, new(3500, 28000), 0, 1000);
            Check(estimate.FrameOffset == expected && estimate.Correlation > 0.5, $"alignment result {estimate}");
        }
    }

    private static void Persist()
    {
        var folder = Directory.CreateTempSubdirectory("rhythm-study-");
        var path = Path.Combine(folder.FullName, "test.json");
        try
        {
            var note = new ChartNote(1, 3, 990, 110, 1, 2, 0.8f, -5, 750, 0.7f);
            var original = new StudyProject(1, "楽曲", 98.1m, @"C:\music\歌.wav", @"C:\music\分離.wav", false, false,
                48000, 2, 9000, false, 2.1, new(1, 0.8f, 0.95f), new(500, 2000), [note], -12, 0.7f, "方式A", SourceSolo: true);
            StudyJson.Save(path, original);
            var actual = StudyJson.ReadProject(path);
            Check(actual.Notes.SequenceEqual(original.Notes) && actual with { Notes = original.Notes } == original, "settings did not round-trip");
        }
        finally { File.Delete(path); folder.Delete(); }
    }

    private static void ExportVerification()
    {
        var folder = Directory.CreateTempSubdirectory("rhythm-study-wav-");
        try
        {
            var demo = DemoAudio.Create();
            var mix = Reconstructor.Build(demo.Original, new(demo.Target, demo.Target.Extent, 0), demo.Notes, new());
            var result = ChartExport.Write(folder.FullName, "デモ", 120, mix).Verification;
            var internalResult = mix.Compare(mix.Original.Extent);
            Check(result.Samples == 768000 && result.Clipped == 0 && result.MaxVsAuto > 0 && result.MaxVsAuto <= 2d / 32768,
                "WAV reconstruction outside expected quantization bounds");
            Console.WriteLine($"  float max={internalResult.MaxAbsoluteError:E6} rms={internalResult.RmsError:E6} peak={internalResult.AutoPeak:F6}; PCM16 vs original max={result.MaxVsOriginal:E6} rms={result.RmsVsOriginal:E6}; vs auto max={result.MaxVsAuto:E6} rms={result.RmsVsAuto:E6}; peak={result.Peak:F6} clipped={result.Clipped}");
        }
        finally
        {
            var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()));
            if (folder.Parent?.FullName == root && folder.Name.StartsWith("rhythm-study-wav-", StringComparison.Ordinal)) folder.Delete(true);
        }
    }
}
