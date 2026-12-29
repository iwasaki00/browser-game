using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed class AudioOutput(Action<WaveOutEvent, IWaveProvider>? initialize = null) : IDisposable
{
    private WaveOutEvent? device;
    private EditingStream? editing;
    private PreviewProvider? provider;
    private ComparePlayback? comparison;
    private DeviceStartPcm? stream;
    private FrameRange range;
    private int generation;
    private bool pausedBeforeStart, started;
    private double playbackRequestedAt;

    public event Action<Exception?, long>? Ended;
    public bool Active => device is not null;
    public bool Preparing { get; private set; }
    public bool Started => started;
    internal PlaybackDiagnostics? Diagnostics { get; private set; }
    public bool Paused => pausedBeforeStart || device?.PlaybackState == PlaybackState.Paused;
    internal void SetGain(float gain) { provider?.SetGain(gain); editing?.SetGain(gain); }
    public PreviewMode Mode { get; private set; }
    public int? Frame
    {
        get
        {
            if (device is null) return null;
            var deviceFrames = PlayedFrames;
            if (device.PlaybackState == PlaybackState.Playing && !started)
            {
                started = stream!.ReachedSong(deviceFrames);
                if (started) Diagnostics!.Record("device-reached-song", deviceFrames, songFrame: comparison?.Start ?? range.Start);
                else if (Diagnostics!.ElapsedMs - playbackRequestedAt > 2000)
                {
                    Diagnostics.Record("output-start-timeout", deviceFrames);
                    throw new TimeoutException("出力が曲頭まで進みません。出力先を確認し、再生を押し直してください。");
                }
            }
            var played = stream!.SongFrames(deviceFrames);
            var frame = editing?.FrameAt(played) ?? comparison?.PositionAt(played) ?? Math.Clamp(range.Start + (int)played, range.Start, range.End);
            Diagnostics!.Record("position", deviceFrames, songFrame: frame);
            return frame;
        }
    }
    private long PlayedFrames => device!.GetPosition() / device.OutputWaveFormat.BlockAlign;

    private PreviewProvider PreparePreview(PreviewMode mode, AudioTrack track, FrameRange selection, float gain, IReadOnlyList<NoteClip>? notes,
        bool preparedClip)
    {
        Stop();
        range = selection;
        Mode = mode;
        provider = new(track, range, gain, notes, preparedClip ? 0 : track.FramesFromMs(2), preserveSongStart: true);
        return provider;
    }

    internal Task<bool> StartEditingAsync(PreviewMode mode, AudioTrack track, FrameRange selection, float gain,
        double speed, bool preserve, bool loop, bool paused = false, int? seek = null)
    {
        if (speed == 1 && !loop) return StartAsync(mode, track, selection, gain, paused: paused);
        Stop();
        Mode = mode;
        range = selection;
        editing = new(track, range, gain, speed, preserve, loop, seek);
        return StartDevice(editing, paused, true);
    }

    public Task<bool> StartAsync(PreviewMode mode, AudioTrack track, FrameRange selection, float gain, IReadOnlyList<NoteClip>? notes = null,
        bool preparedClip = false, bool paused = false) => StartDevice(PreparePreview(mode, track, selection, gain, notes, preparedClip), paused, true);

    internal Task<bool> StartLengthAsync(ISampleProvider source, FrameRange selection)
    {
        Stop();
        Mode=PreviewMode.Monitor;
        range=selection;
        return StartDevice(source,false,true);
    }

    public Task<bool> StartPracticeAsync(Practice game)
    {
        Stop();
        Mode = PreviewMode.Monitor;
        range = new(game.First, game.End);
        return StartDevice(game, false, true);
    }

    public void StartComparison(ComparePlayback stream, bool paused = false)
    {
        Stop();
        comparison = stream;
        Mode = PreviewMode.Monitor;
        StartDevice(stream, paused, false).GetAwaiter().GetResult();
    }

    public Task<bool> StartComparisonAsync(ComparePlayback stream, bool paused = false)
    {
        Stop();
        comparison = stream;
        Mode = PreviewMode.Monitor;
        return StartDevice(stream, paused, true);
    }

    private async Task<bool> StartDevice(ISampleProvider source, bool paused, bool initializeOffUi)
    {
        var token = generation;
        var created = new WaveOutEvent { DesiredLatency = 60, NumberOfBuffers = 3 };
        var diagnostics = new PlaybackDiagnostics(comparison is null ? Mode.ToString() : "Comparison",
            source.WaveFormat.SampleRate, source.WaveFormat.Channels, comparison?.Start ?? range.Start, comparison?.End ?? range.End);
        Diagnostics = diagnostics;
        diagnostics.Record("preparation-start");
        Preparing = true;
        try
        {
            var pcm = source.ToWaveProvider16();
            var prepared = new DeviceStartPcm(pcm, () => created.GetPosition() / pcm.WaveFormat.BlockAlign,
                (kind, deviceFrame, bufferFrames) => diagnostics.Record(kind, deviceFrame, bufferFrames));
            diagnostics.Record("pcm-source-ready");
            void Initialize()
            {
                if (initialize is null) created.Init(prepared);
                else initialize(created, prepared);
                diagnostics.Record("device-initialized", detail: $"WinMM · {created.NumberOfBuffers} buffers / {created.DesiredLatency} ms");
            }
            if (initializeOffUi) await Task.Run(Initialize);
            else Initialize();
            if (token != generation) { created.Dispose(); return false; }
            stream = prepared;
            device = created;
            Preparing = false;
            device.PlaybackStopped += OnStopped;
            pausedBeforeStart = paused;
            if (!paused) RequestPlay("play-request");
            return true;
        }
        catch (Exception error)
        {
            diagnostics.Record("error", detail: error.Message);
            if (created != device) created.Dispose();
            if (token != generation) return false;
            Stop();
            throw;
        }
    }

    public void TogglePause()
    {
        if (device?.PlaybackState == PlaybackState.Playing)
        {
            device.Pause();
            Diagnostics!.Record("pause", PlayedFrames);
        }
        else if (device is not null) { pausedBeforeStart = false; RequestPlay("resume-request"); }
    }

    private void RequestPlay(string kind)
    {
        playbackRequestedAt = Diagnostics!.ElapsedMs;
        Diagnostics.Record(kind);
        device!.Play();
    }

    public ManualInput? Hit(int lane, int offset, double eventMs) => Mode == PreviewMode.Manual && device?.PlaybackState == PlaybackState.Playing
        && Frame is int frame && started
        ? provider?.RecordHit(lane, frame, offset, eventMs) : null;

    private void OnStopped(object? sender, StoppedEventArgs args)
    {
        if (sender != device) return;
        Diagnostics?.Record(args.Exception is null ? "device-ended" : "device-error", detail: args.Exception?.Message);
        var clipped = Stop();
        Ended?.Invoke(args.Exception, clipped);
    }

    public long Stop()
    {
        var old = device;
        var clipped = provider?.ClampedSamples ?? editing?.Clamped ?? 0;
        if (Preparing || old is not null) Diagnostics?.Record("stop");
        generation++;
        Preparing = false;
        pausedBeforeStart = false;
        device = null;
        stream = null;
        started = false;
        provider = null;
        editing = null;
        comparison = null;
        if (old is null) return clipped;
        old.PlaybackStopped -= OnStopped;
        old.Dispose();
        return clipped;
    }

    public void Dispose() => Stop();
}
