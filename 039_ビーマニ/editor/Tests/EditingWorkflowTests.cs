using RhythmAudioLab;

internal static class EditingWorkflowTests
{
    public static (string, Action)[] Cases =>
    [
        ("stem removal protects explicit, group and default note sources across sections", () => Sections(testRemoval: false)),
        ("stem removal strips project references, candidates and shared media without touching WAV", () => Sections(testRemoval: true)),
        ("candidate playback matches source and offset, fades simultaneous onsets and resets after seek or pause", Pulses),
        ("native section playback keeps the 44.1 kHz source and aligned 48 kHz onset on the same timeline", RawSectionClock),
        ("adopted-only PCM and pulses use the same offset and preserve simultaneous chart notes", AdoptedPlayback),
        ("ruler uses sample coordinates at 1, 8 and 30 seconds and preserves an explicit loop start", TransportRange),
        ("sound-clock following stays continuous across an 8-second page and near the song end", FollowClock),
        ("workspace settings round trip and recover from a corrupt file or missing monitor", WorkspaceRoundTrip),
    ];

    private static void Sections(bool testRemoval)
    {
        using var directory = new ScratchDirectory();
        var project = SectionTests.WritePair(directory.Path).Add("最初", 0, 16000).Add("途中", 20000, 36000);
        var id = project.Media.Single().Id;
        var sourceFile = project.Media.Single().Path!;
        var bytes = File.ReadAllBytes(sourceFile);
        var first = project.Sections[0];
        var second = project.Sections[1];
        var stem = first.State.Stems!.Single();
        const string alt = "alt";
        project = project with { Media = [.. project.Media, new(alt, sourceFile)] };
        var run = new AnalysisRun(1, id, 0, new(new(0, first.Length)), DateTimeOffset.UnixEpoch, 1);
        var assist = new AssistState(new(), [run], [Candidate(1, id, 400, 0)], [new(DateTimeOffset.UnixEpoch, "除外", [1])]);
        first = first with { State = first.State with { FocusStemId = id, ChartAssist = assist } };
        second = second with { State = second.State with { Stems = [stem, stem with { Id = alt, Name = "別方式", Active = false }] } };
        if (!testRemoval)
        {
            second = second with { State = second.State with
            {
                Notes = [new(1, 1, 400, 80, 0, 0, 1, SourceId: id), new(2, 2, 480, 80, 0, 0, 1, SourceId: alt),
                    new(3, 3, 560, 80, 0, 0, 1)],
            } };
            Check(StemRemoval.Inspect(first.State, id, first.Name) is { Notes: 0, Candidates: 1 }, "active section without chart notes");
            Check(StemRemoval.Inspect(second.State, id, second.Name) is { Notes: 3, NextActive: "別方式" }, "cross-section implicit and group dependencies");
            try { StemRemoval.Remove(project.Update(first).Update(second), id); }
            catch (InvalidOperationException) { return; }
            throw new Exception("removed an in-use shared stem");
        }
        var updated = StemRemoval.Remove(project.Update(first).Update(second), id);
        var saved = System.IO.Path.Combine(directory.Path, "updated.json");
        updated.Save(saved);
        var restored = SectionProject.Read(saved);
        Check(restored.Media.Single().Id == alt && restored.Find(first.Id).State is
            { Stems.Length: 0, FocusStemId: null, ChartAssist: { Runs.Length: 0, Candidates.Length: 0, History.Length: 0 } }, "purged references");
        Check(restored.Find(second.Id).State.Stems!.Single() is { Id: alt, Active: true }, "listed group replacement");
        Check(File.ReadAllBytes(sourceFile).SequenceEqual(bytes), "WAV changed");
    }

    private static void Pulses()
    {
        var candidates = Enumerable.Range(0, 2000).Select(i => Candidate(i + 10, "selected", 2000 + i * 300, 12))
            .Append(Candidate(1, "selected", 60, 12)).Append(Candidate(2, "selected", 60, 12))
            .Append(Candidate(3, "other", 60, 12)).Append(Candidate(4, "selected", 60, 17)).ToArray();
        var clock = new CandidatePlayback(candidates, "selected", 12, 1000, 0);
        Check(!clock.At(59).Any() && clock.At(60).Select(item => item.Id).SequenceEqual([1, 2]), "matched simultaneous candidates only");
        Check(clock.At(135).All(item => item.Intensity == .5f) && !clock.At(210).Any(), "150 ms fade");
        clock.ResumeFrom(85);
        Check(!clock.At(90).Any() && clock.At(2000).Single().Id == 10, "pause clears prior events");
        var seek = new CandidatePlayback(candidates, "selected", 12, 1000, 2001);
        Check(!seek.At(2010).Any() && seek.At(2300).Single().Id == 11 && !seek.At(60).Any(), "seek and playback window");
        Check(new CandidatePlayback(candidates, "selected", 12, 1000, 60).At(60).Count() == 2, "loop restarts onsets at boundary");
    }

    private static void RawSectionClock()
    {
        using var directory = new ScratchDirectory();
        var project = SectionTests.WritePair(directory.Path, rate: 48000, stemRate: 44100, channels: 2).Add("途中", 73301, 120000);
        var section = project.Find(project.Active);
        var spec = section.State.Stems!.Single() with { OffsetMs = 17.25 };
        var random = new Random(32);
        var distinct = Enumerable.Range(0, 44100 * 5).Select(_ => random.Next(-12000, 12000) / 32768f).ToArray();
        WaveFiles.WritePcm16(project.Media.Single().Path!, new("unique", 44100, 1, distinct), 1);
        project = project.Update(section with { State = section.State with { Stems = [spec] } });
        var (audio, stems) = new SectionAudioCache().Load(project, project.Find(project.Active));
        var stem = stems.Single();
        var offset = stem.RawTimelineOffset;
        Check(offset < 0 && stem.Aligned!.OffsetFrames == audio.FramesFromMs(17.25), "native slice origin and fixed source correction differ");
        const int nativeOnset = 8400;
        var local = PreviewAudio.MapFrame(nativeOnset, stem.Raw.Rate, audio.Rate) + offset;
        var full = WaveFiles.Read(project.Media.Single().Path!);
        var nativeStart = full.Samples.AsSpan().IndexOf(stem.Raw.Samples.AsSpan(0, 24));
        Check(nativeStart > 0, "native slice start located by its unchanged samples");
        var absolute = PreviewAudio.MapFrame(nativeOnset + nativeStart, stem.Raw.Rate, audio.Rate) + stem.Aligned!.OffsetFrames;
        Check(Math.Abs(section.ToOriginal(local) - absolute) <= 1,
            $"mapped {section.ToOriginal(local)}, expected {absolute} (raw start {nativeStart}, local offset {offset})");
        Check(new CandidatePlayback([Candidate(1, spec.Id, local, stem.Aligned.OffsetFrames)], spec.Id,
            stem.Aligned.OffsetFrames, audio.Rate, offset).At(local).Single().Intensity == 1, "adjusted and raw pulses share frame");
    }

    private static void AdoptedPlayback()
    {
        var original = new AudioTrack("original", 8000, 1, Enumerable.Repeat(.75f, 8000).ToArray());
        var key = original with { Samples = [0.25f, 0.125f] };
        var a = new NoteClip(new(4, 1, 90, 2, 0, 0, 1, TimingOffset: 10), key);
        var b = new NoteClip(new(5, 2, 120, 2, 0, 0, 1, TimingOffset: -20), key);
        var missing = new NoteClip(new(6, 2, 104, 2, 0, 0, 1), key with { Samples = [0f, 0f] }, HasAssignedAudio: false);
        var mix = new Reconstruction(original, original, original, [a, b, missing], 0, 0);
        var playback = CandidatePlayback.ForAdopted(mix, 0);
        var waveform = PreviewAudio.AdoptedOnly(mix);
        Check(waveform.Samples[99] == 0 && waveform.Samples[100] == .5f && waveform.Samples[101] == .25f
            && waveform.Samples[102] == 0, "background or shifted key audio entered the adopted-only PCM");
        var simultaneous = playback.At(100).ToArray();
        Check(!playback.At(90).Any() && simultaneous.Select(item => item.Id).SequenceEqual([4, 5])
            && simultaneous.All(item => item.IsChartNote && item.Intensity == 1f) && playback.At(104).Count() == 2, "wrong pulse time or unassigned note");
        Check(!CandidatePlayback.ForAdopted(mix, 101).At(101).Any(), "seek retriggered an old onset");
        playback.ResumeFrom(101);
        Check(!playback.At(102).Any(), "pause and resume retained an old pulse");
    }

    private static void TransportRange()
    {
        const int rate = 48000;
        foreach (var seconds in new[] { 1, 8, 30 })
        {
            var first = rate * 12;
            var span = rate * seconds;
            var at = TimelineViewport.SampleAt(.35, first, span, rate * 180);
            Check(at == first + span * 35 / 100, "ruler changed sample under zoom");
            Check(TimelineViewport.Playback(at, first, span, rate * 180, true, false) == new FrameRange(at, first + span), "loop ignored explicit start");
        }
        Check(TimelineViewport.Playback(1000, 96000, 48000, 240000, true, true) == new FrameRange(1000, 49000), "offscreen marker ignored");
    }

    private static void FollowClock()
    {
        const int rate = 48000, span = rate * 8, frames = rate * 180, tick = rate * 30 / 1000;
        Check(TimelineViewport.Follow(span, 0, span, frames, TimelineFollow.Page) == span, "page boundary was not reproduced");
        Check(TimelineViewport.Follow(span, 0, span, frames, TimelineFollow.None) == 0, "no-follow scrolled");
        var previous = 0;
        for (var at = 0; at < frames; at += tick)
        {
            var first = TimelineViewport.Follow(at, previous, span, frames, TimelineFollow.Smooth);
            Check(first - previous >= 0 && first - previous <= tick, "smooth scroll jumped");
            if (first > 0 && first < frames - span)
                Check(at - first == (int)(span * .30), "follow moved away from the decoded clock");
            previous = first;
        }
        Check(previous == frames - span, "end of song clamped incorrectly");
    }

    private static void WorkspaceRoundTrip()
    {
        using var directory = new ScratchDirectory();
        var path = Path.Combine(directory.Path, "ui-settings.json");
        var state = new WorkspaceSettings(Window: new(-2400, -200, 1300, 850, 144, true),
            Chart: new(Open: true, Focused: true, LeftWidth: 480, Groups: 11, Seconds: 30, Follow: TimelineFollow.Page, AdoptedOnly: true,
                CandidateFilter: 2, AudioMode: 2, Volume: 82, Marker: 17));
        StudyJson.Save(path, state);
        Check(WorkspaceSettings.Read(path) == state, "view settings did not round trip");
        var screen = new System.Drawing.Rectangle(0, 0, 1440, 900);
        var restored = state.Window!.SafeBounds(screen, new(1050, 690), 96);
        Check(screen.Contains(restored) && restored.Size == new System.Drawing.Size(1050, 690), "offscreen or DPI changed");
        var tiny = new System.Drawing.Rectangle(0, 0, 900, 600);
        Check(tiny.Contains(state.Window.SafeBounds(tiny, new(1050, 690), 96)), "small screen exceeded");
        File.WriteAllText(path, "{broken");
        Check(WorkspaceSettings.Read(path) == new WorkspaceSettings(), "broken JSON did not fall back");
    }

    private static NoteCandidate Candidate(int id, string source, int onset, int offset) =>
        new(id, source, offset, 1, onset, new(onset, onset + 200), 1, 1, onset, 0, 0, false, false);

    private static void Check(bool condition, string message) { if (!condition) throw new Exception(message); }

    private sealed class ScratchDirectory : IDisposable
    {
        internal string Path { get; } = Directory.CreateTempSubdirectory("rhythm-editing-").FullName;
        public void Dispose() => Directory.Delete(Path, true);
    }
}
