using RhythmAudioLab;

internal static class GameLengthTests
{
    internal static (string,Action)[] Cases =>
    [
        ("game range validation and legacy defaults", Defaults),
        ("fade curves and exact end samples", Curves),
        ("trim boundaries, outside tails and timing", Trim),
        ("manual free assignment and restart", Free),
        ("multi-section game range at 48k and 44.1k", () => Files(Multi)),
        ("v2 game package, chord and carry keys", () => Files(Package))
    ];
    static void Check(bool condition,string what)
    {
        if(!condition)throw new InvalidOperationException(what);
    }
    static void Files(Action<string> action)
    {
        var path=Directory.CreateTempSubdirectory("ral-length-");
        try{action(path.FullName);}finally{path.Delete(true);}
    }
    static Reconstruction Make()
    {
        var track=new AudioTrack("test",16000,2,Enumerable.Range(0,32000).Select(i=>.25f*MathF.Cos(i*.017f)).ToArray());
        ChartNote Key(int id,int start,int at,int lane=1)=>new(id,lane,start,800,6,8,.4f,at-start,at,SourceId:StemLibrary.OriginalId);
        return Reconstructor.BuildStems(track,[],true,[Key(1,3910,3900),Key(2,4010,3950,2),Key(3,4010,3950,3),Key(4,11990,11900),Key(5,12000,11910)],new());
    }
    static void Defaults()
    {
        Check(new GameLength(0,16000).Checked(16000)==null,"legacy path");
        foreach(var bad in new GameLength[]{new(-1,9),new(1,1),new(1,16001),new(0,12,10,3),new(0,25,-1)})
        {
            try{bad.Checked(16000);throw new Exception("invalid range");}catch(InvalidDataException){}
        }
    }
    static void Curves()
    {
        var values=new HashSet<float>();
        foreach(var shape in Enum.GetValues<FadeCurve>())
        {
            var g=new GameLength(3,30,9,9,shape);
            Check(g.Gain(3)==0 && g.Gain(29)==0 && g.Gain(11)==1 && g.Gain(21)==1 && g.Gain(5)==g.Gain(27),"edge");
            values.Add(g.Gain(5));
        }
        Check(values.Count==3,"curve selection");
        var window=new GameLength(5,80,9,9);
        Check(window.VoiceGain(9,9)==1 && window.VoiceGain(9,null)==.5f && window.VoiceGain(79,20)==0,"no double attenuation");
    }
    static void Trim()
    {
        var mix=Make();
        var original=mix.Original.Samples.ToArray();
        var game=new GameLength(4000,12000,200,900,FadeCurve.Smooth);
        var m=game.Render(mix);
        Check(m.Clips.Count==3 && m.Clips[0].Note.Start==10 && m.Clips[0].Playback.Start==0 &&
            m.Clips[0].Audio.Frames==750 && m.Clips[2].Audio.Frames==100,"edges");
        Check(m.Compare(m.Original.Extent).MaxAbsoluteError<1e-6 && mix.Original.Samples.SequenceEqual(original),"non destructive");
        for(int i=0;i<m.Original.Samples.Length;i++)
            Check(m.Original.Samples[i]==original[8000+i]*game.Gain(4000+i/2),"stereo reference");
    }
    static void Free()
    {
        var m=new GameLength(4000,12000).Render(Make());
        var game=new Practice(m,m.Original.Extent,false,1,true);
        game.Hit(1,0);
        Check(game.FreeCount==1 && game.FreeInputs.Single().FreeSounds!.Single().NoteId==1 && game.Score==0,"inherit");
        var retry=new Practice(m,new(4000,8000),false,1,true);
        Check(retry.Assigned(2,4000)[0].Note.Id==2 && retry.FreeCount==0,"seek");
    }
    static void Package(string root)
    {
        var mix=new GameLength(4000,12000,200,200).Render(Make());
        var result=ChartExport.Write(root,"trim",120,mix,forPlayer:true);
        var song=PlayerPackage.ReadAndValidate(result.Path);
        Check(song.InitialKeys?.Single().Id==1 && song.Notes.Length==3 && song.Notes[0].JudgeSample==10 &&
            song.DurationSamples==8000 && result.Verification.MaxVsOriginal<=2d/32768,"v2");
    }
    static void Multi(string root)
    {
        const int rate=48000;
        var project=SectionTests.WritePair(root,8,rate,44100,2);
        foreach(int start in new[]{0,4})
        {
            project=project.Add("part"+start,start*rate,(start+3)*rate);
            var s=project.Find(project.Active);
            project=project.Update(s with {State=s.State with {Notes=[new(1,1,rate,rate/3,30,60,.5f,SourceId:s.State.Stems!.Single().Id)]}});
        }
        var g=new GameLength(rate/2,5*rate+500,rate,rate);
        project=project with {GameLength=g};
        string file=Path.Combine(root,"test.ralproj.json");
        project.Save(file);
        project=SectionProject.Read(file);
        Check(project.GameLength==g && project.Bind(project.Find(project.Active)).GameLength==g,"restore");
        var stream=new PracticeSong(project);
        var auto=new Practice(stream,true,1);
        var result=FullSong.Write(root,project,new(),true);
        var song=PlayerPackage.ReadAndValidate(result.Path);
        Check(song.GameLength==g && result.Maximum<=2d/32768 && song.Notes[1].SliceLengthSamples==500,"v3");
        var pcm=new float[2*(rate*2+g.Frames)];
        Check(auto.Read(pcm,0,pcm.Length)==pcm.Length,"stream");
        var raw=WaveFiles.Read(project.OriginalPath!);
        for(int i=0;i<g.Frames*2;i++)
            Check(Math.Abs(pcm[4*rate+i]-raw.Samples[rate+i]*g.Gain(g.Start+i/2))<1e-6,"practice vs original");
        var lastOnly=project with {GameLength=new GameLength(4*rate,6*rate)};
        var subset=SectionExport.Write(root,lastOnly,lastOnly.Sections.Select(s=>s.Id).ToArray(),new());
        Check(subset.Length==1 && subset[0].Section.Id==lastOnly.Active,"skip unused sections");
        var packs=SectionExport.Write(root,project,project.Sections.Select(s=>s.Id).ToArray(),new());
        Check(packs[0].Section.StartSample==g.Start && packs[1].Section.EndSample==g.End,"local spans");
    }
}
