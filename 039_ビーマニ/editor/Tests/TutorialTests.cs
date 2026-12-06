using RhythmAudioLab;

internal static class TutorialTests
{
    public static (string, Action)[] Cases =>
    [
        ("tutorial starts, moves back, skips, resumes and resets in isolation", Progress),
        ("24-second self-contained lessons generate, adopt and export real key sounds", Material),
    ];

    private static void Progress() => WithFolder(folder =>
    {
        Check(Tutorial.Read(folder, 1) is null, "first start");
        var state = TutorialProgress.Start(1).Record("audition").Move(1, true).Move(-1);
        var retried = state.Retry("audition");
        Check(!retried.Has("audition") && retried.Skipped.SequenceEqual(["demo"]) && retried.Session == state.Session, "retry clears only current evidence");
        Tutorial.Save(folder, state);
        var restored = Tutorial.Read(folder, 1)!;
        Check(restored.Step == 0 && restored.Has("audition") && restored.Skipped.SequenceEqual(["demo"]), "progress round trip");
        var previousWork = Tutorial.SessionFolder(folder, restored);
        Directory.CreateDirectory(previousWork);
        var marker = Path.Combine(previousWork, "draft.json");
        File.WriteAllText(marker, "keep");
        var reset = TutorialProgress.Start(1);
        Tutorial.Save(folder, reset);
        Check(Tutorial.SessionFolder(folder, reset) != previousWork && File.ReadAllText(marker) == "keep", "reset keeps prior material");
    });

    private static void Material() => WithFolder(folder =>
    {
        var draft = Tutorial.PrepareDemo(folder, false);
        var state = StudyJson.ReadProject(draft);
        var model = StudyJson.ReadProject(Path.Combine(folder, "lesson-reference.json"));
        var raw = WaveFiles.Read(StudyJson.ResolvePath(draft, state.OriginalPath)!);
        Check(state.Notes.Length == 0 && model.Notes.Length == 48 && state.Stems!.Length == 4 && raw.Frames == 24 * raw.Rate, "lesson content");
        var loaded = StemLibrary.Prepare(raw, state.Stems!.Select(spec => new LoadedStem(spec, WaveFiles.Read(StudyJson.ResolvePath(draft, spec.Path)!))).ToArray());
        var drum = loaded.Single(item => item.Spec.Id == "drums");
        var options = StemWorkflow.Preset("ドラム", raw.Extent) with { Cycle = [1, 2, 3, 4, 5, 6] };
        var candidates = ChartAssist.Detect(drum.Aligned!, "drums", options, new(), 120);
        Check(candidates.Length >= 12, "detect lesson attacks");
        var session = ChartAssist.Merge(AssistState.Empty, new(1, "drums", 0, options, DateTimeOffset.UnixEpoch, candidates.Length), candidates, raw.Rate);
        var result = ChartAssist.Adopt(session, [], session.Candidates.Skip(1).Select(item => item.Id).ToHashSet(), 1,
            new Dictionary<string, AlignedTarget> { ["drums"] = drum.Aligned! }, raw);
        Check(result.Notes.Select(note => note.Lane).Distinct().Count() == 6, "all six lanes");
        var reconstruction = Reconstructor.BuildStems(raw, loaded, false, result.Notes, new());
        Check(!reconstruction.Background.Samples.SequenceEqual(raw.Samples), "audible signal was removed");
        var package = ChartExport.Write(folder, state.Title, state.Bpm, reconstruction, forPlayer: true);
        Check(PlayerPackage.ReadAndValidate(package.Path).Notes.Length == result.Notes.Length, "playable package");
        Check(StudyJson.ReadProject(draft).Notes.Length == 0, "practice source stays untouched");
    });

    private static void WithFolder(Action<string> action)
    {
        var directory = Directory.CreateTempSubdirectory("rhythm-tutorial-");
        try { action(directory.FullName); }
        finally { directory.Delete(true); }
    }
    private static void Check(bool value, string message) { if (!value) throw new InvalidOperationException(message); }
}
