using RhythmAudioLab;

internal static class BeatArrangementTests
{
    public static (string, Action)[] Cases =>
    [
        ("281 candidates: all beat groups and styles preserve every field except lane", Groups),
        ("rhythm follows first beat and offbeats", Rhythm),
        ("selection, scratch, exclusion and edited lanes are protected", Protection),
        ("simultaneous notes require distinct free lanes", Chord),
        ("failed JSON write leaves previous project intact", SafeWrite)
    ];

    private static NoteCandidate Candidate(int i) =>
        new(i, "test", 0, 1, i*290, new(i*290,i*290+100), .8, 5, i*290, 1, 3, false, false);
    private static void Check(bool ok)
    {
        if(!ok) throw new InvalidOperationException("Arrangement assertion failed");
    }

    private static void Groups()
    {
        var input=Enumerable.Range(1,281).Select(Candidate).ToArray();
        var state=AssistState.Empty with { Candidates=input.ToArray() };
        foreach(var size in new[]{1,4,8,16})
        foreach(var style in Enum.GetValues<ArrangementStyle>())
        {
            var options=new ArrangementOptions(120,52,size,Style:style);
            var plan=BeatArrangement.Preview(state,[],1000,options);
            Check(plan.Moved>0 && plan.Rows.SequenceEqual(BeatArrangement.Preview(state,[],1000,options).Rows));
            var applied=plan.Apply(state,[]).State;
            Check(input.SequenceEqual(state.Candidates) && applied.Candidates.Length==281);
            Check(applied.Candidates.Zip(input).All(x=>x.First.Lane is >=1 and <=5 && (x.First with { Lane=5 })==x.Second));
        }
    }

    private static void Rhythm()
    {
        var state=AssistState.Empty with { Candidates=Enumerable.Range(1,8).Select(i=>Candidate(i) with {Judge=25+250*(i-1)}).ToArray() };
        var plan=BeatArrangement.Preview(state,[],1000,new(120,25,Style:ArrangementStyle.Rhythm));
        Check(plan.Rows.Where((x,i)=>i%2==0).Select(x=>x.After).SequenceEqual(new[]{1,3,1,3}));
        Check(plan.Rows.Where((x,i)=>i%2==1).All(x=>x.After is 2 or 4 or 5));
    }

    private static void Protection()
    {
        var state=AssistState.Empty with { Candidates=[Candidate(1) with { Edited=true }, Candidate(2) with { Lane=6 },
            Candidate(3) with { Status=CandidateStatus.Excluded }, Candidate(4), Candidate(5)] };
        var plan=BeatArrangement.Preview(state,[],1000,new(120,0,Scope:ArrangementScope.Selection),new HashSet<int>{1,2,3,4});
        Check(plan.Rows.Length==4 && plan.Rows.Single(x=>x.Eligible).CandidateId==4);
        Check(BeatArrangement.Preview(state,[],1000,new(120,0,Scratch:true,IncludeManual:true)).Rows.All(x=>x.Eligible));
    }

    private static void Chord()
    {
        var state=AssistState.Empty with { Candidates=Enumerable.Range(1,6).Select(i=>Candidate(i) with {Judge=500}).ToArray() };
        var plan=BeatArrangement.Preview(state,[],1000,new(120,0));
        Check(plan.Conflicts==1);
        try { plan.Apply(state,[]); }
        catch(InvalidOperationException)
        {
            var six=BeatArrangement.Preview(state,[],1000,new(120,0,Scratch:true));
            Check(six.Conflicts==0 && six.Rows.Select(x=>x.After).Distinct().Count()==6);
            return;
        }
        throw new InvalidOperationException("conflicting plan accepted");
    }

    private static void SafeWrite()
    {
        var path=Path.GetTempFileName();
        try
        {
            File.WriteAllText(path,"{}");
            try { StudyJson.Save(path,new { Invalid=double.NaN }); }
            catch(ArgumentException) { Check(File.ReadAllText(path)=="{}"); return; }
            throw new InvalidOperationException("invalid JSON accepted");
        }
        finally { File.Delete(path); }
    }
}
