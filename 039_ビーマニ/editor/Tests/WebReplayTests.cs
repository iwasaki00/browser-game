using System.Text.Json;
using RhythmAudioLab;

internal static class WebReplayTests
{
    internal static (string, Action)[] Cases =>
    [
        ("Web replay preserves scheduled attacks, correction, scratch and simultaneous input", Replay),
        ("Web replay rejects a mismatched WAV and mismatched chart positions", Mismatch),
        ("Web replay accepts v1 metadata and handles an incomplete take", Legacy),
    ];

    internal static void WithTake(Action<string, string, WebReplay.Take, PlayerPackage.Manifest> action)
    {
        var root = Path.Combine(Path.GetTempPath(), $"rhythm-web-replay-{Guid.NewGuid():N}");
        Directory.CreateDirectory(root);
        try
        {
            var export = PlayerTests.ExportDemo(root);
            var song = PlayerPackage.ReadAndValidate(export.Path);
            string[] lanes = ["KEY1", "KEY2", "KEY3", "KEY4", "KEY5", "SCRATCH"];
            var rows = song.Notes.Select(note => new WebReplay.ChartPosition(note.Id, lanes[note.Lane - 1], note.JudgeSample,
                note.PlaybackSample, note.KeySoundId, note.SliceStartSample, note.SliceLengthSamples, note.Gain)).ToArray();
            var paths = song.KeySounds.Select(sound => sound.File).Append(song.Background).Append(song.AutoReference).Append(song.Original!);
            var id = WebReplay.Fingerprint(Path.Combine(export.Path, "song.json"));
            var hashes = paths.Distinct().Select(path => new WebReplay.WaveHash(path, WebReplay.Fingerprint(Path.Combine(export.Path, path)))).ToArray();
            var first = rows[0];
            var second = rows[1];
            var scratch = rows.First(row => row.Lane == "SCRATCH");
            var hits = new[] { first, second, scratch }.Select((row, index) =>
                new WebReplay.Input(row.Lane, "PERFECT", row.JudgeSample - 6 + index, row.JudgeSample - 12 + index,
                    [new(row.Id, index == 1 ? first.JudgeSample + 20 : row.JudgeSample + 20)])).ToArray();
            var take = new WebReplay.Take("rhythm-audio-lab-input", 2, song.Title, "manual", 2, song.SampleRate, song.DurationSamples,
                song.ChartOffsetSamples, new($"crc32-{id}", "song.json", id, hashes), rows, hits, [], song.DurationSamples);
            action(export.Path, Path.Combine(root, "log.json"), take, song);
        }
        finally { Directory.Delete(root, true); }
    }

    internal static void Write(string file, WebReplay.Take take) =>
        File.WriteAllText(file, JsonSerializer.Serialize(take, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase }));

    private static void Replay() => WithTake((folder, log, take, song) =>
    {
        Write(log, take);
        var result = WebReplay.Read(log, folder);
        var expected = WaveFiles.Read(Path.Combine(folder, song.Background)).Samples;
        foreach (var input in take.Inputs)
        {
            var hit = input.Sounds.Single();
            var note = song.Notes.Single(note => note.Id == hit.NoteId);
            var key = song.KeySounds.Single(key => key.Id == note.KeySoundId);
            var clip = WaveFiles.Read(Path.Combine(folder, key.File));
            for (var i = 0; i < note.SliceLengthSamples * song.Channels; i++)
                expected[hit.ScheduledFrame * song.Channels + i] += clip.Samples[note.SliceStartSample * song.Channels + i] * note.Gain;
            var row = result.Rows.Single(row => row.Id == note.Id);
            Check(row.ScheduledFrame == hit.ScheduledFrame && row.CorrectedFrame == input.CorrectedInputFrame, "Scheduled/corrected position");
        }
        Check(result.Recorded.Samples.SequenceEqual(expected), "Recorded PCM differs at the scheduled sample positions");
        Check(!result.Corrected.Samples.SequenceEqual(expected), "Correction did not move attacks");
        Check(result.AutoVsReference.MaxDifference <= 0.0001 && result.AutoVsReference.Clipped == 0, "Auto reference");
        var wav = Path.Combine(folder, "recorded-test.wav");
        WaveFiles.WritePcm16(wav, result.Recorded, 1);
        var reread = WaveFiles.Read(wav);
        var pcm = SignalStats.Of(reread, reread.Extent, result.Recorded);
        Check(pcm.MaxDifference <= 1d / 32768, "PCM16 replay round trip");
        Console.WriteLine($"  Replay PCM16 max={pcm.MaxDifference:E6} RMS={pcm.RmsDifference:E6}; auto max={result.AutoVsReference.MaxDifference:E6}");
    });

    private static void Mismatch() => WithTake((folder, log, take, song) =>
    {
        var rows = take.ChartNotes.ToArray();
        rows[0] = rows[0] with { JudgeSample = rows[0].JudgeSample + 1 };
        Write(log, take with { ChartNotes = rows });
        Reject(() => WebReplay.Read(log, folder));
        Write(log, take);
        var wav = Path.Combine(folder, song.Background);
        using (var stream = File.OpenWrite(wav))
        {
            stream.Position = stream.Length - 2;
            stream.WriteByte(1);
        }
        Reject(() => WebReplay.Read(log, folder));
    });

    private static void Legacy() => WithTake((folder, log, take, song) =>
    {
        var cut = take.Inputs[0].Sounds[0].ScheduledFrame + 8;
        Write(log, take with { Version = 1, Package = null, CapturedThroughFrame = null, Transitions = [new("stopped", cut)],
            Inputs = take.Inputs.Select(input => input with { InputFrame = null, CorrectedInputFrame = null }).ToArray() });
        var result = WebReplay.Read(log, folder);
        Check(result.Recorded.Samples.SequenceEqual(result.Corrected.Samples), "Legacy fallback should preserve reservations");
        Check(result.CapturedThroughFrame == cut && result.Recorded.Samples.Skip(cut * song.Channels).All(sample => sample == 0), "Stopped take leaks sound");
        Check(result.Validation.Contains("譜面のみ照合"), "Legacy limitation not reported");
    });

    private static void Check(bool condition, string message) { if (!condition) throw new Exception(message); }
    private static void Reject(Action action)
    {
        try { action(); }
        catch (InvalidDataException) { return; }
        throw new Exception("Incompatible log was accepted");
    }
}
