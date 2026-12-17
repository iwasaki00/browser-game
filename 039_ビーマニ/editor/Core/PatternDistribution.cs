namespace RhythmAudioLab;

public sealed record LaneQuality(int[] Counts, int Total, int ManualProtected)
{
    public int BusiestKey => Array.IndexOf(Counts, Counts.Take(5).Max()) + 1;
    public double MaxShare => Total == 0 ? 0 : (double)Counts[BusiestKey - 1] / Total;
    public double Key1Share => Total == 0 ? 0 : (double)Counts[0] / Total;
    public static LaneQuality Measure(LaneChange[] rows, bool adopted)
    {
        var counts = new int[6];
        foreach (var row in rows)
            if ((!adopted || row.NoteId.HasValue) && row.After > 0) counts[row.After - 1]++;
        return new(counts, counts.Sum(), rows.Count(x => x.Reason == "手動保護"));
    }
}

internal sealed partial class RhythmPatterns
{
    // A template slot and its repetitions move together. Keep the original pattern
    // solution for chords, protected slots and any repeats split by a timing constraint.
    public void Distribute(LaneChange[] rows, int rate, ArrangementStyle style)
    {
        bool spread = style == ArrangementStyle.Spread;
        var roots = Enumerable.Range(0, rows.Length).ToArray();
        var links = roots.Select(_ => new List<int>()).ToArray();
        foreach (var (i,pair) in pairs)
        {
            int anchor = pair.Anchor.Index;
            links[i].Add(anchor);
            links[anchor].Add(i);
            if (rows[i].After != rows[anchor].After) continue;
            if (pair.SimilarSound || !spread && pair.Similarity >= .7)
                roots[i] = roots[anchor];
        }

        var groups = Enumerable.Range(0, rows.Length).GroupBy(i => roots[i])
            .Select(g => g.ToArray()).Where(g => g.All(i => rows[i].Eligible && rows[i].After is >= 1 and <= 5))
            .OrderByDescending(g => g.Count(i => rows[i].NoteId.HasValue)).ThenByDescending(g => g.Length).ToArray();
        var adopted = LaneQuality.Measure(rows,true);
        var all = LaneQuality.Measure(rows,false);
        var baseline = rows.Select(x => x.After).ToArray();
        for (int pass = 0; pass < 4; pass++)
        {
            bool changed = false;
            foreach (var group in groups)
            {
                int from = rows[group[0]].After;
                int count = group.Count(i => rows[i].NoteId.HasValue);
                // Minimize the change in the sum of squared shares, with a stronger
                // weight on notes the player will actually hear.
                double Delta(LaneQuality usage, int n, int to) =>
                    100d * n * (usage.Counts[to-1] - usage.Counts[from-1] + n) / Math.Max(1,usage.Total);
                double Cost(int key)
                {
                    double result = key == from ? 0 : Delta(adopted,count,key) + .35 * Delta(all,group.Length,key);
                    foreach (int i in group)
                    {
                        if (key != baseline[i]) result += spread ? .15 : 1.6;
                        foreach (int other in links[i])
                            if (roots[other] != roots[i] && rows[other].After != key)
                                result += spread ? 3 : 18;
                        for (int dir = -1; dir <= 1; dir+=2)
                        for (int j=i+dir; j>=0 && j<rows.Length; j+=dir)
                        {
                            int gap=Math.Abs(rows[i].Frame-rows[j].Frame);
                            if (gap >= rate*.15) break;
                            if (roots[j] == roots[i] || rows[j].After != key) continue;
                            if (gap < rate*.065) return double.PositiveInfinity;
                            result += 5;
                        }
                        if (i > 0 && roots[i-1] != roots[i]) result += Math.Abs(rows[i-1].After-key)*.18;
                        if (i+1 < rows.Length && roots[i+1] != roots[i]) result += Math.Abs(rows[i+1].After-key)*.18;
                    }
                    return result;
                }
                int best = from;
                double min = Cost(from);
                for (int key=1;key<=5;key++)
                {
                    double score = Cost(key);
                    if (score < min-1e-7) { best=key; min=score; }
                }
                if (best==from) continue;
                changed=true;
                adopted.Counts[from-1]-=count;
                adopted.Counts[best-1]+=count;
                all.Counts[from-1]-=group.Length;
                all.Counts[best-1]+=group.Length;
                foreach (int i in group)
                    rows[i]=rows[i] with { After=best, Reason=rows[i].Before==best ? "維持" : "パターンをまとめて移動" };
            }
            if (!changed) break;
        }
    }
}
