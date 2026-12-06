using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed class AudioOutput(Action<WaveOutEvent, IWaveProvider>? initialize = null) : IDisposable
{
    private WaveOutEvent? device;
    private PreviewProvider? provider;
    private ComparePlayback? comparison;
    private PreviewLeadIn? leadIn;
    private FrameRange range;
    private int generation;
    private bool pausedBeforeStart;

    public event Action<Exception?, long>? Ended;
    public bool Active => device is not null;
    public bool Preparing { get; private set; }
    public bool Paused => pausedBeforeStart || device?.PlaybackState == PlaybackState.Paused;
    public PreviewMode Mode { get; private set; }
    public int? Frame
    {
        get
        {
            if (device is null) return null;
            var played = leadIn!.SongFrames(PlayedFrames);
            return comparison?.PositionAt(played) ?? Math.Clamp(range.Start + (int)played, range.Start, range.End);
        }
    }
    private long PlayedFrames => device!.GetPosition() / device.OutputWaveFormat.BlockAlign;

    private PreviewProvider PreparePreview(PreviewMode mode, AudioTrack track, FrameRange selection, float gain, IReadOnlyList<NoteClip>? notes)
    {
        Stop();
        range = selection;
        Mode = mode;
        provider = new(track, range, gain, notes, track.FramesFromMs(2), preserveSongStart: true);
        return provider;
    }

    public Task<bool> StartAsync(PreviewMode mode, AudioTrack track, FrameRange selection, float gain, IReadOnlyList<NoteClip>? notes = null) =>
        StartDevice(PreparePreview(mode, track, selection, gain, notes), false, true);

    public void StartComparison(ComparePlayback stream, bool paused = false)
    {
        Stop();
        comparison = stream;
        StartDevice(stream, paused, false).GetAwaiter().GetResult();
    }

    public Task<bool> StartComparisonAsync(ComparePlayback stream, bool paused = false)
    {
        Stop();
        comparison = stream;
        return StartDevice(stream, paused, true);
    }

    private async Task<bool> StartDevice(ISampleProvider stream, bool paused, bool initializeOffUi)
    {
        const int latencyMs = 60;
        var token = generation;
        var created = new WaveOutEvent { DesiredLatency = latencyMs, NumberOfBuffers = 3 };
        var prepared = new PreviewLeadIn(stream, (int)Math.Ceiling(stream.WaveFormat.SampleRate * latencyMs / 1000d));
        Preparing = true;
        try
        {
            void Initialize()
            {
                var pcm = prepared.ToWaveProvider16();
                if (initialize is null) created.Init(pcm);
                else initialize(created, pcm);
            }
            if (initializeOffUi) await Task.Run(Initialize);
            else Initialize();
            if (token != generation) { created.Dispose(); return false; }
            leadIn = prepared;
            device = created;
            Preparing = false;
            device.PlaybackStopped += OnStopped;
            pausedBeforeStart = paused;
            if (!paused) device.Play();
            return true;
        }
        catch (Exception)
        {
            if (created != device) created.Dispose();
            if (token != generation) return false;
            Stop();
            throw;
        }
    }

    public void TogglePause()
    {
        if (device?.PlaybackState == PlaybackState.Playing) device.Pause();
        else if (device is not null) { pausedBeforeStart = false; device.Play(); }
    }

    public ManualInput? Hit(int lane, int offset, double eventMs) => Mode == PreviewMode.Manual && device?.PlaybackState == PlaybackState.Playing
        && leadIn!.ReachedSong(PlayedFrames) && Frame is int frame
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
        generation++;
        Preparing = false;
        pausedBeforeStart = false;
        device = null;
        leadIn = null;
        provider = null;
        comparison = null;
        if (old is null) return clipped;
        old.PlaybackStopped -= OnStopped;
        old.Dispose();
        return clipped;
    }

    public void Dispose() => Stop();
}
