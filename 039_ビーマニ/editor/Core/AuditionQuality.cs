namespace RhythmAudioLab;

// Compare like channels. Regions are half-open and relative to each WAV.
public sealed record AuditionQuality(int Start, int End, float EntryStep, float ExitStep,
    float LargestInsideStep, int StepFrame, int LargeSteps, double CutRms, double? Following20MsRms, double? Following20To80MsRms)
{
    public bool CheckBoundary => Math.Max(EntryStep, ExitStep) >= .05f;

    public static AuditionQuality Inspect(AudioTrack audio, int start, int end)
    {
        new FrameRange(start, end).Validate(audio.Frames);
        float Jump(int frame)
        {
            float jump = 0;
            for (int ch = 0; ch < audio.Channels; ch++)
            {
                int index = frame * audio.Channels + ch;
                float left = frame == 0 ? 0 : audio.Samples[index - audio.Channels];
                float right = frame == audio.Frames ? 0 : audio.Samples[index];
                jump = Math.Max(jump, Math.Abs(right - left));
            }
            return jump;
        }
        double? Rms(int a, int b)
        {
            b = Math.Min(b, audio.Frames);
            if (a >= b) return null;
            double energy = 0;
            for (int i = a * audio.Channels; i < b * audio.Channels; i++)
                energy += (double)audio.Samples[i] * audio.Samples[i];
            return Math.Sqrt(energy / ((b - a) * audio.Channels));
        }
        float max = 0;
        int count = 0, at = -1;
        for (int i = start + 1; i < end; i++)
        {
            float step = Jump(i);
            if (step > max) { max = step; at = i; }
            if (step >= .05f) count++;
        }
        int next = end + audio.FramesFromMs(20);
        return new(start, end, Jump(start), Jump(end), max, at, count,
            Rms(start, end)!.Value, Rms(end, next), Rms(next, end + audio.FramesFromMs(80)));
    }
}
