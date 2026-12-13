namespace RhythmAudioLab;

public static class StemRemoval
{
    public sealed record Impact(string Section, StemSpec? Stem, int Candidates, int Notes, string? NextActive);

    public static Impact Inspect(StudyProject state, string id, string section)
    {
        var library = state.Stems ?? [];
        var stem = library.FirstOrDefault(item => item.Id == id);
        var candidates = state.ChartAssist?.Candidates.Where(item => item.SourceId == id).ToArray() ?? [];
        var linked = candidates.Where(item => item.ChartNoteId.HasValue).Select(item => item.ChartNoteId!.Value).ToHashSet();
        var defaultId = library.FirstOrDefault(item => item.Active)?.Id;
        var groupIds = stem is { Active: true }
            ? library.Where(item => SameGroup(stem, item)).Select(item => item.Id).ToHashSet() : [];
        var notes = state.Notes.Count(note => linked.Contains(note.Id) || note.SourceId == id || !state.UseFullMix &&
            (note.SourceId is null ? defaultId == id : groupIds.Contains(note.SourceId)));
        var next = stem is { Active: true } ? library.FirstOrDefault(item => item.Id != id && SameGroup(stem, item)) : null;
        return new(section, stem, candidates.Length, notes, next?.Name);
    }

    public static StudyProject Remove(StudyProject state, string id)
    {
        var impact = Inspect(state, id, "");
        if (impact.Notes != 0)
            throw new InvalidOperationException("参照しているノートを整理してから音源の登録を削除してください。");
        if (impact.Stem is null && impact.Candidates == 0 &&
            state.ChartAssist?.Runs.Any(item => item.SourceId == id) != true) return state;
        return state with
        {
            Stems = Remaining(state.Stems ?? [], id),
            FocusStemId = state.FocusStemId == id ? null : state.FocusStemId,
            ChartAssist = state.ChartAssist is { } assist ? WithoutCandidates(assist, id) : null,
            Workflow = state.Workflow is { } workflow
                ? workflow with { Conversions = workflow.Conversions.Where(item => item.StemId != id).ToArray() } : null,
            LastComparison = null, MeasurementRange = null, LastPcm16 = null
        };
    }

    public static SectionProject Remove(SectionProject project, string id) => project with
    {
        Media = project.Media.Where(item => item.Id != id).ToArray(),
        Sections = project.Sections.Select(item => item with { State = Remove(item.State, id) }).ToArray()
    };

    public static StemSpec[] Remaining(StemSpec[] stems, string id)
    {
        var remaining = stems.Where(item => item.Id != id).ToArray();
        var active = remaining.GroupBy(item => item.Group, StringComparer.OrdinalIgnoreCase)
            .Select(group => (group.FirstOrDefault(item => item.Active) ?? group.First()).Id).ToHashSet();
        return remaining.Select(item => item with { Active = active.Contains(item.Id) }).ToArray();
    }

    private static AssistState WithoutCandidates(AssistState state, string id)
    {
        var removed = state.Candidates.Where(item => item.SourceId == id).Select(item => item.Id).ToHashSet();
        return state with
        {
            Runs = state.Runs.Where(item => item.SourceId != id).ToArray(),
            Candidates = state.Candidates.Where(item => item.SourceId != id).ToArray(),
            History = state.History.Select(item => item with { CandidateIds = item.CandidateIds.Where(value => !removed.Contains(value)).ToArray() })
                .Where(item => item.CandidateIds.Length != 0).ToArray()
        };
    }

    private static bool SameGroup(StemSpec a, StemSpec b) => a.Group.Equals(b.Group, StringComparison.OrdinalIgnoreCase);
}
