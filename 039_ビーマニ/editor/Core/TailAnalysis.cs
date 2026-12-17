namespace RhythmAudioLab;

public sealed record TailCheck(NoteCandidate Item, int? Next, int Limit, int SuggestedEnd, double BeforeRms,
    double EndRms, double AfterRms, double ExtraEnergy, SignalLevel Level, string[] Reasons)
{
    public bool Review => Reasons.Length > 0;
    public bool Crosses(int end) => Next is int next && end > next;
    public NoteCandidate Propose(AudioTrack source, int? extraMs, int startDeltaMs = 0, int fadeDeltaMs = 0)
    {
        var cut = Item.Cut;
        int start = Math.Clamp(cut.Start + source.FramesFromMs(startDeltaMs), 0, Math.Min(cut.End - 1, Math.Max(cut.Start, Item.Onset)));
        int end = extraMs is int ms ? Math.Clamp(cut.End + source.FramesFromMs(ms), cut.End, Limit) : SuggestedEnd;
        int fade = Math.Clamp(Item.FadeOut + source.FramesFromMs(fadeDeltaMs), 0, Math.Max(0, end-start-Item.FadeIn));
        if (start + Item.FadeIn > end) throw new InvalidOperationException("切り抜きがフェードより短いため、開始位置を戻してください。");
        return Item with { Cut = new(start,end), FadeOut = fade, Overlap = Crosses(end) };
    }
}

public static class TailAnalysis
{
    public static TailCheck Inspect(AudioTrack source, FrameRange coverage, NoteCandidate item, int? next,
        AudioTrack key, bool overlaps)
    {
        var cut = item.Cut;
        cut.Validate(source.Frames);
        if (coverage.Intersect(cut) != cut) throw new ArgumentException("分離音源の有効範囲を確認してください。");
        int step = Math.Max(1, source.FramesFromMs(10));
        double Energy(int start, int end)
        {
            double energy = 0;
            for (int i=start*source.Channels; i<end*source.Channels; i++)
                energy += (double)source.Samples[i] * source.Samples[i];
            return energy / source.Channels;
        }
        double Rms(int start, int end) => end <= start ? 0 : Math.Sqrt(Energy(start,end)/(end-start));
        var level = SignalLevel.Measure(key.Samples);
        double before = Rms(Math.Max(coverage.Start, cut.Start-step), cut.Start);
        double edge = Rms(Math.Max(cut.Start, cut.End-step), cut.End);
        double inside = Energy(cut.Start, cut.End);
        double threshold = Math.Max(.0005, Math.Sqrt(inside/cut.Length)*.10);
        int until = Math.Min(coverage.End, Math.Min(cut.End + source.FramesFromMs(100),
            (next ?? coverage.End) - (next.HasValue ? source.FramesFromMs(5) : 0)));
        int suggested = cut.End;
        // Stop at the first quiet window: don't jump across a gap to an unrelated attack.
        if (edge >= threshold && inside > 0)
            for (int a = cut.End; a < until; a += step)
            {
                int b = Math.Min(a+step, until);
                if (Rms(a,b) < threshold) break;
                suggested = b;
            }
        double extra = inside > 0 ? Energy(cut.End, suggested)/inside : 0;
        // The measured post-cut level may contain another attack. Only the extension stops before it.
        double after = Rms(cut.End, Math.Min(coverage.End, cut.End + step*2));
        var reasons = new List<string>();
        if (extra >= .04 && suggested-cut.End >= step)
            reasons.Add(cut.Length < source.FramesFromMs(100) ? "短音・余韻の切断疑い" : "余韻の切断疑い");
        else suggested = cut.End;
        if (next < cut.End) reasons.Add("次の発音と重複");
        if (overlaps) reasons.Add("採用音と重複");
        if (level.Peak == 0) reasons.Add("無音");
        else if (level.Rms < .001) reasons.Add("極小音量");
        else if (level.Peak < .07 && level.Rms < .0225) reasons.Add("補正が大きい音");
        if (key.Samples.Take(key.Channels).Concat(key.Samples.TakeLast(key.Channels)).Any(x => Math.Abs(x) >= .05))
            reasons.Add("境界の段差");
        return new(item,next,coverage.End,suggested,before,edge,after,extra,level,reasons.ToArray());
    }

    public static ChartNote Recut(ChartNote note, NoteCandidate proposal, int rate)
    {
        // Preserve any intentional difference between chart playback and source time.
        int shift = note.TimingOffset + proposal.Cut.Start - note.Cut.Start;
        if (Math.Abs((long)shift)>rate) throw new InvalidOperationException("判定位置と切り抜き位置の差を1秒以内にしてください。");
        return note with { CutStart=proposal.Cut.Start, Length=proposal.Cut.Length, TimingOffset=shift,
            FadeIn=proposal.FadeIn, FadeOut=proposal.FadeOut };
    }

    public static (AssistState State, ChartNote[] Notes) Apply(AssistState state, ChartNote[] notes,
        NoteCandidate proposal, AlignedTarget source)
    {
        var original=state.Candidates.Single(c=>c.Id==proposal.Id);
        var cut=proposal.Cut;
        cut.Validate(source.Track.Frames);
        if (cut.Intersect(source.Coverage)!=cut || original.SourceOffset!=source.OffsetFrames ||
            proposal.SourceId!=original.SourceId || proposal.FadeIn<0 || proposal.FadeOut<0 ||
            proposal.FadeIn+(long)proposal.FadeOut>cut.Length)
            throw new InvalidOperationException("音源やフェードの範囲を確認してください。");
        int rate=source.Track.Rate;
        ChartNote[] updated=notes;
        if (original.ChartNoteId is int id)
        {
            var note=notes.Single(n=>n.Id==id);
            if (note.SourceId!=original.SourceId) throw new InvalidOperationException("割り当て音源を確認してください。");
            var replacement=Recut(note,proposal,rate);
            updated=notes.Select(n=>n.Id==id ? replacement : n).ToArray();
            if (updated.Sum(n=>(long)n.Length)>rate*90L) throw new InvalidOperationException("切り抜き合計が90秒を超えます。延長を短くしてください。");
        }
        if (Math.Abs((long)cut.Start-original.Judge)>rate)
            throw new InvalidOperationException("判定位置と切り抜き位置の差を1秒以内にしてください。");
        var changed=original with { Cut=cut, FadeIn=proposal.FadeIn, FadeOut=proposal.FadeOut, Edited=true,
            QuietTail=original.QuietTail && cut.End==original.Cut.End, Overlap=proposal.Overlap };
        var next=state with { Candidates=state.Candidates.Select(c=>c.Id==original.Id ? changed : c).ToArray() };
        return (ChartAssist.Record(next,"音の長さ・余韻を変更",[original.Id]),updated);
    }

    public static float CommonGain(AudioTrack current, IEnumerable<AudioTrack> tracks, bool boost)
    {
        var level=SignalLevel.Measure(current.Samples);
        float peak=tracks.Select(t=>SignalLevel.Measure(t.Samples).Peak).Append(level.Peak).Max();
        return Math.Min(peak>0 ? .95f/peak : 1, NoteAudition.PreviewGain(level,boost));
    }
}
