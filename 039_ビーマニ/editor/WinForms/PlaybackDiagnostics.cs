using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed class PlaybackDiagnostics(string name, int rate, int channels, int selectionStart, int selectionEnd)
{
    private readonly long origin = Stopwatch.GetTimestamp();
    private readonly object gate = new();
    private readonly List<PlaybackEvent> events = [];
    private double lastPositionMs = double.NegativeInfinity;

    internal double ElapsedMs => Stopwatch.GetElapsedTime(origin).TotalMilliseconds;

    internal void Record(string kind, long? deviceFrame = null, int? bufferFrames = null, int? songFrame = null, string? detail = null)
    {
        lock (gate)
        {
            var time = ElapsedMs;
            if (kind == "position")
            {
                if (time - lastPositionMs < 100) return;
                lastPositionMs = time;
            }
            if (events.Count >= 256)
            {
                var index = events.FindIndex(item => item.Kind == "position");
                events.RemoveAt(index >= 0 ? index : 0);
            }
            events.Add(new(time, kind, deviceFrame, bufferFrames, songFrame, detail));
        }
    }

    internal object Snapshot()
    {
        lock (gate)
            return new { name, rate, channels, selectionStart, selectionEnd, clock = "Stopwatch elapsed milliseconds", events = events.ToArray() };
    }

    internal bool Saw(string kind) { lock (gate) return events.Exists(item => item.Kind == kind); }

    internal void Save(IWin32Window owner)
    {
        using var picker = new SaveFileDialog { Filter = "診断 JSON (*.json)|*.json", FileName = "playback-diagnostics.json" };
        if (picker.ShowDialog(owner) == DialogResult.OK) StudyJson.Save(picker.FileName, Snapshot());
    }

    private sealed record PlaybackEvent(double TimeMs, string Kind, long? DeviceFrame, int? BufferFrames, int? SongFrame, string? Detail);
}
