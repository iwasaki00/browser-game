using System.Text.Json;
using RhythmAudioLab;

internal static class MultiStemTests
{
    public static (string Name, Action Test)[] Cases =>
    [
        ("multi-stem same-source overlap, independent overlap and exact duplicate guard", Overlap),
        ("exclusive variant selection keeps note IDs and changes background and keysounds", Variants),
        ("per-stem WAV offset, polarity, clipping and PCM16 package verification", WavAndClip),
        ("manual chords and same-lane layers replay once at a common frame", Chords),
        ("v1 migration, relative media references and listening records round trip", Project),
        ("unknown source, invalid groups and broken WAV are rejected", InvalidInput),
    ];

    private static AudioTrack Track(params float[] samples) => new("test", 8000, 1, samples);
    private static LoadedStem Stem(string id, AudioTrack track, string? group = null, bool active = true, double offset = 0, bool invert = false)
        => new(new(id, group ?? id, id, "synthetic", null, Demo: true, OffsetMs: offset, Active: active, Invert: invert), track);
    private static ChartNote Note(int id, string source, int start = 2, int length = 4, int lane = 1)
        => new(id, lane, start, length, 0, 0, 1, SourceId: source);
    private static AudioTrack Constant(float value, int frames = 20) => Track(Enumerable.Repeat(value, frames).ToArray());
    private static void Check(bool passed, string message) { if (!passed) throw new InvalidOperationException(message); }
    private static void Near(double actual, double expected, double tolerance = 1e-7) => Check(Math.Abs(actual - expected) <= tolerance, $"{actual:R} != {expected:R}");

    private static void Overlap()
    {
        var raw = Constant(0.75f);
        var copy = Constant(0.25f);
        copy.Samples[18] = 0.125f;
        var prepared = StemLibrary.Prepare(raw, [Stem("drum", Constant(0.25f)), Stem("bass", Constant(0.125f)), Stem("copy", copy)]);
        var mix = Reconstructor.BuildStems(raw, prepared, false,
            [Note(1, "drum"), Note(2, "drum", start: 3), Note(3, "bass"), Note(4, "copy")], new());
        Check(mix.CrossStemOverlapFrames == 4 && mix.IdenticalStemsMerged == 1, "overlap or duplicate diagnostics");
        Near(mix.Background.Samples[1], 0.75);
        Near(mix.Background.Samples[3], 0.375);
        Near(mix.Background.Samples[6], 0.5);
        Near(mix.Clips[0].Audio.Samples[1] + mix.Clips[1].Audio.Samples[0] + mix.Clips[3].Audio.Samples[1], 0.25);
        Near(mix.Compare(raw.Extent).MaxAbsoluteError, 0);
        Check(mix.Clips.Select(clip => clip.Note.Id).SequenceEqual([1, 2, 3, 4]), "note order changed");
    }

    private static void Variants()
    {
        var raw = Constant(0.75f);
        var prepared = StemLibrary.Prepare(raw, [Stem("drum-a", Constant(0.25f), "Drum"), Stem("drum-b", Constant(0.5f), "drum", false), Stem("bass", Constant(0.125f))]);
        var notes = new[] { Note(1, "drum-a"), Note(2, "drum-b", start: 3), Note(3, "bass") };
        var before = Reconstructor.BuildStems(raw, prepared, false, notes, new());
        var active = StemLibrary.Activate(prepared, "drum-b");
        var after = Reconstructor.BuildStems(raw, active, false, notes, new());
        Near(before.Background.Samples[3], 0.375);
        Near(after.Background.Samples[3], 0.125);
        Check(after.Clips[0].ResolvedSourceId == "drum-b" && after.Clips[0].Note.SourceId == "drum-a" && after.Clips[2].ResolvedSourceId == "bass", "variant changed stable IDs");
        var excluded = active.Select(item => item.Spec.Id == "drum-b" ? item with { Spec = item.Spec with { IncludeInBackground = false } } : item).ToArray();
        var onlyBass = Reconstructor.BuildStems(raw, excluded, false, notes, new());
        Near(onlyBass.Background.Samples[3], 0.625);
        Near(onlyBass.Clips[0].Audio.Samples[1], 0);
    }

    private static void WavAndClip() => InTemp(root =>
    {
        var raw = Constant(0.875f);
        var aPath = Path.Combine(root, "a.wav"); var bPath = Path.Combine(root, "b.wav");
        WaveFiles.WritePcm16(aPath, Track(0, -0.25f, 0, 0, 0, 0), 1);
        WaveFiles.WritePcm16(bPath, Constant(0.5f), 1);
        var stems = StemLibrary.Prepare(raw, [Stem("a", WaveFiles.Read(aPath), offset: 0.25, invert: true), Stem("b", WaveFiles.Read(bPath))]);
        var notes = new[] { Note(1, "a", start: 3, length: 2) with { TimingOffset = 3 }, Note(2, "b", start: 3, length: 2, lane: 2) };
        var mix = Reconstructor.BuildStems(raw, stems, false, notes, new());
        Near(mix.Clips[0].Audio.Samples[0], 0.25);
        Near(mix.Background.Samples[3], 0.125);
        Near(mix.Auto.Samples[6], 1.125);
        Check(mix.Compare(raw.Extent).AutoOver == 1, "clipping count");
        var result = ChartExport.Write(root, "multi", 120, mix, stems.Select(stem => stem.Spec).ToArray());
        Check(result.Gain < 1 && result.Verification.Clipped == 0, "export clipping protection");
        Check(result.Verification.MaxVsOriginal > 0.2 && result.Verification.MaxVsAuto <= 2d / 32768, "export did not preserve placement");
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(result.Path, "chart.json")));
        var note = document.RootElement.GetProperty("notes").EnumerateArray().Single(item => item.GetProperty("id").GetInt32() == 1);
        Check(note.GetProperty("sourceId").GetString() == "a" && note.GetProperty("resolvedSourceId").GetString() == "a"
            && note.GetProperty("startSample").GetInt32() == 6 && note.GetProperty("cutStartSample").GetInt32() == 3, "exported IDs and locations");
        Console.WriteLine($"  shifted PCM16: max vs auto {result.Verification.MaxVsAuto:E6}, rms {result.Verification.RmsVsAuto:E6}, clipping {result.Verification.Clipped}");
    });

    private static void Chords()
    {
        var raw = Constant(0.75f);
        var stems = StemLibrary.Prepare(raw, [Stem("a", Constant(0.25f)), Stem("b", Constant(0.125f)), Stem("c", Constant(0.0625f))]);
        var mix = Reconstructor.BuildStems(raw, stems, false, [Note(1, "a"), Note(2, "b"), Note(3, "c", lane: 2)], new());
        var player = new PreviewProvider(mix.Background, raw.Extent, 1, mix.Clips);
        var samples = new float[raw.Frames];
        player.Read(samples, 0, 2);
        var first = player.RecordHit(1, 2, 0, 12);
        var second = player.RecordHit(2, 2, 0, 14);
        Check(first.LayeredNoteIds?.SequenceEqual([1, 2]) == true && second.NoteId == 3 && second.LiveFrame == first.LiveFrame, "simultaneous triggers");
        Check(player.RecordHit(1, 2, 0, 15).NoteId is null, "layer retrigger");
        player.Read(samples, 2, samples.Length - 2);
        Near(samples[3], 0.75);
        Near(ManualReview.Render(mix, raw.Extent, [first, second], 0).Samples[3], 0.75);
    }

    private static void Project() => InTemp(root =>
    {
        var projectPath = Path.Combine(root, "project.json");
        var mediaPath = Path.Combine(root, "audio", "raw.wav");
        var old = new StudyProject(1, "v1", 120, mediaPath, mediaPath, false, false, 8000, 1, 32000, false, -3.25,
            new(1, 0.8f), new(0, 4000), [new(1, 1, 200, 600, 0, 0, 1)], -7, 0.8f, "方式旧");
        StudyJson.Save(projectPath, old);
        var migrated = StudyJson.Migrate(StudyJson.ReadProject(projectPath));
        Check(migrated.SchemaVersion == 2 && migrated.Stems!.Single().SpecIdentity(migrated.Notes[0].SourceId)
            && migrated.Stems![0].OffsetMs == -3.25 && migrated.Levels.Target == 0.8f, "legacy project migration");
        var second = new StemSpec("second", "対象音", "方式2の音", "方式2", mediaPath, Active: false, Mute: true, Invert: true);
        var updated = migrated with { Stems = [.. migrated.Stems!, second], Evaluations = [JsonSerializer.SerializeToElement(new { natural = 4, background = 3, normalized = true })] };
        StudyJson.Save(projectPath, StudyJson.RelativePaths(projectPath, updated));
        var restored = StudyJson.ReadProject(projectPath);
        Check(!Path.IsPathFullyQualified(restored.OriginalPath!) && StudyJson.ResolvePath(projectPath, restored.OriginalPath) == mediaPath,
            "relative original path");
        Check(restored.Stems!.Length == 2 && restored.Stems[1].Invert && restored.Stems[1].Mute && restored.Evaluations![0].GetProperty("background").GetInt32() == 3,
            "project evaluation or stem metadata missing");
    });

    private static void InvalidInput() => InTemp(root =>
    {
        var invalid = Path.Combine(root, "broken.wav");
        File.WriteAllText(invalid, "broken audio");
        Throws<FormatException>(() => WaveFiles.Read(invalid));
        var a = Stem("a", Constant(0.1f));
        Throws<InvalidDataException>(() => StemLibrary.Validate([a.Spec, a.Spec with { Id = "b" }]));
        var raw = Constant(0.6f);
        Throws<ArgumentException>(() => Reconstructor.BuildStems(raw, StemLibrary.Prepare(raw, [a]), false, [Note(1, "missing")], new()));
    });

    private static bool SpecIdentity(this StemSpec spec, string? id) => spec.Id == id && spec.Method == "方式旧";
    private static void Throws<T>(Action action) where T : Exception
    {
        try { action(); } catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}");
    }
    private static void InTemp(Action<string> action)
    {
        var folder = Directory.CreateTempSubdirectory("rhythm-multistem-");
        try { action(folder.FullName); }
        finally
        {
            var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()));
            if (folder.Parent?.FullName == root && folder.Name.StartsWith("rhythm-multistem-", StringComparison.Ordinal)) folder.Delete(true);
        }
    }
}
