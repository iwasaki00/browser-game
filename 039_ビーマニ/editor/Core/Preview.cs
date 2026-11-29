using NAudio.Wave;

namespace RhythmAudioLab;

public enum PreviewMode { Original, Background, Auto, Manual, Monitor }

public sealed class PreviewProvider : ISampleProvider
{
    private readonly AudioTrack audio;
    private readonly FrameRange range;
    private readonly IReadOnlyList<NoteClip> notes;
    private readonly List<(NoteClip Clip, int Start)> hits = [];
    private int next;
    private readonly object gate = new();
    private readonly float gain;
    private readonly int edgeFade;
    private long clamped;

    public PreviewProvider(AudioTrack audio, FrameRange range, float gain, IReadOnlyList<NoteClip>? manualNotes = null, int edgeFade = 0)
    {
        range.Validate(audio.Frames);
        this.audio = audio;
        this.range = range;
        this.gain = gain;
        this.edgeFade = Math.Clamp(edgeFade, 0, (range.Length - 1) / 2);
        notes = manualNotes ?? [];
        next = range.Start;
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(audio.Rate, audio.Channels);
    }

    public WaveFormat WaveFormat { get; }
    public long ClampedSamples => Interlocked.Read(ref clamped);

    public (int Id, int Error, int QueueDelay)? Hit(int lane, int audibleFrame)
    {
        lock (gate)
        {
            if (next >= range.End) return null;
            var nearest = notes.Where(clip => clip.Note.Lane == lane && clip.Playback.Start >= range.Start && clip.Playback.Start < range.End
                    && hits.All(hit => hit.Clip != clip))
                .MinBy(clip => Math.Abs((long)clip.Playback.Start - audibleFrame));
            if (nearest is null || Math.Abs((long)nearest.Playback.Start - audibleFrame) > audio.FramesFromMs(180)) return null;
            hits.Add((nearest, next));
            return (nearest.Note.Id, audibleFrame - nearest.Playback.Start, Math.Max(0, next - audibleFrame));
        }
    }

    public int Read(float[] buffer, int offset, int count)
    {
        lock (gate)
        {
            var channels = audio.Channels;
            var end = Math.Min(range.End, next + count / channels);
            var sampleCount = (end - next) * channels;
            Array.Copy(audio.Samples, next * channels, buffer, offset, sampleCount);
            foreach (var (clip, start) in hits)
            {
                var span = clip.At(start).Intersect(new(next, end));
                for (var frame = span.Start; frame < span.End; frame++)
                for (var c = 0; c < channels; c++)
                    buffer[offset + (frame - next) * channels + c] += clip.Audio.Samples[(frame - start) * channels + c];
            }
            for (var frame = next; frame < end; frame++)
            {
                var duration = Math.Min(frame - range.Start, range.End - 1 - frame);
                var edge = edgeFade > 0 && duration < edgeFade ? duration / (float)edgeFade : 1;
                for (var c = 0; c < channels; c++)
                {
                    var i = offset + (frame - next) * channels + c;
                    var sample = buffer[i] * gain * edge;
                    if (Math.Abs(sample) > 1) Interlocked.Increment(ref clamped);
                    buffer[i] = Math.Clamp(sample, -1, 1);
                }
            }
            next = end;
            return sampleCount;
        }
    }
}
