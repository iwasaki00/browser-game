namespace RhythmAudioLab;

public sealed record OnsetRow(NoteCandidate Before,NoteCandidate After,int? Next,bool Added,bool Weak,bool Locked,int? Rejected)
{
    public bool Cross=>Next is int at && Before.Cut.End>at;
    public bool Trim=>After.Cut.End<Before.Cut.End;
    public bool Attention=>Cross || Weak || Rejected!=null;
    public string Reason=>string.Join(" / ",new[]{Cross?"A 次音越え":null,Weak?"B? 弱い立ち上がり":null,
        Rejected!=null?"C 間隔内のピーク":null,!Attention?"未確定":null}.OfType<string>());
}

// No re-merge of existing candidates: keep unmatched edits, source IDs, lanes and judgement times.
public sealed record OnsetPlan(OnsetReview Review,OnsetRow[] Rows,AnalysisRun Run)
{
    public static OnsetPlan Create(AssistState state,AlignedTarget src,StemSpec stem,AssistOptions options,BeatGrid grid,
        decimal bpm,CancellationToken token=default)
    {
        var t=src.Track;
        var review=OnsetReview.Analyze(src,stem.Id,options,grid,bpm,OnsetReview.CategoryFor(stem),token);
        var prior=state.Candidates.Where(n=>n.SourceId==stem.Id).OrderBy(n=>n.Onset).ToArray();
        if(prior.Any(n=>n.SourceOffset!=src.OffsetFrames || n.Cut.Intersect(src.Coverage)!=n.Cut))
            throw new InvalidOperationException("音源の位置補正または切り出し範囲を確認してください。");
        int id=state.Candidates.Select(n=>n.Id).Concat(state.History.SelectMany(h=>h.CandidateIds)).DefaultIfEmpty().Max();
        var run=new AnalysisRun(state.Runs.Select(r=>r.Id).DefaultIfEmpty().Max()+1,stem.Id,src.OffsetFrames,options,
            DateTimeOffset.Now,review.Improved.Length,"envelope-tail-v2",bpm,grid);
        var known=review.Original.ToDictionary(n=>n.Onset);
        var fresh=new HashSet<int>();
        var pool=prior.ToList();
        int j=0;
        foreach(var hit in review.Improved)
        {
            // On re-analysis only offer newly recovered weak events, not old, deliberately removed notes.
            if(prior.Length>0 && known.ContainsKey(hit.Onset))continue;
            int guard=t.FramesFromMs(Math.Max(12,options.MinGapMs));
            while(j<prior.Length && prior[j].Onset<hit.Onset-guard)j++;
            if(j<prior.Length && prior[j].Onset<=hit.Onset+guard)continue;
            fresh.Add(++id);
            pool.Add(known.GetValueOrDefault(hit.Onset,hit) with{Id=id,RunId=run.Id});
        }
        var sorted=pool.OrderBy(n=>n.Onset).ToArray();
        var rejected=review.Evidence.Suppressed.Distinct().Order().ToArray();
        var rows=new List<OnsetRow>();
        int k=0,following=0;
        foreach(var n in sorted)
        {
            token.ThrowIfCancellationRequested();
            while(following<sorted.Length && sorted[following].Onset<=n.Onset)following++;
            var next=sorted.ElementAtOrDefault(following);
            while(k<rejected.Length && rejected[k]<=n.Onset)k++;
            int? gap=k<rejected.Length && rejected[k]<Math.Min(next?.Onset??int.MaxValue,n.Cut.End)?rejected[k]:null;
            var after=next==null?n:OnsetReview.ProtectTail(t,n,next,review.Category);
            bool locked=n.Edited || n.ManualCreated || n.Status!=CandidateStatus.Pending || n.Lane==6 || !ChartAssist.Contains(options.Range,n.Onset);
            rows.Add(new(n,after,next?.Onset,fresh.Contains(n.Id),fresh.Contains(n.Id)&&!known.ContainsKey(n.Onset),locked,gap));
        }
        return new(review,rows.ToArray(),run);
    }

    public AssistState Apply(AssistState state,AudioTrack t)
    {
        var replacements=Rows.Where(r=>!r.Added && r.Trim && !r.Locked).ToDictionary(r=>r.Before.Id);
        var extra=Rows.Where(r=>r.Added).Select(r=>r.After).ToArray();
        if(replacements.Count+extra.Length==0)return state;
        if(state.Candidates.Length+extra.Length>ChartAssist.MaxCandidates || Run.Id>2000)
            throw new InvalidOperationException("候補数または解析履歴の上限を超えます。範囲を確認してください。");
        var items=state.Candidates.Select(n=>replacements.TryGetValue(n.Id,out var r)
            ? n==r.Before?r.After:throw new InvalidOperationException("候補が更新されました。再度診断してください。"):n);
        var result=ChartAssist.Record(state with{Runs=[..state.Runs,Run],Candidates=items.Concat(extra).OrderBy(n=>n.Onset).ThenBy(n=>n.Id).ToArray()},
            "発音診断を反映",replacements.Keys.Concat(extra.Select(n=>n.Id)));
        ChartAssist.Validate(result,t.Frames,t.Rate);
        return result;
    }
}
