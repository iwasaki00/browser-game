using System.Text.Json;
using NAudio.Wave;
using RhythmAudioLab;

static void TestPreference(string json,bool enabled,int? seconds=null)
{
    var path=Path.GetTempFileName();
    try
    {
        File.WriteAllText(path,json);
        var settings=WorkspaceSettings.Read(path);
        if(settings.Version!=2 || settings.FreeKeys!=enabled || settings.Chart?.Seconds!=seconds)
            throw new Exception("preference migration");
        StudyJson.Save(path,settings with {FreeKeys=false});
        if(WorkspaceSettings.Read(path).FreeKeys) throw new Exception("explicit OFF lost");
    }
    finally {File.Delete(path);}
}

if (args is ["--input", var input, "--output", var cliOutput, "--model", var model]) return StemWorkflowTests.CliFixture(input, cliOutput, model);
if (args.Length == 0 && Environment.GetEnvironmentVariable("RHYTHM_TEST_GUI_MARKER") is { } guiMarker)
{
    File.WriteAllText(guiMarker, "GUI launch fixture");
    return 0;
}
if (args is ["--fixture-child"]) { Thread.Sleep(20000); return 0; }
if (args is ["--stem-fixture", var stemDirectory]) { StemWorkflowTests.WriteFixture(stemDirectory); return 0; }
if (args is ["--real-song-fixture", var songDirectory]) { StemWorkflowTests.WriteFixture(songDirectory, 4); return 0; }
if (args is ["--section-fixture", var sectionDirectory]) { SectionTests.WriteBenchmarkFixtures(sectionDirectory); return 0; }
if (args is ["--full-fixture", var fullDirectory]) { FullSongTests.Fixtures(fullDirectory); return 0; }
if (args is ["--verify-full-take", var takePath, var fullPackage])
{
    var inspection = WebReplay.Inspect(takePath, fullPackage);
    var sounded = inspection.Rows.Count(row => row.ScheduledFrame is not null);
    if (inspection.Song.Version != 3 || sounded == 0) throw new InvalidDataException("全曲の手動発音をログで照合できませんでした。");
    Console.WriteLine($"Verified v3 browser take: {inspection.Take.StartFrame}–{inspection.Limit}, {sounded} sounded notes");
    return 0;
}

if (args is ["--assist-fixture", var fixtureDirectory])
{
    ChartAssistTests.WriteFixture(fixtureDirectory);
    return 0;
}

if (args is ["--catalog-demo", var catalogRoot])
{
    Console.WriteLine($"PAGES_DEMO={PlayerTests.CatalogDemo(catalogRoot)}");
    return 0;
}

if (args is ["--player-demo", var output])
{
    var result = PlayerTests.ExportDemo(output);
    Console.WriteLine($"PLAYER_PACKAGE={result.Path}");
    return 0;
}

(string Name, Action Test)[] testCases =
[
    ("gain, subtraction and reconstruction", Subtraction),
    ("overlaps, fades and note gains", Overlap),
    ("sample range, shifted notes and missing target coverage", RangeAndShift),
    ("resampling, positive / negative offsets and channel mapping", Resampling),
    ("malformed WAV, PCM16 input/output and clipping", WaveRoundTrip),
    ("four preview modes, manual hit, clipping and end-of-range", Preview),
    ("package schema, WAV reload, gain and cropped notes", Package),
    ("eight-second stereo demo max/RMS comparison", Demo),
    .. StudyTests.Cases,
    .. MultiStemTests.Cases,
    .. PlayerTests.Cases,
    .. WebReplayTests.Cases,
    .. TakeQualityTests.Cases,
    .. ChartAssistTests.Cases,
    .. StemWorkflowTests.Cases,
    .. SectionTests.Cases,
    .. FullSongTests.Cases,
    .. TutorialTests.Cases,
    .. PlaybackStartTests.Cases,
    .. EditingWorkflowTests.Cases,
    .. BeatArrangementTests.Cases,
    .. PatternTests.Cases,
    .. DistributionTests.Cases,
    .. TailTests.Cases,
    .. ProjectFileTests.Cases,
    .. PracticeTests.Cases,
    .. SourceColumnTests.Cases,
    .. GameLengthTests.Cases,
    .. FreeKeyTests.Cases,
    ("new practice defaults to free play", () => TestPreference("{}",true)),
    ("implicit v1 OFF upgrades to ON", () => TestPreference("""{"Version":1,"FreeKeys":false,"Chart":{"Seconds":17}}""",true,17)),
    ("explicit v2 OFF is retained", () => TestPreference("""{"Version":2,"FreeKeys":false}""",false)),
];
if(args is ["--web-output"]) testCases = PlayerTests.Cases;
if(args is ["--safe-import"])
    testCases=testCases.Where(t=>t.Name.StartsWith("stem removal") || t.Name.StartsWith("long WAV excerpt") ||
        t.Name.StartsWith("native section playback") || t.Name.StartsWith("24 second song")).ToArray();
var failures = 0;
foreach (var (name, test) in testCases)
{
    try { test(); Console.WriteLine($"PASS {name}"); }
    catch (Exception error) { failures++; Console.Error.WriteLine($"FAIL {name}\n{error}"); }
}
Console.WriteLine($"{testCases.Length - failures}/{testCases.Length} tests passed");
return failures == 0 ? 0 : 1;

static AudioTrack Track(params float[] samples) => new("test", 8000, 1, samples);
static AlignedTarget Same(AudioTrack track) => new(track, track.Extent, 0);
static void Check(bool condition, string message) { if (!condition) throw new Exception(message); }
static void Near(double actual, double expected, double tolerance = 1e-7) => Check(Math.Abs(expected - actual) <= tolerance, $"{actual:R} != {expected:R} (tolerance {tolerance:R})");

static void Subtraction()
{
    var original = Track(0.5f, 0.75f, 0.5f, 0.25f, 0.125f);
    var stem = Track(0.25f, 0.5f, 0.25f, 0.125f, 0);
    var mix = Reconstructor.Build(original, Same(stem), [new(1, 1, 1, 3, 0, 0, 1)], new(0.5f, 1, 0.5f));
    Check(mix.Background.Samples.SequenceEqual(new[] { 0.25f, 0.25f, 0.1875f, 0.09375f, 0.0625f }), "Unexpected background");
    Check(mix.Clips[0].Audio.Samples.SequenceEqual(new[] { 0.125f, 0.0625f, 0.03125f }), "Extracted clip was scaled incorrectly");
    Near(mix.Compare(original.Extent).MaxAbsoluteError, 0);
}

static void Overlap()
{
    var original = Track(Enumerable.Repeat(0.75f, 12).ToArray());
    var stem = Track(Enumerable.Repeat(0.5f, 12).ToArray());
    var notes = new ChartNote[] { new(1, 1, 2, 6, 2, 2, 1), new(2, 6, 2, 6, 2, 2, 0.5f), new(3, 3, 3, 6, 3, 2, 0.75f) };
    var mix = Reconstructor.Build(original, Same(stem), notes, new());
    Near(mix.Background.Samples[4], 0.25);
    Near(mix.Clips.Sum(clip => clip.Note.Cut.Start <= 4 ? clip.Audio.Samples[4 - clip.Note.Cut.Start] : 0), 0.5);
    Near(mix.ClipEdgePeak, 0);
    Near(mix.Compare(original.Extent).MaxAbsoluteError, 0);
    Near(mix.Compare(original.Extent).RmsError, 0);
}

static void RangeAndShift()
{
    var original = Track(0, 0.5f, 0.25f, 0.5f, 0.75f, 0);
    var target = Alignment.Fit(original, Track(0.5f, 0.25f), 1);
    var mix = Reconstructor.Build(original, target, [new(1, 1, 1, 4, 0, 0, 1, -2)], new());
    Check(mix.MissingTargetFrames == 2, "Wrong missing-frame count");
    Near(mix.Auto.Samples[0], 0.25);
    Near(mix.Auto.Samples[1], 0);
    Near(mix.Compare(new(1, 2)).MaxAbsoluteError, 0.5);
    Near(mix.Compare(new(1, 2)).RmsError, 0.5);
    Throws<ArgumentOutOfRangeException>(() => mix.Compare(new(2, 2)));
    Throws<ArgumentOutOfRangeException>(() => Reconstructor.Build(original, target, [new(2, 2, 5, 2, 0, 0, 1)], new()));
}

static void Resampling()
{
    const int originalRate = 48000;
    const int sourceRate = 32000;
    var source = new AudioTrack("mono", sourceRate, 1, Enumerable.Range(0, sourceRate / 2)
        .Select(i => (float)(0.5 * Math.Sin(Math.Tau * 440 * i / sourceRate))).ToArray());
    var original = new AudioTrack("stereo", originalRate, 2, new float[originalRate * 2]);
    var offset = 901;
    var fit = Alignment.Fit(original, source, offset);
    Check(fit.Coverage == new FrameRange(offset, offset + originalRate / 2), "Wrong nominal resampled duration");
    Near(fit.Track.Samples[(offset - 1) * 2], 0);
    double squared = 0;
    for (var i = 400; i < 1400; i++)
    {
        var at = (i + offset) * 2;
        Near(fit.Track.Samples[at], fit.Track.Samples[at + 1]);
        squared += Math.Pow(fit.Track.Samples[at] - 0.5 * Math.Sin(Math.Tau * 440 * i / originalRate), 2);
    }
    Check(Math.Sqrt(squared / 1000) < 0.01, "Resampling generated unexpected delay or amplitude");
    var negative = Alignment.Fit(original, source, -900);
    Near(negative.Track.Samples[140], fit.Track.Samples[(offset + 970) * 2]);
    var stereo = new AudioTrack("stereo", 8000, 2, [0.5f, 1, -0.75f, 0.25f]);
    var downmix = Alignment.Fit(Track(0, 0, 0), stereo, -1);
    Near(downmix.Track.Samples[0], -0.25);
    Check(downmix.Coverage == new FrameRange(0, 1), "Wrong cropped coverage");
    Check(Alignment.Fit(original, source, original.Frames + 300).Coverage.Length == 0, "Non-overlap should be empty");
}

static void WaveRoundTrip()
{
    InTemp(directory =>
    {
        var path = Path.Combine(directory, "音声.wav");
        WaveFiles.WritePcm16(path, Track(-1.5f, -1, -0.1234f, 0.75f, 1.2f), 1);
        var read = WaveFiles.Read(path);
        Check(read is { Channels: 1, Rate: 8000, Frames: 5 }, "WAV header changed");
        Near(read.Samples[0], -1);
        Near(read.Samples[2], -0.1234, 1d / 32768);
        Near(read.Samples[4], 32767d / 32768);
        var invalid = Path.Combine(directory, "invalid.wav");
        File.WriteAllText(invalid, "not a wav file");
        Throws<FormatException>(() => WaveFiles.Read(invalid));
        var raw = File.ReadAllBytes(path);
        File.WriteAllBytes(invalid, raw[..^3]);
        Throws<IOException>(() => WaveFiles.Read(invalid));
        var extended = Path.Combine(directory, "extended-float.wav");
        using (var writer = new WaveFileWriter(extended, new WaveFormatExtensible(48000, 32, 2)))
        {
            writer.Write(BitConverter.GetBytes(0.375f), 0, 4);
            writer.Write(BitConverter.GetBytes(-0.5f), 0, 4);
        }
        var reread = WaveFiles.Read(extended);
        Check(reread is { Channels: 2, Rate: 48000, Frames: 1 }, "WAV extensible format was not preserved");
        Near(reread.Samples[0], 0.375);
        Near(reread.Samples[1], -0.5);
    });
}

static void Preview()
{
    var source = Track(0, 0.25f, 0.25f, 0.25f, 0.25f, 0.25f, 0, 0);
    var raw = Track(0, 0.5f, 0.5f, 0.5f, 0.5f, 0.5f, 0, 0);
    var mix = Reconstructor.Build(raw, Same(source), [new(1, 1, 2, 3, 0, 0, 1)], new());
    var range = new FrameRange(1, 6);
    foreach (var track in new[] { mix.Original, mix.Background, mix.Auto })
    {
        var provider = new PreviewProvider(track, range, 1);
        var samples = new float[8];
        Check(provider.Read(samples, 1, 6) == 5, "Clip should stop at selection boundary");
        Check(provider.Read(samples, 0, 2) == 0, "Expected end of stream");
        Check(samples.AsSpan(1, 5).SequenceEqual(track.Samples.AsSpan(1, 5)), "Range did not align to sample indices");
    }
    var manual = new PreviewProvider(mix.Background, range, 1, mix.Clips);
    var output = new float[5];
    manual.Read(output, 0, 1);
    Check(manual.Hit(2, 2) is null && manual.Hit(1, 2) == (1, 0, 0) && manual.Hit(1, 2) is null, "Incorrect manual lane, timestamp or re-trigger");
    manual.Read(output, 1, 4);
    Check(output.AsSpan().SequenceEqual(raw.Samples.AsSpan(1, 5)), "Perfectly timed manual audio should match original");
    var clipped = new PreviewProvider(Track(1.5f, -1.5f), new(0, 2), 1);
    clipped.Read(output, 0, 2);
    Check(clipped.ClampedSamples == 2 && output[0] == 1 && output[1] == -1, "Output clamp failed");
    var deviceInput = new PreviewProvider(Track(0.5f, 0.5f, -0.5f, -0.5f), new(0, 4), 1, edgeFade: 1).ToWaveProvider16();
    var bytes = new byte[8];
    Check(deviceInput.Read(bytes, 0, bytes.Length) == bytes.Length && deviceInput.WaveFormat.BitsPerSample == 16, "Device PCM framing failed");
    Check(BitConverter.ToInt16(bytes, 0) == 0 && BitConverter.ToInt16(bytes, 2) > 16000 && BitConverter.ToInt16(bytes, 4) < -16000
        && BitConverter.ToInt16(bytes, 6) == 0, "Preview edge fades or PCM conversion were incorrect");
}

static void Package()
{
    InTemp(directory =>
    {
        var original = Track(1.25f, 0.5f, 0.5f, 0.25f, 0.5f, 0.5f, 0.25f);
        var target = Track(0, 0.25f, 0.25f, 0.125f, 0.25f, 0.25f, 0.125f);
        var notes = new ChartNote[] { new(1, 1, 1, 3, 0, 0, 1, -2), new(2, 6, 3, 4, 0, 0, 1), new(3, 2, 4, 2, 0, 0, 1, 10) };
        var mix = Reconstructor.Build(original, Same(target), notes, new());
        var export = ChartExport.Write(directory, "出力テスト", 144.5m, mix);
        Check(export.Gain < 1 && export.Notes == 2 && export.OmittedNotes == 1, "Invalid export summary");
        using var json = JsonDocument.Parse(File.ReadAllText(Path.Combine(export.Path, "chart.json")));
        var chart = json.RootElement;
        Check(chart.GetProperty("title").GetString() == "出力テスト" && chart.GetProperty("bpm").GetDecimal() == 144.5m, "Missing title or BPM");
        Check(chart.GetProperty("timeline").GetProperty("sampleRate").GetInt32() == 8000, "Unexpected chart timebase");
        var bed = WaveFiles.Read(Path.Combine(export.Path, "background.wav"));
        var auto = WaveFiles.Read(Path.Combine(export.Path, "auto.wav"));
        var output = WaveFiles.Read(Path.Combine(export.Path, "original.wav"));
        Check(Reconstructor.Peak(output) <= 0.9991f, "Common gain did not protect PCM16 output");
        var sum = bed.Samples.Select(sample => (double)sample).ToArray();
        foreach (var note in chart.GetProperty("notes").EnumerateArray())
        {
            var file = WaveFiles.Read(Path.Combine(export.Path, note.GetProperty("audioFile").GetString()!));
            var start = note.GetProperty("startSample").GetInt32();
            if (note.GetProperty("id").GetInt32() == 1) Check(start == 0 && file.Frames == 2, "Negative shift must trim the PCM and move its start to zero");
            for (var i = 0; i < file.Frames; i++) sum[start + i] += file.Samples[i] * note.GetProperty("gain").GetDouble();
        }
        for (var i = 0; i < sum.Length; i++) Near(sum[i], auto.Samples[i], 2d / 32768);
    });
}

static void Demo()
{
    var demo = DemoAudio.Create();
    var mix = Reconstructor.Build(demo.Original, Same(demo.Target), demo.Notes, new());
    var metrics = mix.Compare(demo.Original.Extent);
    Check(metrics.MaxAbsoluteError < 1e-6 && metrics.RmsError < 1e-7 && metrics.AutoOver == 0, "Unexpected reconstruction error");
    Console.WriteLine($"  demo MaxAbsoluteError={metrics.MaxAbsoluteError:E6}; RMS={metrics.RmsError:E6}; peak={metrics.AutoPeak:F6}; above full scale={metrics.AutoOver}/{metrics.Samples}");
}

static void Throws<T>(Action action) where T : Exception
{
    try { action(); }
    catch (T) { return; }
    throw new Exception($"Expected {typeof(T).Name}");
}

static void InTemp(Action<string> test)
{
    var folder = Directory.CreateTempSubdirectory("rhythm-lab-test-");
    try { test(folder.FullName); }
    finally
    {
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()));
        if (folder.Parent?.FullName == root && folder.Name.StartsWith("rhythm-lab-test-", StringComparison.Ordinal)) folder.Delete(true);
    }
}
