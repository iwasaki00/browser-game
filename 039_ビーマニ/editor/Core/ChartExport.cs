using System.Text.Json;

namespace RhythmAudioLab;

public static class ChartExport
{
    public static ExportResult Write(string parentDirectory, string title, decimal bpm, Reconstruction mix, IReadOnlyList<StemSpec>? stems = null,
        bool forPlayer = false, SectionMetadata? section = null, CancellationToken token = default)
    {
        if (forPlayer) PlayerPackage.CheckMix(title, bpm, mix);
        token.ThrowIfCancellationRequested();
        var folderName = $"rhythm-lab-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid().ToString("N")[..6]}";
        var final = Path.Combine(parentDirectory, folderName);
        var pending = final + ".writing";
        var tracks = new[] { mix.Original, mix.Background, mix.Auto };
        var peak = tracks.Concat(mix.Clips.Concat(mix.InitialKeys).Select(clip => clip.Audio)).Max(Reconstructor.Peak);
        var scale = peak > 0.999f ? 0.999 / peak : 1;
        var chartNotes = new List<object>();
        var writtenClips = new List<(string Path, FrameRange Span)>();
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
                token.ThrowIfCancellationRequested();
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
                writtenClips.Add((relative, span));
                chartNotes.Add(new
                {
                    id = clip.Note.Id, lane = clip.Note.Lane, startSample = span.Start,
                    sourceId = clip.Note.SourceId, resolvedSourceId = clip.ResolvedSourceId,
                    timeMs = mix.Original.MsFromFrames(span.Start), frames = span.Length, audioFile = relative, gain = 1,
                    noteStartSample = clip.Note.Start, cutStartSample = clip.Note.Cut.Start, cutLengthSamples = clip.Note.Length,
                    fadeInSamples = clip.Note.FadeIn, fadeOutSamples = clip.Note.FadeOut,
                    timingOffsetSamples = clip.Note.TimingOffset, editorGain = clip.Note.Gain, editorRemoval = clip.Note.Removal,
                });
            }
            var chart = new
            {
                schema = "rhythm-audio-lab-preview", schemaVersion = 1, editorVersion = typeof(ChartExport).Assembly.GetName().Version?.ToString(3), title, bpm,
                timeline = new { sampleRate = mix.Original.Rate, originSample = 0, originMs = 0, durationSamples = extent.End },
                channels = mix.Original.Channels, encoding = "pcm16", exportGain = scale,
                audio = new { original = "original.wav", background = "background.wav", auto = "auto.wav" },
                notes = chartNotes, omittedNotes = omitted, section,
                sources = stems?.Select(stem => new { stem.Id, stem.Name, stem.Group, stem.Method, stem.Active }),
            };
            File.WriteAllText(Path.Combine(pending, "chart.json"), JsonSerializer.Serialize(chart, new JsonSerializerOptions { WriteIndented = true }) + "\n");
            var verification = Verify(pending, mix, writtenClips);
            if (forPlayer) PlayerPackage.WriteAndVerify(pending, title, bpm, mix, section, scale);
            token.ThrowIfCancellationRequested();
            Directory.Move(pending, final);
            return new(final, scale, chartNotes.Count, omitted, verification);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new IOException($"書き出しに失敗しました。途中のファイルは {pending} にあります。", error);
        }
    }

    private static PcmVerification Verify(string directory, Reconstruction mix, IEnumerable<(string Path, FrameRange Span)> clips)
    {
        var channels = mix.Original.Channels;
        float[] Read(string relative, int frames)
        {
            var track = WaveFiles.Read(Path.Combine(directory, relative));
            if (track.Rate != mix.Original.Rate || track.Channels != channels || track.Frames != frames)
                throw new InvalidDataException($"WAVのサンプルグリッドが一致しません。{relative}");
            return track.Samples;
        }
        var original = Read("original.wav", mix.Original.Frames);
        var auto = Read("auto.wav", mix.Original.Frames);
        var rebuilt = Read("background.wav", mix.Original.Frames).Select(sample => (double)sample).ToArray();
        foreach (var (path, span) in clips)
        {
            var samples = Read(path, span.Length);
            for (var i = 0; i < samples.Length; i++) rebuilt[span.Start * channels + i] += samples[i];
        }
        double maxOriginal = 0, squareOriginal = 0, maxAuto = 0, squareAuto = 0, peak = 0;
        long over = 0;
        for (var i = 0; i < rebuilt.Length; i++)
        {
            var againstOriginal = rebuilt[i] - original[i];
            var againstAuto = rebuilt[i] - auto[i];
            maxOriginal = Math.Max(maxOriginal, Math.Abs(againstOriginal));
            maxAuto = Math.Max(maxAuto, Math.Abs(againstAuto));
            squareOriginal += againstOriginal * againstOriginal;
            squareAuto += againstAuto * againstAuto;
            peak = Math.Max(peak, Math.Abs(rebuilt[i]));
            if (Math.Abs(rebuilt[i]) > 1) over++;
        }
        return new(maxOriginal, Math.Sqrt(squareOriginal / rebuilt.Length), maxAuto, Math.Sqrt(squareAuto / rebuilt.Length), peak, over, rebuilt.Length);
    }
}

public sealed record PcmVerification(double MaxVsOriginal, double RmsVsOriginal, double MaxVsAuto, double RmsVsAuto, double Peak, long Clipped, int Samples);
public sealed record ExportResult(string Path, double Gain, int Notes, int OmittedNotes, PcmVerification Verification);
