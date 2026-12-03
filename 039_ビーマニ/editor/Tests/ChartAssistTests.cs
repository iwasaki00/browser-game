using System.Text.Json;
using RhythmAudioLab;

internal static class ChartAssistTests
{
    internal static (string, Action)[] Cases =>
    [
        ("assist detects a single drum hit and preserves its decay and fades", SingleHit),
        ("assist detects repeated, melodic and voice-like attacks amid low-level noise", DetectionQuality),
        ("assist respects the noise floor, analysis range, minimum separation and cancellation", DetectionControls),
        ("assist snaps only judgment position and reapplies BPM and subdivision", GridPlacement),
        ("assist assigns fixed, cyclical, per-source and manual lanes and detects density", LaneAssignment),
        ("assist keeps reviewed and edited candidates after reanalysis", Reanalysis),
        ("assist batches adoption without overwriting, reuses overlapping reconstruction and exports v2", Adoption),
        ("assist project save restores grid, positions, exclusion and source links", Persistence),
    ];

    private const int Rate = 16000;
    private static readonly (double Seconds, int Kind, double Gain)[] Attacks =
    [
        (0.273, 0, 0.66), (0.713, 1, 0.43), (1.134, 0, 0.60), (1.589, 2, 0.29),
        (2.018, 3, 0.27), (2.470, 4, 0.26), (2.943, 1, 0.35), (3.318, 2, 0.085),
        (3.679, 3, 0.23), (4.127, 0, 0.56), (4.690, 4, 0.30), (5.239, 1, 0.41),
    ];

    private static (AudioTrack Original, AudioTrack Target, int[] Expected) Fixture((double Seconds, int Kind, double Gain)[]? attacks = null, bool noise = true)
    {
        attacks ??= Attacks;
        var count = 6 * Rate;
        var target = new float[count];
        var seed = 409;
        double Noise() => ((uint)(seed = unchecked(seed * 1664525 + 1013904223)) / 2147483648d - 1);
        for (var i = 0; i < target.Length && noise; i++)
            target[i] = (float)(0.0017 * Noise() + 0.001 * Math.Sin(2 * Math.PI * 60 * i / Rate));
        foreach (var (seconds, kind, gain) in attacks)
        {
            var start = (int)Math.Round(seconds * Rate);
            var frames = Math.Min(count - start, (int)(Rate * (kind is 0 or 4 ? 0.26 : 0.16)));
            for (var f = 0; f < frames; f++)
            {
                var t = f / (double)Rate;
                double Sine(double hz) => Math.Sin(2 * Math.PI * hz * t);
                var value = kind switch
                {
                    0 => Sine(64) * Math.Exp(-22 * t) + .22 * Sine(141) * Math.Exp(-63 * t),
                    1 => (.77 * Noise() + .23 * Sine(182)) * Math.Exp(-30 * t),
                    2 => (.70 * Sine(440) + .21 * Sine(881)) * Math.Exp(-13 * t) * Math.Min(1, t * 330),
                    3 => (.75 * Sine(247) + .16 * Sine(494)) * Math.Exp(-17 * t) * Math.Min(1, t * 290),
                    _ => (.64 * Sine(170) + .20 * Sine(680) + .12 * Sine(1190)) * Math.Min(1, t * 100) * Math.Min(1, (0.26 - t) * 14),
                };
                target[start + f] += (float)(value * gain * Math.Min(1, (frames - f) / 64d));
            }
        }
        var original = target.Select((sample, i) => sample + (float)(0.04 * Math.Sin(2 * Math.PI * 110 * i / Rate))).ToArray();
        return (new("原曲・自作アタック", Rate, 1, original), new("分離WAV・自作アタック", Rate, 1, target),
            attacks.Select(hit => (int)Math.Round(hit.Seconds * Rate)).ToArray());
    }

    internal static void WriteFixture(string directory)
    {
        Directory.CreateDirectory(directory);
        var audio = Fixture();
        WaveFiles.WritePcm16(Path.Combine(directory, "fixture-original.wav"), audio.Original, 1);
        WaveFiles.WritePcm16(Path.Combine(directory, "fixture-stem.wav"), audio.Target, 1);
        StudyJson.Save(Path.Combine(directory, "fixture-expected.json"), audio.Expected);
    }

    private static AlignedTarget Align(AudioTrack track) => new(track, track.Extent, 0);
    private static AssistOptions Standard(AudioTrack track) => new(track.Extent, NoiseDb: -44, Cycle: [1, 2, 3, 4, 5, 6]);

    private static void SingleHit()
    {
        var fixture = Fixture([(0.3, 0, 0.6)], false);
        var hit = ChartAssist.Detect(Align(fixture.Target), "test", Standard(fixture.Target), new(), 120).Single();
        Check(Math.Abs(hit.Onset - fixture.Expected[0]) <= Rate / 100, "single attack error");
        Check(hit.Cut.Start < hit.Onset && hit.Cut.End - hit.Onset > Rate / 10 && hit.QuietTail, $"decay {hit.Cut}");
        var clip = ChartAssist.Preview(fixture.Target, hit);
        Check(clip.Frames == hit.Cut.Length && clip.Samples[0] == 0 && Math.Abs(clip.Samples[^1]) < 0.001
            && Reconstructor.Peak(clip) > 0.3f, "preview clip with fades");
    }

    private static void DetectionQuality()
    {
        var fixture = Fixture();
        var options = Standard(fixture.Target);
        var found = ChartAssist.Detect(Align(fixture.Target), "test", options, new(), 120);
        var match = Match(fixture.Expected, found.Select(item => item.Onset).ToArray(), Rate / 40);
        Check(match.Count >= 11 && found.Length - match.Count <= 2,
            $"false positives or missing attacks: expected {string.Join(',', fixture.Expected)}; found {string.Join(',', found.Select(item => item.Onset))}");
        Check(found.SequenceEqual(ChartAssist.Detect(Align(fixture.Target), "test", options, new(), 120)), "detector reproducibility");
        Console.WriteLine($"  Onsets TP={match.Count} FP={found.Length - match.Count} FN={fixture.Expected.Length - match.Count}"
            + $" precision={match.Count / (double)found.Length:P2} recall={match.Count / (double)fixture.Expected.Length:P2}"
            + $" MAE={match.Average(value => Math.Abs(value)) * 1000 / Rate:F3} ms max={match.Max(value => Math.Abs(value)) * 1000d / Rate:F3} ms");
    }

    private static List<int> Match(int[] expected, int[] actual, int tolerance)
    {
        var remaining = actual.ToList();
        var result = new List<int>();
        foreach (var expectedFrame in expected)
        {
            if (remaining.Count == 0) break;
            var closest = remaining.MinBy(frame => Math.Abs(frame - expectedFrame));
            if (Math.Abs(closest - expectedFrame) > tolerance) continue;
            remaining.Remove(closest);
            result.Add(closest - expectedFrame);
        }
        return result;
    }

    private static void DetectionControls()
    {
        var fixture = Fixture([(0.2, 1, 0.018), (0.6, 1, 0.55), (0.7, 1, 0.62), (1.4, 2, 0.4)]);
        var options = Standard(fixture.Target) with { Range = new(2400, 16000), NoiseDb = -29, MinGapMs = 220 };
        var aligned = Align(fixture.Target);
        var found = ChartAssist.Detect(aligned, "stem", options, new(), 120);
        Check(found.Length == 1 && found[0].Onset > Rate / 2 && ChartAssist.Contains(options.Range, found[0].Onset), "noise floor, range or minimum gap");
        var hiss = Fixture([], true);
        Check(ChartAssist.Detect(Align(hiss.Target), "noise", Standard(hiss.Target), new(), 120).Length == 0, "background hiss generated notes");
        using var cancel = new CancellationTokenSource();
        cancel.Cancel();
        Reject<OperationCanceledException>(() => ChartAssist.Detect(aligned, "stem", options, new(), 120, cancel.Token));
    }

    private static void GridPlacement()
    {
        var grid = new BeatGrid(400, 8, true);
        Check(grid.Place(4600, Rate, 96000, 120) == 4400, "step/origin");
        Check(grid.Place(4600, Rate, 96000, 150) == 3600, "tempo change");
        Check((grid with { Division = 16 }).Place(5300, Rate, 96000, 120) == 4400, "division");
        Check((grid with { Snap = false }).Place(4600, Rate, 96000, 120) == 4600, "snap toggle");
        var fixture = Fixture();
        var options = Standard(fixture.Target);
        var raw = ChartAssist.Detect(Align(fixture.Target), "stem", options, new(), 120);
        var quantized = ChartAssist.Detect(Align(fixture.Target), "stem", options, grid, 120);
        Check(raw.Select(item => (item.Onset, item.Cut)).SequenceEqual(quantized.Select(item => (item.Onset, item.Cut)))
            && raw.Where((item, i) => item.Judge != quantized[i].Judge).Any(), "snap changed source cuts");
    }

    private static void LaneAssignment()
    {
        var fixture = Fixture();
        var aligned = Align(fixture.Target);
        var options = Standard(fixture.Target);
        NoteCandidate[] Detect(LanePolicy mode) => ChartAssist.Detect(aligned, "stem", options with { LanePolicy = mode, Lane = mode == LanePolicy.Manual ? 0 : 6 }, new(), 120);
        Check(Detect(LanePolicy.Cycle).Take(6).Select(item => item.Lane).SequenceEqual([1, 2, 3, 4, 5, 6]), "cycle");
        Check(Detect(LanePolicy.Fixed).All(item => item.Lane == 6) && Detect(LanePolicy.PerSource).All(item => item.Lane == 6)
            && Detect(LanePolicy.Manual).All(item => item.Lane == 0), "fixed, by source or manual mapping");
        var warnings = ChartAssist.Density([(100, 1), (100, 2), (100, 1), (150, 1)], Rate);
        Check(warnings.Contains("同時押し 1") && warnings.Contains("同時刻・同レーン 1") && warnings.Contains("65 ms未満 1"), "density counters");
    }

    private static (AssistState State, AudioTrack Original, LoadedStem Stem) Candidates()
    {
        var (raw, target, _) = Fixture();
        var aligned = Align(target);
        var grid = new BeatGrid(240, 16, true);
        var options = Standard(target);
        var run = new AnalysisRun(1, "test", 0, options, DateTimeOffset.UtcNow, 12, Bpm: 120, Grid: grid);
        return (ChartAssist.Merge(AssistState.Empty with { Grid = grid }, run, ChartAssist.Detect(aligned, "test", options, grid, 120), Rate),
            raw, new(new("test", "Drum", "テスト音源", "人工", null, Demo: true), target, aligned));
    }

    private static void Reanalysis()
    {
        var (state, _, _) = Candidates();
        var edited = state.Candidates[0] with { Edited = true, Lane = 6 };
        var excluded = state.Candidates[1] with { Status = CandidateStatus.Excluded };
        var found = state.Candidates.Select(item => item with { Id = 0, Judge = 0 }).ToArray();
        state = state with { Candidates = [edited, excluded, .. state.Candidates.Skip(2)] };
        var merged = ChartAssist.Merge(state, state.Runs[0] with { Id = 2 }, found, Rate);
        Check(merged.Candidates.Length == state.Candidates.Length && merged.Candidates[0] == edited && merged.Candidates[1] == excluded
            && merged.Candidates[2].RunId == 2, "reviewed edits lost or duplicated");
    }

    private static void Adoption()
    {
        var (state, original, stem) = Candidates();
        var second = state.Candidates[1] with { Cut = new(state.Candidates[0].Cut.Start, state.Candidates[1].Cut.End) };
        state = state with { Candidates = [state.Candidates[0], second, .. state.Candidates.Skip(2)] };
        ChartNote[] existing = [new(8, 6, 1000, 250, 0, 0, 1, SourceId: stem.Spec.Id)];
        var inputs = new Dictionary<string, AlignedTarget> { [stem.Spec.Id] = stem.Aligned! };
        var selected = state.Candidates.Take(2).Select(item => item.Id).ToHashSet();
        var result = ChartAssist.Adopt(state, existing, selected, 1, inputs, original);
        Check(result.Notes.Length == 3 && result.Notes[0] == existing[0] && state.Candidates.All(item => item.Status == CandidateStatus.Pending)
            && result.NextId == 11 && result.State.History.Single().CandidateIds.Length == 2, "adoption and immutable previous snapshot");
        Check(result.Notes.Skip(1).All(note => note.PlaybackStart == note.Cut.Start), "grid altered playback");
        var mix = Reconstructor.BuildStems(original, [stem], false, result.Notes, new());
        Check(mix.Compare(original.Extent).MaxAbsoluteError < 1e-6, "overlapping reconstruction");
        var root = Directory.CreateTempSubdirectory("rhythm-assist-export-");
        try
        {
            var export = ChartExport.Write(root.FullName, "Assist test", 120, mix, [stem.Spec], true);
            var manifest = PlayerPackage.ReadAndValidate(export.Path);
            Check(manifest.Notes.Any(note => note.JudgeSample != note.PlaybackSample && note.PlaybackSample == note.SourceCutStartSample)
                && export.Verification.MaxVsAuto <= 2d / 32768, "package positions or PCM16 reconstruction");
        }
        finally { root.Delete(true); }
    }

    private static void Persistence()
    {
        var (state, raw, stem) = Candidates();
        var id = state.Candidates[0].Id;
        state = ChartAssist.Record(state with { Candidates = [state.Candidates[0] with { Status = CandidateStatus.Excluded }, .. state.Candidates.Skip(1)] }, "除外", [id]);
        var project = new StudyProject(2, "Assist", 120, null, null, true, false, raw.Rate, raw.Channels, raw.Frames, false, 0,
            new(), raw.Extent, [], 0, 0.75f, Stems: [stem.Spec], ChartAssist: state);
        var path = Path.GetTempFileName();
        try
        {
            StudyJson.Save(path, project);
            var read = StudyJson.ReadProject(path);
            Check(read.ChartAssist is { } saved && saved.Grid == state.Grid && saved.Candidates.SequenceEqual(state.Candidates)
                && saved.History.Single().CandidateIds.Single() == id && saved.Runs[0].Options.Cycle!.SequenceEqual([1, 2, 3, 4, 5, 6])
                && saved.Runs[0].SourceId == stem.Spec.Id, "project candidate settings");
        }
        finally { File.Delete(path); }
    }

    private static void Check(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static void Reject<T>(Action action) where T : Exception
    {
        try { action(); }
        catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}");
    }
}
