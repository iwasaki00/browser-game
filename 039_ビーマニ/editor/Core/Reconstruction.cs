namespace RhythmAudioLab;

public sealed record ChartNote(int Id, int Lane, int Start, int Length, int FadeIn, int FadeOut, float Gain, int TimingOffset = 0)
{
    public int PlaybackStart => Start + TimingOffset;
    public FrameRange Cut => new(Start, Start + Length);
}

public sealed record NoteClip(ChartNote Note, AudioTrack Audio)
{
    public FrameRange At(int start) => new(start, start + Audio.Frames);
    public FrameRange Playback => At(Note.PlaybackStart);
}

public sealed record TrackLevels(float Original = 1, float Target = 1, float Removal = 1);
public sealed record Comparison(double MaxAbsoluteError, double RmsError, float OriginalPeak, float BackgroundPeak, float AutoPeak, long AutoOver, long Samples);

public sealed record Reconstruction(AudioTrack Original, AudioTrack Background, AudioTrack Auto,
    IReadOnlyList<NoteClip> Clips, int MissingTargetFrames, float ClipEdgePeak)
{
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
    public const int MaxNotes = 300;

    public static Reconstruction Build(AudioTrack original, AlignedTarget? target, IReadOnlyList<ChartNote> notes, TrackLevels levels)
    {
        if (notes.Count > MaxNotes || notes.Sum(note => (long)note.Length) > original.Rate * 90L)
            throw new ArgumentException("ノートは300件、切り抜き長の合計は90秒以下にしてください。");
        if (notes.Select(note => note.Id).Distinct().Count() != notes.Count)
            throw new ArgumentException("ノートIDが重複しています。");
        var rate = original.Rate;
        var channels = original.Channels;
        var sumWeights = new float[original.Frames];
        var coverage = new float[original.Frames];
        foreach (var note in notes)
        {
            note.Cut.Validate(original.Frames);
            if (note.Lane is < 1 or > 6 || note.FadeIn < 0 || note.FadeOut < 0 || !float.IsFinite(note.Gain) || note.Gain is < 0 or > 1)
                throw new ArgumentException("ノートのレーン、フェードまたは音量が範囲外です。");
            for (var i = 0; i < note.Length; i++)
            {
                var frame = note.Start + i;
                var weight = Fade(note, i);
                sumWeights[frame] += weight;
                coverage[frame] = Math.Max(coverage[frame], weight);
            }
        }

        var reference = original with { Samples = Scale(original.Samples, levels.Original) };
        // Accumulate the same float clip samples that preview and export use, then subtract once.
        var accumulator = new double[reference.Samples.Length];
        var clips = new List<NoteClip>(notes.Count);
        var edge = 0f;
        foreach (var note in notes)
        {
            var samples = new float[note.Length * channels];
            for (var i = 0; target is not null && i < note.Length; i++)
            {
                var frame = note.Start + i;
                if (sumWeights[frame] == 0) continue;
                var gain = levels.Original * levels.Target * levels.Removal * coverage[frame] * (Fade(note, i) / sumWeights[frame]);
                for (var c = 0; c < channels; c++)
                {
                    var songIndex = frame * channels + c;
                    var value = target.Track.Samples[songIndex] * gain;
                    samples[i * channels + c] = value;
                    accumulator[songIndex] += value;
                    if (i == 0 || i == note.Length - 1) edge = Math.Max(edge, Math.Abs(value));
                }
            }
            clips.Add(new(note, new($"note-{note.Id:D4}", rate, channels, samples)));
        }

        var background = new float[reference.Samples.Length];
        for (var i = 0; i < background.Length; i++)
        {
            background[i] = (float)(reference.Samples[i] - accumulator[i]);
            accumulator[i] = background[i];
        }
        foreach (var clip in clips)
        {
            var intersection = clip.Playback.Intersect(original.Extent);
            for (var frame = intersection.Start; frame < intersection.End; frame++)
            for (var c = 0; c < channels; c++)
                accumulator[frame * channels + c] += clip.Audio.Samples[(frame - clip.Playback.Start) * channels + c];
        }

        var auto = new float[reference.Samples.Length];
        for (var i = 0; i < auto.Length; i++) auto[i] = (float)accumulator[i];
        var missing = 0;
        var available = target?.Coverage ?? new FrameRange(0, 0);
        for (var frame = 0; frame < original.Frames; frame++)
            if (coverage[frame] > 0 && (frame < available.Start || frame >= available.End)) missing++;
        return new(reference, original with { Name = "background", Samples = background },
            original with { Name = "auto", Samples = auto }, clips, missing, edge);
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

    private static float Fade(ChartNote note, int index)
    {
        var rise = note.FadeIn == 0 ? 1 : index / (float)note.FadeIn;
        var fall = note.FadeOut == 0 ? 1 : (note.Length - 1 - index) / (float)note.FadeOut;
        return Math.Min(1, Math.Min(rise, fall)) * note.Gain;
    }
}
