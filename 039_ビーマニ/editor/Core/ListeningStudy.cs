using System.Text.Json;

namespace RhythmAudioLab;

public sealed record ManualInput(int Lane, double EventElapsedMs, int DeviceFrame, int WriteFrame, int? NoteId, int? ReferenceFrame, int? LiveFrame,
    int[]? LayeredNoteIds = null, int NoteTimingOffset = 0);

public static class ManualReview
{
    public static AudioTrack Render(Reconstruction mix, FrameRange range, IReadOnlyList<ManualInput> inputs, int offset)
    {
        range.Validate(mix.Background.Frames);
        var samples = (float[])mix.Background.Samples.Clone();
        var channels = mix.Background.Channels;
        var clips = mix.Clips.ToDictionary(clip => clip.Note.Id);
        foreach (var input in inputs)
        {
            if (input.NoteId is not int id) continue;
            foreach (var noteId in input.LayeredNoteIds ?? [id])
            {
                if (!clips.TryGetValue(noteId, out var clip)) continue;
                var start = input.WriteFrame + offset + clip.Note.TimingOffset;
                var span = clip.At(start).Intersect(range);
                for (var frame = span.Start; frame < span.End; frame++)
                for (var c = 0; c < channels; c++)
                    samples[frame * channels + c] += clip.Audio.Samples[(frame - start) * channels + c];
            }
        }
        return mix.Background with { Name = "手動演奏の再構成", Samples = samples };
    }

    public static int[] Distribution(IEnumerable<double> errors)
    {
        var counts = new int[7];
        foreach (var value in errors)
        {
            var index = value < -100 ? 0 : value < -50 ? 1 : value < -20 ? 2 : value < 20 ? 3 : value < 50 ? 4 : value < 100 ? 5 : 6;
            counts[index]++;
        }
        return counts;
    }
}

public sealed record AlignmentEstimate(int FrameOffset, double Correlation, double RivalCorrelation, int AnalyzedFrames);

public static class AlignmentAnalysis
{
    public static AlignmentEstimate Estimate(AudioTrack original, AudioTrack source, FrameRange range, int expectedOffset, int radius)
    {
        range.Validate(original.Frames);
        var target = Alignment.Fit(original, source, 0);
        var from = Math.Max(range.Start, expectedOffset + radius);
        var to = Math.Min(range.End, target.Coverage.End + expectedOffset - radius);
        from = Math.Max(from, 0);
        to = Math.Min(to, original.Frames);
        if (to - from < original.Rate / 10) throw new InvalidOperationException("前後の探索幅を含めて、両音源が重なる区間を100 ms以上選択してください。");
        to = Math.Min(to, from + original.Rate * 3);
        var channels = original.Channels;
        var stride = Math.Max(1, original.Rate / 3000);
        var coarse = Math.Max(1, original.Rate / 6000);
        double Score(int lag, int step)
        {
            double x = 0, y = 0, xy = 0, xx = 0, yy = 0;
            var n = 0;
            for (var f = from; f < to; f += step)
            for (var c = 0; c < channels; c++)
            {
                var a = (double)original.Samples[f * channels + c];
                var b = (double)target.Track.Samples[(f - lag) * channels + c];
                x += a; y += b; xy += a * b; xx += a * a; yy += b * b; n++;
            }
            var energy = (xx - x * x / n) * (yy - y * y / n);
            return energy > 1e-12 ? Math.Clamp((xy - x * y / n) / Math.Sqrt(energy), -1, 1) : 0;
        }
        var start = expectedOffset - radius;
        var end = expectedOffset + radius;
        var candidates = new List<(int Lag, double Score)>();
        for (var lag = start; lag <= end; lag += coarse) candidates.Add((lag, Score(lag, stride)));
        if (candidates[^1].Lag != end) candidates.Add((end, Score(end, stride)));
        var best = candidates.MaxBy(candidate => Math.Abs(candidate.Score));
        var refined = (Lag: best.Lag, Score: Score(best.Lag, Math.Max(1, stride / 4)));
        for (var lag = Math.Max(start, best.Lag - coarse); lag <= Math.Min(end, best.Lag + coarse); lag++)
        {
            var score = Score(lag, Math.Max(1, stride / 4));
            if (Math.Abs(score) > Math.Abs(refined.Score)) refined = (lag, score);
        }
        var rival = candidates.Where(candidate => Math.Abs(candidate.Lag - refined.Lag) >= original.Rate / 100)
            .Select(candidate => Math.Abs(candidate.Score)).DefaultIfEmpty(0).Max();
        return new(refined.Lag, refined.Score, rival, to - from);
    }
}

public sealed record StudyProject(int SchemaVersion, string Title, decimal Bpm, string? OriginalPath, string? SourcePath,
    bool DemoOriginal, bool DemoSource, int Rate, int Channels, int Frames, bool UseFullMix, double AlignmentMs,
    TrackLevels Levels, FrameRange Range, ChartNote[] Notes, double ManualOffsetMs, float PreviewGain,
    string SeparationMethod = "", bool OriginalMute = false, bool OriginalSolo = false, bool SourceMute = false, bool SourceSolo = false,
    StemSpec[]? Stems = null, string? FocusStemId = null, JsonElement[]? Evaluations = null,
    Comparison? LastComparison = null, FrameRange? MeasurementRange = null, PcmVerification? LastPcm16 = null,
    AssistState? ChartAssist = null, StemWorkflowState? Workflow = null, GameLength? GameLength = null);

public sealed record EvaluationLocation(int Sample, int? NoteId)
{
    public static (FrameRange Range, int? NoteId)? Read(JsonElement entry, AudioTrack audio, string? currentPath, int? priorFrames = null)
    {
        if (entry.ValueKind != JsonValueKind.Object || !entry.TryGetProperty("project", out var snapshot)
            || snapshot.ValueKind != JsonValueKind.Object) return null;
        StudyProject? project;
        try { project = snapshot.Deserialize<StudyProject>(); }
        catch (JsonException) { return null; }
        var frames = priorFrames ?? audio.Frames;
        if (project is null || project.Rate != audio.Rate || project.Channels != audio.Channels || project.Frames != frames
            || !entry.TryGetProperty("originalName", out var originalName) || originalName.ValueKind != JsonValueKind.String
            || originalName.GetString() != audio.Name
            || currentPath is not null && project.OriginalPath is not null
                && !Path.GetFileName(currentPath).Equals(Path.GetFileName(project.OriginalPath), StringComparison.OrdinalIgnoreCase)
            || project.Range.Start < 0 || project.Range.End > frames || project.Range.Length <= 0) return null;
        if (!entry.TryGetProperty("location", out var location) || location.ValueKind != JsonValueKind.Object) return (project.Range, null);
        EvaluationLocation? point;
        try { point = location.Deserialize<EvaluationLocation>(); }
        catch (JsonException) { return null; }
        if (point is null || point.Sample < project.Range.Start || point.Sample >= project.Range.End) return null;
        var span = new FrameRange(Math.Max(0, point.Sample - audio.Rate), Math.Min(frames, point.Sample + audio.Rate * 2));
        return (span, point.NoteId);
    }
}

public static class StudyJson
{
    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true };

    public static void Save<T>(string path, T value, bool overwrite = true)
    {
        var pending = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(pending, JsonSerializer.Serialize(value, Options) + "\n");
            File.Move(pending, path, overwrite);
        }
        finally { if (File.Exists(pending)) File.Delete(pending); }
    }

    public static StudyProject ReadProject(string path) =>
        ValidateProject(JsonSerializer.Deserialize<StudyProject>(File.ReadAllText(path), Options));

    internal static StudyProject ValidateProject(StudyProject? project)
    {
        if (project is null || project.SchemaVersion is not (1 or 2) || project.Notes is null || project.Levels is null
            || project.Bpm is < 1 or > 999 || !double.IsFinite(project.AlignmentMs) || Math.Abs(project.AlignmentMs) > 180000
            || !double.IsFinite(project.ManualOffsetMs) || Math.Abs(project.ManualOffsetMs) > 300 || project.PreviewGain is < 0 or > 1
            || project.Levels.Original is < 0 or > 2 || project.Levels.Target is < 0 or > 2 || project.Levels.Removal is < 0 or > 1)
            throw new InvalidDataException("対応する編集プロジェクトJSONを選んでください。");
        project.Range.Validate(project.Frames);
        project.GameLength?.Checked(project.Frames);
        if (project.SchemaVersion == 2) StemLibrary.Validate(project.Stems ?? throw new InvalidDataException("音源一覧がありません。"));
        if (project.ChartAssist is { } assistance) ChartAssist.Validate(assistance, project.Frames, project.Rate);
        if (project.Workflow is { } workflow && (workflow.Details is null || workflow.Events is null || workflow.Conversions is null
            || workflow.Events.Length > 8 || workflow.Conversions.Length > 2000 || workflow.Events.Any(item => item is null || !Enum.IsDefined(item.Step))
            || workflow.Conversions.Any(item => item is null || string.IsNullOrWhiteSpace(item.StemId))))
            throw new InvalidDataException("音源分離の作業履歴が不正です。");
        return project;
    }

    public static StudyProject Migrate(StudyProject project)
    {
        if (project.SchemaVersion == 2) return project;
        var stem = project.DemoSource || !string.IsNullOrWhiteSpace(project.SourcePath)
            ? new StemSpec("legacy-stem", "対象音", "対象音", project.SeparationMethod, project.SourcePath, project.DemoSource, OffsetMs: project.AlignmentMs) : null;
        return project with
        {
            SchemaVersion = 2, Stems = stem is null ? [] : [stem], FocusStemId = stem?.Id,
            Notes = project.Notes.Select(note => note with { SourceId = project.UseFullMix ? StemLibrary.OriginalId : stem?.Id }).ToArray(),
        };
    }

    public static string? ResolvePath(string projectFile, string? mediaPath) => string.IsNullOrWhiteSpace(mediaPath)
        ? null : Path.GetFullPath(mediaPath, Path.GetDirectoryName(Path.GetFullPath(projectFile))!);

    public static StudyProject RelativePaths(string projectFile, StudyProject project)
    {
        var directory = Path.GetDirectoryName(Path.GetFullPath(projectFile))!;
        string? Relative(string? path) => string.IsNullOrWhiteSpace(path) ? null : Path.GetRelativePath(directory, path);
        return project with
        {
            OriginalPath = Relative(project.OriginalPath), SourcePath = Relative(project.SourcePath),
            Stems = project.Stems?.Select(stem => stem with { Path = Relative(stem.Path) }).ToArray(),
        };
    }
}
