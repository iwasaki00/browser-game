namespace RhythmAudioLab;

public static class CandidateSuggestions
{
    public static int[] Find(IReadOnlyList<NoteCandidate> candidates, IEnumerable<ChartNote> notes, int rate,
        int density, double minGapMs, BeatGrid grid, decimal bpm, bool useBeat)
    {
        var spacing = Math.Max(1, (int)Math.Round(rate * Math.Max(minGapMs, new[] { 260d, 165, 95 }[density]) / 1000));
        var chordWindow = Math.Max(1, rate * 45 / 1000);
        var maxChord = density + 2;
        var accepted = new Dictionary<int, List<(int Frame, int Lane)>>();
        foreach (var note in notes) Add(note.Start, note.Lane);
        var pending = candidates.Where(item => item.Status == CandidateStatus.Pending && item.Lane > 0).ToArray();
        var maximum = pending.Select(item => item.Strength).DefaultIfEmpty(1).Max();
        var step = grid.Step(rate, bpm);
        double Rank(NoteCandidate item)
        {
            var score = item.Strength / Math.Max(double.Epsilon, maximum);
            if (!useBeat) return score;
            var position = (item.Onset - grid.Origin) / step;
            return score + .15 * (1 - 2 * Math.Abs(position - Math.Round(position)));
        }

        var limit = (int)Math.Ceiling(pending.Length * new[] { .35, .6, .85 }[density]);
        var result = new List<int>();
        foreach (var item in pending.OrderByDescending(Rank).ThenBy(item => item.Onset).ThenBy(item => item.Id))
        {
            if (result.Count == limit) break;
            var nearby = new[] { item.Judge / spacing - 1, item.Judge / spacing, item.Judge / spacing + 1 }
                .Where(accepted.ContainsKey).SelectMany(key => accepted[key]).ToArray();
            if (nearby.Any(note => note.Lane == item.Lane && Math.Abs(note.Frame - item.Judge) < spacing)
                || nearby.Count(note => Math.Abs(note.Frame - item.Judge) < chordWindow) >= maxChord) continue;
            Add(item.Judge, item.Lane);
            result.Add(item.Id);
        }
        return result.ToArray();

        void Add(int frame, int lane)
        {
            var key = frame / spacing;
            if (!accepted.TryGetValue(key, out var bucket)) accepted.Add(key, bucket = []);
            bucket.Add((frame, lane));
        }
    }
}
