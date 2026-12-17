namespace RhythmAudioLab;

public sealed record PatternReport(int Matches, int SameBefore, int SameAfter, int OffGrid, int Unmatched,
    double Similarity, string Example, string Trend)
{
    public string Summary => Matches == 0 ? $"共通する位置が不足しています。拍外 {OffGrid}・対応なし {Unmatched} 件"
        : $"共通 {Matches} 件　同じKEY {SameBefore/(double)Matches:P1} → {SameAfter/(double)Matches:P1}（{SameAfter}/{Matches}）　リズム類似度 {Similarity:P0}　拍外 {OffGrid}・対応なし {Unmatched} 件";
}

public readonly record struct Attack(double Rms, double Crossings)
{
    public static Attack Measure(AudioTrack track, int onset)
    {
        int n=Math.Min(track.Rate/12,track.Frames-onset);
        if(n<=0 || onset<0) return default;
        double power=0, flips=0;
        for(int i=0;i<n*track.Channels;i++)
        {
            int pos=onset*track.Channels+i;
            var s=track.Samples[pos];
            power+=s*s;
            if(i>=track.Channels && s*track.Samples[pos-track.Channels]<0) flips++;
        }
        return new(Math.Sqrt(power/(n*track.Channels)), flips/(n*track.Channels));
    }
}

internal sealed partial class RhythmPatterns
{
    private sealed record Event(int Index, int Block, int Slot, int Bar, int Pulse, string? Source, double Strength, int Length, Attack Attack);
    private readonly Dictionary<int,(Event Anchor, double Similarity, bool SimilarSound)> pairs = new();
    private readonly Event[] items;
    private readonly int off;


    public RhythmPatterns(LaneChange[] rows, AssistState state, ChartNote[] notes, int rate, ArrangementOptions settings,
        IReadOnlyDictionary<int,Attack>? sounds)
    {

        var candidates=state.Candidates.ToDictionary(x=>x.Id);
        var chart=notes.ToDictionary(x=>x.Id);
        int barSize=settings.Meter.Quarters()*4;
        int period=settings.Beats==1 ? 4 : settings.Beats/4*barSize;
        double step=rate*15d/(double)settings.Bpm;
        var events=new List<Event>();
        for(int i=0;i<rows.Length;i++)
        {
            var row=rows[i];
            var c=row.CandidateId is int id ? candidates[id] : null;
            var note=row.NoteId is int nid ? chart[nid] : null;
            // Group actual attacks, never snap judgement or playback times.
            double relative=((c?.Onset ?? row.Frame)-(double)settings.Origin)/step;
            int slot=(int)Math.Round(relative);
            if(Math.Abs(relative-slot)>.36) { off++; continue; }
            int bar=(int)Math.Floor(slot/(double)barSize);
            var pulse=(int)((slot-bar*barSize)/(4*settings.Meter.Pulse()));
            events.Add(new(i,(int)Math.Floor(slot/(double)period), (slot%period+period)%period, bar, pulse,
                c?.SourceId ?? note?.SourceId,c?.Strength ?? 0,c?.Cut.Length ?? note!.Length,
                c!=null && sounds!=null ? sounds.GetValueOrDefault(c.Id) : default));
        }
        items=events.ToArray();
        var blocks=items.GroupBy(x=>x.Block).ToDictionary(g=>g.Key,g=>g.Select(x=>x.Slot).ToHashSet());
        var prior=new Dictionary<int,List<Event>>();
        foreach(var item in items)
        {
            if(!prior.TryGetValue(item.Slot,out var same)) prior[item.Slot]=same=[];
            double top=0;
            foreach(var earlier in same.TakeLast(48))
            {
                if(earlier.Block==item.Block) continue;
                var a=blocks[item.Block]; var b=blocks[earlier.Block];
                double dice=2d*a.Count(b.Contains)/(a.Count+b.Count);
                if(dice<.48) continue;
                bool similar=item.Source==earlier.Source && Ratio(item.Length,earlier.Length)>.32 &&
                    Ratio(item.Strength,earlier.Strength)>.2 && Ratio(item.Attack.Rms,earlier.Attack.Rms)>.2 &&
                    Math.Abs(item.Attack.Crossings-earlier.Attack.Crossings)<.09;
                double score=dice+(similar?.25:0)+(rows[earlier.Index].Reason=="手動保護"?.1:0);
                if(score<=top) continue;
                pairs[item.Index]=(earlier,dice,similar);
                top=score;
            }
            same.Add(item);
        }
        static double Ratio(double x,double y) => (Math.Min(x,y)+1e-8)/(Math.Max(x,y)+1e-8);
    }

    public double Cost(int index, int key, LaneChange[] rows, int fallback)
    {
        if(pairs.TryGetValue(index,out var pair) && rows[pair.Anchor.Index].After is int lane && lane>0)
            return key==lane ? 0 : pair.SimilarSound ? 45 : 1.5;
        return key==fallback ? 0 : 3;
    }

    public PatternReport Report(LaneChange[] rows)
    {
        int before=0,after=0;
        string example="";
        foreach(var item in items)
        {
            if(!pairs.TryGetValue(item.Index,out var pair)) continue;
            var row=rows[item.Index]; var anchor=rows[pair.Anchor.Index];
            if(row.Before==anchor.Before && row.Before>0) before++;
            if(row.After==anchor.After && row.After>0)
            {
                after++;
                if(example=="" && pair.SimilarSound)
                    example=$"{pair.Anchor.Bar+1}・{item.Bar+1}小節の同じ位置でリズムと音の特徴が近く、{Lane(row.After)} が共通";
            }
        }
        var trend=items.Where(x=>rows[x.Index].After>0).GroupBy(x=>x.Pulse).OrderBy(x=>x.Key)
            .Select(g=>$"{g.Key+1}拍 {Lane(g.GroupBy(x=>rows[x.Index].After).MaxBy(k=>k.Count())!.Key)}");
        return new(pairs.Count,before,after,off,items.Length-pairs.Count,
            pairs.Values.Select(p=>p.Similarity).DefaultIfEmpty().Average(),example,string.Join("  ",trend));
        static string Lane(int n) => n==6 ? "SCR" : $"KEY{n}";
    }
}
