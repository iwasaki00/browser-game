using NAudio.Wave;

namespace RhythmAudioLab;

public enum PreviewMode { Original, Background, Auto, Manual, Monitor, Stem, Adopted }

public sealed class PreviewProvider : ISampleProvider
{
    private readonly AudioTrack audio;
    private readonly FrameRange range;
    private readonly IReadOnlyList<NoteClip> notes;
    private readonly List<(NoteClip Clip, int Start)> hits = [];
    private int next;
    private readonly object gate = new();
    private volatile float gain;
    private readonly int edgeFade;
    private readonly bool preserveSongStart;
    private long clamped;

    public PreviewProvider(AudioTrack audio, FrameRange range, float gain, IReadOnlyList<NoteClip>? manualNotes = null,
        int edgeFade = 0, bool preserveSongStart = false)
    {
        range.Validate(audio.Frames);
        this.audio = audio;
        this.range = range;
        this.gain = gain;
        this.edgeFade = Math.Clamp(edgeFade, 0, (range.Length - 1) / 2);
        this.preserveSongStart = preserveSongStart;
        notes = manualNotes ?? [];
        next = range.Start;
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(audio.Rate, audio.Channels);
    }

    public WaveFormat WaveFormat { get; }
    public long ClampedSamples => Interlocked.Read(ref clamped);
    public void SetGain(float value) => gain = value;

    public (int Id, int Error, int QueueDelay)? Hit(int lane, int audibleFrame)
    {
        var input = RecordHit(lane, audibleFrame, 0, 0);
        return input.NoteId is int id ? (id, audibleFrame - input.ReferenceFrame!.Value, Math.Max(0, input.WriteFrame - audibleFrame)) : null;
    }

    public ManualInput RecordHit(int lane, int audibleFrame, int offset, double eventMs)
    {
        lock (gate)
        {
            var nearest = notes.Where(clip => clip.Note.Lane == lane && clip.Note.Start >= range.Start && clip.Note.Start < range.End
                    && hits.All(hit => hit.Clip != clip))
                .MinBy(clip => Math.Abs((long)clip.Note.Start - audibleFrame));
            if (nearest is null || Math.Abs((long)nearest.Note.Start - audibleFrame) > audio.FramesFromMs(180) || next >= range.End)
                return new(lane, eventMs, audibleFrame, next, null, null, null);
            int Schedule(NoteClip layer) => Math.Clamp(next + offset + layer.Note.TimingOffset, next, range.End);
            var layers = notes.Where(clip => clip.Note.Lane == lane && clip.Note.Start == nearest.Note.Start && hits.All(hit => hit.Clip != clip)).ToArray();
            foreach (var layer in layers) hits.Add((layer, Schedule(layer)));
            return new(lane, eventMs, audibleFrame, next, nearest.Note.Id, nearest.Note.Start, Schedule(nearest),
                layers.Length <= 1 ? null : layers.Select(layer => layer.Note.Id).ToArray(), nearest.Note.TimingOffset);
        }
    }

    public int Read(float[] buffer, int offset, int count)
    {
        lock (gate)
        {
            var channels = audio.Channels;
            var volume = gain;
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
                var duration = range.End - 1 - frame;
                if (!preserveSongStart || range.Start > 0) duration = Math.Min(frame - range.Start, duration);
                var edge = edgeFade > 0 && duration < edgeFade ? duration / (float)edgeFade : 1;
                for (var c = 0; c < channels; c++)
                {
                    var i = offset + (frame - next) * channels + c;
                    var sample = buffer[i] * volume * edge;
                    if (Math.Abs(sample) > 1) Interlocked.Increment(ref clamped);
                    buffer[i] = Math.Clamp(sample, -1, 1);
                }
            }
            next = end;
            return sampleCount;
        }
    }
}

// Prime the device queue with silence while keeping PCM frame zero intact.
public sealed class PreviewLeadIn(ISampleProvider source, int frames) : ISampleProvider
{
    private int remaining = checked(frames * source.WaveFormat.Channels);
    public WaveFormat WaveFormat => source.WaveFormat;
    public long SongFrames(long deviceFrames) => Math.Max(0, deviceFrames - frames);
    public bool ReachedSong(long deviceFrames) => deviceFrames >= frames;

    public int Read(float[] buffer, int offset, int count)
    {
        var silence = Math.Min(remaining, count);
        Array.Clear(buffer, offset, silence);
        remaining -= silence;
        return silence + (count > silence ? source.Read(buffer, offset + silence, count - silence) : 0);
    }
}
