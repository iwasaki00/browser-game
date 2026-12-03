using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed class AudioOutput : IDisposable
{
    private WaveOutEvent? device;
    private PreviewProvider? provider;
    private ComparePlayback? comparison;
    private FrameRange range;

    public event Action<Exception?, long>? Ended;
    public bool Active => device is not null;
    public bool Paused => device?.PlaybackState == PlaybackState.Paused;
    public PreviewMode Mode { get; private set; }
    public int? Frame
    {
        get
        {
            if (device is null) return null;
            var played = device.GetPosition() / device.OutputWaveFormat.BlockAlign;
            return comparison?.PositionAt(played) ?? Math.Clamp(range.Start + (int)played, range.Start, range.End);
        }
    }

    public void Start(PreviewMode mode, AudioTrack track, FrameRange selection, float gain, IReadOnlyList<NoteClip>? notes = null)
    {
        Stop();
        range = selection;
        Mode = mode;
        provider = new(track, range, gain, notes, track.FramesFromMs(2));
        StartDevice(provider);
    }

    public void StartComparison(ComparePlayback stream, bool paused = false)
    {
        Stop();
        comparison = stream;
        StartDevice(stream, paused);
    }

    private void StartDevice(ISampleProvider stream, bool paused = false)
    {
        var created = new WaveOutEvent { DesiredLatency = 60, NumberOfBuffers = 3 };
        device = created;
        device.PlaybackStopped += OnStopped;
        try
        {
            device.Init(stream.ToWaveProvider16());
            device.Play();
            if (paused) device.Pause();
        }
        catch
        {
            Stop();
            throw;
        }
    }

    public void TogglePause()
    {
        if (device?.PlaybackState == PlaybackState.Playing) device.Pause();
        else if (Paused) device!.Play();
    }

    public ManualInput? Hit(int lane, int offset, double eventMs) => Mode == PreviewMode.Manual && device?.PlaybackState == PlaybackState.Playing && Frame is int frame
        ? provider?.RecordHit(lane, frame, offset, eventMs) : null;

    private void OnStopped(object? sender, StoppedEventArgs args)
    {
        if (sender != device) return;
        var clipped = Stop();
        Ended?.Invoke(args.Exception, clipped);
    }

    public long Stop()
    {
        var old = device;
        var clipped = provider?.ClampedSamples ?? 0;
        device = null;
        provider = null;
        comparison = null;
        if (old is null) return clipped;
        old.PlaybackStopped -= OnStopped;
        old.Dispose();
        return clipped;
    }

    public void Dispose() => Stop();
}
