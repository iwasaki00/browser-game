using NAudio.Wave;

namespace RhythmAudioLab;

/// <summary>Feeds silence until WinMM reports playback progress, then submits the untouched song start at a buffer boundary.</summary>
public sealed class DeviceStartPcm(IWaveProvider source, Func<long> playedFrames, Action<string, long, int>? trace = null) : IWaveProvider
{
    private long sentFrames;
    private long songStart = -1;
    private bool firstSignal;
    public WaveFormat WaveFormat => source.WaveFormat;
    public long? SongStartFrame => Interlocked.Read(ref songStart) is var start && start >= 0 ? start : null;

    public long SongFrames(long played) => SongStartFrame is long start ? Math.Max(0, played - start) : 0;
    public bool ReachedSong(long played) => SongStartFrame is long start && played >= start;

    public int Read(byte[] buffer, int offset, int count)
    {
        var block = WaveFormat.BlockAlign;
        if (count == 0) return 0;
        if (count % block != 0) throw new ArgumentException("出力の読み取りサイズがフレーム境界にありません。", nameof(count));
        if (sentFrames == 0) trace?.Invoke("first-buffer-request", 0, count / block);
        if (songStart < 0)
        {
            // The first callback is a request to fill the queue. It is not evidence of output.
            var played = sentFrames == 0 ? 0 : playedFrames();
            if (played >= count / block)
            {
                Interlocked.Exchange(ref songStart, sentFrames);
                trace?.Invoke("device-progress-confirmed", played, count / block);
                trace?.Invoke("song-buffer-start", sentFrames, count / block);
            }
            else
            {
                Array.Clear(buffer, offset, count);
                sentFrames += count / block;
                return count;
            }
        }
        var read = source.Read(buffer, offset, count);
        if (read == 0) trace?.Invoke("source-end", sentFrames, 0);
        if (!firstSignal)
        {
            // AudioOutput wraps the converted PCM16 stream, so this sees the bytes given to WinMM.
            for (var i = 0; i < read; i++)
            {
                if (buffer[offset + i] == 0) continue;
                firstSignal = true;
                trace?.Invoke("first-nonzero-pcm", sentFrames + i / block, read / block);
                break;
            }
        }
        sentFrames += read / block;
        return read;
    }
}
