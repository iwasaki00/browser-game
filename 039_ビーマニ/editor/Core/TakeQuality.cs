namespace RhythmAudioLab;

public static class TakeQuality
{
    public static readonly string[] Lanes = ["KEY1", "KEY2", "KEY3", "KEY4", "KEY5", "SCRATCH"];
    private static readonly Dictionary<string, int> Points = new(StringComparer.Ordinal)
    {
        ["PERFECT"] = 1000, ["GREAT"] = 800, ["GOOD"] = 500, ["BAD"] = 100, ["MISS"] = 0,
    };

    public sealed record Metrics(int Judged, int Hits, int SampleCount, int Score, double? Accuracy, double? Median,
        double? MeanAbsolute, double? P90Absolute, double? Early, double? Neutral, double? Late);
    public sealed record Entry(string Path, WebReplay.Inspection Review, string Label);
    public sealed record Session(string Directory, Entry[] Takes, string Conditions, AudioTrack Waveform);

    public static Session Read(string directory, IReadOnlyList<string> paths)
    {
        if (paths.Count is < 2 or > 8) throw new InvalidDataException("同じ譜面の演奏ログを2〜8件選んでください。");
        var package = new WebReplay.PackageSession(directory);
        var entries = paths.Select((path, i) => new Entry(path, package.Inspect(path), $"T{i + 1}")).ToArray();
        var first = entries[0].Review;
        if (first.Song.Version == 3) throw new InvalidDataException("全曲の演奏ログは区間一覧の「全曲プレイ用に書き出し」から試聴比較できます。複数テイク比較には区間別のパッケージを選んでください。");
        if (first.Rows.Length == 0) throw new InvalidDataException("比較できるノートがありません。");
        var chart = Chart(first.Song);
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in entries)
        {
            var take = entry.Review.Take;
            var manifest = entry.Review.Song;
            if (take.TakeId is { Length: > 0 } id && !ids.Add(id)) throw new InvalidDataException("同じテイクIDのログが重複しています。");
            if (manifest.Title != first.Song.Title || manifest.SampleRate != first.Song.SampleRate || manifest.DurationSamples != first.Song.DurationSamples
                || manifest.Channels != first.Song.Channels || manifest.Background != first.Song.Background || !Chart(manifest).SequenceEqual(chart))
                throw new InvalidDataException("同じ譜面・同じキー音配置で演奏したテイクを選んでください。");
        }
        var conditions = entries.Select(entry => (Settings: string.Join(" / ", Settings(entry.Review.Take)),
            Devices: Devices(entry.Review.Take))).Distinct().Count();
        var variants = entries.Any(entry => entry.Review.Take.InitialTiming is null)
            ? "設定不明のテイクを含みます。" : conditions > 1 ? "補正値・入力機器・出力環境が異なるテイクを含みます。" : "記録された比較条件は共通です。";
        if (entries.Any(entry => entry.Review.Take.Package is null)) variants += " 旧ログは譜面のみ照合。";
        var waveform = WaveFiles.Read(Path.Combine(directory, first.Song.Background));
        return new(directory, entries, variants, waveform);
    }

    private static IEnumerable<(int Id, int Lane, int Judge, int Playback, string File, int Slice, int Length, float Gain)> Chart(PlayerPackage.Manifest song)
    {
        var audio = song.KeySounds.ToDictionary(key => key.Id, key => key.File);
        return song.Notes.OrderBy(note => note.Id).Select(note => (note.Id, note.Lane, note.JudgeSample + song.ChartOffsetSamples,
            note.PlaybackSample + song.ChartOffsetSamples, audio[note.KeySoundId], note.SliceStartSample, note.SliceLengthSamples, note.Gain));
    }

    public static string Devices(WebReplay.Take take) => take.InputDevices is { Length: > 0 }
        ? string.Join(" / ", take.InputDevices.Order(StringComparer.Ordinal)) : "—";

    public static string[] Settings(WebReplay.Take take) => take.Inputs.Select(input => input.Correction).Prepend(take.InitialTiming)
        .OfType<WebReplay.Timing>().Distinct()
        .Select(timing => $"{timing.Profile} · 表示 {timing.DisplayMs:+0;-0;0} ms · 入力 {timing.InputMs:+0;-0;0} ms {timing.Memo}").ToArray();

    public static Metrics Measure(IEnumerable<WebReplay.Row> rows, bool corrected)
    {
        var values = rows.ToArray();
        var graded = values.Select(row => row.Judgment ?? row.Result).Where(Points.ContainsKey).ToArray();
        var errors = values.Select(row => corrected ? row.CorrectedDeltaMs : row.RawDeltaMs)
            .OfType<double>().Where(double.IsFinite).Order().ToArray();
        var score = graded.Sum(grade => Points[grade]);
        var accuracy = graded.Length == 0 ? (double?)null : score / (1000d * graded.Length);
        var hits = graded.Count(grade => grade != "MISS");
        if (errors.Length == 0) return new(graded.Length, hits, 0, score, accuracy, null, null, null, null, null, null);
        var middle = errors.Length / 2;
        var median = errors.Length % 2 == 0 ? (errors[middle - 1] + errors[middle]) / 2 : errors[middle];
        var absolute = errors.Select(Math.Abs).Order().ToArray();
        var early = errors.Count(value => value < -5) / (double)errors.Length;
        var late = errors.Count(value => value > 5) / (double)errors.Length;
        return new(graded.Length, hits, errors.Length, score, accuracy, median,
            absolute.Average(), absolute[(int)Math.Ceiling(0.9 * absolute.Length) - 1], early, 1 - early - late, late);
    }
}
