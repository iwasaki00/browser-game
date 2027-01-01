namespace RhythmAudioLab;

// Keep the original detector intact. Record distinct rises rejected at each gate.
public sealed class OnsetEvidence
{
    public List<(int At,double Strength)> Weak {get;}=[];
    public List<int> Suppressed {get;}=[];
}

public sealed record OnsetReview(NoteCandidate[] Original, NoteCandidate[] Improved, OnsetEvidence Evidence, string Category)
{
    public static string CategoryFor(StemSpec spec)=>string.IsNullOrWhiteSpace(spec.Category)?StemWorkflow.Guess(spec.Name):spec.Category;

    public static OnsetReview Analyze(AlignedTarget src,string id,AssistOptions opt,BeatGrid grid,decimal bpm,string category,CancellationToken token=default)
    {
        var evidence=new OnsetEvidence();
        var old=ChartAssist.Detect(src,id,opt,grid,bpm,token,evidence);
        var t=src.Track;
        var items=old.ToList();
        int gap=Math.Max(t.FramesFromMs(opt.MinGapMs),t.FramesFromMs(36));
        // Only consider weak attacks after silence. Never displace an original peak.
        int cursor=0,last=-gap;
        foreach(var (at,strength) in evidence.Weak)
        {
            if(items.Count>=ChartAssist.MaxCandidates)break;
            token.ThrowIfCancellationRequested();
            if(category=="ボーカル" || at-last<gap)continue;
            while(cursor<old.Length && old[cursor].Onset<at)cursor++;
            if(cursor>0 && at-old[cursor-1].Onset<gap || cursor<old.Length && old[cursor].Onset-at<gap)continue;
            items.Add(ChartAssist.MakeCandidate(src,id,opt,grid,bpm,at,strength,items.Count,int.MaxValue));
            last=at;
        }
        var sorted=items.OrderBy(n=>n.Onset).ToArray();
        for(int i=0;i+1<sorted.Length;i++)
        {
            token.ThrowIfCancellationRequested();
            sorted[i]=ProtectTail(t,sorted[i],sorted[i+1],category);
        }
        return new(old,sorted,evidence,category);
    }

    public static NoteCandidate ProtectTail(AudioTrack t,NoteCandidate n,NoteCandidate next,string category)
    {
        int edge=next.Onset;
        if(n.Cut.End<=edge)return n with{Overlap=false};
        int ms=t.FramesFromMs(1);
        if(edge-n.Onset<ms*24)return n with{Overlap=true};
        double Power(int start,int end)
        {
            double energy=0;
            for(int i=start*t.Channels;i<end*t.Channels;i++)energy+=t.Samples[i]*t.Samples[i];
            return energy/((end-start)*t.Channels);
        }
        // A sustained envelope with no clear new attack is safer to review by ear.
        double tail=Power(edge-12*ms,edge);
        double attack=Power(edge,Math.Min(t.Frames,edge+16*ms));
        bool sustained=category is "ベース" or "ボーカル";
        if(tail>1e-7 && attack<tail*(sustained?1.6:category=="ドラム"?0.75:1.15))
            return n with{Overlap=true};
        int end=edge;
        double best=double.PositiveInfinity;
        int lookback=category=="ドラム"?8:sustained?3:5;
        for(int d=0;d<=lookback;d++)
        {
            int pos=edge-d*ms;
            double cost=Power(pos-ms,pos)*(1+d*.1);
            if(cost<best){end=pos;best=cost;}
        }
        int length=end-n.Cut.Start;
        return n with{Cut=new(n.Cut.Start,end),FadeIn=Math.Min(n.FadeIn,length/2),
            FadeOut=Math.Min(n.FadeOut,length/2),Overlap=false,QuietTail=false};
    }
}
