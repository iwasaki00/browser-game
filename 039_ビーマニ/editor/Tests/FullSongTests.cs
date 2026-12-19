using RhythmAudioLab;

internal static class FullSongTests
{
    internal static (string, Action)[] Cases =>
    [
        ("in-editor multi-section stream crosses original gaps and reuses keys", () => Temp(PracticeStream)),
        ("full song preserves untouched original, global note IDs, PCM and project round trip", () => Temp(Unedited)),
        ("full song rejects overlapping edited sections, duplicate judgments and size limit", () => Temp(RejectOverlap)),
        ("full chunks stay contiguous and preserve a key tail across a section and chunk", () => Temp(Tail)),
        ("v3 manual log verifies all WAV fingerprints and schedules recorded times", () => Temp(Manual)),
    ];

    internal static void Fixtures(string root)
    {
        foreach (var duration in new[] { 120, 300 })
        {
            var folder = Path.Combine(root, duration.ToString());
            Directory.CreateDirectory(folder);
            var project = SectionTests.WritePair(folder, duration, 48000, 44100, 2);
            var starts = duration == 120 ? new[] { 0, 48, 90 } : new[] { 6, 48, 90, 180, 264 };
            foreach (var start in starts) project = Append(project, start, 24, duration == 300 && start == 6);
            project.Save(Path.Combine(folder, "project.json"));
        }
    }

    private static SectionProject Append(SectionProject project, int start, int seconds, bool tail = false)
    {
        var rate = project.Original.Rate;
        project = project.Add($"区間 {start}秒", (long)start * rate, (long)(start + seconds) * rate);
        var entry = project.Find(project.Active);
        var source = entry.State.Stems!.Single().Id;
        var notes = Enumerable.Range(1, Math.Min(24, seconds * 2 - 1)).Select(id => new ChartNote(id, (id - 1) % 6 + 1,
            id * rate / 2, rate / 8, rate / 150, rate / 30, .75f, SourceId: source)).ToList();
        if (tail) notes.Add(new(100, 6, entry.Length - rate / 10, rate / 5, rate / 100, rate / 20, .5f,
            CutStart: entry.Length - rate / 5, SourceId: source));
        return project.Update(entry with { State = entry.State with { Notes = notes.ToArray() } });
    }

    private static void PracticeStream(string root)
    {
        var project=Append(Append(SectionTests.WritePair(root,8),0,2),4,2);
        var song=new PracticeSong(project);
        var source=WaveFiles.Read(project.OriginalPath!);
        var game=new Practice(song,true,1);
        var pcm=new float[game.Rate*2*song.Channels+source.Samples.Length];
        Check(game.Read(pcm,0,pcm.Length)==pcm.Length,"stream ended early");
        var data=pcm.Skip(game.Rate*2*song.Channels);
        Check(data.Zip(source.Samples).All(x=>Math.Abs(x.First-x.Second)<1e-6),"full song output");
        game.Advance(game.End);
        Check(game.Score==6000 && game.Notes[3].Note.Start==72000 && song.LocalIds[4]==1,"absolute frames");
        Check(new Practice(song,false,1).Score==0,"retry");
    }

    private static void Unedited(string root)
    {
        var project = Append(Append(SectionTests.WritePair(root, 8), 0, 2), 4, 2);
        var save = Path.Combine(root, "project.json");
        project.Save(save);
        project = SectionProject.Read(save);
        var result = FullSong.Write(root, project, new(), false);
        var song = PlayerPackage.ReadAndValidate(result.Path);
        Check(song.Version == 3 && song.Notes[3].JudgeSample == 72000 && song.Notes.Select(note => note.Id).Distinct().Count() == 6, "absolute unique notes");
        var gap = FullSong.ReadWindow(result.Path, song, project.OriginalPath!, 48000, 16000);
        Check(gap.Background.Samples.SequenceEqual(gap.Original.Samples) && result.Maximum == 0 && result.Clipped == 0, "untouched PCM16 gap and reconstruction");
        Check(result.Boundaries.All(item => item.ExcessStep == 0), "no added step at silent boundaries");
    }

    private static void RejectOverlap(string root)
    {
        var project = Append(SectionTests.WritePair(root, 8), 0, 3);
        Reject(() => FullSong.Write(root, Append(project, 1, 2), new(), false), "重複");
        Reject(() => FullSong.Write(root, project.Copy(project.Active), new(), false), "重複ノート");
        var unreal = project with { Original = project.Original with { Frames = project.Original.Rate * 301L } };
        Reject(() => FullSong.Write(root, unreal, new(), false), "300秒");
    }

    private static void Tail(string root)
    {
        var project = Append(SectionTests.WritePair(root, 32, 8000, 11025), 28, 2, true);
        var result = FullSong.Write(root, project, new(), true);
        var song = PlayerPackage.ReadAndValidate(result.Path);
        Check(song.BackgroundChunks is [{ StartSample: 0, Frames: 240000 }, { StartSample: 240000, Frames: 16000 }], "contiguous chunks");
        var tail = FullSong.ReadWindow(result.Path, song, project.OriginalPath!, 240000, 1600);
        Check(tail.Background.Samples.SequenceEqual(tail.Original.Samples) && !tail.Background.Samples.SequenceEqual(tail.Auto.Samples)
            && result.Boundaries.Last().Tails == 1, "sustain preserved beyond both boundaries");
    }

    private static void Manual(string root)
    {
        var project = Append(SectionTests.WritePair(root, 5), 0, 2);
        var result = FullSong.Write(root, project, new(), false);
        var song = PlayerPackage.ReadAndValidate(result.Path);
        var crc = WebReplay.Fingerprint(Path.Combine(result.Path, "song.json"));
        var keys = song.KeySounds.Select(key => key.File).Concat(song.BackgroundChunks!.Select(chunk => chunk.File));
        var waves = keys.Select(file => new WebReplay.WaveHash(file, WebReplay.Fingerprint(Path.Combine(result.Path, file)))).ToArray();
        var positions = song.Notes.Select(note => new WebReplay.ChartPosition(note.Id, $"KEY{note.Lane}", note.JudgeSample, note.PlaybackSample,
            note.KeySoundId, 0, note.SliceLengthSamples, 1)).ToArray();
        var take = new WebReplay.Take("rhythm-audio-lab-input", 2, song.Title, "manual", 3, song.SampleRate, song.DurationSamples, 0,
            new($"crc32-{crc}", "song.json", crc, waves), positions, [new("KEY1", "PERFECT", 8100, 8100, [new(1, 8120)])], [], song.DurationSamples);
        var log = Path.Combine(root, "take.json");
        File.WriteAllText(log, System.Text.Json.JsonSerializer.Serialize(take, new System.Text.Json.JsonSerializerOptions { PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase }));
        var review = WebReplay.Inspect(log, result.Path);
        var takeWindow = FullSong.ReadWindow(result.Path, song, project.OriginalPath!, 8000, 4000, new Dictionary<int, int> { [1] = 8120 });
        Check(review.Rows.Single(row => row.Id == 1).ScheduledFrame == 8120 && takeWindow.Manual is not null
            && !takeWindow.Manual.Samples.SequenceEqual(takeWindow.Auto.Samples), "logged schedule vs auto");
    }

    private static void Temp(Action<string> body)
    {
        var temp = Directory.CreateTempSubdirectory("rhythm-full-");
        try { body(temp.FullName); }
        finally { temp.Delete(true); }
    }
    private static void Check(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static void Reject(Action action, string text)
    {
        try { action(); }
        catch (InvalidDataException error) when (error.Message.Contains(text)) { return; }
        throw new InvalidOperationException("Expected rejection: " + text);
    }
}
