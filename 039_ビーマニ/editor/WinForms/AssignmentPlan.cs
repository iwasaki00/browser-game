namespace RhythmAudioLab.Editor;

using Entry = AssignmentDraft.Entry;

// Keep the input index: two takes can contain otherwise identical records.
internal sealed class AssignmentPlan
{
    internal enum Kind { Safe, Edited, Near, Conflict, Missing, Invalid }
    internal sealed record Item(int Index, Entry Input, Kind Category, string? Skip);
    public Item[] Items { get; }
    public Entry[] Ready => Items.Where(i=>i.Skip==null).Select(i=>i.Input).ToArray();
    int Count(Kind kind)=>Items.Count(i=>i.Category==kind);
    public int FirstBlocked => Array.FindIndex(Items,i=>i.Skip!=null);
    public string Overview => $"入力 {Items.Length}件　安全 {Count(Kind.Safe)}　既存編集 {Count(Kind.Edited)}　要確認 {Count(Kind.Near)}　競合 {Count(Kind.Conflict)}　候補なし {Count(Kind.Missing)}　その他不可 {Count(Kind.Invalid)}";
    public string Reasons => string.Join(" ／ ",Items.Where(i=>i.Skip!=null).GroupBy(i=>i.Skip).Select(g=>$"{g.Key} {g.Count()}件"));
    public string Summary()
    {
        var rows=Ready;
        int existing=rows.Count(r=>r.Target!.Status==CandidateStatus.Adopted);
        int keys=rows.Count(r=>r.Target!.Lane!=r.Lane);
        return $"{Overview}\n\n採用可能 {rows.Length}件　既存譜面の変更 {existing}件　新規採用 {rows.Length-existing}件　KEY変更 {keys}件\n"+
            $"今回反映しない入力 {Items.Length-rows.Length}件　{Reasons}\n\n"+
            "安全・既存編集はチェックの有無にかかわらず反映します。近接・競合は個別に選んだ入力だけを反映します。"+
            "同じ候補の別入力は取り下げ、未解決分は比較画面に残します。";
    }

    public AssignmentPlan(AssignmentDraft draft, IReadOnlySet<int> checks, ChartNote[] chart, Func<Entry,string?> invalid)
    {
        var states=draft.Assess(chart);
        var items=new List<Item>();
        for(int i=0;i<draft.Entries.Count;i++)
        {
            var e=draft.Entries[i];
            if(e.Target is not {} target){items.Add(new(i,e,Kind.Missing,"候補なし"));continue;}
            var problem=invalid(e);
            if(problem!=null){items.Add(new(i,e,Kind.Invalid,problem));continue;}
            string state=states[e];
            if(state.StartsWith("競合"))
                items.Add(new(i,e,Kind.Conflict,checks.Contains(i)?null:state));
            else if(e.Ambiguous)
                items.Add(new(i,e,Kind.Near,checks.Contains(i)?null:"近接候補が未確認"));
            else items.Add(new(i,e,target.Edited || target.Status!=CandidateStatus.Pending ? Kind.Edited:Kind.Safe,null));
        }
        Items=items.ToArray();
        // Never resolve collisions by input order. Recheck destinations after each
        // rejection because an omitted move leaves its old lane occupied.
        var pending=Items.Where(i=>i.Skip==null).ToArray();
        var counts=pending.CountBy(i=>i.Input.Target!.Id).ToDictionary();
        var destinations=pending.CountBy(i=>(i.Input.Target!.Judge,i.Input.Lane)).ToDictionary();
        var occupied=chart.ToLookup(n=>(n.Start,n.Lane));
        while(true)
        {
            var moving=pending.Select(i=>i.Input.Target!.ChartNoteId).OfType<int>().ToHashSet();
            bool changed=false;
            foreach(var item in pending)
            {
                var t=item.Input.Target!;
                var key=(t.Judge,item.Input.Lane);
                string? reason=counts[t.Id]>1 ? "同じ候補に複数指定" :
                    destinations[key]>1 || occupied[key].Any(n=>n.Id!=t.ChartNoteId && !moving.Contains(n.Id))
                        ? "同時刻のKEYが使用中" : null;
                if(reason==null)continue;
                Items[item.Index]=item with {Skip=reason};
                changed=true;
            }
            if(!changed)break;
            pending=Items.Where(i=>i.Skip==null).ToArray();
        }
    }
}

internal sealed partial class EditorForm
{
    private AssignmentPlan PlanAssignments(AssignmentDraft draft,IReadOnlySet<int> checks)
    {
        var sources=AssistSources();
        var candidates=assist.Candidates.ToDictionary(c=>c.Id);
        var existing=notes.ToDictionary(n=>n.Id);
        return new(draft,checks,notes,e=>{
            var t=e.Target!;
            if(settingsDirty || applied.UseFullMix)return "音源設定の反映が必要";
            if(candidates.GetValueOrDefault(t.Id)!=t || e.Lane is <1 or >6)return "候補またはKEYが無効";
            if(t.Status==CandidateStatus.Adopted)
            {
                if(t.ChartNoteId is not int id || !existing.TryGetValue(id,out var note) || note.Start!=t.Judge)
                    return "採用ノートとの対応不一致";
                if(note.Lane==e.Lane)return "既に同じKEY";
            }
            else if(!sources.TryGetValue(t.SourceId,out var src) || t.SourceOffset!=src.OffsetFrames || t.Cut.Intersect(src.Coverage)!=t.Cut)
                return "音源または切り抜き範囲が無効";
            return null;
        });
    }
}
