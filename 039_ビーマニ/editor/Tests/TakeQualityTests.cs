using RhythmAudioLab;

internal static class TakeQualityTests
{
    internal static (string, Action)[] Cases =>
    [
        ("quality compares shuffled note IDs and flags timing and device differences", Compare),
        ("quality rejects duplicate take IDs and a mismatched chart", RejectMismatched),
        ("quality median, absolute error P90, coverage and accuracy exclude unsampled notes", Metrics),
        ("quality validates a 2000-note WinForms WAV package and rereads its chart", LargePackage),
    ];

    private static void Compare() => WebReplayTests.WithTake((folder, log, baseline, _) =>
    {
        var second = Path.Combine(Path.GetDirectoryName(log)!, "second.json");
        WebReplayTests.Write(log, baseline with { TakeId = "first", InitialTiming = new("有線", 0, 0, ""), InputDevices = ["keyboard"] });
        WebReplayTests.Write(second, baseline with { TakeId = "second", ChartNotes = baseline.ChartNotes.Reverse().ToArray(),
            InitialTiming = new("Bluetooth", 10, 20, "テスト"), InputDevices = ["touch"] });
        var result = TakeQuality.Read(folder, [log, second]);
        Check(result.Takes.Select(take => take.Label).SequenceEqual(["T1", "T2"]), "unlabeled takes");
        Check(result.Conditions.Contains("異なる"), "different conditions not surfaced");
        Check(result.Takes[0].Review.Rows.SequenceEqual(result.Takes[1].Review.Rows), "ordered note IDs changed results");
    });

    private static void RejectMismatched() => WebReplayTests.WithTake((folder, log, take, _) =>
    {
        var second = Path.Combine(Path.GetDirectoryName(log)!, "second.json");
        WebReplayTests.Write(log, take with { TakeId = "same" });
        WebReplayTests.Write(second, take with { TakeId = "same" });
        Reject(() => TakeQuality.Read(folder, [log, second]));
        var different = take.ChartNotes.ToArray();
        different[0] = different[0] with { JudgeSample = different[0].JudgeSample + 1 };
        WebReplayTests.Write(second, take with { TakeId = "different", ChartNotes = different });
        Reject(() => TakeQuality.Read(folder, [log, second]));
    });

    private static void Metrics()
    {
        WebReplay.Row[] rows = [new(1, "KEY1", "PERFECT", 20, 19, 20, 20, -15, -1),
            new(2, "KEY1", "GREAT", 30, 32, 32, 31, 30, 4),
            new(3, "KEY2", "GOOD", 40, 39, 40, 40, -5, 0), new(4, "KEY2", "MISS", 50, null, null, null, null, null),
            new(5, "KEY2", "記録範囲外", 60, null, null, null, null, null)];
        var raw = TakeQuality.Measure(rows, false);
        Check(raw.Judged == 4 && raw.SampleCount == 3 && raw.Hits == 3 && raw.Score == 2300 && raw.Accuracy == 0.575, "count or accuracy");
        Check(raw.Median == -5 && raw.P90Absolute == 30 && raw.MeanAbsolute == 50d / 3 && raw.Early == 1d / 3 && raw.Late == 1d / 3, "timing summary");
        Check(TakeQuality.Measure(rows.Where(row => row.Lane == "KEY1"), true) is { Median: 1.5, P90Absolute: 4, Late: 0 }, "corrected lane summary");
    }

    private static void LargePackage()
    {
        var root = Directory.CreateTempSubdirectory("rhythm-quality-");
        try
        {
            const int rate = 8000;
            var wave = new AudioTrack("load", rate, 1, Enumerable.Repeat(0.2f, 52000).ToArray());
            var stem = new LoadedStem(new("stem", "test", "keys", "self", null, Demo: true), wave);
            var notes = Enumerable.Range(0, 2000).Select(i => new ChartNote(i + 1, i % 6 + 1, 200 + i * 24, 36, 3, 3, 1, SourceId: "stem")).ToArray();
            var mix = Reconstructor.BuildStems(wave, StemLibrary.Prepare(wave, [stem]), false, notes, new());
            var package = ChartExport.Write(root.FullName, "2000 notes", 120, mix, forPlayer: true);
            Check(PlayerPackage.ReadAndValidate(package.Path).Notes.Length == 2000
                && package.Verification.MaxVsAuto <= 2d / 32768, "2000-note package mismatch");
        }
        finally { root.Delete(true); }
    }

    private static void Reject(Action action)
    {
        try { action(); }
        catch (InvalidDataException) { return; }
        throw new Exception("Unexpected acceptance");
    }
    private static void Check(bool condition, string detail) { if (!condition) throw new Exception(detail); }
}
