using System.Text.Json;

namespace RhythmAudioLab;

public static class ChartExport
{
    public static ExportResult Write(string parentDirectory, string title, decimal bpm, Reconstruction mix)
    {
        var folderName = $"rhythm-lab-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid().ToString("N")[..6]}";
        var final = Path.Combine(parentDirectory, folderName);
        var pending = final + ".writing";
        var tracks = new[] { mix.Original, mix.Background, mix.Auto };
        var peak = tracks.Concat(mix.Clips.Select(clip => clip.Audio)).Max(Reconstructor.Peak);
        var scale = peak > 0.999f ? 0.999 / peak : 1;
        var chartNotes = new List<object>();
        var omitted = 0;
        var extent = mix.Original.Extent;
        Directory.CreateDirectory(Path.Combine(pending, "notes"));
        try
        {
            WaveFiles.WritePcm16(Path.Combine(pending, "original.wav"), mix.Original, scale);
            WaveFiles.WritePcm16(Path.Combine(pending, "background.wav"), mix.Background, scale);
            WaveFiles.WritePcm16(Path.Combine(pending, "auto.wav"), mix.Auto, scale);
            foreach (var clip in mix.Clips.OrderBy(clip => clip.Note.PlaybackStart).ThenBy(clip => clip.Note.Id))
            {
                var span = clip.Playback.Intersect(extent);
                if (span.Length <= 0)
                {
                    omitted++;
                    continue;
                }
                var relative = $"notes/{clip.Audio.Name}.wav";
                var channels = clip.Audio.Channels;
                var skip = (span.Start - clip.Playback.Start) * channels;
                var audio = clip.Audio;
                if (skip != 0 || span.Length != audio.Frames)
                    audio = audio with { Samples = audio.Samples.AsSpan(skip, span.Length * channels).ToArray() };
                WaveFiles.WritePcm16(Path.Combine(pending, relative), audio, scale);
                chartNotes.Add(new
                {
                    id = clip.Note.Id, lane = clip.Note.Lane, startSample = span.Start,
                    timeMs = mix.Original.MsFromFrames(span.Start), frames = span.Length, audioFile = relative, gain = 1,
                    cutStartSample = clip.Note.Start, cutLengthSamples = clip.Note.Length,
                    fadeInSamples = clip.Note.FadeIn, fadeOutSamples = clip.Note.FadeOut,
                    timingOffsetSamples = clip.Note.TimingOffset, editorGain = clip.Note.Gain,
                });
            }
            var chart = new
            {
                schema = "rhythm-audio-lab-preview", schemaVersion = 1, editorVersion = "0.2.0", title, bpm,
                timeline = new { sampleRate = mix.Original.Rate, originSample = 0, originMs = 0, durationSamples = extent.End },
                channels = mix.Original.Channels, encoding = "pcm16", exportGain = scale,
                audio = new { original = "original.wav", background = "background.wav", auto = "auto.wav" },
                notes = chartNotes, omittedNotes = omitted,
            };
            File.WriteAllText(Path.Combine(pending, "chart.json"), JsonSerializer.Serialize(chart, new JsonSerializerOptions { WriteIndented = true }) + "\n");
            Directory.Move(pending, final);
            return new(final, scale, chartNotes.Count, omitted);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new IOException($"書き出しに失敗しました。途中のファイルは {pending} にあります。", error);
        }
    }
}

public sealed record ExportResult(string Path, double Gain, int Notes, int OmittedNotes);
