namespace RhythmAudioLab;

public sealed record ChartNote(int Id, int Lane, int Start, int Length, int FadeIn, int FadeOut, float Gain, int TimingOffset = 0,
    int? CutStart = null, float Removal = 1, string? SourceId = null)
{
    public int PlaybackStart => Start + TimingOffset;
    public FrameRange Cut => new(CutStart ?? Start, (CutStart ?? Start) + Length);
}

public sealed record NoteClip(ChartNote Note, AudioTrack Audio, string? ResolvedSourceId = null, bool HasAssignedAudio = true)
{
    public FrameRange At(int start) => new(start, start + Audio.Frames);
    public FrameRange Playback => At(Note.PlaybackStart);
}

public sealed record TrackLevels(float Original = 1, float Target = 1, float Removal = 1);
public sealed record Comparison(double MaxAbsoluteError, double RmsError, float OriginalPeak, float BackgroundPeak, float AutoPeak, long AutoOver, long Samples);

public sealed record Reconstruction(AudioTrack Original, AudioTrack Background, AudioTrack Auto,
    IReadOnlyList<NoteClip> Clips, int MissingTargetFrames, float ClipEdgePeak, int CrossStemOverlapFrames = 0, int IdenticalStemsMerged = 0)
{
    public GameLength? GameLength { get; init; }
    public int GameOrigin { get; init; }
    public NoteClip[] InitialKeys { get; init; } = [];
    public Comparison Compare(FrameRange range)
    {
        range.Validate(Original.Frames);
        var first = range.Start * Original.Channels;
        var end = range.End * Original.Channels;
        double max = 0, squared = 0;
        float originalPeak = 0, backgroundPeak = 0, autoPeak = 0;
        long over = 0;
        for (var i = first; i < end; i++)
        {
            var difference = (double)Original.Samples[i] - Auto.Samples[i];
            max = Math.Max(max, Math.Abs(difference));
            squared += difference * difference;
            originalPeak = Math.Max(originalPeak, Math.Abs(Original.Samples[i]));
            backgroundPeak = Math.Max(backgroundPeak, Math.Abs(Background.Samples[i]));
            var amplitude = Math.Abs(Auto.Samples[i]);
            autoPeak = Math.Max(autoPeak, amplitude);
            if (amplitude > 1) over++;
        }
        return new(max, Math.Sqrt(squared / (end - first)), originalPeak, backgroundPeak, autoPeak, over, end - first);
    }
}

public static class Reconstructor
{
    public const int MaxNotes = 2000;

    public static Reconstruction Build(AudioTrack original, AlignedTarget? target, IReadOnlyList<ChartNote> notes, TrackLevels levels)
        => BuildParts(original, notes, levels, _ => new("legacy", target, 1));

    public static Reconstruction BuildStems(AudioTrack original, IReadOnlyList<LoadedStem> stems, bool fullMix,
        IReadOnlyList<ChartNote> notes, TrackLevels levels)
    {
        var byId = stems.ToDictionary(item => item.Spec.Id);
        if (notes.Any(note => note.SourceId is { } id && id != StemLibrary.OriginalId && !byId.ContainsKey(id)))
            throw new ArgumentException("登録されていない音源を参照するノートがあります。");
        var active = stems.Where(item => item.Spec.Active).ToDictionary(item => item.Spec.Group, StringComparer.OrdinalIgnoreCase);
        var raw = new MixPart(StemLibrary.OriginalId, new(original, original.Extent, 0), 1);
        var library = stems.ToDictionary(item => item.Spec.Id, item => new MixPart(item.Spec.Id,
            item.Spec.IncludeInBackground ? item.Aligned : null, item.Spec.Gain * (item.Spec.Invert ? -1 : 1)));
        MixPart Resolve(ChartNote note)
        {
            if (fullMix || note.SourceId == StemLibrary.OriginalId) return raw;
            if (note.SourceId is null)
            {
                var first = stems.FirstOrDefault(item => item.Spec.Active);
                return first is null ? new("unassigned", null, 0) : library[first.Spec.Id];
            }
            var assigned = byId[note.SourceId];
            return library[active[assigned.Spec.Group].Spec.Id];
        }
        return BuildParts(original, notes, levels, Resolve);
    }

    private sealed record MixPart(string Id, AlignedTarget? Target, float Gain);

    private static Reconstruction BuildParts(AudioTrack original, IReadOnlyList<ChartNote> notes, TrackLevels levels,
        Func<ChartNote, MixPart> resolve)
    {
        if (notes.Count > MaxNotes || notes.Sum(note => (long)note.Length) > original.Rate * 90L)
            throw new ArgumentException($"ノートは{MaxNotes}件、切り抜き長の合計は90秒以下にしてください。");
        if (notes.Select(note => note.Id).Distinct().Count() != notes.Count)
            throw new ArgumentException("ノートIDが重複しています。");
        var rate = original.Rate;
        var channels = original.Channels;
        foreach (var note in notes)
        {
            note.Cut.Validate(original.Frames);
            if (note.Id <= 0 || note.Id == int.MaxValue || note.Start < 0 || note.Start >= original.Frames || note.Lane is < 1 or > 6
                || Math.Abs((long)note.TimingOffset) > original.Rate || note.FadeIn < 0 || note.FadeOut < 0
                || !float.IsFinite(note.Gain) || note.Gain is < 0 or > 1 || !float.IsFinite(note.Removal) || note.Removal is < 0 or > 1)
                throw new ArgumentException("ノートのレーン、フェードまたは音量が範囲外です。");
        }
        var reference = original with { Samples = Scale(original.Samples, levels.Original) };
        if (notes.Count == 0) return new(reference, reference with { Name = "background" }, reference with { Name = "auto" }, [], 0, 0);
        var accumulator = new double[reference.Samples.Length];
        var clips = new List<NoteClip>(notes.Count);
        var coverage = new float[original.Frames];
        var sumWeights = new float[original.Frames];
        var contributors = new byte[original.Frames];
        var missingFrames = new bool[original.Frames];
        var resolved = notes.Select(note => (Note: note, Source: resolve(note))).ToArray();
        var parts = resolved.GroupBy(item => item.Source.Id).ToDictionary(group => group.Key, group => group.Select(item => item.Note.Cut).ToArray());
        var canonical = new List<List<MixPart>>();
        var keys = new Dictionary<string, string>();
        var merged = 0;
        foreach (var part in resolved.Select(item => item.Source).DistinctBy(part => part.Id))
        {
            var duplicate = canonical.FirstOrDefault(group => group.All(candidate => SameInOverlap(candidate, part, parts, channels)));
            if (duplicate is null) { canonical.Add([part]); keys.Add(part.Id, part.Id); }
            else { keys.Add(part.Id, duplicate[0].Id); duplicate.Add(part); merged++; }
        }
        var edge = 0f;
        var cross = 0;
        foreach (var group in resolved.GroupBy(item => keys[item.Source.Id]))
        {
            Array.Clear(sumWeights);
            Array.Clear(coverage);
            foreach (var (note, source) in group)
            {
                var span = source.Target?.Coverage ?? default;
                for (var i = 0; i < note.Length; i++)
                {
                    var frame = note.Cut.Start + i;
                    var weight = Fade(note, i) * Math.Abs(source.Gain);
                    if (weight == 0) continue;
                    if (frame < span.Start || frame >= span.End)
                    {
                        missingFrames[frame] |= source.Target is not null || source.Id is "legacy" or "unassigned";
                        continue;
                    }
                    if (sumWeights[frame] == 0 && ++contributors[frame] == 2) cross++;
                    sumWeights[frame] += weight;
                    coverage[frame] = Math.Max(coverage[frame], weight);
                }
            }
            foreach (var (note, source) in group)
            {
                var samples = new float[note.Length * channels];
                if (source.Target is { } target)
                for (var i = 0; i < note.Length; i++)
                {
                    var frame = note.Cut.Start + i;
                    if (sumWeights[frame] == 0 || frame < target.Coverage.Start || frame >= target.Coverage.End) continue;
                    var gain = Share(levels, coverage[frame], sumWeights[frame], Fade(note, i) * source.Gain);
                    for (var c = 0; c < channels; c++)
                    {
                        var songIndex = frame * channels + c;
                        var value = target.Track.Samples[songIndex] * gain;
                        samples[i * channels + c] = value;
                        accumulator[songIndex] += value;
                        if (i == 0 || i == note.Length - 1) edge = Math.Max(edge, Math.Abs(value));
                    }
                }
                clips.Add(new(note, new($"note-{note.Id:D4}", rate, channels, samples), source.Id == "legacy" ? null : source.Id,
                    source.Target is { } assigned && assigned.Coverage.Intersect(note.Cut).Length > 0));
            }
        }

        var background = new float[reference.Samples.Length];
        for (var i = 0; i < background.Length; i++)
        {
            background[i] = (float)(reference.Samples[i] - accumulator[i]);
            accumulator[i] = background[i];
        }
        var byNote = clips.ToDictionary(clip => clip.Note.Id);
        var orderedClips = notes.Select(note => byNote[note.Id]).ToArray();
        foreach (var clip in orderedClips)
        {
            var intersection = clip.Playback.Intersect(original.Extent);
            for (var frame = intersection.Start; frame < intersection.End; frame++)
            for (var c = 0; c < channels; c++)
                accumulator[frame * channels + c] += clip.Audio.Samples[(frame - clip.Playback.Start) * channels + c];
        }

        var auto = new float[reference.Samples.Length];
        for (var i = 0; i < auto.Length; i++) auto[i] = (float)accumulator[i];
        return new(reference, original with { Name = "background", Samples = background },
            original with { Name = "auto", Samples = auto }, orderedClips, missingFrames.Count(value => value), edge, cross, merged);
    }

    private static bool SameInOverlap(MixPart first, MixPart second, IReadOnlyDictionary<string, FrameRange[]> slices, int channels)
    {
        if (first.Target is not { } a || second.Target is not { } b || Math.Sign(first.Gain) != Math.Sign(second.Gain)) return false;
        var common = a.Coverage.Intersect(b.Coverage);
        var found = false;
        foreach (var left in slices[first.Id])
        foreach (var right in slices[second.Id])
        {
            var span = left.Intersect(right).Intersect(common);
            if (span.Length <= 0) continue;
            var start = span.Start * channels;
            var count = span.Length * channels;
            var firstSamples = a.Track.Samples.AsSpan(start, count);
            if (!firstSamples.SequenceEqual(b.Track.Samples.AsSpan(start, count))) return false;
            found |= firstSamples.IndexOfAnyExcept(0f) >= 0;
        }
        return found;
    }

    public static float[] Scale(float[] samples, float gain)
    {
        if (gain == 1) return samples;
        var scaled = new float[samples.Length];
        for (var i = 0; i < samples.Length; i++) scaled[i] = samples[i] * gain;
        return scaled;
    }

    public static float Peak(AudioTrack track)
    {
        var peak = 0f;
        foreach (var sample in track.Samples) peak = Math.Max(peak, Math.Abs(sample));
        return peak;
    }

    internal static float Share(TrackLevels levels,float max,float sum,float weight) =>
        levels.Original * levels.Target * levels.Removal * max * (weight / sum);

    internal static float Fade(ChartNote note, int index)
    {
        var rise = note.FadeIn == 0 ? 1 : index / (float)note.FadeIn;
        var fall = note.FadeOut == 0 ? 1 : (note.Length - 1 - index) / (float)note.FadeOut;
        return Math.Min(1, Math.Min(rise, fall)) * note.Gain * note.Removal;
    }
}
