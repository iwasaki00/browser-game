namespace RhythmAudioLab;

public static class DemoAudio
{
    public static (AudioTrack Original, AudioTrack Target, ChartNote[] Notes) Create()
    {
        const int rate = 48000;
        var times = new[] { 0.5, 1, 1.5, 2, 2.5, 2.625, 3, 3.5, 4, 4.5, 5, 5.5, 5.625, 6, 6.5, 7 };
        var notes = times.Select((time, i) => new ChartNote(i + 1, i % 6 + 1,
            (int)(time * rate), 10560, 144, 480, 1)).ToArray();
        var notesAudio = new float[rate * 8 * 2];
        var original = new float[notesAudio.Length];
        var frequencies = new[] { 262, 294, 330, 392, 440, 524 };
        foreach (var note in notes)
        for (var i = 0; i < note.Length; i++)
        {
            var t = i / (double)rate;
            var envelope = Math.Min(1, Math.Min(t / 0.003, (0.22 - t) / 0.025)) * Math.Exp(-12 * t);
            var noteFrequency = frequencies[note.Lane - 1];
            var sample = (float)((0.29 * Tone(noteFrequency, t) + 0.08 * Tone(noteFrequency * 2.01, t)) * envelope);
            var index = (note.Start + i) * 2;
            notesAudio[index] += sample;
            notesAudio[index + 1] += sample * 0.8f;
        }
        for (var i = 0; i < original.Length; i += 2)
        {
            var t = i / (2d * rate);
            var beat = t % 0.5;
            var bass = 0.19 * Tone(65.4, t) * Math.Exp(-9 * beat) * Math.Min(1, beat / 0.008);
            var pad = 0.08 * (Tone(130.81, t) + Tone(196, t)) * Math.Min(1, Math.Min(t * 10, (8 - t) * 10));
            original[i] = (float)(bass + pad + notesAudio[i]);
            original[i + 1] = (float)(bass + pad * 0.72 + notesAudio[i + 1]);
        }
        return (new("デモ原曲", rate, 2, original), new("デモ分離音源", rate, 2, notesAudio), notes);
    }

    private static double Tone(double frequency, double time) => Math.Sin(Math.Tau * frequency * time);
}
