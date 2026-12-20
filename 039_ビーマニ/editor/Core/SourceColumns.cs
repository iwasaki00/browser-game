namespace RhythmAudioLab;

// Classification is for display only. Never change stem IDs, presets or chart data.
public sealed record SourceColumn(string Id, string Name, string Label, int Kind, int Count, bool Analyzed)
{
    public static SourceColumn[] Build(IEnumerable<StemSpec> stems, AssistState state, IReadOnlyList<ChartNote> notes, string[] order)
    {
        var counts = state.Candidates.CountBy(c => c.SourceId).ToDictionary();
        var runs = state.Runs.Select(r => r.SourceId).ToHashSet();
        int Rank(SourceColumn part)
        {
            int i = Array.IndexOf(order, part.Id);
            return i >= 0 ? i : int.MaxValue;
        }
        var parts = stems.Select(s =>
        {
            var category = StemWorkflow.Guess(s.Category + ".wav");
            if (category == "") category = StemWorkflow.Guess(s.Name + ".wav");
            var (kind, label) = category switch
            {
                "ドラム" => (0, "Drums"), "ベース" => (1, "Bass"), "ボーカル" => (2, "Vocals"),
                "その他" => (3, "Other"), _ => (4, s.Name)
            };
            return new SourceColumn(s.Id, s.Name, label, kind, counts.GetValueOrDefault(s.Id), runs.Contains(s.Id));
        }).OrderBy(c => c.Kind).ToList();
        foreach (var group in parts.GroupBy(c => c.Label).Where(g => g.Count() > 1))
        {
            int number = 1;
            foreach (var c in group) parts[parts.IndexOf(c)] = c with { Label = $"{c.Label} {number++}" };
        }
        parts = parts.OrderBy(Rank).ToList();
        var ids = parts.Select(c => c.Id).ToHashSet();
        var linked = state.Candidates.Select(c => c.ChartNoteId).ToHashSet();
        if (notes.Any(n => !linked.Contains(n.Id) && !ids.Contains(n.SourceId ?? "")))
            parts.Add(new(StemLibrary.OriginalId, "原曲・未分類", "原曲・未分類", 5, 0, true));
        return parts.ToArray();
    }

    public static double[] Weights(int count, int active, double width)
    {
        if (count < 2) return count == 1 ? [1] : [];
        var share = Math.Clamp(236 / Math.Max(1, width), .60, .80);
        share = Math.Min(share, Math.Max(.50, 1 - (count - 1) * 24 / Math.Max(1, width)));
        var weights = Enumerable.Repeat((1 - share) / (count - 1), count).ToArray();
        weights[active] = share;
        return weights;
    }

    public static double Ease(double ms) => 1 - Math.Pow(1 - Math.Clamp(ms / 200, 0, 1), 3);
}
