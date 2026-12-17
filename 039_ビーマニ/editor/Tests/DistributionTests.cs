using RhythmAudioLab;

internal static class DistributionTests
{
    public static (string, Action)[] Cases =>
    [
        ("spread and hybrid keep the repeated two-bar template", Repeated),
        ("distribution protects manual lanes, selection and simultaneous hits", Protected),
        ("new origin and tempo re-evaluate matches without moving attacks", Tempo),
        ("audition steps use corresponding channels and retain tail evidence", Boundaries),
        ("very short preview exposes silence, ramps and source changes independently", Short)
    ];

    static void Check(bool ok) { if (!ok) throw new InvalidOperationException("distribution regression"); }
    static NoteCandidate Note(int i, int frame) =>
        new(i,"Other",0,1,frame,new(frame,frame+100),1,1,frame,0,0,false,false);

    static void Repeated()
    {
        var candidates = Enumerable.Range(1,32).Select(i => Note(i,(i-1)*500) with
            { Status = CandidateStatus.Adopted, ChartNoteId = i }).ToArray();
        var chart = candidates.Select(x => new ChartNote(x.Id,1,x.Onset,100,0,0,1)).ToArray();
        var state = AssistState.Empty with { Candidates = candidates };
        ArrangementPlan Plan(ArrangementStyle style) =>
            BeatArrangement.Preview(state,chart,1000,new(120,0,8,ArrangementScope.Both,style));
        var old = Plan(ArrangementStyle.Pattern);
        foreach (var style in new[] { ArrangementStyle.Hybrid, ArrangementStyle.Spread })
        {
            var plan = Plan(style);
            Check(plan.Adopted.MaxShare < old.Adopted.MaxShare && plan.Pattern.SameAfter == 24);
            Check(plan.Rows.All(x => plan.Rows[(x.CandidateId!.Value-1)%8].After == x.After));
            Check(plan.Rows.SequenceEqual(Plan(style).Rows));
            var applied = plan.Apply(state,chart);
            Check(chart.All(n => n.Lane == 1) && candidates.All(c => c.Lane == 1));
            Check(applied.Notes.Zip(chart).All(p => (p.First with { Lane=1 }) == p.Second));
        }
    }

    static void Protected()
    {
        var state = AssistState.Empty with { Candidates = [Note(1,0) with { Edited=true }, Note(2,0),
            Note(3,0) with { Lane=3 }, Note(4,30), Note(5,800) with { Lane=6 }] };
        foreach (var style in new[] { ArrangementStyle.Pattern, ArrangementStyle.Hybrid, ArrangementStyle.Spread })
        {
            var plan = BeatArrangement.Preview(state,[],1000,new(120,0,4,ArrangementScope.Selection,style),
                new HashSet<int> {1,2,4,5});
            Check(plan.All.ManualProtected == 1 && plan.Conflicts == 0);
            Check(plan.Rows.Where(r=>!r.Eligible).All(r=>r.Before==r.After));
            Check(plan.Rows.Take(4).Select(r=>r.After).Distinct().Count()==4);
        }
    }

    static void Tempo()
    {
        var state = AssistState.Empty with { Candidates = [Note(1,0),Note(2,2000)] };
        var settings = new ArrangementOptions(120,0,Style:ArrangementStyle.Hybrid,OriginConfirmed:true);
        ArrangementPlan Plan(ArrangementOptions o) => BeatArrangement.Preview(state,[],1000,o);
        var p = Plan(settings);
        Check(p.Pattern.Matches==1 && p.Apply(state,[]).State.Grid.OriginConfirmed);
        Check(Plan(settings with { Bpm=60 }).Pattern.Matches==0);
        Check(Plan(settings with { Origin=60 }).Pattern.OffGrid==2);
        Check(!state.Grid.OriginConfirmed && state.Candidates[1].Onset==2000);
    }

    static void Boundaries()
    {
        var audio = new AudioTrack("pair",8000,2,[0,0,.25f,-.25f,.25f,-.25f,.125f,-.125f]);
        var q = AuditionQuality.Inspect(audio,1,3);
        Check(q.CheckBoundary && q.EntryStep==.25 && q.ExitStep==.125 && q.LargestInsideStep==0);
        Check(q.CutRms==.25 && q.Following20MsRms==.125 && q.Following20To80MsRms==null);
    }

    static void Short()
    {
        var clip = new AudioTrack("short",44100,1,[.125f]);
        var padded = PreviewAudio.PadClip(clip,2,1);
        int first = padded.FramesFromMs(90);
        var q = AuditionQuality.Inspect(padded,first,first+1);
        Check(q.CutRms==.25 && !q.CheckBoundary && clip.Samples[0]==.125f);
        Check(AuditionQuality.Inspect(padded,0,first/2).CutRms==0);
    }
}
