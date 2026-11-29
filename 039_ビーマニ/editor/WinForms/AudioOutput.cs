using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed class AudioOutput : IDisposable
{
    private WaveOutEvent? device;
    private PreviewProvider? provider;
    private FrameRange range;

    public event Action<Exception?, long>? Ended;
    public bool Active => device is not null;
    public bool Paused => device?.PlaybackState == PlaybackState.Paused;
    public PreviewMode Mode { get; private set; }
    public int? Frame => device is null ? null : Math.Clamp(range.Start + (int)(device.GetPosition() / provider!.WaveFormat.BlockAlign), range.Start, range.End);

    public void Start(PreviewMode mode, AudioTrack track, FrameRange selection, float gain, IReadOnlyList<NoteClip>? notes = null)
    {
        Stop();
        range = selection;
        Mode = mode;
        provider = new(track, range, gain, notes, track.FramesFromMs(2));
        var created = new WaveOutEvent { DesiredLatency = 60, NumberOfBuffers = 3 };
        device = created;
        device.PlaybackStopped += OnStopped;
        try
        {
            device.Init(provider);
            device.Play();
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

    public (int Id, int Error, int QueueDelay)? Hit(int lane) => Mode == PreviewMode.Manual && device?.PlaybackState == PlaybackState.Playing && Frame is int frame
        ? provider?.Hit(lane, frame) : null;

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
        if (old is null) return clipped;
        old.PlaybackStopped -= OnStopped;
        old.Dispose();
        return clipped;
    }

    public void Dispose() => Stop();
}
