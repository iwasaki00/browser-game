using System.Collections.Concurrent;
using System.Diagnostics;
using RhythmAudioLab;

internal static class StemWorkflowTests
{
    internal static (string, Action)[] Cases =>
    [
        ("workflow imports four classified WAV parts without changing the original", () => Temp(BatchFour)),
        ("workflow imports six parts and retains arbitrary names and alternate methods", () => Temp(BatchSix)),
        ("workflow rejects missing, repeated, original, and already registered media", () => Temp(RejectBatch)),
        ("workflow aligns mismatched rates, channels and lengths and compares sum and residual", Conversion),
        ("workflow estimates a known delay and exposes inverted polarity", AlignmentCheck),
        ("workflow persists original linkage, software/model terms, source transform history and progress", () => Temp(Persistence)),
        ("workflow leaves manual import available with missing external tools", () => Temp(MissingTool)),
        ("workflow CLI preserves literal args, drains both channels and returns the exit code", () => Temp(External)),
        ("workflow cancels the CLI tree and preserves the original WAV", () => Temp(CancelExternal)),
        ("workflow presets transfer from registered stems to candidate generation and Web export", () => Temp(AssistExport)),
        ("24 second song goes from four stems through candidates, PCM16 package and project restore", () => Temp(RealSongWorkflow)),
        ("long WAV excerpt preserves frames and rejects invalid, missing, and short media", () => Temp(Excerpt)),
        ("evaluation locations and legacy ranges survive project save and restore", () => Temp(EvaluationHistory)),
        ("Web PCM preflight enforces package capacity", PackageCapacity),
    ];

    private static readonly SeparationDetails Method = new("自作分離", "WAV取り込み", "test model", "software terms", "model terms");

    internal static void WriteFixture(string directory, int repeats = 1)
    {
        ChartAssistTests.WriteFixture(directory);
        var input = WaveFiles.Read(Path.Combine(directory, "fixture-original.wav"));
        var drums = WaveFiles.Read(Path.Combine(directory, "fixture-stem.wav"));
        if (repeats > 1)
        {
            input = input with { Samples = Enumerable.Range(0, repeats).SelectMany(_ => input.Samples).ToArray() };
            drums = drums with { Samples = Enumerable.Range(0, repeats).SelectMany(_ => drums.Samples).ToArray() };
            WaveFiles.WritePcm16(Original(directory), input, 1);
        }
        var backing = input.Samples.Select((value, i) => value - drums.Samples[i]).ToArray();
        var result = Path.Combine(directory, "results");
        Directory.CreateDirectory(result);
        WaveFiles.WritePcm16(Path.Combine(result, "fixture_(Drums).wav"), drums, 1);
        foreach (var (name, ratio) in new[] { ("Vocals", 0.20f), ("Bass", 0.30f), ("Other", 0.50f) })
            WaveFiles.WritePcm16(Path.Combine(result, $"fixture_({name}).wav"), input with { Samples = backing.Select(sample => sample * ratio).ToArray() }, 1);
    }

    private static string[] Files(string directory) => Directory.GetFiles(Path.Combine(directory, "results"), "*.wav").Order().ToArray();
    private static string Original(string directory) => Path.Combine(directory, "fixture-original.wav");

    private static void BatchFour(string root)
    {
        WriteFixture(root);
        var original = Original(root);
        var before = File.ReadAllBytes(original);
        var tracks = StemWorkflow.ReadBatch(WaveFiles.Read(original), original, Files(root), Method, [], 4);
        Check(tracks.Select(item => item.Spec.Category).ToHashSet().SetEquals(["ドラム", "ボーカル", "ベース", "その他"]), "classifications");
        Check(tracks.All(item => item.Spec.Origin is { Format: "WAV Pcm 16 bit", Separation.Model: "test model" }
            && item.Spec.Origin.OriginalName == Path.GetFileName(original)), "source provenance");
        Check(before.SequenceEqual(File.ReadAllBytes(original)), "original changed");
    }

    private static void BatchSix(string root)
    {
        WriteFixture(root);
        var original = Original(root);
        var audio = WaveFiles.Read(original);
        var names = new[] { "fixture_guitar.wav", "fixture_piano.wav" };
        foreach (var name in names) WaveFiles.WritePcm16(Path.Combine(root, "results", name), audio, 0.05);
        var six = StemWorkflow.ReadBatch(audio, original, Files(root), Method, [], 6);
        Check(six.Length == 6 && six.Any(item => item.Spec.Category == "ギター") && six.Any(item => item.Spec.Category == "ピアノ"), "six parts");
        var unknown = Path.Combine(root, "texture.wav");
        var alternative = Path.Combine(root, "alternative_drums.wav");
        WaveFiles.WritePcm16(unknown, audio, 0.13);
        WaveFiles.WritePcm16(alternative, audio, 0.2);
        var more = StemWorkflow.ReadBatch(audio, original, [unknown, alternative], Method with { Method = "比較方式" }, six);
        Check(more[0].Spec.Category == "" && more[0].Spec.Group == "texture", "unknown name");
        var list = StemWorkflow.ChooseVersions(six.Concat(more));
        Check(list.Count(item => item.Spec.Group == "ドラム") == 2 && list.Count(item => item.Spec.Group == "ドラム" && item.Spec.Active) == 1, "same instrument variants");
        var prepared = StemLibrary.Prepare(audio, list);
        Check(StemWorkflow.Review(audio, prepared).IncludedIds.Length == 7, "alternatives double counted");
    }

    private static void RejectBatch(string root)
    {
        WriteFixture(root);
        var path = Original(root);
        var raw = WaveFiles.Read(path);
        var files = Files(root);
        Reject<InvalidDataException>(() => StemWorkflow.ReadBatch(raw, path, files[..3], Method, [], 4));
        Reject<InvalidDataException>(() => StemWorkflow.ReadBatch(raw, path, [files[0], files[0]], Method, []));
        Reject<InvalidDataException>(() => StemWorkflow.ReadBatch(raw, path, [path], Method, []));
        Reject<InvalidDataException>(() => StemWorkflow.ReadBatch(raw, path, [Path.Combine(root, "missing.wav")], Method, []));
        var registered = StemWorkflow.ReadBatch(raw, path, files, Method, []);
        Reject<InvalidDataException>(() => StemWorkflow.ReadBatch(raw, path, [files[0]], Method, registered));
    }

    private static void Conversion()
    {
        var reference = new AudioTrack("ref", 48000, 2, new float[96000]);
        var source = new AudioTrack("44.1k short", 44100, 1, Enumerable.Repeat(0.2f, 22050).ToArray());
        var aligned = Alignment.Fit(reference, source, 480);
        Check(aligned.Coverage == new FrameRange(480, 24480) && aligned.Track.Rate == 48000 && aligned.Track.Channels == 2, "resample, channel map or padding");
        var stem = new LoadedStem(new("1", "Bass", "Bass", "manual", null, Demo: true, Gain: 0.5f, OffsetMs: 10), source, aligned);
        var referenceMix = aligned.Track with { Samples = aligned.Track.Samples.Select(value => value / 2).ToArray() };
        var review = StemWorkflow.Review(referenceMix, [stem]);
        Check(review.SumStats.MaxDifference == 0 && review.ResidualStats.Peak == 0, "sum and residual");
        var inverted = stem with { Spec = stem.Spec with { Invert = true } };
        Check(StemWorkflow.Review(referenceMix, [inverted]).ResidualStats.Peak > 0.19f, "polarity or gain");
        var muted = stem with { Spec = stem.Spec with { Mute = true } };
        Check(StemWorkflow.Review(referenceMix, [muted]).SumStats.Peak == 0, "mute");
        var solo = stem with { Spec = stem.Spec with { Solo = true } };
        var second = stem with { Spec = stem.Spec with { Id = "2", Group = "Guitar" } };
        Check(StemWorkflow.Review(referenceMix, [solo, second]).IncludedIds.SequenceEqual(["1"]), "solo");
    }

    private static void AlignmentCheck()
    {
        const int rate = 8000, offset = 57;
        var rng = new Random(840);
        var reference = new AudioTrack("original", rate, 1, Enumerable.Range(0, 5000).Select(_ => (float)(rng.NextDouble() - 0.5)).ToArray());
        var source = reference with { Samples = reference.Samples.Skip(offset).Select(value => -value).ToArray() };
        var estimate = AlignmentAnalysis.Estimate(reference, source, new(800, 4200), 0, 200);
        Check(estimate.FrameOffset == offset && estimate.Correlation < -0.99, "known offset and negative polarity");
    }

    private static void Persistence(string root)
    {
        WriteFixture(root);
        var path = Original(root);
        var audio = WaveFiles.Read(path);
        var stems = StemWorkflow.ReadBatch(audio, path, Files(root), Method, [], 4);
        var aligned = StemLibrary.Prepare(audio, StemWorkflow.ChooseVersions(stems));
        var item = aligned[0];
        var changed = aligned.Select(stem => stem == item ? item with { Spec = item.Spec with { OffsetMs = -4, Gain = 0.62f, Invert = true } } : stem).ToArray();
        var after = StemLibrary.Prepare(audio, changed);
        var workflow = StemWorkflowState.Empty with { Details = Method };
        workflow = StemWorkflow.RecordConversions(workflow.Advance(WorkflowStep.Registered), audio, aligned);
        workflow = StemWorkflow.RecordConversions(workflow, audio, after);
        var saved = new StudyProject(2, "test", 120, path, null, false, false, audio.Rate, audio.Channels, audio.Frames, false, 0,
            new(), audio.Extent, [], 0, 0.75f, Stems: after.Select(stem => stem.Spec).ToArray(), Workflow: workflow);
        var projectPath = Path.Combine(root, "project.json");
        StudyJson.Save(projectPath, StudyJson.RelativePaths(projectPath, saved));
        var read = StudyJson.ReadProject(projectPath);
        Check(read.Workflow is { } state && state.Details.SoftwareTerms == "software terms" && state.Details.ModelTerms == "model terms"
            && state.Reached(WorkflowStep.Registered) && state.Conversions.Length == 5 && state.Conversions[^1].OffsetFrames == -64
            && state.Conversions[^1].Gain == 0.62f && state.Conversions[^1].Invert, "workflow metadata");
        Check(StudyJson.ResolvePath(projectPath, read.OriginalPath) == path && read.Stems![0].Origin!.OriginalName == Path.GetFileName(path)
            && StudyJson.ResolvePath(projectPath, read.Stems[0].Path) == after[0].Spec.Path, "relative original and result paths");
    }

    private static void MissingTool(string root)
    {
        var missing = Path.Combine(root, "missing.exe");
        Reject<FileNotFoundException>(() => LocalStemTool.LaunchGui(missing));
        Reject<FileNotFoundException>(() => LocalStemTool.RunAsync(missing, "", root, "", null, default).GetAwaiter().GetResult());
        BatchFour(root);
    }

    private static string TestTool()
    {
        var host = Environment.ProcessPath!;
        if (Path.GetFileName(host).Equals("dotnet.exe", StringComparison.OrdinalIgnoreCase))
        {
            Environment.SetEnvironmentVariable("DOTNET_ROOT", Path.GetDirectoryName(host));
            Environment.SetEnvironmentVariable("DOTNET_ROOT_X64", Path.GetDirectoryName(host));
        }
        return Path.Combine(AppContext.BaseDirectory, "Tests.exe");
    }

    private sealed class TestLog(Action<string> output) : IProgress<string> { public void Report(string value) => output(value); }

    private static void External(string root)
    {
        WriteFixture(root);
        var input = Original(root);
        var marker = Path.Combine(root, "gui-launch.txt");
        Environment.SetEnvironmentVariable("RHYTHM_TEST_GUI_MARKER", marker);
        try
        {
            LocalStemTool.LaunchGui(TestTool());
            Check(SpinWait.SpinUntil(() => File.Exists(marker), TimeSpan.FromSeconds(5)), "configured .exe launch");
        }
        finally { Environment.SetEnvironmentVariable("RHYTHM_TEST_GUI_MARKER", null); }
        var lines = new ConcurrentQueue<string>();
        var finished = LocalStemTool.RunAsync(TestTool(), input, root, "literal & model ^ A", new TestLog(lines.Enqueue), default).GetAwaiter().GetResult();
        Check(finished.ExitCode == 0 && File.Exists(Path.Combine(finished.OutputDirectory, "copied.wav"))
            && lines.Any(line => line.Contains("[出力] model=literal & model ^ A")) && lines.Any(line => line.Contains("[エラー] stderr marker")), "CLI argument or successful output");
        var failed = LocalStemTool.RunAsync(TestTool(), input, root, "fail", new TestLog(lines.Enqueue), default).GetAwaiter().GetResult();
        Check(failed.ExitCode == 9 && lines.Count > 1000, "exit status or piped output");
        Check(File.ReadAllBytes(input).SequenceEqual(File.ReadAllBytes(Path.Combine(finished.OutputDirectory, "copied.wav"))), "input safety");
    }

    private static void CancelExternal(string root)
    {
        WriteFixture(root);
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(12));
        var ready = new TaskCompletionSource<(int Parent, int Child)>(TaskCreationOptions.RunContinuationsAsynchronously);
        var output = new TestLog(line =>
        {
            var values = line.Replace("[出力] ", "").Split(':');
            if (values.Length == 3 && values[0] == "ready") ready.TrySetResult((int.Parse(values[1]), int.Parse(values[2])));
        });
        var running = LocalStemTool.RunAsync(TestTool(), Original(root), root, "wait", output, cts.Token);
        try
        {
            var pids = ready.Task.WaitAsync(TimeSpan.FromSeconds(8)).GetAwaiter().GetResult();
            cts.Cancel();
            Reject<OperationCanceledException>(() => running.GetAwaiter().GetResult());
            foreach (var id in new[] { pids.Parent, pids.Child })
                try { using var process = Process.GetProcessById(id); Check(process.WaitForExit(2500), "CLI process still alive"); }
                catch (ArgumentException) { }
        }
        finally { cts.Cancel(); try { running.GetAwaiter().GetResult(); } catch (OperationCanceledException) { } }
    }

    internal static int CliFixture(string input, string output, string model)
    {
        Console.WriteLine($"model={model}");
        Console.Error.WriteLine("stderr marker");
        if (model == "fail")
        {
            Parallel.Invoke(() => { for (var i = 0; i < 1000; i++) Console.WriteLine($"line {i}"); },
                () => { for (var i = 0; i < 1000; i++) Console.Error.WriteLine($"error {i}"); });
            return 9;
        }
        if (model == "wait")
        {
            using var child = Process.Start(new ProcessStartInfo(Environment.ProcessPath!) { UseShellExecute = false, ArgumentList = { "--fixture-child" } })!;
            Console.WriteLine($"ready:{Environment.ProcessId}:{child.Id}");
            Thread.Sleep(15000);
            return 0;
        }
        File.Copy(input, Path.Combine(output, "copied.wav"));
        return 0;
    }

    private static void AssistExport(string root)
    {
        WriteFixture(root);
        var path = Original(root);
        var original = WaveFiles.Read(path);
        var stems = StemLibrary.Prepare(original, StemWorkflow.ChooseVersions(StemWorkflow.ReadBatch(original, path, Files(root), Method, [], 4)));
        var drums = stems.Single(item => item.Spec.Category == "ドラム");
        var options = StemWorkflow.Preset(drums.Spec.Category, original.Extent);
        Check(options.MinGapMs < StemWorkflow.Preset("ボーカル", original.Extent).MinGapMs && options.FadeInMs == 1, "preset");
        var found = ChartAssist.Detect(drums.Aligned!, drums.Spec.Id, options, new(), 120);
        Check(found.Length >= 10, $"preset detection {found.Length}");
        var run = new AnalysisRun(1, drums.Spec.Id, 0, options, DateTimeOffset.Now, found.Length);
        var state = ChartAssist.Merge(AssistState.Empty, run, found, original.Rate);
        var notes = ChartAssist.Adopt(state, [], state.Candidates.Take(6).Select(item => item.Id).ToHashSet(), 1,
            new Dictionary<string, AlignedTarget> { [drums.Spec.Id] = drums.Aligned! }, original).Notes;
        var mix = Reconstructor.BuildStems(original, stems, false, notes, new());
        var package = ChartExport.Write(root, "Workflow test", 120, mix, stems.Select(item => item.Spec).ToArray(), true);
        Check(PlayerPackage.ReadAndValidate(package.Path).Notes.Length == 6 && package.Verification.Clipped == 0, "Web export");
    }

    private static void RealSongWorkflow(string root)
    {
        WriteFixture(root, 4);
        var path = Original(root);
        var original = WaveFiles.Read(path);
        var stems = StemLibrary.Prepare(original, StemWorkflow.ReadBatch(original, path, Files(root), Method, [], 4));
        var drums = stems.Single(item => item.Spec.Category == "ドラム");
        var options = StemWorkflow.Preset(drums.Spec.Category, original.Extent);
        var found = ChartAssist.Detect(drums.Aligned!, drums.Spec.Id, options, new(), 120);
        Check(original.Frames == 24 * original.Rate && found.Length >= 40 && found.Any(item => item.Onset > 20 * original.Rate), "duration or candidates");
        var run = new AnalysisRun(1, drums.Spec.Id, 0, options, DateTimeOffset.Now, found.Length);
        var state = ChartAssist.Merge(AssistState.Empty, run, found, original.Rate);
        var adopted = ChartAssist.Adopt(state, [], state.Candidates.Skip(1).Select(item => item.Id).ToHashSet(), 1,
            new Dictionary<string, AlignedTarget> { [drums.Spec.Id] = drums.Aligned! }, original);
        var project = new StudyProject(2, "24秒の自作曲", 120, path, null, false, false, original.Rate, original.Channels,
            original.Frames, false, 0, new(), original.Extent, adopted.Notes, 0, 0.75f, Stems: stems.Select(stem => stem.Spec).ToArray(), ChartAssist: adopted.State);
        var projectPath = Path.Combine(root, "project.json");
        StudyJson.Save(projectPath, StudyJson.RelativePaths(projectPath, project));
        var saved = StudyJson.ReadProject(projectPath);
        Check(saved.Notes.Length == found.Length - 1 && saved.Stems!.Length == 4 && saved.ChartAssist!.Runs.Single().Options == options, "restored project");
        var mix = Reconstructor.BuildStems(original, stems, false, saved.Notes, new());
        var package = ChartExport.Write(root, saved.Title, saved.Bpm, mix, saved.Stems, true);
        var returned = PlayerPackage.ReadAndValidate(package.Path);
        Check(returned.DurationSamples == original.Frames && returned.Notes.Length == saved.Notes.Length, "package timeline");
        Check(package.Verification.MaxVsAuto <= 2d / 32768 && package.Verification.Clipped == 0, "PCM16 reconstruction");
        var metrics = mix.Compare(original.Extent);
        Console.WriteLine($"  24s float max={metrics.MaxAbsoluteError:E6} RMS={metrics.RmsError:E6}; PCM16 max={package.Verification.MaxVsAuto:E6} RMS={package.Verification.RmsVsAuto:E6}");
        File.Delete(Path.Combine(package.Path, "background.wav"));
        Reject<FileNotFoundException>(() => PlayerPackage.ReadAndValidate(package.Path));
    }

    private static void Excerpt(string root)
    {
        var original = Path.Combine(root, "long.wav");
        var stem = Path.Combine(root, "long_bass.wav");
        static AudioTrack LongTrack(int rate) => new("long", rate, 1,
            Enumerable.Range(0, rate * 210).Select(index => (index % 997 - 498) / 32768f).ToArray());
        var a = LongTrack(8000);
        var b = LongTrack(16000);
        WaveFiles.WritePcm16(original, a, 1);
        WaveFiles.WritePcm16(stem, b, 1);
        var before = System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(original));
        if (!WaveFiles.RecommendedLimitExceeded(WaveFiles.Inspect(original)) || WaveFiles.Read(original).Frames != a.Frames) throw new InvalidDataException("long WAV");
        var excerpt = ExperimentExcerpt.Write(root, original, [stem], 185.125m, 24);
        var result = WaveFiles.Read(excerpt.Original);
        var bass = WaveFiles.Read(excerpt.Stems.Single());
        Check(result.Samples.SequenceEqual(a.Samples.Skip(1481000).Take(192000))
            && bass.Samples.SequenceEqual(b.Samples.Skip(2962000).Take(384000)), "native grids and PCM");
        Check(File.Exists(Path.Combine(excerpt.Folder, "excerpt.json"))
            && before.SequenceEqual(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(original))), "original and metadata");
        Reject<InvalidDataException>(() => ExperimentExcerpt.Write(root, original, [stem], 193, 24));
        Reject<InvalidDataException>(() => ExperimentExcerpt.Write(root, original, [Path.Combine(root, "missing.wav")], 1, 24));
        var invalid = Path.Combine(root, "invalid.wav");
        File.WriteAllText(invalid, "broken");
        Reject<InvalidDataException>(() => ExperimentExcerpt.Write(root, original, [invalid], 0, 24));
        Check(Directory.GetDirectories(root, "experiment-*").Length == 1, "failed job left partial output");
    }

    private static void EvaluationHistory(string root)
    {
        var audio = new AudioTrack("fixture.wav", 8000, 1, new float[40000]);
        var project = new StudyProject(2, "fixture", 120, null, null, true, false, 8000, 1, audio.Frames, false, 0,
            new(), new(4000, 28000), [], 0, 1, Stems: []);
        var legacy = System.Text.Json.JsonSerializer.SerializeToElement(new { project, originalName = audio.Name });
        var entry = System.Text.Json.JsonSerializer.SerializeToElement(new { project, originalName = audio.Name, location = new EvaluationLocation(12000, 4) });
        var file = Path.Combine(root, "project.json");
        StudyJson.Save(file, project with { Evaluations = [legacy, entry] });
        var saved = StudyJson.ReadProject(file).Evaluations!;
        Check(EvaluationLocation.Read(saved[0], audio, null) == (project.Range, null), "legacy range");
        Check(EvaluationLocation.Read(saved[1], audio, null) == (new FrameRange(4000, 28000), 4), "marked range");
        Check(EvaluationLocation.Read(saved[1], audio with { Name = "another.wav" }, null) is null, "wrong media");
    }

    private static void PackageCapacity()
    {
        const int frames = 9_000_000;
        PlayerPackage.CheckPcmCapacity(frames, 2, 0);
        Reject<InvalidDataException>(() => PlayerPackage.CheckPcmCapacity(frames, 2, 16_000_000));
        Reject<InvalidDataException>(() => PlayerPackage.CheckPcmCapacity(11_000_000, 2, 0));
    }

    private static void Temp(Action<string> action)
    {
        var directory = Directory.CreateTempSubdirectory("rhythm-stems-");
        try { action(directory.FullName); }
        finally { directory.Delete(true); }
    }

    private static void Check(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static void Reject<T>(Action action) where T : Exception
    {
        try { action(); }
        catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}");
    }
}
