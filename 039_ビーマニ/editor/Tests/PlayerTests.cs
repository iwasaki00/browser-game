using System.Text.Json.Nodes;
using RhythmAudioLab;

internal static class PlayerTests
{
    public static (string Name, Action Test)[] Cases =>
    [
        ("v2 browser export and reread retain separated judgment, playback and cut samples", Package),
        ("browser export preflight rejects unassigned sound, invalid BPM and off-song notes", Preflight),
        ("browser package reread rejects missing or outside WAV references", References),
    ];

    private static Reconstruction MakeDemo()
    {
        var demo = DemoAudio.Create();
        var stem = new LoadedStem(new("demo", "keys", "合成ノート音", "自作", null, Demo: true), demo.Target);
        var notes = demo.Notes.Select((note, index) => note with { SourceId = "demo", TimingOffset = index == 0 ? 6 : 0 }).ToArray();
        return Reconstructor.BuildStems(demo.Original, StemLibrary.Prepare(demo.Original, [stem]), false, notes, new());
    }

    public static ExportResult ExportDemo(string root) => ChartExport.Write(root, "WinForms 連携デモ", 120, MakeDemo(), forPlayer: true);

    private static void Package() => InTemp(root =>
    {
        var result = ExportDemo(root);
        var manifest = PlayerPackage.ReadAndValidate(result.Path);
        var first = manifest.Notes[0];
        Check(manifest.Version == 2 && manifest.Notes.Length == 16 && manifest.DurationSamples == 384000, "Wrong demo manifest");
        Check(first.JudgeSample == 24000 && first.PlaybackSample == 24006 && first.SourceCutStartSample == 24000 && first.SliceStartSample == 0,
            "Sample positions were changed or conflated");
        Check(File.Exists(Path.Combine(result.Path, "chart.json")), "Legacy chart missing");
        Check(result.Verification.MaxVsAuto <= 2d / 32768, "Export exceeds quantization bound");
    });

    private static void Preflight()
    {
        var mix = MakeDemo();
        Throws<InvalidDataException>(() => PlayerPackage.CheckMix("fixture", 0, mix));
        var clip = mix.Clips[0];
        Throws<InvalidDataException>(() => PlayerPackage.CheckMix("fixture", 120, mix with { Clips = [clip with { HasAssignedAudio = false }] }));
        Throws<InvalidDataException>(() => PlayerPackage.CheckMix("fixture", 120, mix with { Clips = [clip with { Note = clip.Note with { SourceId = null } }] }));
        Throws<InvalidDataException>(() => PlayerPackage.CheckMix("fixture", 120, mix with { Clips = [clip with { Note = clip.Note with { TimingOffset = -mix.Original.Frames } }] }));
    }

    private static void References() => InTemp(root =>
    {
        var output = ExportDemo(root);
        var path = Path.Combine(output.Path, "song.json");
        var json = JsonNode.Parse(File.ReadAllText(path))!;
        json["background"] = "../background.wav";
        File.WriteAllText(path, json.ToJsonString());
        Throws<InvalidDataException>(() => PlayerPackage.ReadAndValidate(output.Path));
        json["background"] = "missing.wav";
        File.WriteAllText(path, json.ToJsonString());
        Throws<FileNotFoundException>(() => PlayerPackage.ReadAndValidate(output.Path));
    });

    private static void Check(bool ok, string reason) { if (!ok) throw new InvalidOperationException(reason); }
    private static void Throws<T>(Action action) where T : Exception
    {
        try { action(); } catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}");
    }
    private static void InTemp(Action<string> action)
    {
        var folder = Directory.CreateTempSubdirectory("rhythm-player-test-");
        try { action(folder.FullName); }
        finally
        {
            var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()));
            if (folder.Parent?.FullName == root && folder.Name.StartsWith("rhythm-player-test-", StringComparison.Ordinal)) folder.Delete(true);
        }
    }
}
