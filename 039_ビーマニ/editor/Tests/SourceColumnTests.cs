using RhythmAudioLab;

internal static class SourceColumnTests
{
    internal static (string,Action)[] Cases =>
    [
        ("source labels and stable ID order", Order),
        ("manual notes and empty runs", Manual),
        ("source widths and animation interruption", Width),
        ("source preferences and legacy workspace", Settings)
    ];
    static void Check(bool condition) { if(!condition) throw new InvalidOperationException("source columns"); }
    static StemSpec Stem(string id,string name) => new(id,id,name,"test",null);
    static void Order()
    {
        StemSpec[] stems = [Stem("4","1_song_(Other)"), Stem("2","Bass"), Stem("3","Vocals"), Stem("1","Drums"), Stem("5","Drums")];
        var parts = SourceColumn.Build(stems,AssistState.Empty,[],[]);
        Check(parts.Select(p=>p.Id).SequenceEqual(["1","5","2","3","4"]) && parts[0].Label!=parts[1].Label);
        var sorted = SourceColumn.Build(stems,AssistState.Empty,[],["stale","2","5","1"]);
        Check(sorted[0].Id=="2" && sorted[1].Label==parts[1].Label && !parts.Any(p=>p.Analyzed));
    }
    static void Manual()
    {
        var state=AssistState.Empty with { Runs=[new(1,"a",0,new(new(0,10)),DateTimeOffset.UtcNow,0)] };
        var cols=SourceColumn.Build([Stem("a","Track")],state,[new(1,1,0,3,0,0,1)],[]);
        Check(cols.Length==2 && cols[0].Analyzed && cols[0].Count==0 && cols[1].Id==StemLibrary.OriginalId);
        Check(SourceColumn.Build([],AssistState.Empty,[],[]).Length==0);
    }
    static void Width()
    {
        foreach(var n in Enumerable.Range(1,13))
        foreach(int width in new[]{340,760,1190})
        {
            var a=SourceColumn.Weights(n,0,width);
            var b=SourceColumn.Weights(n,n-1,width);
            Check(a.All(v=>v>0) && a[0]>=.5 && (n!=4 || width<400 || a[0]==.6));
            for(int t=0;t<=220;t+=10)
            {
                var w=SourceColumn.Ease(t);
                Check(Math.Abs(a.Zip(b,(x,y)=>x+(y-x)*w).Sum()-1)<1e-9);
            }
        }
        Check(SourceColumn.Ease(0)==0 && SourceColumn.Ease(100)==.875 && SourceColumn.Ease(200)==1);
    }
    static void Settings()
    {
        string path=Path.GetTempFileName();
        try
        {
            File.WriteAllText(path,"{\"Chart\":{}}");
            Check(WorkspaceSettings.Read(path).Chart is {SourceView:false,AnimateSources:true});
            StudyJson.Save(path,new WorkspaceSettings(Chart:new(SourceId:"bass",SourceView:true,AnimateSources:false,SourceOrder:["bass","other"])));
            var c=WorkspaceSettings.Read(path).Chart!;
            Check(c.SourceView && !c.AnimateSources && c.SourceOrder!.SequenceEqual(["bass","other"]) && c.SourceId=="bass");
        }
        finally {File.Delete(path);}
    }
}
