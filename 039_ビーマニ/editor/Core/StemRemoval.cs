namespace RhythmAudioLab;

public static class StemRemoval
{
    public sealed record Impact(string Section, StemSpec? Stem, int Candidates, int Notes, string? NextActive, int Pending=0, int Excluded=0, int Shared=0, int Keys=0);

    public static Impact Inspect(StudyProject state, string id, string section)
    {
        var library = state.Stems ?? [];
        var stem = library.FirstOrDefault(item => item.Id == id);
        var candidates = state.ChartAssist?.Candidates.Where(item => item.SourceId == id).ToArray() ?? [];
        var affected = References(state,id,stem,candidates);
        var next = stem is { Active: true } ? library.FirstOrDefault(item => item.Id != id && SameGroup(stem, item)) : null;
        return new(section, stem, candidates.Length, affected.Count, next?.Name,
            candidates.Count(c=>c.Status==CandidateStatus.Pending), candidates.Count(c=>c.Status==CandidateStatus.Excluded),
            state.Notes.Count(n=>affected.Contains(n.Id) && n.SourceId!=id),
            state.Notes.Count(n=>affected.Contains(n.Id) && !state.UseFullMix && stem is {Active:true,IncludeInBackground:true}));
    }

    private static HashSet<int> References(StudyProject state,string id,StemSpec? stem,NoteCandidate[] candidates)
    {
        var library=state.Stems??[];
        var linked = candidates.Where(item => item.ChartNoteId.HasValue).Select(item => item.ChartNoteId!.Value).ToHashSet();
        var defaultId = library.FirstOrDefault(item => item.Active)?.Id;
        var groupIds = stem is { Active: true }
            ? library.Where(item => SameGroup(stem, item)).Select(item => item.Id).ToHashSet() : [];
        return state.Notes.Where(note => linked.Contains(note.Id) || note.SourceId == id || !state.UseFullMix &&
            (note.SourceId is null ? defaultId == id : groupIds.Contains(note.SourceId))).Select(n=>n.Id).ToHashSet();
    }

    public static void ValidateCuts(StudyProject state,string id,long start,AudioTrack wav)
    {
        var stem=state.Stems?.FirstOrDefault(s=>s.Id==id);
        if(stem==null)return;
        var candidates=state.ChartAssist?.Candidates.Where(c=>c.SourceId==id).ToArray()??[];
        var linked=References(state,id,stem,candidates);
        long offset=(long)Math.Round(stem.OffsetMs*state.Rate/1000,MidpointRounding.AwayFromZero);
        long end=offset+(long)Math.Round(wav.Frames*(double)state.Rate/wav.Rate,MidpointRounding.AwayFromZero);
        foreach(var cut in candidates.Select(c=>c.Cut).Concat(state.Notes.Where(n=>linked.Contains(n.Id)).Select(n=>n.Cut)))
        {
            cut.Validate(state.Frames);
            if(start+cut.Start<offset || start+cut.End>end)
                throw new InvalidDataException("補正後のWAVの範囲を越える切り抜きがあります。位置補正と音源の長さを確認してください。");
        }
    }

    public static StudyProject Remove(StudyProject state, string id, bool confirmed=false)
    {
        var impact = Inspect(state, id, "");
        if (!confirmed && impact.Notes != 0)
            throw new InvalidOperationException("参照しているノートを整理してから音源の登録を削除してください。");
        if (impact.Stem is null && impact.Candidates == 0 &&
            state.ChartAssist?.Runs.Any(item => item.SourceId == id) != true) return state;
        var affected=References(state,id,impact.Stem,state.ChartAssist?.Candidates.Where(c=>c.SourceId==id).ToArray()??[]);
        return state with
        {
            Notes=state.Notes.Where(n=>!affected.Contains(n.Id)).ToArray(),
            Stems = Remaining(state.Stems ?? [], id),
            FocusStemId = state.FocusStemId == id ? null : state.FocusStemId,
            ChartAssist = state.ChartAssist is { } assist ? WithoutCandidates(assist, id, affected) : null,
            Workflow = state.Workflow is { } workflow
                ? workflow with { Conversions = workflow.Conversions.Where(item => item.StemId != id).ToArray() } : null,
            LastComparison = null, MeasurementRange = null, LastPcm16 = null
        };
    }

    public static SectionProject Remove(SectionProject project, string id, bool confirmed=false) => project with
    {
        Media = project.Media.Where(item => item.Id != id).ToArray(),
        Sections = project.Sections.Select(item => item with { State = Remove(item.State, id, confirmed) }).ToArray()
    };

    public static StemSpec[] Remaining(StemSpec[] stems, string id)
    {
        var remaining = stems.Where(item => item.Id != id).ToArray();
        var active = remaining.GroupBy(item => item.Group, StringComparer.OrdinalIgnoreCase)
            .Select(group => (group.FirstOrDefault(item => item.Active) ?? group.First()).Id).ToHashSet();
        return remaining.Select(item => item with { Active = active.Contains(item.Id) }).ToArray();
    }

    private static AssistState WithoutCandidates(AssistState state, string id, HashSet<int> affected)
    {
        var removed = state.Candidates.Where(item => item.SourceId == id).Select(item => item.Id).ToHashSet();
        return state with
        {
            Builder = null,
            Musical = state.Musical is { } music ? music with
            {
                Sources = music.Sources.Where(x=>x.Key!=id).ToDictionary(),
                Pins = music.Pins.Where(x=>!x.Key.StartsWith(id+"/",StringComparison.Ordinal)).ToDictionary(),
                Drums = music.Drums?.Where(x=>!x.Key.StartsWith(id+"/",StringComparison.Ordinal)).ToDictionary()
            } : null,
            Runs = state.Runs.Where(item => item.SourceId != id).ToArray(),
            Candidates = state.Candidates.Where(item => item.SourceId != id)
                .Select(c=>c.ChartNoteId is int n && affected.Contains(n) ? c with{ChartNoteId=null, Status=CandidateStatus.Pending} : c).ToArray(),
            History = state.History.Select(item => item with { CandidateIds = item.CandidateIds.Where(value => !removed.Contains(value)).ToArray() })
                .Where(item => item.CandidateIds.Length != 0).ToArray()
        };
    }

    private static bool SameGroup(StemSpec a, StemSpec b) => a.Group.Equals(b.Group, StringComparison.OrdinalIgnoreCase);
}
