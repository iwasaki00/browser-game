using System.Text.Json.Nodes;
using RhythmAudioLab;

internal static class PlayerTests
{
    public static (string Name, Action Test)[] Cases =>
    [
        ("v2 browser export and reread retain separated judgment, playback and cut samples", Package),
        ("browser export preflight rejects unassigned sound, invalid BPM and off-song notes", Preflight),
        ("browser package reread rejects missing or outside WAV references", References),
        ("ZIP-only and dual export preserve the package and never overwrite", Archives),
        ("ZIP staging rejects missing sounds and inconsistent charts, cleans up on cancellation", FailedArchives),
        ("Pages export stages a verified Japanese song without repacking its ZIP", CatalogEntry),
        ("Pages updates require confirmation and keep earlier revisions and other songs", CatalogUpdate),
        ("Pages export protects existing catalogs from bad ZIPs, paths and collisions", CatalogSafety),
    ];

    private static Reconstruction MakeDemo()
    {
        var demo = DemoAudio.Create();
        var stem = new LoadedStem(new("demo", "keys", "合成ノート音", "自作", null, Demo: true), demo.Target);
        var notes = demo.Notes.Select((note, index) => note with { SourceId = "demo", TimingOffset = index == 0 ? 6 : 0 }).ToArray();
        return Reconstructor.BuildStems(demo.Original, StemLibrary.Prepare(demo.Original, [stem]), false, notes, new());
    }

    public static ExportResult ExportDemo(string root) => ChartExport.Write(root, "WinForms 連携デモ", 120, MakeDemo(), forPlayer: true);

    public static string CatalogDemo(string root)
    {
        Directory.CreateDirectory(root);
        InTemp(temp => WebCatalog.Prepare(root, WebOutput.Write(temp, WebFormat.Zip, ExportDemo, r => r.Path).Files.Zip!,
            "demo-ja", 1, "かんたん"));
        return Path.GetFullPath(Path.Combine(root, "songs", "catalog.json"));
    }

    private static void CatalogEntry() => InTemp(root =>
    {
        var zip = WebOutput.Write(root, WebFormat.Zip, ExportDemo, r => r.Path).Files.Zip!;
        var entry = WebCatalog.Prepare(root, zip, "demo-ja", 1, "ふつう");
        Check(entry == WebCatalog.Current(root,"demo-ja") && entry.Title == "WinForms 連携デモ" &&
              entry.DurationSeconds == 8 && entry.Bpm == 120 && entry.NoteCount == 16 && entry.Url == "demo-ja/v1/song.zip" &&
              entry.Difficulty == "ふつう" && WebReplay.Fingerprint(zip) == WebReplay.Fingerprint(Path.Combine(root,"songs",entry.Url)),
            "Manifest mismatch");
    });

    private static void CatalogUpdate() => InTemp(root =>
    {
        var zip = WebOutput.Write(root, WebFormat.Zip, ExportDemo, r => r.Path).Files.Zip!;
        var prior = WebCatalog.Prepare(root, zip, "one", 1, "ふつう");
        var other = WebCatalog.Prepare(root, zip, "two", 2, "ふつう");
        Throws<InvalidDataException>(() => WebCatalog.Prepare(root, zip, "one", 2, "ふつう"));
        Throws<InvalidDataException>(() => WebCatalog.Prepare(root, zip, "one", 1, "ふつう", 1));
        var newer = WebCatalog.Prepare(root, zip, "one", 2, "むずかしい", 1);
        Throws<InvalidDataException>(() => WebCatalog.Prepare(root, zip, "one", 3, "ふつう", 1));
        Check(newer == WebCatalog.Current(root,"one") && other == WebCatalog.Current(root,"two") &&
              File.Exists(Path.Combine(root,"songs",prior.Url)), "Lost an existing revision");
    });

    private static void CatalogSafety() => InTemp(root =>
    {
        var file = CatalogDemo(root);
        var catalog = File.ReadAllText(file);
        Throws<InvalidDataException>(() => WebCatalog.Prepare(root, file, "../outside", 1, "ふつう"));
        Throws<InvalidDataException>(() => WebCatalog.Prepare(root, file, "demo-ja", 2, "ふつう", 1));
        var blocked = Directory.CreateDirectory(Path.Combine(root,"songs","other","v1"));
        Throws<IOException>(() => WebCatalog.Prepare(root, file, "other", 1, "ふつう"));
        Check(blocked.Exists && catalog == File.ReadAllText(file) && !Directory.Exists(Path.Combine(root,"songs","demo-ja","v2")),
            "Catalog corrupted by invalid output");
        File.WriteAllText(file,"{}");
        Throws<InvalidDataException>(() => WebCatalog.Prepare(root, file, "next", 1, "ふつう"));
        Check(File.ReadAllText(file)=="{}", "Overwrote invalid catalog");
    });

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

    private static void Archives() => InTemp(root =>
    {
        var first = WebOutput.Write(root, WebFormat.Zip, ExportDemo, r => r.Path).Files;
        Check(first.Folder == null && File.Exists(first.Zip), "ZIP-only output");
        var crc = WebReplay.Fingerprint(first.Package);
        var second = WebOutput.Write(root, WebFormat.Both, ExportDemo, r => r.Path).Files;
        Check(second.Zip != first.Zip && File.Exists(second.Zip) && Directory.Exists(second.Folder)
            && WebReplay.Fingerprint(first.Package) == crc, "Overwritten existing ZIP");
        var notes = PlayerPackage.ReadAndValidate(second.Package).Notes;
        Check(WebOutput.WithFolder(first.Package, dir => PlayerPackage.ReadAndValidate(dir).Notes.SequenceEqual(notes)),
            "Timing or key sound references changed");
    });

    private static void FailedArchives() => InTemp(root =>
    {
        ExportResult Broken(string dir, string name)
        {
            var result = ExportDemo(dir);
            var path = Path.Combine(result.Path, name);
            var doc = JsonNode.Parse(File.ReadAllText(path))!;
            if (name == "song.json") doc["keySounds"]![0]!["file"] = "notes/missing.wav";
            else doc["notes"]![0]!["lane"] = 6;
            File.WriteAllText(path, doc.ToJsonString());
            return result;
        }
        Throws<FileNotFoundException>(() => WebOutput.Write(root, WebFormat.Zip, d => Broken(d, "song.json"), r => r.Path));
        Throws<InvalidDataException>(() => WebOutput.Write(root, WebFormat.Both, d => Broken(d, "chart.json"), r => r.Path));
        using var cancel = new CancellationTokenSource();
        Throws<OperationCanceledException>(() => WebOutput.Write(root, WebFormat.Both, d =>
        {
            var result = ExportDemo(d);
            cancel.Cancel();
            return result;
        }, r => r.Path, cancel.Token));
        Check(!Directory.EnumerateFileSystemEntries(root).Any(), "Incomplete output left in destination");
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
