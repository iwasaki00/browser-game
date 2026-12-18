using System.Text.Json;

namespace RhythmAudioLab;

public enum ProjectKind { Single, Multiple, Song, Chart, Sections, Input, Diagnostics, Settings, History, Unknown, Invalid, Unsupported, Missing }

public sealed record ProjectCounts(string Name, int Stems, int Notes, int? Candidates, int? Adopted, int? Pending, int? Excluded)
{
    internal static ProjectCounts From(string name, StudyProject state)
    {
        var entries = state.ChartAssist?.Candidates;
        return new(name, state.Stems!.Length, state.Notes.Length, entries?.Length,
            entries?.Count(c => c.Status == CandidateStatus.Adopted),
            entries?.Count(c => c.Status == CandidateStatus.Pending),
            entries?.Count(c => c.Status == CandidateStatus.Excluded));
    }

    internal static ProjectCounts Total(int stems, ProjectCounts[] rows)
    {
        int? Sum(Func<ProjectCounts,int?> field) => rows.All(x => field(x).HasValue) ? rows.Sum(field) : null;
        return new("全区間", stems, rows.Sum(s => s.Notes), Sum(s => s.Candidates),
            Sum(s => s.Adopted), Sum(s => s.Pending), Sum(s => s.Excluded));
    }
}

// Metadata and validated edit state share one JSON read. No media is opened here.
public sealed record ProjectFile(string FilePath, ProjectKind Kind, string Description, string Message,
    DateTime? Modified = null, long Bytes = 0, StudyProject? Single = null, SectionProject? Multiple = null)
{
    public const string Extension = ".ralproj.json";
    public string FileName => Path.GetFileName(FilePath);
    public bool CanOpen => Single != null || Multiple != null;
    public string? Title => Single?.Title ?? Multiple?.Title;
    public bool BackupName => CanOpen && FileName.StartsWith("before-stem-removal-", StringComparison.OrdinalIgnoreCase);
    public ProjectCounts[] Rows => Multiple is { } multi
        ? multi.Sections.Select(s => ProjectCounts.From(s.Name, s.State)).ToArray()
        : Single is { } state ? [ProjectCounts.From("単一区間", state)] : [];
    public ProjectCounts Totals => ProjectCounts.Total(Multiple?.Media.Length ?? Single!.Stems!.Length, Rows);
    public bool Unchanged()
    {
        var file = new FileInfo(FilePath);
        return file.Exists && file.LastWriteTime == Modified && file.Length == Bytes;
    }

    public static string SuggestedName(string? title)
    {
        var name = string.Concat((title ?? "").Select(c => c < 32 || "<>:\"/\\|?*".Contains(c) ? '_' : c)).Trim().TrimEnd('.', ' ');
        if (name.Length > 110) name = name[..(char.IsHighSurrogate(name[109]) ? 109 : 110)].TrimEnd('.', ' ');
        if (name.Length == 0) name = "無題";
        var device = name.Split('.')[0].TrimEnd().ToUpperInvariant();
        if (device is "CON" or "PRN" or "AUX" or "NUL" or "CONIN$" or "CONOUT$"
            || device.Length == 4 && device[..3] is "COM" or "LPT" && "0123456789¹²³".Contains(device[3])) name = "_" + name;
        return name + Extension;
    }

    public static ProjectFile Inspect(string path)
    {
        DateTime? modified = null;
        long bytes = 0;
        ProjectFile Reject(ProjectKind kind, string label, string help) => new(path, kind, label, help, modified, bytes);
        ProjectFile Other(ProjectKind kind, string label) => Reject(kind, label,
            $"このファイルは{label}です。編集の再開には、保存した編集プロジェクトJSONを選んでください。");
        try
        {
            using var stream = File.OpenRead(path);
            modified = File.GetLastWriteTime(path);
            bytes = stream.Length;
            using var json = JsonDocument.Parse(stream);
            var root = json.RootElement;
            bool Has(params string[] keys) => root.ValueKind == JsonValueKind.Object && keys.All(k => root.TryGetProperty(k, out _));
            string? Text(string key) => Has(key) && root.GetProperty(key).ValueKind == JsonValueKind.String ? root.GetProperty(key).GetString() : null;
            if (root.ValueKind == JsonValueKind.Array)
            {
                if (root.GetArrayLength() > 0 && root.EnumerateArray().All(e => e.ValueKind == JsonValueKind.Object &&
                    e.TryGetProperty("Folder", out var folder) && folder.ValueKind == JsonValueKind.String &&
                    e.TryGetProperty("Section", out var meta) && meta.ValueKind == JsonValueKind.Object &&
                    meta.TryGetProperty("Id", out _) && meta.TryGetProperty("StartSample", out _)))
                    return Other(ProjectKind.Sections, "Webプレイヤー用の区間別出力一覧（sections.json）");
                if (root.GetArrayLength() > 0 && root.EnumerateArray().All(e => e.ValueKind == JsonValueKind.String
                    && e.GetString()!.EndsWith(".json", StringComparison.OrdinalIgnoreCase)))
                    return Other(ProjectKind.History, "最近使ったプロジェクトの履歴");
                if (root.GetArrayLength() == 6 && root.EnumerateArray().All(e => e.ValueKind == JsonValueKind.Number))
                    return Other(ProjectKind.Settings, "キー設定");
            }
            if (Text("format") == "rhythm-audio-lab-song" && Has("version","notes","keySounds"))
                return Other(ProjectKind.Song, "Webプレイヤー用の曲データ");
            if (Text("schema") == "rhythm-audio-lab-preview" && Has("schemaVersion","timeline","audio","notes"))
                return Other(ProjectKind.Chart, "Webプレイヤー用の譜面データ（chart.json）");
            if (Text("format") == "rhythm-audio-lab-input" && Has("version"))
                return Other(ProjectKind.Input, "Webプレイヤーの演奏入力ログ");
            if (Text("format") == "rhythm-audio-lab-diagnostics" || Has("clock","events","selectionStart","selectionEnd")
                || Has("A","B","C","projectCut") || Has("A","B","C","finalBeforeConversion"))
                return Other(ProjectKind.Diagnostics, "音声・再生の診断データ");
            if (Has("Version","Window","Chart")) return Other(ProjectKind.Settings, "編集画面の設定");
            if (!Has("SchemaVersion"))
                return Reject(ProjectKind.Unknown, "種類を識別できません", "保存した編集プロジェクトJSONを選んでください。旧形式も「すべてのJSON」から選べます。");
            var version = root.GetProperty("SchemaVersion").GetInt32();
            if (version == SectionProject.Version)
            {
                var sections = SectionProject.Parse(path, root);
                foreach (var section in sections.Sections)
                    StudyJson.ValidateProject(sections.Bind(section));
                return new(path, ProjectKind.Multiple, $"編集プロジェクト v{version}（複数区間）", "", modified, bytes, Multiple: sections);
            }
            if (version is 1 or 2)
            {
                if (Has("Sections") || !Has("Rate","Channels","Frames","Notes","Levels","Range","Bpm"))
                    throw new InvalidDataException("区間・音声・譜面の必須情報を確認してください。");
                var state = StudyJson.Migrate(StudyJson.ValidateProject(root.Deserialize<StudyProject>()));
                if (state.Rate is < 8000 or > 192000 || state.Channels is < 1 or > 2 ||
                    state.Frames <= 0 || state.Notes.Any(n => n == null))
                    throw new InvalidDataException("音源またはノートの記録が不正です。");
                return new(path, ProjectKind.Single, $"編集プロジェクト v{version}（単一区間）", "", modified, bytes, Single: state);
            }
            return Reject(ProjectKind.Unsupported, "未対応の形式", $"編集プロジェクト v{version} には対応していません。作成したバージョンで開いてください。");
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
        { return Reject(ProjectKind.Missing, "ファイルが見つかりません", "移動した場合は「開く」から移動先の編集プロジェクトを選んでください。"); }
        catch (JsonException e)
        { return Reject(ProjectKind.Invalid, "JSONを読み取れません", $"内容が壊れているか、項目の形式が異なります。{(e.LineNumber is long line ? $"{line+1}行目を確認してください。" : "")} 別のファイルやバックアップをお試しください。"); }
        catch (InvalidDataException e)
        { return Reject(ProjectKind.Invalid, "編集情報が不正です", e.Message); }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or FormatException or OverflowException)
        { return Reject(ProjectKind.Invalid, "編集情報が不正です", "項目の種類や値、音源の参照先を確認してください。"); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        { return Reject(ProjectKind.Invalid, "ファイルを開けません", "保存場所とアクセス権を確認してください。" + e.Message); }
    }
}
