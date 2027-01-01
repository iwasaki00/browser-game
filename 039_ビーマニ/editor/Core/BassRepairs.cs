namespace RhythmAudioLab;

public sealed record BassRepair(NoteCandidate Item,NoteCandidate? Next,int? Boundary,string Review,int Rate)
{
    public bool Manual=>Item.Edited || Item.ManualCreated || Item.SplitFromId!=null || Item.Lane==6;
    public bool Adopted=>Item.Status==CandidateStatus.Adopted;
    public bool Allowed=>Boundary.HasValue && Item.Status!=CandidateStatus.Excluded;
    public double OverMs=>Next==null?0:Math.Max(0,Item.Cut.End-Next.Onset)*1000d/Rate;
    public double ShorterMs=>(Item.Cut.End-(Boundary??Item.Cut.End))*1000d/Rate;
    public bool Large=>Allowed && OverMs>=100;
    public string State=>Adopted?"採用":Item.Status==CandidateStatus.Pending?"保留":"除外";
    public string Key=>Item.Lane switch{0=>"未割当",6=>"SCRATCH",_=>"KEY"+Item.Lane};
    public string Guard=>Manual?(Adopted?"編集済・採用":"編集済・保護"):Adopted?"採用保護":Item.Status==CandidateStatus.Excluded?"除外保護":"—";
    public NoteCandidate Recut()
    {
        if(!Allowed || Boundary is not int end || Next==null || end>Next.Onset || end>=Item.Cut.End ||
            end<=Math.Max(Item.Cut.Start,Item.Onset))throw new InvalidOperationException($"#{Item.Id} は短縮対象外です。");
        int half=(end-Item.Cut.Start)/2;
        return Item with{Cut=new(Item.Cut.Start,end),FadeIn=Math.Min(Item.FadeIn,half),FadeOut=Math.Min(Item.FadeOut,half),
            Overlap=false,QuietTail=false,Edited=true};
    }

    public static BassRepair[] List(AssistState state,LoadedStem stem,CancellationToken token=default)
    {
        var source=stem.Aligned??throw new InvalidOperationException("音源を確認してください。");
        var t=source.Track;
        var items=state.Candidates.Where(n=>n.SourceId==stem.Spec.Id).OrderBy(n=>n.Onset).ThenBy(n=>n.Id).ToArray();
        var rows=new List<BassRepair>();
        for(int i=0;i<items.Length;i++)
        {
            token.ThrowIfCancellationRequested();
            var a=items[i];var b=items.ElementAtOrDefault(i+1);
            int? edge=null;
            string review="超過なし";
            if(a.SourceOffset!=source.OffsetFrames || a.Cut.Intersect(source.Coverage)!=a.Cut)
                throw new InvalidOperationException($"#{a.Id} の位置補正と切り出しを確認してください。");
            if(b!=null && a.Cut.End>b.Onset)
            {
                if(b.Onset-a.Onset<t.FramesFromMs(24) || i>0 && a.Onset-items[i-1].Onset<t.FramesFromMs(18) ||
                    i+2<items.Length && items[i+2].Onset-b.Onset<t.FramesFromMs(18))review="密集・対象外";
                else
                {
                    int end=AutoSplit.Seam(t,b.Onset,false);
                    if(end-Math.Max(a.Onset,a.Cut.Start)<t.FramesFromMs(40) || a.FadeOut==0)
                        review="短音・フェード要確認";
                    else
                    {
                        edge=end;
                        var retained=OnsetReview.ProtectTail(t,a,b,"ベース").Overlap;
                        review=retained?"要確認・持続音":end-a.Onset<t.FramesFromMs(80)?"要確認・短音":"次音越え";
                    }
                }
            }
            rows.Add(new(a,b,edge,review,t.Rate));
        }
        return rows.OrderByDescending(r=>r.Allowed).ThenByDescending(r=>r.Review=="次音越え")
            .ThenByDescending(r=>r.OverMs).ThenBy(r=>r.Item.Onset).ToArray();
    }

    public static (AssistState State,ChartNote[] Notes) Stage(AssistState state,ChartNote[] chart,
        LoadedStem stem,BassRepair[] selected)
    {
        var source=stem.Aligned!;
        var lookup=state.Candidates.ToDictionary(n=>n.Id);
        if(selected.Length==0 || selected.DistinctBy(r=>r.Item.Id).Count()!=selected.Length)
            throw new InvalidOperationException("対象が未選択または重複しています。");
        var updated=chart;
        var working=state;
        foreach(var r in selected)
        {
            if(r.Item.SourceId!=stem.Spec.Id || lookup.GetValueOrDefault(r.Item.Id)!=r.Item ||
                r.Next==null || lookup.GetValueOrDefault(r.Next.Id)!=r.Next)
                throw new InvalidOperationException("候補または音源が変わりました。一覧を開き直してください。");
            if(r.Item.ChartNoteId is int id && !chart.Any(n=>n.Id==id && n.Cut==r.Item.Cut && n.SourceId==stem.Spec.Id &&
                n.Lane==r.Item.Lane && n.Start==r.Item.Judge))
                throw new InvalidOperationException($"#{r.Item.Id} の譜面との対応を確認してください。");
            (working,updated)=TailAnalysis.Apply(working,updated,r.Recut(),source);
        }
        var result=ChartAssist.Record(working with{History=state.History},"Bass切り出し一括修正",selected.Select(r=>r.Item.Id));
        ChartAssist.Validate(result,source.Track.Frames,source.Track.Rate);
        return (result,updated);
    }
}
