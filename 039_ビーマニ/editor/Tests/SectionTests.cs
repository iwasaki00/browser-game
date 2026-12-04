using RhythmAudioLab;

internal static class SectionTests
{
    public static (string, Action)[] Cases =>
    [
        ("sections add, duplicate, switch and delete independently", () => Temp(Lifecycle)),
        ("section bounds preserve original note and candidate positions and report duplicates", () => Temp(Coordinates)),
        ("partial WAV resampling matches the full timeline with offsets and filter margins", () => Temp(AlignedSlice)),
        ("section cache reuses exact windows, enforces budget and observes cancellation", () => Temp(Cache)),
        ("section project saves shared relative paths and restores edited positions", () => Temp(Persistence)),
        ("a v0.8.1 project migrates to a single interval with unchanged local samples", () => Temp(Legacy)),
        ("section batch exports independently playable v2 packages and verifies PCM", () => Temp(Export)),
    ];

    internal static void WriteBenchmarkFixtures(string root)
    {
        foreach (var length in new[] { 210, 300 })
        {
            var folder = Path.Combine(root, length.ToString());
            Directory.CreateDirectory(folder);
            WritePair(folder, length, 48000, 44100, 2);
        }
    }

    internal static SectionProject WritePair(string root, int length = 5, int rate = 16000, int stemRate = 11025, int channels = 1)
    {
        var raw = Path.Combine(root, "original.wav");
        var stem = Path.Combine(root, "test_drums.wav");
        static float Signal(double t)
        {
            var beat = t % .5;
            return (float)(.16 * Math.Sin(2 * Math.PI * 197 * t) * Math.Exp(-beat * 24) + .08 * Math.Sin(2 * Math.PI * 331 * t));
        }
        var source = new float[stemRate * length];
        for (var i = 0; i < source.Length; i++) source[i] = Signal(i / (double)stemRate);
        WaveFiles.WritePcm16(stem, new("test drums", stemRate, 1, source), 1);
        var original = new float[rate * channels * length];
        for (var frame = 0; frame < original.Length / channels; frame++)
        {
            var t = frame / (double)rate;
            for (var channel = 0; channel < channels; channel++)
                original[frame * channels + channel] = Signal(t) + (float)(.06 * Math.Sin(2 * Math.PI * (83 + channel * 31) * t));
        }
        WaveFiles.WritePcm16(raw, new("original", rate, channels, original), 1);
        return SectionProject.Create(raw, [stem]);
    }

    private static void Lifecycle(string root)
    {
        var project = WritePair(root).Add("冒頭", 0, 16000).Add("後半", 24000, 44000);
        var first = project.Sections[0];
        var second = project.Find(project.Active);
        var copy = project.Copy(first.Id);
        Check(copy.Active != first.Id && copy.Find(copy.Active).Start == first.Start, "copy identity");
        copy = copy.Remove(second.Id);
        Check(copy.Sections.Length == 2 && copy.Find(copy.Active).Name.Contains("コピー"), "delete inactive");
        copy = (copy with { Active = first.Id }).Remove(first.Id);
        Check(copy.Sections.Single().Id == copy.Active, "delete active selects existing section");
        Reject<InvalidOperationException>(() => copy.Remove(copy.Active));
        Reject<InvalidDataException>(() => copy.Add("範囲外", 80000, 81000));
    }

    private static void Coordinates(string root)
    {
        var project = WritePair(root).Add("A", 8000, 30000).Add("B", 12000, 35000);
        var a = WithNote(project.Sections[0], 10000);
        var b = WithNote(project.Sections[1], 6000);
        var spec = a.State.Stems!.Single();
        var grid = new BeatGrid(6000, 8, true);
        var run = new AnalysisRun(1, spec.Id, 0, new(new(0, a.Length)), DateTimeOffset.UnixEpoch, 1, Bpm: 120, Grid: grid);
        var candidate = new NoteCandidate(1, spec.Id, 0, 1, 9800, new(9600, 11100), .4, 1, 10000, 8, 25, false, true, Edited: true);
        a = a with { State = a.State with { ChartAssist = new(grid, [run], [candidate], []) } };
        project = project.Update(a).Update(b);
        Check(project.Warnings(a.Id).Single().Contains("1件"), "absolute duplicate choice");
        var updated = project.Resize(a.Id, "改名", 9000, 31000).Find(a.Id);
        Check(updated.Name == "改名" && updated.ToOriginal(updated.State.Notes.Single().Start) == 18000 && updated.ToLocal(18000) == 9000, "note absolute sample");
        Check(updated.State.ChartAssist!.Candidates.Single() is { Judge: 9000, Edited: true } && updated.State.ChartAssist.Grid.Origin == 5000, "manual candidate and grid");
        Reject<InvalidDataException>(() => project.Resize(a.Id, "切断", 17700, 18100));
        var edge = WithNote(a, a.Length - 1000);
        edge = edge with { State = edge.State with { Notes = [edge.State.Notes.Single() with { TimingOffset = 1000 }] } };
        Check(project.Update(edge).Warnings(edge.Id).Any(line => line.Contains("余韻")), "boundary warning");
    }

    private static void AlignedSlice(string root)
    {
        var project = WritePair(root, stemRate: 44100, channels: 2).Add("中盤", 12903, 46212);
        var entry = project.Find(project.Active);
        var state = entry.State;
        var settings = state.Stems!.Single() with { OffsetMs = 17.37 };
        entry = entry with { State = state with { Stems = [settings] } };
        project = project.Update(entry);
        var (raw, stems) = new SectionAudioCache().Load(project, entry);
        var full = WaveFiles.Read(project.OriginalPath!);
        var fullStem = WaveFiles.Read(project.Media.Single().Path!);
        var aligned = Alignment.Fit(full, fullStem, full.FramesFromMs(settings.OffsetMs));
        Check(raw.Samples.SequenceEqual(full.Samples.Skip((int)entry.Start * 2).Take(entry.Length * 2)), "absolute original portion");
        var maximum = stems.Single().Aligned!.Track.Samples.Zip(aligned.Track.Samples.Skip((int)entry.Start * 2), (a, b) => Math.Abs(a - b)).Max();
        Check(maximum < 0.0001, $"slice phase error {maximum:E6}");
        Console.WriteLine($"  Partial vs full reference (44.1→16 kHz, 17.37 ms) max={maximum:E6}");
    }

    private static void Cache(string root)
    {
        var project = WritePair(root);
        var cache = new SectionAudioCache(64000);
        var first = cache.Read(project.OriginalPath!, 0, 10000, default);
        Check(ReferenceEquals(first, cache.Read(project.OriginalPath!, 0, 10000, default)) && cache.Hits == 1, "hit");
        cache.Read(project.OriginalPath!, 15000, 10000, default);
        Check(cache.Bytes == 40000 && !ReferenceEquals(first, cache.Read(project.OriginalPath!, 0, 10000, default)) && cache.Misses == 3, "LRU eviction");
        using var cancel = new CancellationTokenSource();
        cancel.Cancel();
        Reject<OperationCanceledException>(() => cache.Read(project.OriginalPath!, 0, 10000, cancel.Token));
        cache.Clear();
        Check(cache.Bytes == 0, "cache release");
    }

    private static void Persistence(string root)
    {
        var project = WritePair(root).Add("A", 0, 22000).Add("B", 42000, 78000);
        project = project.Update(WithNote(project.Find(project.Active), 4000));
        var path = Path.Combine(root, "sections.json");
        project.Save(path);
        var read = SectionProject.Read(path);
        Check(File.ReadAllText(path).Contains("\"OriginalPath\": \"original.wav\"") && read.OriginalPath == project.OriginalPath
            && read.Media.Single().Path == project.Media.Single().Path && read.Sections[1].State.Stems!.Single().Path is null, "shared relative references");
        Check(read.Active == project.Active && read.Find(read.Active).ToOriginal(read.Find(read.Active).State.Notes.Single().Start) == 46000, "round trip absolute sample");
    }

    private static void Legacy(string root)
    {
        var baseProject = WritePair(root).Add("A", 0, 80000);
        var section = WithNote(baseProject.Find(baseProject.Active), 8000);
        var legacy = baseProject.Bind(section);
        var legacyPath = Path.Combine(root, "legacy.json");
        StudyJson.Save(legacyPath, legacy);
        var project = SectionProject.FromLegacy(StudyJson.ReadProject(legacyPath));
        var path = Path.Combine(root, "converted.json");
        project.Save(path);
        var converted = SectionProject.Read(path);
        Check(converted.Sections is [{ Start: 0, End: 80000 }] && converted.Sections[0].State.Notes.SequenceEqual(legacy.Notes)
            && !SectionProject.IsSectionFile(legacyPath) && SectionProject.IsSectionFile(path), "legacy round trip");
    }

    private static void Export(string root)
    {
        var project = WritePair(root).Add("A", 0, 22000).Add("B", 42000, 78000);
        foreach (var section in project.Sections) project = project.Update(WithNote(section, 8000));
        var cache = new SectionAudioCache();
        var exported = SectionExport.Write(root, project, project.Sections.Select(section => section.Id).ToArray(), cache);
        Check(exported.Length == 2 && exported.Select(item => item.Package.Path).Distinct().Count() == 2, "separate packages");
        foreach (var item in exported)
        {
            var manifest = PlayerPackage.ReadAndValidate(item.Package.Path);
            Check(manifest.Version == 2 && manifest.Section == item.Section && manifest.ChartOffsetSamples == 0 && manifest.Notes.Single().JudgeSample == 8000, "v2 metadata/local time");
            Check(item.Package.Verification.MaxVsAuto <= 2d / 32768 && item.Package.Verification.MaxVsOriginal <= 2d / 32768
                && item.Package.Verification.Clipped == 0, "verified PCM16");
        }
    }

    private static EditSection WithNote(EditSection entry, int sample) => entry with { State = entry.State with
    {
        Notes = [new(1, 1, sample, 1000, 10, 40, 1, TimingOffset: -40, CutStart: sample - 40, SourceId: entry.State.Stems!.Single().Id)],
    } };

    private static void Temp(Action<string> action)
    {
        var path = Directory.CreateTempSubdirectory("rhythm-sections-");
        try { action(path.FullName); }
        finally { path.Delete(true); }
    }
    private static void Check(bool value, string label) { if (!value) throw new InvalidOperationException(label); }
    private static void Reject<T>(Action action) where T : Exception
    {
        try { action(); }
        catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}");
    }
}
