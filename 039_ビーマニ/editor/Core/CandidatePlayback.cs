namespace RhythmAudioLab;

public sealed class CandidatePlayback
{
    public readonly record struct Pulse(int Id, float Intensity, bool IsChartNote = false);

    private readonly record struct Onset(int Id, int Frame);
    private readonly Onset[] ordered;
    private readonly int fadeFrames;
    private readonly bool chartNotes;
    private int earliest;

    public CandidatePlayback(IEnumerable<NoteCandidate> candidates, string sourceId, int sourceOffset, int rate, int firstFrame)
        : this(candidates.Where(item => item.SourceId == sourceId && item.SourceOffset == sourceOffset)
            .Select(item => new Onset(item.Id, item.Onset)), rate, firstFrame, false) { }

    public static CandidatePlayback ForAdopted(Reconstruction mix, int firstFrame) => new(
        mix.Clips.Where(clip => clip.HasAssignedAudio && clip.Playback.Intersect(mix.Original.Extent).Length > 0)
            .Select(clip => new Onset(clip.Note.Id, Math.Max(0, clip.Playback.Start))), mix.Original.Rate, firstFrame, true);

    private CandidatePlayback(IEnumerable<Onset> onsets, int rate, int firstFrame, bool chartNotes)
    {
        ordered = onsets.OrderBy(item => item.Frame).ToArray();
        fadeFrames = Math.Max(1, rate * 150 / 1000);
        earliest = firstFrame;
        this.chartNotes = chartNotes;
    }

    public void ResumeFrom(int frame) => earliest = frame + 1;

    public IEnumerable<Pulse> At(int frame)
    {
        var start = Math.Max(earliest, frame - fadeFrames + 1);
        var lo = 0;
        var hi = ordered.Length;
        while (lo < hi)
        {
            var mid = lo + (hi - lo) / 2;
            if (ordered[mid].Frame < start) lo = mid + 1;
            else hi = mid;
        }
        for (var index = lo; index < ordered.Length && ordered[index].Frame <= frame; index++)
            yield return new(ordered[index].Id, 1f - (frame - ordered[index].Frame) / (float)fadeFrames, chartNotes);
    }
}
