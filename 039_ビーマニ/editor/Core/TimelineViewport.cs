namespace RhythmAudioLab;

public enum TimelineFollow { Smooth, Page, None }

public static class TimelineViewport
{
    public static int SampleAt(double fraction, int first, int span, int frames) =>
        Math.Clamp(first + (int)Math.Round(fraction * span), 0, Math.Max(0, frames - 1));

    public static int Follow(int sample, int first, int span, int frames, TimelineFollow mode)
    {
        var position = mode switch
        {
            TimelineFollow.Smooth => sample - (int)(span * .30),
            TimelineFollow.Page when sample < first || sample >= first + span => sample,
            _ => first
        };
        return Math.Clamp(position, 0, Math.Max(0, frames - span));
    }

    public static FrameRange Playback(int? selected, int first, int span, int frames, bool loop, bool fromView)
    {
        var start = Math.Clamp(selected ?? (loop || fromView ? first : 0), 0, frames - 1);
        var end = !loop ? frames : start >= first && start < first + span ? Math.Min(frames, first + span) : Math.Min(frames, start + span);
        return new(start, end);
    }
}
