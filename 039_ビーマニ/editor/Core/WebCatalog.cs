using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace RhythmAudioLab;

/// <summary>Stages a verified Web export for a static site. Never performs network operations.</summary>
public static class WebCatalog
{
    public sealed record Entry(string Id, string Title, string Url, double DurationSeconds, decimal? Bpm,
        int NoteCount, string Difficulty, int Version)
    {
        [JsonExtensionData] public Dictionary<string,JsonElement>? Extra { get; init; }
    }

    private sealed record Catalog(int Version, List<Entry> Songs)
    {
        [JsonExtensionData] public Dictionary<string,JsonElement>? Extra { get; init; }
    }

    private const int CatalogLimit = 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true,
        Encoder = JavaScriptEncoder.Create(System.Text.Unicode.UnicodeRanges.All)
    };

    private static string Target(string root, string id)
    {
        if (!Regex.IsMatch(id, @"\A[a-z0-9][a-z0-9_-]{0,63}\z") ||
            Regex.IsMatch(id, @"\A(con|prn|aux|nul|com[1-9]|lpt[1-9])\z"))
            throw new InvalidDataException("曲IDは半角英小文字または数字で始め、英小文字・数字・ハイフン・下線の64文字以内にしてください。Windowsの予約名は使えません。");
        if (!Directory.Exists(root)) throw new DirectoryNotFoundException("公開用フォルダを選んでください。");
        var songs = Path.Combine(root, "songs");
        if (new DirectoryInfo(songs).LinkTarget != null || new DirectoryInfo(Path.Combine(songs, id)).LinkTarget != null ||
            new FileInfo(Path.Combine(songs, "catalog.json")).LinkTarget != null)
            throw new InvalidDataException("公開用の保存先にリンクが含まれています。通常のフォルダを指定してください。");
        return songs;
    }

    private static Catalog Read(string songs)
    {
        var path = Path.Combine(songs, "catalog.json");
        if (!File.Exists(path)) return new(1, []);
        if (new FileInfo(path).Length > CatalogLimit) throw new InvalidDataException("catalog.json が1 MiBを超えています。");
        var catalog = JsonSerializer.Deserialize<Catalog>(File.ReadAllText(path), Json);
        var ids = new HashSet<string>();
        if (catalog is not { Version: 1, Songs: not null } || catalog.Songs.Any(e =>
                e == null || string.IsNullOrWhiteSpace(e.Id) || !ids.Add(e.Id) ||
                !Regex.IsMatch(e.Id, @"\A[a-z0-9][a-z0-9_-]{0,63}\z") || e.Version < 1 || e.Url != $"{e.Id}/v{e.Version}/song.zip" ||
                string.IsNullOrWhiteSpace(e.Title) || e.Title.Length > 200 || string.IsNullOrWhiteSpace(e.Difficulty) ||
                e.Difficulty.Length > 64 || e.NoteCount is < 1 or > PlayerPackage.MaxNotes ||
                e.DurationSeconds is <= 0 or > 300 || e.Bpm is < 1 or > 999))
            throw new InvalidDataException("catalog.json の形式、曲IDの重複、登録内容を確認してください。既存データは更新していません。");
        return catalog;
    }

    public static Entry? Current(string root, string id) => Read(Target(root,id)).Songs.Find(e => e.Id == id);

    // Require the caller to confirm the specific previous revision before replacing a catalog entry.
    public static Entry Prepare(string root, string zip, string id, int version, string difficulty, int? confirmedVersion = null)
    {
        var songs = Target(root, id);
        if (version <= 0 || string.IsNullOrWhiteSpace(difficulty) || difficulty.Length > 64)
            throw new InvalidDataException("公開バージョンと難易度を確認してください。");
        Directory.CreateDirectory(songs);
        using var gate = new FileStream(Path.Combine(songs, ".ral-catalog.lock"), FileMode.CreateNew,
            FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose);
        var catalog = Read(songs);
        var prior = catalog.Songs.Find(e => e.Id == id);
        if (prior?.Version != confirmedVersion || prior?.Version >= version)
            throw new InvalidDataException("既存の曲を更新するには現在より大きい公開バージョンを指定し、更新を確認してください。");
        var target = Path.Combine(songs, id, $"v{version}");
        if (Directory.Exists(target) || File.Exists(target))
            throw new IOException("同じ曲ID・バージョンのフォルダが既にあります。別の番号を指定してください。");
        var work = Directory.CreateDirectory(Path.Combine(songs, ".ral-" + Guid.NewGuid().ToString("N")));
        try
        {
            var staged = Path.Combine(work.FullName,"song.zip");
            File.Copy(zip, staged);
            var song = WebOutput.WithFolder(staged, path => PlayerPackage.ReadAndValidate(path));
            if (song.Title.Length > 200 || song.Notes.Length == 0) throw new InvalidDataException("曲名は200文字以内、ノートは1件以上必要です。");
            var entry = new Entry(id, song.Title, $"{id}/v{version}/song.zip", (double)song.DurationSamples/song.SampleRate,
                song.Bpm, song.Notes.Length, difficulty.Trim(), version) { Extra = prior?.Extra };
            if (prior == null) catalog.Songs.Add(entry);
            else catalog.Songs[catalog.Songs.IndexOf(prior)] = entry;
            var next = Path.Combine(work.FullName, "catalog.json");
            File.WriteAllText(next, JsonSerializer.Serialize(catalog, Json).ReplaceLineEndings("\n") + "\n");
            if (new FileInfo(next).Length > CatalogLimit) throw new InvalidDataException("更新後の catalog.json が1 MiBを超えます。");

            // Publish the immutable ZIP first. The previous catalog remains usable until the final move.
            Directory.CreateDirectory(target);
            var output = Path.Combine(target, "song.zip");
            File.Move(staged, output);
            try { File.Move(next, Path.Combine(songs, "catalog.json"), overwrite: true); }
            catch
            {
                File.Move(output, staged);
                Directory.Delete(target);
                throw;
            }
            return entry;
        }
        finally { work.Delete(true); }
    }
}
