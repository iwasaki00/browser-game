using RhythmAudioLab;

internal static class ProjectFileTests
{
    public static (string,Action)[] Cases =>
    [
        ("project filename and Windows reserved names", Names),
        ("legacy v2 without media access and absent candidate counts", () => Run(Single)),
        ("v3 sections use shared stems and independent counts", () => Run(Multiple)),
        ("backups and renamed projects use contents", () => Run(Backups)),
        ("song v2 and v3 never become edit projects", () => Run(Songs)),
        ("legacy Web chart and section index identification", () => Run(Manifests)),
        ("input log, settings, history and diagnostics", () => Run(Other)),
        ("truncated, unsupported and incomplete JSON", () => Run(Broken)),
        ("missing and updated project paths", () => Run(Changed))
    ];

    static void Run(Action<string> test)
    {
        var file = Path.Combine(Path.GetTempPath(), $"ral-{Guid.NewGuid():N}.ralproj.json");
        try { test(file); }
        finally { File.Delete(file); }
    }

    static StudyProject Sample => new(2, "Demo", 120, "absent.wav", null, false, false, 44100, 2, 44100, false, 0,
        new(), new(0,44100), [new(1,1,500,500,2,3,1)], 0, 1,
        Stems: [new("s","drums","Drums","UVR","absent-drum.wav")]);

    static void Check(bool ok) { if (!ok) throw new InvalidOperationException("project inspection"); }

    static void Names()
    {
        Check(ProjectFile.SuggestedName("LazySong") == "LazySong.ralproj.json");
        Check(ProjectFile.SuggestedName("  A:B?   ") == "A_B_.ralproj.json");
        Check(ProjectFile.SuggestedName("CON") == "_CON.ralproj.json");
        Check(ProjectFile.SuggestedName("...") == "無題.ralproj.json");
    }

    static void Single(string file)
    {
        StudyJson.Save(file, Sample);
        var result = ProjectFile.Inspect(file);
        Check(result.Kind == ProjectKind.Single && result.Totals is { Stems: 1, Candidates: null, Notes: 1, Adopted: null });
        StudyJson.Save(file, Sample with { ChartAssist = AssistState.Empty });
        Check(ProjectFile.Inspect(file).Totals.Candidates == 0);
        StudyJson.Save(file, Sample with { SchemaVersion = 1, Stems = null, SourcePath = "legacy.wav" });
        Check(ProjectFile.Inspect(file).Single!.Stems!.Single().Id == "legacy-stem");
    }

    static void Multiple(string file)
    {
        var section = SectionProject.FromLegacy(Sample with { ChartAssist = AssistState.Empty });
        var multi = section.Copy(section.Active);
        StudyJson.Save(file, multi);
        var p = ProjectFile.Inspect(file);
        Check(p.Multiple?.Active == multi.Active && p.Rows.Length == 2 && p.Totals is { Stems: 1, Notes: 2, Adopted: 0 });
        StudyJson.Save(file, multi with { Active = Guid.Empty });
        Check(!ProjectFile.Inspect(file).CanOpen);
    }

    static void Backups(string file)
    {
        StudyJson.Save(file, Sample);
        var doc = ProjectFile.Inspect(file);
        Check((doc with { FilePath="before-stem-removal-1.json" }).BackupName);
        Check((doc with { FilePath="song.json" }).CanOpen);
        Check(!(doc with { FilePath="real.json" }).BackupName);
    }

    static void Expect(string file, object data, ProjectKind expected)
    {
        StudyJson.Save(file,data);
        var p = ProjectFile.Inspect(file);
        Check(p.Kind == expected && !p.CanOpen && p.Message.Length > 0);
    }

    static void Songs(string file)
    {
        foreach (var version in new[]{2,3})
            Expect(file,new { format="rhythm-audio-lab-song",version,notes=Array.Empty<int>(),keySounds=Array.Empty<int>() },ProjectKind.Song);
    }

    static void Manifests(string file)
    {
        Expect(file,new { schema="rhythm-audio-lab-preview",schemaVersion=1,timeline=new{},audio=new{},notes=Array.Empty<int>() },ProjectKind.Chart);
        Expect(file,new[]{new { Folder="intro",Section=new { Id=Guid.NewGuid(),StartSample=0 } }},ProjectKind.Sections);
    }

    static void Other(string file)
    {
        Expect(file,new { format="rhythm-audio-lab-input",version=2 },ProjectKind.Input);
        Expect(file,new { format="rhythm-audio-lab-diagnostics",version=2 },ProjectKind.Diagnostics);
        Expect(file,new { clock="ms",events=Array.Empty<int>(),selectionStart=0, selectionEnd=100 },ProjectKind.Diagnostics);
        Expect(file,new WorkspaceSettings(),ProjectKind.Settings);
        Expect(file,new[]{"real.json"},ProjectKind.History);
    }

    static void Broken(string file)
    {
        File.WriteAllText(file,"{\"SchemaVersion\":");
        Check(ProjectFile.Inspect(file).Kind==ProjectKind.Invalid);
        Expect(file,new { SchemaVersion=999 },ProjectKind.Unsupported);
        Expect(file,new { SchemaVersion=2, Title="bad" },ProjectKind.Invalid);
        Expect(file,new { SchemaVersion=3, Sections=Array.Empty<int>() },ProjectKind.Invalid);
        Expect(file,new { Sections="unrelated" },ProjectKind.Unknown);
        Check(!SectionProject.IsSectionFile(file));
    }

    static void Changed(string file)
    {
        Check(ProjectFile.Inspect(file).Kind == ProjectKind.Missing);
        StudyJson.Save(file,Sample);
        var snapshot = ProjectFile.Inspect(file);
        Check(snapshot.Unchanged());
        File.AppendAllText(file," ");
        Check(!snapshot.Unchanged());
    }
}
