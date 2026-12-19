using RhythmAudioLab;

internal static class PracticeTests
{
    public static (string,Action)[] Cases =>
    [
        ("web windows and scoring",Windows),
        ("simultaneous keys, layers, no retrigger",Chord),
        ("5 keys plus scratch on one frame",SixLanes),
        ("background only on MISS",Miss),
        ("countdown, live keys and preserved tail",Audio),
        ("practice interval, retry, auto",Range),
        ("pitch order C E D and repeated phrase",Pitch),
        ("short and mixed sounds remain unpitched",Unknown),
        ("tone groups ignore gain, respect pins",Tone),
        ("per-source priority and chord splitting",Priority),
        ("conflicting pins prevent application",Conflicts),
        ("preview protects manual notes and source cuts",Safety)
    ];

    private static void Check(bool ok){if(!ok) throw new Exception("unexpected practice / arrangement result");}
    private static Reconstruction Mix()
    {
        var pcm=new AudioTrack("keys",10000,1,Enumerable.Repeat(.1f,20000).ToArray());
        ChartNote[] notes=[new(1,1,1000,2000,0,0,1),new(2,2,2000,2000,0,0,1),new(3,6,2000,2000,0,0,1),new(4,2,2000,2000,0,0,1)];
        return Reconstructor.Build(pcm,new(pcm,pcm.Extent,0),notes,new());
    }
    private static Practice New(bool auto=false)=>new(Mix(),new(2000,7000),auto,1);
    private static void Windows()
    {
        foreach(var (ms,grade,points) in new[]{(25,"PERFECT",1000),(50,"GREAT",800),(85,"GOOD",500),(130,"BAD",100),(131,"MISS",0)})
        {
            var game=New();
            game.Hit(6,2000+ms*10);
            Check(game.Used[3].Grade==grade && game.Score==points && game.MaxCombo==(points>=500?1:0));
        }
    }
    private static void Chord()
    {
        var game=New();
        game.Hit(2,2000);game.Hit(2,2001);game.Hit(6,2002);
        Check(game.Score==3000 && game.Combo==3 && game.Results.Count==3);
    }
    private static void SixLanes()
    {
        var pcm=new AudioTrack("chord",10000,1,Enumerable.Repeat(.1f,20000).ToArray());
        var notes=Enumerable.Range(1,6).Select(i=>new ChartNote(i,i,2000,2000,0,0,1)).ToArray();
        var mix=Reconstructor.Build(pcm,new(pcm,pcm.Extent,0),notes,new());
        var game=new Practice(mix,new(2000,7000),false,1);
        var buffer=new float[20000];
        game.Read(buffer,0,20000);
        for(int i=1;i<=6;i++)game.Hit(i,2000);
        game.Read(buffer,0,2000);
        Check(game.Score==6000 && game.MaxCombo==6 && game.Results.All(h=>h.ScheduledFrame==2000));
        Check(buffer.Take(2000).All(x=>Math.Abs(x-.1f)<1e-6));
    }
    private static void Miss()
    {
        var game=New(); var buffer=new float[23000];
        game.Read(buffer,0,buffer.Length);game.Advance(5000);
        Check(game.Counts["MISS"]==3 && Math.Abs(buffer[21500])<1e-6);
    }
    private static void Audio()
    {
        var game=New();var silence=new float[20000];
        game.Read(silence,0,20000);
        game.Hit(2,2000);game.Hit(6,2000);
        var buffer=new float[2000];
        game.Read(buffer,0,buffer.Length);
        Check(silence.All(v=>v==0) && buffer.All(x=>Math.Abs(x-.1f)<1e-6) && game.Results.All(h=>h.ScheduledFrame==2000));
    }
    private static void Range()
    {
        var game=New(true);game.Advance(5000);
        Check(game.Score==3000 && New().Used.Count==0 && game.Notes.All(n=>n.Note.Id!=1));
        var buffer=new float[22500];game.Read(buffer,0,buffer.Length);
        Check(buffer.Skip(20000).All(x=>Math.Abs(x-.1f)<1e-6));
    }

    private const int Rate=16000;
    private static (AssistState,Dictionary<int,SoundFeature>) Fixture()
    {
        var notes=new List<NoteCandidate>();
        double[] hz=[261.63,329.63,293.66,261.63,329.63,293.66,220,220,90,90,2500];
        var wave=new AudioTrack("test",Rate,1,new float[Rate*12]);
        for(int i=0;i<hz.Length;i++)
        {
            int start=i*Rate, length=i==6?1040:3200;
            notes.Add(new(i+1,"s",0,1,start,new(start,start+length),1,5,start,0,0,false,false));
            for(int j=0;j<length;j++)
            {
                double t=j/(double)Rate;
                wave.Samples[start+j]=(float)((Math.Sin(2*Math.PI*hz[i]*t)+(i==7?Math.Sin(2*Math.PI*313*t):0))
                    *(i==9?.05:.4)*(i>=8?Math.Exp(-45*t):1));
            }
        }
        var state=AssistState.Empty with {Candidates=notes.ToArray()};
        return (state,MusicalArrangement.Analyze(state,new Dictionary<string,AudioTrack>{{"s",wave}},[]));
    }
    private static ArrangementPlan Plan(AssistState state,Dictionary<int,SoundFeature> features,MusicalMode mode,Dictionary<string,int>? pins=null)
    {
        var basis=BeatArrangement.Preview(state,[],Rate,new(80,0,4));
        return MusicalArrangement.Suggest(basis,Rate,new(mode,1,new(){{"other",MusicalMode.Pitch}},pins??[]),features);
    }
    private static void Pitch()
    {
        var (s,f)=Fixture();
        Check(Math.Abs(f[1].Hz!.Value-261.63)<1);
        Check(Plan(s,f,MusicalMode.Pitch).Rows.Take(6).Select(n=>n.After).SequenceEqual(new[]{1,3,2,1,3,2}));
    }
    private static void Unknown()
    {
        var (s,f)=Fixture();
        Check(f[7].Hz==null && f[8].Hz==null && Plan(s,f,MusicalMode.Pitch).Rows[6].After==5);
    }
    private static void Tone()
    {
        var (s,f)=Fixture();
        var plan=Plan(s,f,MusicalMode.Tone,new(){{f[9].GroupKey,4}});
        Check(f[9].Group==f[10].Group && f[9].Group!=f[11].Group && plan.Rows[8].After==4 && plan.Rows[9].After==4);
    }
    private static void Priority()
    {
        var (s,f)=Fixture();
        s=s with {Candidates=[s.Candidates[0],s.Candidates[1] with {Judge=0,SourceId="other"}]};
        f[2]=f[2] with {Source="other"};
        var plan=Plan(s,f,MusicalMode.Tone,new(){{f[1].GroupKey,1}});
        Check(plan.Rows[0].After==1 && plan.Rows[1].After==2 && plan.Conflicts==0);
    }
    private static void Conflicts()
    {
        var (s,f)=Fixture();
        s=s with {Candidates=[s.Candidates[0],s.Candidates[1] with {Judge=0}]};
        var plan=Plan(s,f,MusicalMode.Tone,new(){{f[1].GroupKey,1},{f[2].GroupKey,1}});
        Check(plan.Conflicts>0);
        try {plan.Apply(s,[]);}catch(InvalidOperationException){return;}
        throw new Exception("conflict was applied");
    }
    private static void Safety()
    {
        var (s,f)=Fixture();
        s.Candidates[0]=s.Candidates[0] with {Edited=true};
        var plan=Plan(s,f,MusicalMode.Adaptive);
        var applied=plan.Apply(s,[]).State;
        Check(s.Candidates.All(c=>c.Lane==5) && applied.Candidates[0].Lane==5 &&
            applied.Candidates.Zip(s.Candidates).All(pair=>pair.First with {Lane=5}==pair.Second));
    }
}
