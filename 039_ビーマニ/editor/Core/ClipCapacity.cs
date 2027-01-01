namespace RhythmAudioLab;

// Reconstruction owns one interleaved float[] per chart note. Budget the actual
// aggregate PCM, independently of song duration and of the Web PCM16 package.
public readonly record struct ClipCapacity(int Count, long Frames, int Rate, int Channels)
{
    public const long MaxBytes = 160L * 1024 * 1024;
    public static long FrameLimit(int channels) => MaxBytes / (sizeof(float) * channels);
    public static ClipCapacity Measure(IEnumerable<ChartNote> notes, AudioTrack song)
        => new(notes.Count(), notes.Sum(n => (long)n.Length), song.Rate, song.Channels);
    public string Summary => $"反映後 {Count:N0} / {Reconstructor.MaxNotes:N0} ノート　切り抜き合計 {Frames/(double)Rate:F3} 秒\n"
        + $"キー音のメモリ {Frames*Channels*sizeof(float)/1048576d:F2} / {MaxBytes/1048576} MiB";
    public string? Limit
    {
        get
        {
            var problems=new List<string>();
            if(Count>Reconstructor.MaxNotes) problems.Add($"ノート数が上限を{Count-Reconstructor.MaxNotes}件超えています。");
            if(Frames>FrameLimit(Channels)) problems.Add($"キー音のメモリ上限を超えています。この形式では合計{FrameLimit(Channels)/(double)Rate:F2}秒までです。");
            return problems.Count==0?null:string.Join(" ",problems);
        }
    }
    public void Ensure()
    {
        if(Limit is {} reason) throw new InvalidOperationException(reason+" 対象を減らすか、切り出し範囲を見直してください。");
    }
}
