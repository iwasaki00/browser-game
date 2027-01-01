namespace RhythmAudioLab;

public sealed record SplitProposal(NoteCandidate Original, NoteCandidate B, bool New, int Boundary,
    string Basis, string Confidence, bool Protected, bool Duplicate, int Minimum)
{
    public bool Available=>!Protected && !Duplicate;
    public int Edge(int adjustment)=>Math.Clamp(Boundary+adjustment,
        Math.Max(Original.Onset+Minimum,B.Onset-Minimum),B.Onset);
    public (NoteCandidate A,NoteCandidate B) Parts(int adjustment=0,int lane=0)
    {
        int edge=Edge(adjustment);
        static NoteCandidate Set(NoteCandidate n,FrameRange range)=>n with{Cut=range,Edited=true,
            FadeIn=Math.Min(n.FadeIn,range.Length/2),FadeOut=Math.Min(n.FadeOut,range.Length/2)};
        var a=Set(Original,new(Original.Cut.Start,Math.Min(edge,Original.Cut.End))) with{Overlap=false};
        var b=Set(B,new(edge,B.Cut.End));
        return (a.Cut==Original.Cut?Original:a,New?b with{Lane=lane}:b.Cut==B.Cut?B:b);
    }
}

public static class AutoSplit
{
    // Only inspect a bounded neighbourhood inside each existing clip, never the entire song again.
    public static SplitProposal[] Find(AssistState state,AlignedTarget source,OnsetPlan plan,CancellationToken token=default)
    {
        var t=source.Track;
        var opt=plan.Run.Options;
        var cat=plan.Review.Category;
        int Ms(double v)=>t.FramesFromMs(v);
        var list=state.Candidates.Where(n=>n.SourceId==plan.Run.SourceId).OrderBy(n=>n.Onset).ToArray();
        int id=state.Candidates.Select(n=>n.Id).Concat(state.History.SelectMany(h=>h.CandidateIds)).DefaultIfEmpty().Max();
        var result=new List<SplitProposal>();
        int least=Ms(12),near=Ms(18),gap=Ms(cat=="ドラム"?32:cat=="ベース"?65:85);
        double floor=Math.Pow(10,opt.NoiseDb/20);
        bool Locked(NoteCandidate n)=>n.Edited || n.ManualCreated || n.SplitFromId!=null || n.Lane==6 ||
            n.Status!=CandidateStatus.Pending || !ChartAssist.Contains(opt.Range,n.Onset);
        for(int i=0;i<list.Length;i++)
        {
            token.ThrowIfCancellationRequested();
            var a=list[i];
            if(!ChartAssist.Contains(opt.Range,a.Onset))continue;
            var next=list.ElementAtOrDefault(i+1);
            int horizon=cat=="ドラム"?Math.Max(a.Cut.End,a.Onset+Ms(Math.Min(90,opt.MinGapMs+2))):a.Cut.End;
            int stop=Math.Min(opt.Range.End,Math.Min(horizon,a.Onset+Ms(500)));
            if(next!=null)stop=Math.Min(stop,next.Onset-near);
            var hit=cat=="ボーカル"?default:Recover(t,a.Onset+gap,stop,source.Coverage.End,floor,cat=="ドラム");
            bool fresh=hit.At>0;
            NoteCandidate b;
            if(fresh)
            {
                b=ChartAssist.MakeCandidate(source,a.SourceId,opt,new(),120,hit.At,hit.Strength,0,next?.Onset??int.MaxValue)
                    with{Id=checked(++id),RunId=a.RunId,Lane=0,ManualCreated=true,SplitFromId=a.Id};
                if(next!=null)b=OnsetReview.ProtectTail(t,b,next,cat);
            }
            else
            {
                if(next==null || next.Onset>=a.Cut.End || next.Onset-a.Onset<2*least)continue;
                b=next;
            }
            if(b.Cut.End-b.Onset<least || b.Onset-a.Onset<2*least)continue;
            bool duplicate=(i>0 && a.Onset-list[i-1].Onset<near) ||
                (!fresh && i+2<list.Length && list[i+2].Onset-b.Onset<near);
            int boundary=Seam(t,b.Onset,cat=="ドラム");
            result.Add(new(a,b,fresh,boundary,fresh?hit.Reason:"既存候補の発音位置",
                fresh?hit.Confidence:"既存・要試聴",Locked(a)||(!fresh&&Locked(b)),duplicate,least));
        }
        return result.ToArray();
    }

    internal static int Seam(AudioTrack t,int onset,bool drums)
    {
        int Ms(double v)=>t.FramesFromMs(v);
        // Seek a quiet pre-attack seam, keeping a little pre-roll for the fade-in.
        int boundary=onset-Ms(2);
        double best=double.PositiveInfinity;
        for(int d=2;d<=(drums?5:8);d++)
        {
            int at=onset-Ms(d);
            double energy=0;
            for(int k=at*t.Channels;k<(at+Ms(1))*t.Channels;k++)energy+=t.Samples[k]*t.Samples[k];
            double cost=(energy+1e-10)*(1+.08*d);
            if(cost<best){best=cost;boundary=at;}
        }
        return boundary;
    }

    // First differences weight high frequencies. Require a sustained rise across two windows.
    static (int At,double Strength,string Reason,string Confidence) Recover(AudioTrack t,int start,int stop,int end,double floor,bool drums)
    {
        int step=t.FramesFromMs(1),w=step*4,ch=t.Channels;
        // Prefix sums over 1 ms blocks, reused for overlapping windows.
        stop=Math.Min(stop,end-3*w+1);
        if(stop<=start)return default;
        int origin=start-3*w;
        int count=(stop-start-1)/step+24;
        Span<double> power=stackalloc double[count+1],diff=stackalloc double[count+1];
        power[0]=diff[0]=0;
        for(int i=0;i<count;i++)
        {
            double sum=0,high=0;
            int pos=origin+i*step;
            for(int k=pos*ch;k<(pos+step)*ch;k++)
            {
                double x=t.Samples[k],d=x-t.Samples[k-ch];
                sum+=x*x;high+=d*d;
            }
            power[i+1]=power[i]+sum;diff[i+1]=diff[i]+high;
        }
        static (double Rms,double High) Measure(Span<double> power,Span<double> diff,int i,int blocks,int size)
        {
            return (Math.Sqrt((power[i+blocks]-power[i])/(blocks*size)), Math.Sqrt((diff[i+blocks]-diff[i])/(blocks*size)));
        }
        double best=0;
        (int,double,string,string) found=default;
        for(int p=start;p<stop && p+3*w<=end;p+=step)
        {
            int index=(p-start)/step;
            var x=Measure(power,diff,index,12,step*ch);
            var y=Measure(power,diff,index+12,4,step*ch);
            if(y.Rms<floor*3)continue;
            var z=Measure(power,diff,index+16,8,step*ch);
            if(z.Rms<floor*2)continue;
            double rise=Math.Min(y.Rms,z.Rms)/Math.Max(floor,x.Rms);
            double high=Math.Min(y.High,z.High)/Math.Max(.0005,x.High);
            bool burst=rise>=(drums?3:5) && high>3;
            bool band=high>5 && rise>.85 && y.High/y.Rms>2.4*x.High/Math.Max(floor,x.Rms);
            if(!burst&&!band)continue;
            double score=Math.Min(100,high)*Math.Min(10,rise);
            if(score<=best)continue;
            int at=p;
            for(;at<p+w;at++)
            {
                bool edge=false;
                for(int k=at*ch;k<(at+1)*ch;k++)
                    if(Math.Abs(t.Samples[k]-t.Samples[k-ch])>Math.Max(x.High*2.5,y.High*.3))edge=true;
                if(edge)break;
            }
            if(at>=stop || at>=p+w)continue;
            best=score;
            found=(at,Math.Min(y.High,z.High)-x.High,burst?"音量と高域の再上昇":"持続中の高域急増",burst&&rise>6?"高":"中");
        }
        return found;
    }

    public static (AssistState State,ChartNote[] Notes,int NextId) Apply(AssistState state,ChartNote[] chart,int nextId,
        IReadOnlyDictionary<string,AlignedTarget> sources,AudioTrack original,
        IEnumerable<(SplitProposal Proposal,int Adjustment,int Lane)> choices)
    {
        var map=state.Candidates.ToDictionary(n=>n.Id);
        var changed=new HashSet<int>();
        var take=new HashSet<int>();
        var seen=new HashSet<int>();
        foreach(var (p,offset,lane) in choices.OrderBy(x=>x.Proposal.Original.Onset))
        {
            if(!p.Available || !seen.Add(p.Original.Id) || lane is <0 or >6 ||
                state.Candidates.Single(n=>n.Id==p.Original.Id)!=p.Original ||
                (!p.New && state.Candidates.Single(n=>n.Id==p.B.Id)!=p.B))
                throw new InvalidOperationException("保護対象または更新済みです。再診断してください。");
            var (a,b)=p.Parts(offset,lane);
            var prior=map[a.Id]; // May also be B of the preceding checked pair.
            map[a.Id]=a with{Cut=new(prior.Cut.Start,a.Cut.End),FadeIn=prior.FadeIn};
            if(p.New)
            {
                if(map.Values.Any(n=>n.SourceId==b.SourceId && Math.Abs(n.Onset-b.Onset)<original.FramesFromMs(18)))
                    throw new InvalidOperationException("近接する候補があるため追加できません。");
                map.Add(b.Id,b);
                if(lane>0)take.Add(b.Id);
            }
            else map[b.Id]=b;
            if(a.Cut!=p.Original.Cut)changed.Add(a.Id);
            if(p.New||b.Cut!=p.B.Cut)changed.Add(b.Id);
        }
        var result=ChartAssist.Record(state with{Candidates=map.Values.OrderBy(n=>n.Onset).ThenBy(n=>n.Id).ToArray()},"自動分割",changed);
        ChartAssist.Validate(result,original.Frames,original.Rate);
        if(take.Count==0)return(result,chart,nextId);
        var applied=ChartAssist.Adopt(result,chart,take,nextId,sources,original);
        if(applied.Notes.Length!=chart.Length+take.Count)throw new InvalidOperationException("採用先が重複しています。");
        return applied;
    }
}
