using NAudio.Wave;

namespace RhythmAudioLab;

public sealed record Audition(string Name, AudioTrack Track, string LevelGroup = "");

public sealed class ComparePlayback : ISampleProvider
{
    private readonly IReadOnlyList<Audition> tracks;
    private readonly FrameRange range;
    private readonly float[] gains, current, from;
    private readonly int blendFrames, edgeFrames;
    private readonly object gate = new();
    private int selected, blendPosition, frame, segmentStart;
    private bool looped;
    public WaveFormat WaveFormat { get; }
    public int Start { get; }
    public int End => range.End;
    public bool Loop { get; }

    public ComparePlayback(IReadOnlyList<Audition> tracks, FrameRange range, int start, int selected, bool loop, bool normalize, float volume)
    {
        var first = tracks[0].Track;
        range.Validate(first.Frames);
        if (tracks.Any(item => item.Track.Rate != first.Rate || item.Track.Channels != first.Channels || item.Track.Frames != first.Frames))
            throw new ArgumentException("比較音源は同じサンプルグリッドが必要です。");
        if (start < range.Start || start >= range.End || selected < 0 || selected >= tracks.Count) throw new ArgumentOutOfRangeException(nameof(start));
        this.tracks = tracks;
        this.range = range;
        this.selected = selected;
        Loop = loop;
        frame = segmentStart = Start = start;
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(first.Rate, first.Channels);
        blendFrames = Math.Max(2, first.FramesFromMs(15));
        edgeFrames = Math.Min(first.FramesFromMs(3), (range.Length - 1) / 2);
        blendPosition = blendFrames;
        gains = MatchLevels(tracks, range, normalize, volume);
        current = new float[tracks.Count];
        from = new float[tracks.Count];
        current[selected] = 1;
    }

    public static float[] MatchLevels(IReadOnlyList<Audition> tracks, FrameRange range, bool normalize, float volume)
    {
        var levels = tracks.Select(item => SignalStats.Of(item.Track, range)).ToArray();
        var referenceRms = tracks.Select((item, index) => (item.LevelGroup, levels[index].Rms)).GroupBy(item => item.LevelGroup)
            .ToDictionary(group => group.Key, group => group.Where(item => item.Rms > 0.00001).Select(item => item.Rms).DefaultIfEmpty(0).Min());
        var gains = levels.Select((level, i) => normalize && level.Rms > 0.00001 ? (float)(referenceRms[tracks[i].LevelGroup] / level.Rms) : 1).ToArray();
        var peak = levels.Select((level, i) => level.Peak * gains[i]).Max();
        var master = peak > 0.999 / Math.Max(volume, 0.00001) ? (float)(0.999 / peak) : volume;
        return gains.Select(gain => gain * master).ToArray();
    }

    public void Switch(int index)
    {
        if ((uint)index >= tracks.Count) throw new ArgumentOutOfRangeException(nameof(index));
        lock (gate)
        {
            if (index == selected) return;
            current.CopyTo(from, 0);
            selected = index;
            blendPosition = 0;
        }
    }

    public int PositionAt(long playedFrames)
    {
        var offset = Start - range.Start + Math.Max(0, playedFrames);
        return Loop ? range.Start + (int)(offset % range.Length) : (int)Math.Min(range.End, range.Start + offset);
    }

    public int Read(float[] buffer, int offset, int count)
    {
        lock (gate)
        {
            var channels = WaveFormat.Channels;
            var written = 0;
            while (written + channels <= count)
            {
                if (frame == range.End)
                {
                    if (!Loop) break;
                    frame = segmentStart = range.Start;
                    looped = true;
                }
                if (blendPosition < blendFrames)
                {
                    var x = ++blendPosition / (float)blendFrames;
                    for (var i = 0; i < current.Length; i++) current[i] = from[i] * (1 - x) + (i == selected ? x : 0);
                }
                var distance = range.End - 1 - frame;
                if (segmentStart > 0 || looped) distance = Math.Min(frame - segmentStart, distance);
                var edge = edgeFrames == 0 ? 1 : Math.Min(1, distance / (float)edgeFrames);
                for (var c = 0; c < channels; c++)
                {
                    double sample = 0;
                    for (var i = 0; i < tracks.Count; i++)
                        if (current[i] != 0) sample += tracks[i].Track.Samples[frame * channels + c] * current[i] * gains[i];
                    buffer[offset + written++] = (float)(sample * edge);
                }
                frame++;
            }
            return written;
        }
    }
}

public sealed record SignalStats(double Rms, float Peak, long Clipped, double MaxDifference, double RmsDifference)
{
    public static SignalStats Of(AudioTrack track, FrameRange range, AudioTrack? reference = null)
    {
        range.Validate(track.Frames);
        double squares = 0, errorSquares = 0, maxDifference = 0;
        float peak = 0;
        long clipped = 0;
        var first = range.Start * track.Channels;
        var count = range.Length * track.Channels;
        for (var i = first; i < first + count; i++)
        {
            var sample = track.Samples[i];
            squares += (double)sample * sample;
            var magnitude = Math.Abs(sample);
            peak = Math.Max(peak, magnitude);
            if (magnitude > 1) clipped++;
            if (reference is null) continue;
            var difference = (double)sample - reference.Samples[i];
            maxDifference = Math.Max(maxDifference, Math.Abs(difference));
            errorSquares += difference * difference;
        }
        return new(Math.Sqrt(squares / count), peak, clipped, maxDifference, Math.Sqrt(errorSquares / count));
    }
}
