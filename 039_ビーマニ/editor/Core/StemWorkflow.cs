using System.Diagnostics;
using NAudio.Wave;

namespace RhythmAudioLab;

public sealed record SeparationDetails(string Method, string Tool = "", string Model = "", string SoftwareTerms = "", string ModelTerms = "");
public sealed record StemOrigin(string OriginalName, SeparationDetails Separation, string Format, DateTimeOffset ImportedAt);
public sealed record StemConversion(DateTimeOffset At, string StemId, int InputRate, int InputChannels, int InputFrames, int OutputRate,
    int OutputChannels, int OutputFrames, FrameRange Coverage, int OffsetFrames, float Gain, bool Invert);
public enum WorkflowStep { Original, ResultsPrepared, Registered, Grid, Candidates, Adopted, Compared, Exported }
public sealed record WorkflowEvent(WorkflowStep Step, DateTimeOffset At);
public sealed record StemWorkflowState(SeparationDetails Details, WorkflowEvent[] Events, StemConversion[] Conversions,
    string GuiExecutable = "", string CliExecutable = "", string OutputFolder = "")
{
    public static StemWorkflowState Empty { get; } = new(new("分離済みWAV"), [], []);
    public bool Reached(WorkflowStep step) => Events.Any(item => item.Step == step);
    public StemWorkflowState Advance(WorkflowStep step) => Reached(step) ? this
        : this with { Events = [.. Events, new(step, DateTimeOffset.Now)] };
}

public sealed record StemReview(AudioTrack Sum, AudioTrack Residual, SignalStats SumStats, SignalStats ResidualStats, string[] IncludedIds);

public static class StemWorkflow
{
    private static readonly StringComparer Paths = OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
    private static readonly (string Label, string[] Aliases)[] Names =
    [
        ("ボーカル", ["vocal", "vocals", "voice", "ボーカル", "歌"]),
        ("ドラム", ["drum", "drums", "percussion", "ドラム", "打楽器"]),
        ("ベース", ["bass", "ベース"]),
        ("ギター", ["guitar", "guitars", "ギター"]),
        ("ピアノ", ["piano", "keys", "keyboard", "ピアノ", "鍵盤"]),
        ("その他", ["other", "others", "その他"]),
        ("伴奏", ["instrumental", "accompaniment", "伴奏"]),
    ];
    public static string[] Categories => Names.Select(item => item.Label).ToArray();

    public static string Guess(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path);
        var tokens = name.Split([' ', '_', '-', '.', '(', ')', '[', ']', '{', '}'], StringSplitOptions.RemoveEmptyEntries);
        // UVR and many exports suffix the part to the original title.
        for (var i = tokens.Length - 1; i >= 0; i--)
            foreach (var (label, aliases) in Names)
                if (aliases.Contains(tokens[i], StringComparer.OrdinalIgnoreCase)) return label;
        return "";
    }

    public static AssistOptions Preset(string category, FrameRange range) => category switch
    {
        "ドラム" => new(range, 72, 55, -44, 5, 26, 260, 1, 13),
        "ベース" => new(range, 68, 100, -50, 12, 36, 425, 3, 25),
        "ギター" => new(range, 57, 95, -43, 8, 30, 400, 2, 20),
        "ピアノ" => new(range, 65, 75, -46, 7, 30, 430, 2, 22),
        "ボーカル" => new(range, 80, 138, -52, 15, 44, 560, 4, 30),
        _ => new(range),
    };

    public static LoadedStem[] ReadBatch(AudioTrack original, string? originalPath, IEnumerable<string> paths, SeparationDetails details,
        IEnumerable<LoadedStem> existing, int expected = 0, CancellationToken token = default, IProgress<string>? progress = null)
    {
        var filenames = paths.Select(Path.GetFullPath).ToArray();
        var prior = existing.ToArray();
        ValidateCount(filenames.Length, prior.Length, expected);
        var used = prior.Where(stem => stem.Spec.Path is not null).Select(stem => Path.GetFullPath(stem.Spec.Path!)).ToHashSet(Paths);
        if (originalPath is not null) used.Add(Path.GetFullPath(originalPath));
        foreach (var path in filenames)
        {
            token.ThrowIfCancellationRequested();
            if (!used.Add(path)) throw new InvalidDataException($"原曲または登録・選択済みファイルと重複しています。{Path.GetFileName(path)}");
            if (!File.Exists(path) || !string.Equals(Path.GetExtension(path), ".wav", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException($"読み込めるWAVがありません。{Path.GetFileName(path)}");
        }
        var staged = new List<LoadedStem>();
        var decoded = prior.Sum(item => item.Raw.Samples.LongLength);
        foreach (var path in filenames)
        {
            token.ThrowIfCancellationRequested();
            var wav = WaveFiles.Read(path, token, progress);
            decoded += wav.Samples.Length;
            if (decoded > 128_000_000) throw new InvalidDataException("分離音源がメモリ上限を超えます。不要なパートを外すか、15～30秒の実験区間を作ってから取り込んでください。");
            using var reader = WaveFiles.Open(path);
            var format = $"WAV {reader.WaveFormat.Encoding} {reader.WaveFormat.BitsPerSample} bit";
            var name = Path.GetFileNameWithoutExtension(path);
            var category = Guess(path);
            var group = category.Length == 0 ? name : category;
            staged.Add(new(new(Guid.NewGuid().ToString("N"), group, name, details.Method, path, Category: category,
                Origin: new(original.Name, details, format, DateTimeOffset.Now)), wav));
        }
        return staged.ToArray();
    }

    public static void ValidateCount(int count, int existing, int expected)
    {
        if (expected is not (0 or 4 or 6)) throw new ArgumentOutOfRangeException(nameof(expected));
        if (count < 1 || count + existing > StemLibrary.MaxStems)
            throw new InvalidDataException($"WAVを1件以上選択してください。編集プロジェクトは合計{StemLibrary.MaxStems}件までです。");
        if (expected != 0 && count != expected)
            throw new InvalidDataException($"想定 {expected}パート、選択 {count}件です。ファイルの不足・余分を確認してください。");
    }

    public static LoadedStem[] ChooseVersions(IEnumerable<LoadedStem> items)
    {
        var list = items.ToArray();
        var use = list.GroupBy(item => item.Spec.Group, StringComparer.OrdinalIgnoreCase)
            .Select(group => (group.FirstOrDefault(item => item.Spec.Active) ?? group.First()).Spec.Id).ToHashSet();
        return list.Select(item => item with { Spec = item.Spec with { Active = use.Contains(item.Spec.Id) } }).ToArray();
    }

    public static StemReview Review(AudioTrack original, IReadOnlyList<LoadedStem> stems, string? soloId = null)
    {
        var solo = stems.Any(stem => stem.Spec.Active && stem.Spec.Solo && !stem.Spec.Mute);
        var sources = stems.Where(stem => stem.Aligned is not null && !stem.Spec.Mute &&
            (soloId is not null ? stem.Spec.Id == soloId : stem.Spec.Active && (!solo || stem.Spec.Solo))).ToArray();
        var sum = new float[original.Samples.Length];
        var sumTrack = original with { Name = "分離音源の合計", Samples = sum };
        foreach (var source in sources)
        {
            var aligned = source.Aligned!;
            var gain = source.Spec.Gain * (source.Spec.Invert ? -1 : 1);
            for (var i = aligned.Coverage.Start * original.Channels; i < aligned.Coverage.End * original.Channels; i++)
                sum[i] += aligned.Track.Samples[i] * gain;
        }
        var residual = new float[sum.Length];
        for (var i = 0; i < residual.Length; i++) residual[i] = original.Samples[i] - sum[i];
        var difference = original with { Name = "原曲 − 合計", Samples = residual };
        return new(sumTrack, difference, SignalStats.Of(sumTrack, original.Extent, original), SignalStats.Of(difference, original.Extent), sources.Select(item => item.Spec.Id).ToArray());
    }

    public static StemWorkflowState RecordConversions(StemWorkflowState state, AudioTrack original, IEnumerable<LoadedStem> tracks)
    {
        var history = state.Conversions.ToList();
        var last = history.GroupBy(item => item.StemId).ToDictionary(group => group.Key, group => group.Last());
        foreach (var stem in tracks.Where(stem => stem.Spec.Origin is not null && stem.Aligned is not null))
        {
            var item = new StemConversion(DateTimeOffset.Now, stem.Spec.Id, stem.Raw.Rate, stem.Raw.Channels, stem.Raw.Frames,
                original.Rate, original.Channels, original.Frames, stem.Aligned!.Coverage, stem.Aligned.OffsetFrames, stem.Spec.Gain, stem.Spec.Invert);
            if (!last.TryGetValue(item.StemId, out var previous) || previous with { At = item.At } != item) history.Add(item);
        }
        return state with { Conversions = history.TakeLast(2000).ToArray() };
    }
}

public sealed record LocalToolResult(int ExitCode, string OutputDirectory);

public static class LocalStemTool
{
    private static ProcessStartInfo Configure(string executable)
    {
        if (!Path.IsPathFullyQualified(executable) || !File.Exists(executable)
            || !string.Equals(Path.GetExtension(executable), ".exe", StringComparison.OrdinalIgnoreCase))
            throw new FileNotFoundException("既にインストールされた実行ファイル（.exe）の絶対パスを指定してください。", executable);
        return new(executable) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(executable)! };
    }

    public static void LaunchGui(string executable)
    {
        using var process = Process.Start(Configure(executable)) ?? throw new InvalidOperationException("外部GUIを起動できませんでした。");
    }

    public static async Task<LocalToolResult> RunAsync(string executable, string input, string folder, string model,
        IProgress<string>? log, CancellationToken token)
    {
        var start = Configure(executable);
        if (!File.Exists(input)) throw new FileNotFoundException("原曲のWAVが見つかりません。", input);
        if (!Directory.Exists(folder)) throw new DirectoryNotFoundException("存在する出力フォルダを選んでください。");
        token.ThrowIfCancellationRequested();
        var workspace = Path.Combine(Path.GetFullPath(folder), $"stem-run-{Guid.NewGuid():N}");
        var destination = Path.Combine(workspace, "results");
        Directory.CreateDirectory(destination);
        var copy = Path.Combine(workspace, "input.wav");
        await using (var source = File.OpenRead(input))
        await using (var staged = File.Create(copy))
            await source.CopyToAsync(staged, token).ConfigureAwait(false);
        token.ThrowIfCancellationRequested();
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = start.RedirectStandardError = true;
        foreach (var arg in new[] { "--input", copy, "--output", destination, "--model", model }) start.ArgumentList.Add(arg);
        using var process = Process.Start(start) ?? throw new InvalidOperationException("外部CLIを起動できませんでした。");
        log?.Report($"出力先 {destination}");
        var stdout = DrainAsync(process.StandardOutput, "出力", log);
        var stderr = DrainAsync(process.StandardError, "エラー", log);
        try
        {
            await process.WaitForExitAsync(token).ConfigureAwait(false);
            await Task.WhenAll(stdout, stderr).WaitAsync(token).ConfigureAwait(false);
            return new(process.ExitCode, destination);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(entireProcessTree: true); }
            catch (InvalidOperationException) when (process.HasExited) { }
            await process.WaitForExitAsync().ConfigureAwait(false);
            await Task.WhenAll(stdout, stderr).WaitAsync(TimeSpan.FromSeconds(5)).ConfigureAwait(false);
            throw;
        }
    }

    private static async Task DrainAsync(StreamReader channel, string name, IProgress<string>? log)
    {
        while (await channel.ReadLineAsync().ConfigureAwait(false) is { } line) log?.Report($"[{name}] {line}");
    }
}
