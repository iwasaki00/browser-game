namespace RhythmAudioLab;

public readonly record struct SignalLevel(float Peak, double Rms)
{
    public static SignalLevel Measure(ReadOnlySpan<float> samples)
    {
        float peak = 0;
        double sum = 0;
        foreach (var sample in samples)
        {
            peak = Math.Max(peak, Math.Abs(sample));
            sum += (double)sample * sample;
        }
        return new(peak, samples.IsEmpty ? 0 : Math.Sqrt(sum / samples.Length));
    }

    public static string Db(double linear) => linear == 0 ? "−∞ dBFS" : $"{20 * Math.Log10(linear):F1} dBFS";
}

public sealed record NoteAudition(AudioTrack Source, AudioTrack Clip, FrameRange Cut, int? Onset, int FadeIn, int FadeOut, int PlayAt)
{
    public SignalLevel SourceLevel { get; } = SignalLevel.Measure(Source.Samples.AsSpan(Cut.Start * Source.Channels, Cut.Length * Source.Channels));
    public SignalLevel ClipLevel { get; } = SignalLevel.Measure(Clip.Samples);

    public float Gain(bool boost) => PreviewGain(ClipLevel, boost);

    public static float PreviewGain(SignalLevel level, bool boost)
    {
        var peak = level.Peak;
        if (peak == 0) return 1;
        var requested = boost ? (float)Math.Min(Math.Clamp(.28 / peak, 1, 4), Math.Clamp(.09 / level.Rms, 1, 4)) : 1;
        return Math.Min(.95f / peak, requested);
    }

    public AudioTrack WithOriginal(AudioTrack original, FrameRange range, bool boost)
    {
        range.Validate(original.Frames);
        var data = original.Samples.AsSpan(range.Start * original.Channels, range.Length * original.Channels).ToArray();
        for (var index = 0; index < data.Length; index++) data[index] *= .55f;
        var gain = Gain(boost);
        var overlap = range.Intersect(new(PlayAt, PlayAt + Clip.Frames));
        for (var frame = overlap.Start; frame < overlap.End; frame++)
            for (var channel = 0; channel < original.Channels; channel++)
                data[(frame - range.Start) * original.Channels + channel] += Clip.Samples[(frame - PlayAt) * Clip.Channels + channel] * gain;
        var peak = SignalLevel.Measure(data).Peak;
        if (peak > .95f)
            for (var index = 0; index < data.Length; index++) data[index] *= .95f / peak;
        return original with { Name = "候補音＋周辺の原曲", Samples = data };
    }
}
