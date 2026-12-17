namespace RhythmAudioLab;

public enum ArrangementScope { Pending, Adopted, Both, Selection }
public enum ArrangementStyle { Rhythm, Easy, Balance, Pattern, Spread, Hybrid }
public sealed record ArrangementOptions(decimal Bpm, int Origin, int Beats = 4,
    ArrangementScope Scope = ArrangementScope.Pending, ArrangementStyle Style = ArrangementStyle.Balance,
    bool Scratch = false, bool IncludeManual = false, int Variant = 0, Meter Meter = Meter.Four, bool OriginConfirmed = false);

public sealed record LaneChange(int? CandidateId, int? NoteId, int Frame, int Before, int After, bool Eligible, string Reason);

public sealed record ArrangementPlan(ArrangementOptions Options, LaneChange[] Rows, int Conflicts, string Density, PatternReport Pattern)
{
    public LaneQuality Adopted => LaneQuality.Measure(Rows, true);
    public LaneQuality All => LaneQuality.Measure(Rows, false);
    public int Moved => Rows.Count(x => x.Before != x.After);
    public (AssistState State, ChartNote[] Notes) Apply(AssistState state, ChartNote[] notes)
    {
        if (Conflicts > 0) throw new InvalidOperationException("同時刻・同レーンの重複を整理してください。");
        var changes = Rows.Where(x => x.Eligible && x.Before != x.After).ToArray();
        var candidates = changes.Where(x => x.CandidateId.HasValue).ToDictionary(x => x.CandidateId!.Value);
        var chart = changes.Where(x => x.NoteId.HasValue).ToDictionary(x => x.NoteId!.Value);
        var next = state with
        {
            Grid = state.Grid with { Origin = Options.Origin, Meter = Options.Meter, OriginConfirmed = Options.OriginConfirmed },
            Candidates = state.Candidates.Select(c => candidates.TryGetValue(c.Id, out var row) ? c with { Lane = row.After } : c).ToArray()
        };
        return (ChartAssist.Record(next, "拍ごとのレーン配置", candidates.Keys),
            chart.Count == 0 ? notes : notes.Select(n => chart.TryGetValue(n.Id, out var row) ? n with { Lane = row.After } : n).ToArray());
    }
}

public static class BeatArrangement
{
    // Candidate and chart IDs have separate namespaces. A linked note is counted just once.
    public static ArrangementPlan Preview(AssistState state, ChartNote[] notes, int rate, ArrangementOptions options,
        IReadOnlySet<int>? selected = null, int? selectedNote = null, IReadOnlyDictionary<int,Attack>? sounds = null)
    {
        if (rate <= 0 || options.Bpm is < 1 or > 999 || options.Beats is not (1 or 4 or 8 or 16 or 32) || !Enum.IsDefined(options.Meter))
            throw new ArgumentException("BPM・拍の単位を確認してください。");
        var linked = state.Candidates.Where(c => c.ChartNoteId.HasValue).ToDictionary(c => c.ChartNoteId!.Value);
        var events = new List<LaneChange>();
        foreach (var note in notes)
        {
            var c = linked.GetValueOrDefault(note.Id);
            Add(c, note.Id, note.Start, note.Lane, c is null || c.Edited || c.Lane != note.Lane);
        }
        foreach (var c in state.Candidates.Where(c => c.Status == CandidateStatus.Pending))
            Add(c, null, c.Judge, c.Lane, c.Edited);
        void Add(NoteCandidate? c, int? note, int frame, int lane, bool manual)
        {
            var target = options.Scope switch
            {
                ArrangementScope.Pending => note is null,
                ArrangementScope.Adopted => note.HasValue,
                ArrangementScope.Selection => c is null ? selectedNote == note : selected?.Contains(c.Id) == true,
                _ => true
            };
            var reason = !target ? "対象外" : manual && !options.IncludeManual ? "手動保護"
                : lane == 6 && !options.Scratch ? "SCR保護" : "";
            events.Add(new(c?.Id, note, frame, lane, lane, reason == "", reason));
        }

        var rows = events.OrderBy(x => x.Frame).ThenBy(x => x.Eligible).ThenBy(x => x.CandidateId).ToArray();
        var patterns = new RhythmPatterns(rows,state,notes,rate,options,sounds);
        var step = rate * 60d / (double)options.Bpm * options.Meter.Pulse();
        var group = options.Beats==1 ? 1 : options.Beats/4 * options.Meter.Pulses();
        var used = new int[7];
        var local = new int[7];
        var last = Enumerable.Repeat(-1L * rate, 7).ToArray();
        int previous = 1 + (2 + options.Variant) % 5, conflicts = 0;
        long block = long.MinValue;
        var taken = new HashSet<int>();
        for (int i = 0; i < rows.Length; i++)
        {
            var row = rows[i];
            if (i == 0 || row.Frame != rows[i - 1].Frame) taken.Clear();
            var beat = (row.Frame - (double)options.Origin) / step;
            var section = (long)Math.Floor((beat + .08) / group);
            if (section != block) { block = section; Array.Clear(local); }
            var lane = row.Before;
            if (row.Eligible)
            {
                var nearest = Math.Round(beat);
                int phase = (int)((section % 5 + 5 + options.Variant) % 5);
                int preferred = Math.Abs(beat - nearest) <= .12
                    ? ((long)nearest % options.Meter.Pulses() % 2 == 0 ? 1 : 3)
                    : new[] { 2, 4, 5 }[(phase + local[2] + local[4] + local[5]) % 3];
                preferred = 1 + (preferred - 1 + options.Variant % 5) % 5;
                double Score(int key)
                {
                    var gap = (row.Frame - last[key]) / (double)rate;
                    var repeated = gap < .065 ? 100 : gap < .15 ? 8 : 0;
                    var distance = Math.Abs(key - previous);
                    var rhythm = key == preferred ? 0 : 1;
                    var spread = used[key] * .55 + local[key] * 1.6;
                    var tie = (key + phase) % 5 * .05;
                    return repeated + tie + (options.Style switch
                    {
                        ArrangementStyle.Pattern or ArrangementStyle.Spread or ArrangementStyle.Hybrid => patterns.Cost(i,key,rows,preferred) + distance * .35 + Math.Min(2,spread * .05),
                        ArrangementStyle.Rhythm => rhythm * 18 + local[key] * .2,
                        ArrangementStyle.Easy => distance * 1.7 + spread + (key == previous ? 2 : 0),
                        _ => rhythm * 3 + spread + distance * .45
                    });
                }
                lane = Enumerable.Range(1, options.Scratch ? 6 : 5).Where(k => !taken.Contains(k))
                    .OrderBy(Score).FirstOrDefault();
                if (lane == 0) { conflicts++; rows[i] = row with { Reason = "空きなし" }; continue; }
                rows[i] = row with { After = lane, Reason = lane == row.Before ? "維持" : "移動" };
            }
            if (lane == 0) continue;
            if (!taken.Add(lane) && row.NoteId.HasValue && rows.Take(i).Any(x => x.NoteId.HasValue && x.Frame == row.Frame && x.After == lane))
                conflicts++;
            local[lane]++;
            used[lane]++;
            last[lane] = row.Frame;
            previous = lane;
        }
        if (conflicts == 0 && options.Style is ArrangementStyle.Spread or ArrangementStyle.Hybrid)
            patterns.Distribute(rows, rate, options.Style);
        return new(options, rows, conflicts, ChartAssist.Density(rows.Select(x => (x.Frame, x.After)), rate), patterns.Report(rows));
    }
}
