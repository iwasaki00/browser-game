using NAudio.Dsp;

namespace RhythmAudioLab;

public sealed record LabSignal(double Rms,double Peak,double Low,double Mid,double High,double[] Spectrum);
public sealed record LabPair(NoteCandidate A, AudioTrack First, NoteCandidate? B, AudioTrack? Second);
public sealed record LabStats(int Frames,double Peak,double Rms,double AttackRms,double AttackPeak,double TailRms,
    double Edge,double MaxStep,float Gain);

// All times are aligned source frames. No edits are made by the experiment.
public sealed class BassLab
{
    readonly TailBank bank;
    public readonly NoteCandidate Note;
    public readonly NoteCandidate? Next;
    public readonly SplitProposal? Proposal;
    public readonly AudioTrack Source,Raw;
    public readonly NoteAudition Current;
    public readonly int? Rejected;
    public readonly bool FreshMatches;
    public int? Detected=>Proposal?.B.Onset??Next?.Onset;
    public int Ms(double ms)=>Source.FramesFromMs(ms);
    public double Sec(int f)=>f/(double)Source.Rate;
    public BassLab(TailBank bank,NoteCandidate note,NoteCandidate? next,SplitProposal? proposal,NoteAudition current,int? rejected)
    {
        this.bank=bank;Note=note;Next=next;Proposal=proposal;Current=current;Rejected=rejected;
        Source=bank.Source;
        if(current.Source!=Source || current.Cut!=note.Cut || current.FadeIn!=note.FadeIn || current.FadeOut!=note.FadeOut)
            throw new InvalidOperationException("譜面と試聴範囲が一致しません。音源設定と採用状態を確認してください。");
        Raw=PreviewAudio.Cut(Source,note.Cut,"補正済み分離WAV");
        FreshMatches=bank.Key(note,[]).Samples.SequenceEqual(current.Clip.Samples);
    }
    public string Causes
    {
        get
        {
            var reasons=new List<string>();
            if(Next is {} n && Note.Cut.End>n.Onset)reasons.Add("A 次候補を含む");
            if(Proposal is {Protected:true} && Note.Status==CandidateStatus.Adopted)reasons.Add("D 採用保護・未反映");
            if(!FreshMatches)reasons.Add("再生成PCMと不一致（原因要確認）");
            return reasons.Count==0?"H 原因未確定":string.Join(" ／ ",reasons);
        }
    }
    public SignalLevel Level(AudioTrack t,int from,int length)
    {
        int start=Math.Clamp(from,0,t.Frames),end=Math.Clamp(from+length,start,t.Frames);
        return SignalLevel.Measure(t.Samples.AsSpan(start*t.Channels,(end-start)*t.Channels));
    }
    public int LowPoint(int attack)
    {
        int lo=Math.Max(Math.Max(Note.Cut.Start,Note.Onset)+Ms(12),attack-Ms(25));
        int hi=Math.Min(Note.Cut.End,attack-Ms(2));
        if(hi<lo)return -1;
        double best=double.PositiveInfinity;
        int edge=hi;
        for(int at=hi;at>=lo;at-=Math.Max(1,Ms(.25)))
        {
            double cost=Level(Source,at-Ms(2),Ms(4)).Rms*(1+.012*Source.MsFromFrames(hi-at));
            if(cost<best){best=cost;edge=at;}
        }
        return edge;
    }
    public LabPair CurrentPair()=>new(Note,Current.Clip,Next,Next==null?null:bank.Key(Next));
    public LabPair? Render(int edge,int attack)
    {
        if(edge<Math.Max(Note.Cut.Start,Note.Onset)+Ms(12) || edge>Math.Min(Note.Cut.End,attack))return null;
        var length=edge-Note.Cut.Start;
        var a=Note with{Cut=new(Note.Cut.Start,edge),FadeIn=Math.Min(length/2,Note.FadeIn),
            FadeOut=Math.Min(length/2,Note.FadeOut),Overlap=Next!=null&&edge>Next.Onset,QuietTail=false};
        // Only A is changed. An adopted B keeps its range, but its share must be recomputed.
        var b=Proposal?.B??Next;
        if(b==null || Math.Abs(b.Onset-attack)>Ms(18))
        {
            int end=Math.Min(bank.Coverage.End,attack+Ms(200));
            b=end-attack<Ms(12)?null:Note with{Id=0,ChartNoteId=null,Onset=attack,Judge=attack,Status=CandidateStatus.Pending,
                Cut=new(edge,end),FadeIn=Ms(1),FadeOut=Ms(8)};
        }
        return new(a,bank.Key(a,[a]),b,b==null?null:bank.Key(b,[a]));
    }
    public LabStats Measure(AudioTrack pcm,int start,int attack,bool boost)
    {
        var level=SignalLevel.Measure(pcm.Samples);
        var onset=Level(pcm,attack-start,Ms(20));
        var tail=Level(pcm,attack-start-Ms(25),Ms(25));
        int ch=pcm.Channels;
        double step=0,edge=0;
        for(int j=0;j<ch;j++)edge=Math.Max(edge,Math.Max(Math.Abs(pcm.Samples[j]),Math.Abs(pcm.Samples[pcm.Samples.Length-ch+j])));
        for(int i=ch;i<pcm.Samples.Length;i++)step=Math.Max(step,Math.Abs(pcm.Samples[i]-pcm.Samples[i-ch]));
        return new(pcm.Frames,level.Peak,level.Rms,onset.Rms,onset.Peak,tail.Rms,edge,step,NoteAudition.PreviewGain(level,boost));
    }
    public LabSignal Bands(int start)
    {
        const int size=2048;
        var spectrum=new double[size/2];
        var level=Level(Source,start,size);
        for(int c=0;c<Source.Channels;c++)
        {
            var data=new Complex[size];
            for(int j=0;j<size;j++)
                if((uint)(start+j)<Source.Frames)data[j].X=(float)(Source.Samples[(start+j)*Source.Channels+c]*(.5-.5*Math.Cos(Math.Tau*j/size)));
            FastFourierTransform.FFT(true,11,data);
            for(int j=1;j<spectrum.Length;j++)spectrum[j]+=(data[j].X*data[j].X+data[j].Y*data[j].Y)/Source.Channels;
        }
        double low=0,mid=0,high=0;
        for(int j=1;j<spectrum.Length;j++)
        {
            double hz=j*Source.Rate/(double)size;
            if(hz<250)low+=spectrum[j];else if(hz<2000)mid+=spectrum[j];else high+=spectrum[j];
        }
        return new(level.Rms,level.Peak,low,mid,high,spectrum);
    }
    public static double Flux(LabSignal left,LabSignal right)=>right.Spectrum.Zip(left.Spectrum,(r,l)=>Math.Pow(Math.Max(0,Math.Sqrt(r)-Math.Sqrt(l)),2)).Sum();
    public object Report(int at,int? mark,int? custom,bool boost,string? listening)
    {
        var left=Bands(at-2048);var right=Bands(at);
        object Summary(LabSignal s)=>new{s.Rms,s.Peak,s.Low,s.Mid,s.High};
        object? Stats(LabPair? pair)=>pair==null?null:new{pair.A.Cut,first=Measure(pair.First,pair.A.Cut.Start,at,boost),
            secondCut=pair.B?.Cut,second=pair.Second==null?null:Measure(pair.Second,pair.B!.Cut.Start,at,boost)};
        return new{Note.Id,Note.ChartNoteId,Note.SourceId,bank.Name,Source.Rate,Source.Channels,Note.Onset,Note.Judge,Note.Lane,
            status=Note.Status.ToString(),Note.Edited,Note.ManualCreated,Note.Cut,Note.FadeIn,Note.FadeOut,Note.Strength,
            Next,Detected,Rejected,Proposal?.Protected,Proposal?.Boundary,Causes,FreshMatches,reference=at,userOnset=mark,
            userHeardTwo=listening!=null,listening,before=Summary(left),after=Summary(right),flux=Flux(left,right),
            decay=Level(Source,at+Ms(20),Ms(20)),raw=Measure(Raw,Note.Cut.Start,at,boost),
            current=Stats(CurrentPair()),v16=Proposal is {} p?Stats(Render(p.Boundary,p.B.Onset)):null,
            ms5=Stats(Render(at-Ms(5),at)),ms10=Stats(Render(at-Ms(10),at)),ms20=Stats(Render(at-Ms(20),at)),
            low=Stats(Render(LowPoint(at),at)),manual=custom is int edge?Stats(Render(edge,at)):null};
    }
}
