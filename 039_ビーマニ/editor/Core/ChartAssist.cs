namespace RhythmAudioLab;

public enum CandidateStatus { Pending, Adopted, Excluded }
public enum LanePolicy { Fixed, Cycle, PerSource, Manual }

public sealed record BeatGrid(int Origin = 0, int Division = 4, bool Snap = false, bool Visible = true, Meter Meter = Meter.Four, bool OriginConfirmed = false)
{
    public double Step(int rate, decimal bpm) => rate * 60d / (double)bpm * 4 / Division;
    public int Place(int frame, int rate, int length, decimal bpm)
    {
        if (!Snap) return frame;
        var step = Step(rate, bpm);
        var target = Math.Round(Origin + Math.Round((frame - Origin) / step, MidpointRounding.AwayFromZero) * step);
        return target >= 0 && target < length && Math.Abs(target - frame) <= rate / 2 ? (int)target : frame;
    }
}

public sealed record AssistOptions(FrameRange Range, int Sensitivity = 64, double MinGapMs = 85, double NoiseDb = -45,
    double PreMs = 8, double TailMs = 22, double MaxClipMs = 340, double FadeInMs = 2, double FadeOutMs = 14,
    LanePolicy LanePolicy = LanePolicy.Cycle, int Lane = 1, int[]? Cycle = null);
public sealed record AnalysisRun(int Id, string SourceId, int SourceOffset, AssistOptions Options, DateTimeOffset At,
    int Count, string Method = "envelope-rise-v1", decimal? Bpm = null, BeatGrid? Grid = null);
public sealed record NoteCandidate(int Id, string SourceId, int SourceOffset, int RunId, int Onset, FrameRange Cut, double Strength,
    int Lane, int Judge, int FadeIn, int FadeOut, bool Overlap, bool QuietTail, CandidateStatus Status = CandidateStatus.Pending,
    bool Edited = false, int? ChartNoteId = null)
{
    public bool ManualCreated { get; init; }
    public int? SplitFromId { get; init; }
}
public sealed record CandidateAction(DateTimeOffset At, string Action, int[] CandidateIds);
public sealed record AssistState(BeatGrid Grid, AnalysisRun[] Runs, NoteCandidate[] Candidates, CandidateAction[] History)
{
    public BuilderReport? Builder { get; init; }
    public MusicalSettings? Musical { get; init; }
    public static AssistState Empty { get; } = new(new(), [], [], []);
}

public static class ChartAssist
{
    public const int MaxCandidates = 6000;

    public static NoteCandidate[] Detect(AlignedTarget source, string sourceId, AssistOptions options, BeatGrid grid, decimal bpm,
        CancellationToken cancellation = default, OnsetEvidence? evidence = null)
    {
        var track = source.Track;
        ValidateOptions(options, track.Frames);
        ValidateGrid(grid, track.Frames);
        if (bpm is < 1 or > 999) throw new InvalidDataException("BPMは1〜999の範囲で指定してください。");
        var range = options.Range.Intersect(source.Coverage);
        if (range.Length < 1) throw new InvalidOperationException("解析範囲と分離WAVが重なっていません。");
        var hop = Math.Max(1, track.FramesFromMs(2));
        var first = Math.Max(source.Coverage.Start, range.Start - 20 * hop);
        var count = (range.End - first + hop - 1) / hop;
        var block = new double[count];
        var envelope = new double[count];
        var flux = new double[count];
        var floor = Math.Pow(10, options.NoiseDb / 20);
        double sum = 0, highest = 0;
        for (var i = 0; i < count; i++)
        {
            if ((i & 127) == 0) cancellation.ThrowIfCancellationRequested();
            var begin = first + i * hop;
            var end = Math.Min(begin + hop, range.End);
            double power = 0;
            for (var at = begin * track.Channels; at < end * track.Channels; at++)
                power += (double)track.Samples[at] * track.Samples[at];
            block[i] = power / ((end - begin) * track.Channels);
            sum += block[i] - (i >= 5 ? block[i - 5] : 0);
            envelope[i] = Math.Sqrt(Math.Max(0, sum) / 5);
            var prior = i >= 7 ? envelope[i - 7] : 0;
            var gain = envelope[i] - prior;
            if (envelope[i] >= floor && gain >= Math.Max(floor * 0.3, prior * 0.48))
                highest = Math.Max(highest, flux[i] = gain);
        }

        var threshold = Math.Max(floor * 0.42, highest * (0.20 - 0.185 * options.Sensitivity / 100));
        var spacing = Math.Max(1, track.FramesFromMs(options.MinGapMs));
        var peaks = new List<(int At, double Value)>();
        for (var i = 0; i < count; i++)
        {
            if ((i & 127) == 0) cancellation.ThrowIfCancellationRequested();
            if (flux[i] < threshold)
            {
                if(evidence!=null && i>=18 && i+1<count && flux[i]>=Math.Max(3*floor,threshold*.5)
                    && flux[i]>flux[i-1] && flux[i]>=flux[i+1])
                {
                    int at=Refine(i);
                    int j=(at-first)/hop;
                    bool quiet=j>=12 && at>=range.Start && at<range.End;
                    for(int k=j-12;quiet && k<j;k++)quiet=block[k]<=floor*floor;
                    if(quiet)evidence.Weak.Add((at,flux[i]));
                }
                continue;
            }
            var peak = i;
            var last = Math.Min(count - 1, i + 7);
            for (var j = i + 1; j <= last; j++)
                if (flux[j] > flux[peak]) peak = j;
            i = last;
            var onset = Refine(peak);
            if (onset < range.Start || onset >= range.End) continue;
            if (peaks.Count > 0 && onset - peaks[^1].At < spacing)
            {
                bool replace=flux[peak]>peaks[^1].Value;
                if(evidence!=null && onset-peaks[^1].At>=track.FramesFromMs(18))
                    evidence.Suppressed.Add(replace?peaks[^1].At:onset);
                if(replace)peaks[^1]=(onset,flux[peak]);
            }
            else peaks.Add((onset, flux[peak]));
        }

        int Refine(int peak)
        {
            var edge = Math.Max(floor, envelope[peak] * 0.15);
            var index = peak;
            while (index > Math.Max(0, peak - 15) && Math.Sqrt(block[index - 1]) >= edge) index--;
            var start = first + index * hop;
            var limit = Math.Min(range.End, start + hop);
            while (start < limit && Amplitude(track, start) < edge) start++;
            return Math.Min(start, range.End - 1);
        }

        var result = new List<NoteCandidate>(Math.Min(peaks.Count, MaxCandidates));
        for (var i = 0; i < Math.Min(peaks.Count, MaxCandidates); i++)
        {
            cancellation.ThrowIfCancellationRequested();
            var (onset, strength) = peaks[i];
            var next = i + 1 < peaks.Count ? peaks[i + 1].At : int.MaxValue;
            result.Add(MakeCandidate(source,sourceId,options,grid,bpm,onset,strength,i,next));
        }
        return result.ToArray();
    }

    internal static NoteCandidate MakeCandidate(AlignedTarget source,string sourceId,AssistOptions options,BeatGrid grid,
        decimal bpm,int onset,double strength,int i,int next)
    {
        var track=source.Track;
        var floor=Math.Pow(10,options.NoiseDb/20);
        var hop=Math.Max(1,track.FramesFromMs(2));
        var start = Math.Max(source.Coverage.Start, onset - track.FramesFromMs(options.PreMs));
        var limit = Math.Min(source.Coverage.End, onset + track.FramesFromMs(options.MaxClipMs));
        var quiet = FindQuiet(track, onset, limit, floor, hop);
        var end = quiet is int at ? Math.Min(limit, at + track.FramesFromMs(options.TailMs)) : limit;
        end = Math.Clamp(end, onset + 1, source.Coverage.End);
        var length = end - start;
        var lane = options.LanePolicy == LanePolicy.Cycle ? (options.Cycle ?? [1, 2, 3, 4, 5])[i % (options.Cycle?.Length ?? 5)] : options.Lane;
        if(lane==6)lane=0; // Scratch requires explicit manual placement.
        return new(0, sourceId, source.OffsetFrames, 0, onset, new(start, end), strength, lane,
            grid.Place(onset, track.Rate, track.Frames, bpm), Math.Min(length / 2, track.FramesFromMs(options.FadeInMs)),
            Math.Min(length / 2, track.FramesFromMs(options.FadeOutMs)), next < end, quiet is not null);

    }

    private static int? FindQuiet(AudioTrack track, int onset, int end, double floor, int hop)
    {
        var minimum = onset + track.FramesFromMs(35);
        var quietFrames = track.FramesFromMs(22);
        var runStart = -1;
        for (var at = minimum; at + hop <= end; at += hop)
        {
            double energy = 0;
            for (var i = at; i < at + hop; i++)
            {
                var value = Amplitude(track, i);
                energy += value * (double)value;
            }
            if (energy > floor * floor * hop) runStart = -1;
            else
            {
                if (runStart < 0) runStart = at;
                if (at + hop - runStart >= quietFrames) return runStart;
            }
        }
        return null;
    }

    private static float Amplitude(AudioTrack track, int frame)
    {
        var index = frame * track.Channels;
        return track.Channels == 1 ? Math.Abs(track.Samples[index]) : Math.Max(Math.Abs(track.Samples[index]), Math.Abs(track.Samples[index + 1]));
    }

    public static AudioTrack Preview(AudioTrack track, NoteCandidate item, float sourceGain = 1)
    {
        item.Cut.Validate(track.Frames);
        var note = new ChartNote(1, Math.Max(item.Lane, 1), item.Judge, item.Cut.Length, item.FadeIn, item.FadeOut, 1);
        var samples = new float[item.Cut.Length * track.Channels];
        for (var f = 0; f < item.Cut.Length; f++)
        {
            var gain = sourceGain * Reconstructor.Fade(note, f);
            for (var channel = 0; channel < track.Channels; channel++)
                samples[f * track.Channels + channel] = track.Samples[(item.Cut.Start + f) * track.Channels + channel] * gain;
        }
        return track with { Name = $"候補 #{item.Id}", Samples = samples };
    }

    public static AssistState Merge(AssistState state, AnalysisRun run, NoteCandidate[] found, int rate)
    {
        var keep = new List<NoteCandidate>();
        var matches = new List<NoteCandidate>();
        foreach (var item in state.Candidates)
        {
            var matchesScope = item.SourceId == run.SourceId && item.SourceOffset == run.SourceOffset && Contains(run.Options.Range, item.Onset);
            if (matchesScope) matches.Add(item);
            if (!matchesScope || item.Edited || item.Status != CandidateStatus.Pending) keep.Add(item);
        }
        matches.Sort((a, b) => a.Onset.CompareTo(b.Onset));
        var nextId = state.Candidates.Select(item => item.Id).Concat(state.History.SelectMany(item => item.CandidateIds)).DefaultIfEmpty().Max() + 1;
        var available = new HashSet<int>(matches.Select(item => item.Id));
        var tolerance = Math.Max(1, rate * 12 / 1000);
        var first = 0;
        foreach (var item in found)
        {
            while (first < matches.Count && matches[first].Onset < item.Onset - tolerance) first++;
            NoteCandidate? old = null;
            for (var i = first; i < matches.Count && matches[i].Onset <= item.Onset + tolerance; i++)
            {
                var candidate = matches[i];
                if (available.Contains(candidate.Id) && (old is null || Math.Abs(candidate.Onset - item.Onset) < Math.Abs(old.Onset - item.Onset))) old = candidate;
            }
            if (old is not null)
            {
                available.Remove(old.Id);
                if (old.Edited || old.Status != CandidateStatus.Pending) continue;
            }
            keep.Add(item with { Id = old?.Id ?? nextId++, RunId = run.Id });
        }
        if (keep.Count > MaxCandidates) throw new InvalidOperationException($"候補は{MaxCandidates}件までです。解析範囲や感度を絞ってください。");
        if (state.Runs.Length >= 2000) throw new InvalidOperationException("解析履歴が2,000件に達しました。");
        return state with { Candidates = keep.OrderBy(item => item.Onset).ThenBy(item => item.Id).ToArray(), Runs = [.. state.Runs, run] };
    }

    public static bool Contains(FrameRange range, int frame) => frame >= range.Start && frame < range.End;

    public static (AssistState State, ChartNote[] Notes, int NextId) Adopt(AssistState state, IReadOnlyList<ChartNote> notes, IReadOnlySet<int> ids,
        int nextId, IReadOnlyDictionary<string, AlignedTarget> sources, AudioTrack original)
    {
        var taken = state.Candidates.Where(item => ids.Contains(item.Id) && item.Status != CandidateStatus.Adopted).ToArray();
        if (taken.Length == 0) throw new InvalidOperationException("採用する保留または除外の候補を選んでください。");
        if (taken.Any(item => item.Lane == 0)) throw new InvalidOperationException("KEY未指定の候補があります。分割・手動追加した音は「切り出し編集」でKEYを選び、採用して反映してください。その他の候補は詳細編集でレーンを指定してください。");
        var existing = notes.Select(note => (note.SourceId, note.Lane, note.Start, note.Cut)).ToHashSet();
        var chart = new List<ChartNote>(notes);
        var mapped = new Dictionary<int, int>();
        nextId = Math.Max(nextId, notes.Select(note => note.Id).DefaultIfEmpty().Max() + 1);
        foreach (var item in taken)
        {
            if (!sources.TryGetValue(item.SourceId, out var source) || item.SourceOffset != source.OffsetFrames
                || item.Cut.Intersect(source.Coverage) != item.Cut)
                throw new InvalidOperationException($"候補 #{item.Id} の音源設定が変わりました。採用中の音源で再解析してください。");
            if (!existing.Add((item.SourceId, item.Lane, item.Judge, item.Cut)))
                throw new InvalidOperationException($"候補 #{item.Id} と同じ判定・KEY・切り抜き・音源のノートがあります。重複を外してください。");
            mapped.Add(item.Id, nextId);
            chart.Add(new(nextId++, item.Lane, item.Judge, item.Cut.Length, item.FadeIn, item.FadeOut, 1,
                item.Cut.Start - item.Judge, item.Cut.Start, SourceId: item.SourceId));
        }
        ClipCapacity.Measure(chart,original).Ensure();
        var next = state with { Candidates = state.Candidates.Select(item => mapped.TryGetValue(item.Id, out var id)
            ? item with { Status = CandidateStatus.Adopted, ChartNoteId = id } : item).ToArray() };
        return (Record(next, "採用", mapped.Keys), chart.ToArray(), nextId);
    }

    public static AssistState Record(AssistState state, string action, IEnumerable<int> ids) =>
        state with { History = [.. state.History.TakeLast(1999), new(DateTimeOffset.Now, action, ids.ToArray())] };

    public static string Density(IEnumerable<(int At, int Lane)> events, int rate)
    {
        var valid = events.Where(item => item.Lane > 0).OrderBy(item => item.At).ToArray();
        var exact = valid.GroupBy(item => item.At).ToArray();
        var chords = exact.Count(group => group.Select(item => item.Lane).Distinct().Count() > 1);
        var layered = exact.Count(group => group.GroupBy(item => item.Lane).Any(lane => lane.Count() > 1));
        var close = valid.GroupBy(item => item.Lane).Sum(lane =>
        {
            var frames = lane.Select(item => item.At).Distinct().ToArray();
            return frames.Skip(1).Where((at, i) => at - frames[i] < rate * 65 / 1000).Count();
        });
        return $"同時押し {chords}箇所 ／ 同時刻・同レーン {layered}箇所 ／ 同レーン65 ms未満 {close}箇所";
    }

    public static void ValidateOptions(AssistOptions options, int frames)
    {
        options.Range.Validate(frames);
        static bool Between(double value, double min, double max) => double.IsFinite(value) && value >= min && value <= max;
        if (options.Sensitivity is < 0 or > 100 || !Between(options.MinGapMs, 10, 2000) || !Between(options.NoiseDb, -90, -3)
            || !Between(options.PreMs, 0, 120) || !Between(options.TailMs, 0, 250) || !Between(options.MaxClipMs, 20, 2000)
            || !Between(options.FadeInMs, 0, 100) || !Between(options.FadeOutMs, 0, 250)
            || !Enum.IsDefined(options.LanePolicy) || options.Lane is < 0 or > 6
            || options.Lane == 0 && options.LanePolicy != LanePolicy.Manual
            || options.Cycle is { } cycle && (cycle.Length is < 1 or > 6 || cycle.Any(lane => lane is < 1 or > 6) || cycle.Distinct().Count() != cycle.Length))
            throw new InvalidDataException("解析パラメータの範囲が不正です。");
    }

    public static void ValidateGrid(BeatGrid grid, int frames)
    {
        if (!Enum.IsDefined(grid.Meter) || grid.Division is not (4 or 8 or 16) || grid.Origin < -frames || grid.Origin > frames)
            throw new InvalidDataException("拍グリッドが範囲外です。");
    }

    public static void Validate(AssistState state, int frames, int rate)
    {
        if (state.Musical is { } music && (!Enum.IsDefined(music.Mode) || music.Bars is not (1 or 2 or 4 or 8)
            || music.Sources is null || music.Pins is null || music.Sources.Values.Any(x=>!Enum.IsDefined(x))
            || music.Drums?.Values.Any(b=>b==null || string.IsNullOrWhiteSpace(b.Group) || !DrumMap.Roles.Contains(b.Role) || b.Key is <0 or >6)==true
            || music.Pins.Values.Any(x=>x is <1 or >5)))
            throw new InvalidDataException("音色・音階の設定を確認してください。");
        ValidateGrid(state.Grid ?? throw new InvalidDataException("拍グリッドがありません。"), frames);
        if (state.Candidates is null || state.Runs is null || state.History is null
            || state.Candidates.Length > MaxCandidates || state.Runs.Length > 2000 || state.History.Length > 2000)
            throw new InvalidDataException("譜面アシストの保存件数が不正です。");
        var runs = new Dictionary<int, AnalysisRun>();
        foreach (var run in state.Runs)
        {
            if (run is null || run.Id is < 1 or > 2000 || run.Options is null || !runs.TryAdd(run.Id, run)
                || string.IsNullOrWhiteSpace(run.SourceId) || run.Count is < 0 or > MaxCandidates || run.Bpm is < 1 or > 999)
                throw new InvalidDataException("解析履歴が不正です。");
            ValidateOptions(run.Options, frames);
            if (run.Grid is { } grid) ValidateGrid(grid, frames);
        }
        var ids = new HashSet<int>();
        foreach (var item in state.Candidates)
        {
            if (item is null || item.Id is < 1 or > 20_000_000 || !ids.Add(item.Id)
                || !runs.TryGetValue(item.RunId, out var run) || item.SourceId != run.SourceId || item.SourceOffset != run.SourceOffset
                || item.Onset < 0 || item.Onset >= frames || item.Judge < 0 || item.Judge >= frames
                || Math.Abs((long)item.Cut.Start - item.Judge) > rate || item.Lane is < 0 or > 6 || !Enum.IsDefined(item.Status)
                || !double.IsFinite(item.Strength) || item.Strength < 0 || item.FadeIn < 0 || item.FadeOut < 0
                || item.FadeIn + (long)item.FadeOut > item.Cut.Length || (item.Status == CandidateStatus.Adopted) != (item.ChartNoteId is > 0))
                throw new InvalidDataException("保存されたノート候補が不正です。");
            item.Cut.Validate(frames);
        }
        if (state.History.Any(item => item is null || item.CandidateIds is null || item.CandidateIds.Length > MaxCandidates
            || item.CandidateIds.Any(id => id is < 1 or > 20_000_000)))
            throw new InvalidDataException("候補編集の履歴が不正です。");
    }
}
