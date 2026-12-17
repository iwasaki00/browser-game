using RhythmAudioLab;

internal static class PatternTests
{
    public static (string,Action)[] Cases =>
    [
        ("repeated syncopation follows the same keys and preserves time", Repeat),
        ("off-grid notes and unrelated patterns are not forced", OffGrid),
        ("compound, triple and quadruple meter group pulses correctly", Meters),
        ("robust tap and compound pulse conversion", Tap),
        ("energy periodicity detects click tempo and rejects silence", Period),
        ("metronome preserves original and groups 6/8 into dotted pulses", Metronome),
        ("attack descriptors distinguish equal RMS and different crossings", Sound)
    ];
    static void Require(bool value) { if(!value) throw new InvalidOperationException("pattern regression"); }
    static NoteCandidate Note(int id,int at) => new(id,"Other",0,1,at,new(at,at+100),1,id%5+1,at,1,1,false,false);
    static void Repeat()
    {
        foreach(int bars in new[]{1,2,4,8})
        {
            var notes=Enumerable.Range(0,3).SelectMany(i=>new[]{0,250,500,875,1000,1500}
                .Select((at,j)=>Note(i*6+j+1,i*2000*bars+at+3*i))).ToArray();
            notes[0]=notes[0] with { Lane=4,Edited=true };
            var state=AssistState.Empty with { Candidates=notes };
            var p=BeatArrangement.Preview(state,[],1000,new(120,0,4*bars,Style:ArrangementStyle.Pattern));
            Require(p.Pattern.Matches==12 && p.Pattern.SameAfter==12 && p.Pattern.SameBefore<12);
            Require(p.Rows[0].After==4 && p.Rows[6].After==4);
            Require(p.Apply(state,[]).State.Candidates.Zip(notes).All(z=>(z.First with {Lane=z.Second.Lane})==z.Second));
        }
    }
    static void OffGrid()
    {
        var state=AssistState.Empty with {Candidates=[Note(1,0),Note(2,500),Note(3,1000),Note(4,1500),Note(5,2000),Note(6,2062)]};
        var p=BeatArrangement.Preview(state,[],1000,new(120,0,Style:ArrangementStyle.Pattern));
        Require(p.Pattern.Matches==0 && p.Pattern.OffGrid==1);
    }
    static void Meters()
    {
        foreach(var m in Enum.GetValues<Meter>())
        {
            var t=m==Meter.Four ? 2000:1500;
            var state=AssistState.Empty with {Candidates=[Note(1,0),Note(2,t)]};
            var p=BeatArrangement.Preview(state,[],1000,new(120,0,Style:ArrangementStyle.Pattern,Meter:m));
            Require(p.Pattern.Matches==1 && p.Apply(state,[]).State.Grid.Meter==m && m.Pulses()*m.Pulse()==m.Quarters());
        }
    }
    static void Tap()
    {
        Require(BeatTools.Tap([0,.5,1,1.5,2.6,3.1],Meter.Four)==120);
        Require(BeatTools.Tap([0,.75,1.5,2.25],Meter.Compound)==120);
        Require(BeatTools.Tap([0,.3,1.1,2.4],Meter.Three)==null);
    }
    static void Period()
    {
        var track=new AudioTrack("click",8000,1,new float[96000]);
        Require(BeatTools.Analyze(track)==null);
        for(int i=800;i<track.Frames;i+=4000) track.Samples[i]=1;
        var estimate=BeatTools.Analyze(track)!;
        Require(estimate.Bpm is 120 or 60 && Math.Abs(estimate.Origin-800)<=40 && estimate.Weak);
    }
    static void Metronome()
    {
        var original=new AudioTrack("silent",8000,2,new float[32000]);
        var track=BeatTools.WithClicks(original,new(120,800,Meter:Meter.Compound));
        Require(original.Samples.All(x=>x==0) && track.Samples[801*2]!=0 && track.Samples[4801*2]==0
            && track.Samples[6801*2]!=0 && track.Samples[12801*2]==track.Samples[801*2]);
    }
    static void Sound()
    {
        var a=new AudioTrack("a",8000,1,Enumerable.Repeat(.1f,800).ToArray());
        var b=a with { Samples=a.Samples.Select((x,i)=>i%2==0 ? x : -x).ToArray() };
        Require(Attack.Measure(a,0).Crossings==0 && Attack.Measure(b,0).Crossings>.9);
    }
}
