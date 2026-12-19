using RhythmAudioLab;

internal static class FreeKeyTests
{
    public static (string,Action)[] Cases =>
    [
        ("free keys follow time, not hits",Timeline),
        ("free keys are opt in",Off),
        ("free keys before range and on retry",Range),
        ("free key layers, scratch and six lanes",Layers),
        ("free key overlap, peak and voice bound",Burst),
        ("early hit uses next sound and preserves prior assignment",Early),
        ("replay repeated free sounds separately from grades",Replay),
        ("free sound PCM and log isolation",Audio)
    ];

    private const int Rate=10000;
    private static void Check(bool ok){if(!ok)throw new Exception("free key regression");}
    private static Reconstruction Fixture(bool chord=false)
    {
        var wave=new AudioTrack("A B C",Rate,1,new float[8*Rate]);
        var notes=new List<ChartNote>();
        for(int i=1;i<=3;i++)
        {
            int time=i*2*Rate;
            Array.Fill(wave.Samples,i*.2f,time,2000);
            notes.Add(new(i,1,time,2000,0,0,1));
        }
        if(chord)
            for(int i=1;i<=6;i++)notes.Add(new(i+3,i,20000,2000,0,0,1));
        return Reconstructor.Build(wave,new(wave,wave.Extent,0),notes.ToArray(),new());
    }
    static Practice Game(bool on=true,bool auto=false,bool chord=false,int start=0,int end=80000)
        =>new(Fixture(chord),new(start,end),auto,1,on);

    static void Timeline()
    {
        var p=Game();
        foreach(int frame in new[]{10000,20000,25000,30000,39800,45000,65000})p.Hit(1,frame);
        Check(p.FreeInputs[0].FreeSounds!.Length==0 && p.FreeCount==4);
        Check(p.FreeInputs.SelectMany(i=>i.FreeSounds!).Select(s=>s.NoteId).SequenceEqual(new[]{1,1,2,3}));
        Check(p.Score==2000 && p.MaxCombo==2 && p.Counts["MISS"]==1 && p.Used[3].Grade=="MISS");
    }
    static void Off()
    {
        foreach(var p in new[]{Game(false),Game(auto:true)})
        {
            p.Hit(1,25000);
            Check(!p.FreeKeys && p.FreeInputs.Count==0);
        }
    }
    static void Range()
    {
        for(int n=0;n<3;n++)
        {
            var p=Game(start:50000,end:55000);
            p.Hit(1,49000);
            Check(p.CanPlay && p.FreeCount==0 && p.Notes.Length==0);
            p.Hit(1,50000);
            Check(p.FreeInputs.Single().FreeSounds!.Single().NoteId==2);
            Check(p.Assigned(1,65000)[0].Note.Id==3 && p.Assigned(1,39999)[0].Note.Id==1);
        }
    }
    static void Layers()
    {
        var p=Game(chord:true);
        for(int i=1;i<=6;i++)p.Hit(i,25000);
        Check(p.FreeCount==6 && p.FreeInputs[0].FreeSounds!.Select(s=>s.NoteId).SequenceEqual(new[]{1,4}));
        Check(p.FreeInputs[^1].Lane=="SCRATCH" && p.Score==0 && p.Counts["MISS"]==7);
    }
    static void Burst()
    {
        var p=Game(start:65000);
        var buf=new float[20000];
        p.Read(buf,0,buf.Length);
        for(int i=0;i<100;i++)p.Hit(1,65000+i);
        p.Read(buf,0,3000);
        Check(p.FreeCount==32 && buf.Take(3000).All(v=>Math.Abs(v)<=1) && buf[100]>.9f);
        p.Hit(1,68000);
        Check(p.FreeCount==33);
    }
    static void Early()
    {
        var p=Game();
        p.Hit(1,39800);
        Check(p.Used[2].Grade=="PERFECT" && p.FreeCount==0);
        p.Hit(1,39900);
        Check(p.FreeInputs[0].FreeSounds![0].NoteId==1 && p.Combo==1);
        p.Hit(1,40000);
        Check(p.FreeInputs[1].FreeSounds![0].NoteId==2 && p.Combo==1);
    }
    static void Replay()=>WebReplayTests.WithTake((folder,path,take,song)=>{
        var first=take.ChartNotes[0];
        int at=first.JudgeSample+song.SampleRate/4;
        WebReplay.Input Extra(int frame)=>new(first.Lane,null,frame,frame,[],[],
            FreeSounds:[new(first.Id,frame,first.KeySoundId,.5f)],ClockFrame:frame);
        WebReplayTests.Write(path,take with {Inputs=[],FreeKeys=true});
        var empty=WebReplay.Read(path,folder);
        WebReplayTests.Write(path,take with {Inputs=[Extra(at),Extra(at+50)],FreeKeys=true});
        var replay=WebReplay.Read(path,folder);
        Check(replay.Rows.All(r=>r.ScheduledFrame==null) && empty.Auto.Samples.SequenceEqual(replay.Auto.Samples));
        var expect=empty.Recorded.Samples;
        var file=song.KeySounds.Single(k=>k.Id==first.KeySoundId).File;
        var pcm=WaveFiles.Read(Path.Combine(folder,file)).Samples;
        foreach(int frame in new[]{at,at+50})
            for(int i=0;i<first.SliceLengthSamples*song.Channels;i++)
                expect[frame*song.Channels+i]+=pcm[first.SliceStartSample*song.Channels+i]*first.Gain*.5f;
        Check(replay.Recorded.Samples.SequenceEqual(expect));
    });

    static void Audio()
    {
        var mix=Fixture();
        var p=new Practice(mix,new(25000,30000),false,1,true);
        var buf=new float[20000];
        p.Read(buf,0,buf.Length);
        p.Hit(1,25000);
        p.Read(buf,0,1000);
        Check(Math.Abs(buf[0]-.14f)<1e-6 && mix.Background.Samples[25000]==0 && mix.Auto.Samples[25000]==0);
        var take=p.ManualTake("test");
        Check(take.Inputs.Single().Sounds.Length==0 && take.Inputs[0].FreeSounds![0].ScheduledFrame==25000);
    }
}
