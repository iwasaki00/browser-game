using RhythmAudioLab;

internal static class TailTests
{
    public static (string,Action)[] Cases =>
    [
        ("short percussion alone does not trigger a warning", Short),
        ("tail energy follows contiguous windows and stops before another onset", Detect),
        ("silence and a quiet key are distinguished", Quiet),
        ("manual extensions and onset overlap are explicit", Variants),
        ("shared preview gain is bounded and does not edit samples", Gain),
        ("overlap preview matches rebuilt audio with removal and gain", Rebuild),
        ("proposed start preserves attack time and timing edits", Shift),
        ("stale alignment and invalid edits leave input unchanged", Stale),
        ("mini waveform covers original, extension and nearby attack", Range)
    ];
    static void Check(bool value) { if(!value) throw new InvalidOperationException("tail regression"); }
    static NoteCandidate Item => new(1,"s",0,1,108,new(100,165),1,3,108,2,14,false,false);
    static AudioTrack Signal(int end=400, float value=.2f) => new("source",1000,1,
        Enumerable.Range(0,500).Select(i=>i>=100 && i<end ? value : 0).ToArray());
    static TailCheck Inspect(AudioTrack track,int? next=null) =>
        TailAnalysis.Inspect(track,track.Extent,Item,next,ChartAssist.Preview(track,Item),false);
    static void Short()
    {
        var c=Inspect(Signal(160));
        Check(!c.Review && c.SuggestedEnd==165);
    }
    static void Detect()
    {
        var t=Signal();
        var c=Inspect(t,205);
        Check(c.SuggestedEnd==200 && c.Review && Math.Abs(c.ExtraEnergy-35d/65)<1e-6);
        Array.Clear(t.Samples,185,10);
        Check(Inspect(t).SuggestedEnd==185);
        Check(Inspect(t,160).SuggestedEnd==165);
    }
    static void Quiet()
    {
        Check(Inspect(Signal(100)).Reasons.Contains("無音"));
        Check(Inspect(Signal(200,.00001f)).Reasons.Contains("極小音量"));
    }
    static void Variants()
    {
        var t=Signal();
        var c=Inspect(t,216);
        foreach (int ms in new[]{0,25,50,100})
        {
            var v=c.Propose(t,ms);
            Check(v.Cut.Length==65+ms && v.Overlap==(ms==100) && v.Onset==108);
        }
        Check(c.Propose(t,null).Cut.End<=211 && Item.Cut.End==165);
    }
    static void Gain()
    {
        var audio=Signal(200,.01f);
        var loud=Signal(300,1.3f);
        Check(TailAnalysis.CommonGain(audio,[audio],true)==4 && TailAnalysis.CommonGain(audio,[audio],false)==1);
        float g=TailAnalysis.CommonGain(audio,[audio,loud],true);
        Check(g*1.3f<=.950001 && loud.Samples[110]==1.3f);
    }
    static void Rebuild()
    {
        var t=Signal();
        var stem=new LoadedStem(new("s","s","Other","test",null,Gain:.8f),t,new(t,t.Extent,0));
        var levels=new TrackLevels(.85f,.75f,.7f);
        ChartNote[] notes=[new(8,3,108,65,2,14,.7f,-8,100,.63f,"s"),new(9,4,190,70,2,7,.9f,SourceId:"s")];
        var current=Reconstructor.BuildStems(t,[stem],false,notes,levels);
        var state=AssistState.Empty with { Candidates=[Item with { Status=CandidateStatus.Adopted, ChartNoteId=8 }] };
        var bank=new TailBank(t,stem,current,levels,state.Candidates);
        var next=new TailComparison(bank,bank.Checks.Single(),100);
        Check(bank.Overlaps(next.Proposal));
        var changed=TailAnalysis.Apply(state,notes,next.Proposal,stem.Aligned!);
        var mix=Reconstructor.BuildStems(t,[stem],false,changed.Notes,levels);
        Check(mix.Compare(t.Extent).MaxAbsoluteError<1e-6 && mix.Background.Samples[175]!=current.Background.Samples[175]);
        Check(next.Tracks[2].Samples.SequenceEqual(mix.Clips[0].Audio.Samples));
        Check(notes[0].Length==65 && changed.Notes[0]==(notes[0] with { Length=165 }));
    }
    static void Shift()
    {
        var t=Signal();
        var p=Inspect(t).Propose(t,25,-4,5);
        var original=new ChartNote(8,3,108,65,2,14,.7f,3,100,.5f,"s");
        var n=TailAnalysis.Recut(original,p,t.Rate);
        Check(n.PlaybackStart-n.Cut.Start==original.PlaybackStart-original.Cut.Start && n.Start==108 && n.FadeOut==19);
    }
    static void Stale()
    {
        var t=Signal();
        var state=AssistState.Empty with { Candidates=[Item] };
        try { TailAnalysis.Apply(state,[],Item,new(t,t.Extent,50)); }
        catch(InvalidOperationException) { Check(state.Candidates[0]==Item); return; }
        throw new InvalidOperationException("stale source accepted");
    }
    static void Range()
    {
        var t=Signal();
        var bank=new TailBank(t,new(new("s","s","Other","test",null),t,new(t,t.Extent,0)),
            Reconstructor.Build(t,null,[],new()),new(),[Item,Item with { Id=2,Onset=300,Cut=new(290,350) }]);
        var view=new TailComparison(bank,bank.Checks.First(),100);
        Check(view.View.Start<100 && view.View.End>300 && view.Tracks[1].Frames==65 && view.Tracks[2].Frames==165);
        Check(view.Padded(2,true,3).Frames>3*165);
    }
}
