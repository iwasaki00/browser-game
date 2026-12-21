using System.Text.Json;
using System.Text.Json.Nodes;

namespace RhythmAudioLab;

public sealed record SharedStem(string Id, string? Path, bool Demo = false);

public sealed record EditSection(Guid Id, string Name, long Start, long End, StudyProject State)
{
    public int Length => checked((int)(End - Start));
    public long ToOriginal(int sample) => checked(Start + sample);
    public int ToLocal(long sample) => checked((int)(sample - Start));
}

public sealed record SectionMetadata(Guid Id, string Name, long StartSample, long EndSample, int SampleRate, string OriginalName)
{
    public decimal StartSeconds => StartSample / (decimal)SampleRate;
    public decimal EndSeconds => EndSample / (decimal)SampleRate;
}

public sealed record SectionProject(int SchemaVersion, string Title, string? OriginalPath, WaveFiles.Header Original,
    bool DemoOriginal, SharedStem[] Media, EditSection[] Sections, Guid Active, GameLength? GameLength = null)
{
    public const int Version = 3;
    public const int MaxSections = 32;

    public static SectionProject Create(string path, string[] stems)
    {
        if (stems.Length > StemLibrary.MaxStems || stems.Select(Path.GetFullPath).Append(Path.GetFullPath(path))
            .Distinct(StringComparer.OrdinalIgnoreCase).Count() != stems.Length + 1)
            throw new InvalidDataException("分離音源は原曲と異なるWAVを重複せず最大12件指定してください。");
        foreach (var stem in stems) WaveFiles.Inspect(stem);
        return new(Version, Path.GetFileNameWithoutExtension(path), Path.GetFullPath(path), WaveFiles.Inspect(path), false,
            stems.Select(stem => new SharedStem(Guid.NewGuid().ToString("N"), Path.GetFullPath(stem))).ToArray(), [], Guid.Empty);
    }

    public static SectionProject FromLegacy(StudyProject state)
    {
        state = StudyJson.Migrate(state);
        var id = Guid.NewGuid();
        var entry = new EditSection(id, "区間1", 0, state.Frames, Detach(state));
        return new(Version, state.Title, state.OriginalPath, new(state.Rate, state.Channels, state.Frames), state.DemoOriginal,
            state.Stems!.Select(stem => new SharedStem(stem.Id, stem.Path, stem.Demo)).ToArray(), [entry], id, state.GameLength);
    }

    public SectionProject Add(string name, long start, long end)
    {
        CheckRange(name, start, end);
        CheckCapacity();
        var template = Sections.FirstOrDefault()?.State;
        var specs = (template?.Stems ?? []).ToList();
        foreach (var stem in Media.Where(stem => !specs.Any(spec => spec.Id == stem.Id)))
        {
            var stemName = Path.GetFileNameWithoutExtension(stem.Path) ?? $"音源{specs.Count + 1}";
            var category = StemWorkflow.Guess(stem.Path ?? stemName);
            var group = stemName;
            for (var index = 2; specs.Any(spec => spec.Group.Equals(group, StringComparison.OrdinalIgnoreCase)); index++) group = $"{stemName} ({index})";
            specs.Add(new(stem.Id, group, stemName, "WAV取り込み", null, stem.Demo, Category: category));
        }
        var length = (int)(end - start);
        var state = new StudyProject(2, Title, template?.Bpm ?? 120, null, null, DemoOriginal, false, Original.Rate, Original.Channels,
            length, template?.UseFullMix ?? false, 0, template?.Levels ?? new(), new(0, length), [], 0, .75f, Stems: specs.ToArray());
        var added = new EditSection(Guid.NewGuid(), name.Trim(), start, end, state);
        return this with { Sections = [.. Sections, added], Active = added.Id };
    }

    public SectionProject Copy(Guid id)
    {
        CheckCapacity();
        var current = Find(id);
        var copy = current with { Id = Guid.NewGuid(), Name = $"{current.Name[..Math.Min(current.Name.Length, 76)]} コピー" };
        return this with { Sections = [.. Sections, copy], Active = copy.Id };
    }

    public SectionProject Remove(Guid id)
    {
        Find(id);
        var remaining = Sections.Where(section => section.Id != id).ToArray();
        if (remaining.Length == 0) throw new InvalidOperationException("最後の区間です。先に別の区間を追加してください。");
        return this with { Sections = remaining, Active = Active == id ? remaining[0].Id : Active };
    }

    public EditSection Find(Guid id) => Sections.Single(section => section.Id == id);

    public SectionProject Update(EditSection entry) => this with
    { Sections = Sections.Select(section => section.Id == entry.Id ? entry : section).ToArray() };

    public SectionProject Capture(StudyProject state) => Update(Find(Active) with { State = Detach(state) });

    private static StudyProject Detach(StudyProject state) => state with
    { GameLength = null, OriginalPath = null, SourcePath = null, Stems = state.Stems!.Select(stem => stem with { Path = null }).ToArray() };

    public StudyProject Bind(EditSection entry) => entry.State with
    {
        OriginalPath = OriginalPath, GameLength = GameLength,
        Stems = entry.State.Stems!.Select(spec =>
        {
            var shared = Media.Single(stem => stem.Id == spec.Id);
            return spec with { Path = shared.Path, Demo = shared.Demo };
        }).ToArray(),
    };

    public SectionProject Resize(Guid id, string name, long start, long end)
    {
        CheckRange(name, start, end);
        var prior = Find(id);
        if (start == prior.Start && end == prior.End) return Update(prior with { Name = name.Trim() });
        var length = (int)(end - start);
        var state = prior.State;
        var delta = prior.Start - start;
        var extent = new FrameRange(0, length);
        int Move(int frame) => checked((int)(delta + frame));
        FrameRange MoveRange(FrameRange range) => new(Move(range.Start), Move(range.End));
        FrameRange Clamp(FrameRange range)
        {
            var first = Math.Clamp(range.Start + delta, 0, length);
            var last = Math.Clamp(range.End + delta, 0, length);
            return last > first ? new((int)first, (int)last) : extent;
        }
        bool Outside(FrameRange range) => range.Start < 0 || range.End > length;
        var notes = state.Notes.Select(note => note with { Start = Move(note.Start), CutStart = Move(note.Cut.Start) }).ToArray();
        foreach (var note in notes)
            if (note.Start < 0 || note.Start >= length || Outside(note.Cut) || Outside(new(note.PlaybackStart, note.PlaybackStart + note.Length)))
                throw new InvalidDataException($"ノート #{note.Id} の判定・切り抜き・発音が新しい区間外になります。境界を広げるか、該当ノートを調整してください。");
        var assistance = state.ChartAssist;
        if (assistance is not null)
        {
            BeatGrid MoveGrid(BeatGrid grid) => grid with { Origin = Move(grid.Origin) };
            var candidates = assistance.Candidates.Select(candidate => candidate with
            { Onset = Move(candidate.Onset), Judge = Move(candidate.Judge), Cut = MoveRange(candidate.Cut) }).ToArray();
            foreach (var candidate in candidates)
                if (candidate.Onset < 0 || candidate.Onset >= length || candidate.Judge < 0 || candidate.Judge >= length || Outside(candidate.Cut))
                    throw new InvalidDataException($"候補 #{candidate.Id} が新しい区間外になります。候補の位置を含むよう境界を調整してください。");
            assistance = assistance with { Grid = assistance.Candidates.Length == 0 && assistance.Runs.Length == 0 && assistance.Grid == new BeatGrid()
                    ? assistance.Grid : MoveGrid(assistance.Grid), Candidates = candidates,
                Runs = assistance.Runs.Select(run => run with { Options = run.Options with { Range = Clamp(run.Options.Range) },
                    Grid = run.Grid is null ? null : MoveGrid(run.Grid) }).ToArray() };
            ChartAssist.Validate(assistance, length, Original.Rate);
        }
        var updated = state with { Frames = length, Range = Clamp(state.Range), Notes = notes, ChartAssist = assistance,
            LastComparison = null, MeasurementRange = null, LastPcm16 = null,
            Evaluations = state.Evaluations?.Select(entry => KeepEvaluationCoordinates(entry, prior.Start)).ToArray() };
        return Update(prior with { Name = name.Trim(), Start = start, End = end, State = updated });
    }

    private static JsonElement KeepEvaluationCoordinates(JsonElement entry, long start)
    {
        if (entry.ValueKind != JsonValueKind.Object || entry.TryGetProperty("sectionOriginSample", out _)) return entry;
        var node = JsonNode.Parse(entry.GetRawText())!.AsObject();
        node["sectionOriginSample"] = start;
        return JsonSerializer.SerializeToElement(node);
    }

    public string[] Warnings(Guid id)
    {
        var current = Find(id);
        var lines = new List<string>();
        foreach (var note in current.State.Notes)
            if (note.PlaybackStart < 0 || (long)note.PlaybackStart + note.Length > current.Length)
                lines.Add($"ノート #{note.Id} の発音が区間境界を越えます。余韻を残すには境界を広げてください。");
        foreach (var other in Sections.Where(section => section.Id != id && section.Start < current.End && section.End > current.Start))
        {
            var keys = other.State.Notes.Select(note => (other.ToOriginal(note.Start), note.Lane)).ToHashSet();
            var duplicates = current.State.Notes.Count(note => keys.Contains((current.ToOriginal(note.Start), note.Lane)));
            lines.Add($"「{other.Name}」と区間が重複します。同じ原曲位置・レーンのノート {duplicates}件。");
        }
        return lines.ToArray();
    }

    public SectionMetadata Metadata(EditSection section) => new(section.Id, section.Name, section.Start, section.End, Original.Rate,
        Path.GetFileName(OriginalPath) ?? "デモ");

    public static bool IsSectionFile(string path)
    {
        using var stream = File.OpenRead(path);
        using var json = JsonDocument.Parse(stream);
        return json.RootElement.ValueKind == JsonValueKind.Object && json.RootElement.TryGetProperty("SchemaVersion", out var version)
            && version.ValueKind == JsonValueKind.Number && version.TryGetInt32(out var number) && number == Version
            && json.RootElement.TryGetProperty("Sections", out var entries) && entries.ValueKind == JsonValueKind.Array;
    }

    public static SectionProject Read(string path)
    {
        using var stream = File.OpenRead(path);
        using var document = JsonDocument.Parse(stream);
        return Parse(path, document.RootElement);
    }

    internal static SectionProject Parse(string path, JsonElement root)
    {
        var project = root.Deserialize<SectionProject>() ?? throw new InvalidDataException("区間プロジェクトを読み込めません。");
        project.Validate();
        return project.Paths(reference => StudyJson.ResolvePath(path, reference));
    }

    public void Save(string path)
    {
        Validate();
        var folder = Path.GetDirectoryName(Path.GetFullPath(path))!;
        StudyJson.Save(path, Paths(reference => reference is null ? null : Path.GetRelativePath(folder, reference)));
    }

    private SectionProject Paths(Func<string?, string?> change) => this with
    { OriginalPath = change(OriginalPath), Media = Media.Select(stem => stem with { Path = change(stem.Path) }).ToArray() };

    private void Validate()
    {
        if (SchemaVersion != Version || string.IsNullOrWhiteSpace(Title) || Original is null || Original.Rate is < 8000 or > 192000
            || Original.Channels is < 1 or > 2 || Original.Frames <= 0 || !DemoOriginal && string.IsNullOrWhiteSpace(OriginalPath)
            || Media is null || Media.Length > StemLibrary.MaxStems || Media.Any(stem => stem is null || string.IsNullOrWhiteSpace(stem.Id) || !stem.Demo && string.IsNullOrWhiteSpace(stem.Path))
            || Media.Select(stem => stem.Id).Distinct().Count() != Media.Length || Sections is null || Sections.Length is < 1 or > MaxSections
            || Sections.Any(section => section is null || section.Id == Guid.Empty) || Sections.Select(section => section.Id).Distinct().Count() != Sections.Length
            || Sections.All(section => section.Id != Active)) throw new InvalidDataException("区間プロジェクトの形式、参照、区間数を確認してください。");
        GameLength?.Checked(Original.Frames);
        foreach (var section in Sections)
        {
            CheckRange(section.Name, section.Start, section.End);
            var state = section.State;
            if (state is null || state.SchemaVersion != 2 || state.Rate != Original.Rate || state.Channels != Original.Channels || state.Frames != section.Length
                || state.Stems is null || state.Stems.Any(spec => spec is null || !Media.Any(stem => stem.Id == spec.Id)) || state.Notes is null
                || state.Notes.Length > Reconstructor.MaxNotes || state.Notes.Any(note => note is null || note.Start < 0 || note.Start >= section.Length)
                || state.Notes.Select(note => note.Id).Distinct().Count() != state.Notes.Length
                || state.Bpm is < 1 or > 999 || state.Levels is null)
                throw new InvalidDataException($"「{section.Name}」の設定またはサンプル位置が不正です。");
            foreach (var note in state.Notes) note.Cut.Validate(section.Length);
            state.Range.Validate(section.Length);
            StemLibrary.Validate(Bind(section).Stems!);
            if (state.ChartAssist is { } assist) ChartAssist.Validate(assist, section.Length, Original.Rate);
        }
    }

    private void CheckCapacity()
    {
        if (Sections.Length >= MaxSections) throw new InvalidDataException($"区間は最大{MaxSections}件です。");
    }

    private void CheckRange(string name, long start, long end)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 80 || start < 0 || end <= start || end > Original.Frames
            || end - start > Math.Min((long)Original.Rate * AudioTrack.MaxSeconds, AudioTrack.MaxSamples / Original.Channels))
            throw new InvalidDataException("原曲内で、開始が終了より前になる区間を指定してください。区間は180秒と1,800万チャンネルサンプルの両方が上限です。");
    }
}
