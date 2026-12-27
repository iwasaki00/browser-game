using System.IO.Compression;
using System.Text;

namespace RhythmAudioLab;

public enum WebFormat { Zip, Folder, Both }
public sealed record WebFiles(string? Folder, string? Zip)
{
    public string Package => Folder ?? Zip!;
}

public static class WebOutput
{
    const int MiB = 1024 * 1024;
    const long Limit = 165L * MiB;
    const string Advice = "音声は短縮されません。「曲フォルダ」を選んで書き出してください。";

    public static void CheckLimits(int count, long expanded, long largest, long packed, long directory)
    {
        if (count is < 1 or > 2200 || expanded > Limit || packed > Limit || largest > PlayerPackage.MaxZipEntryBytes || directory > MiB)
            throw new InvalidDataException("曲ZIPの上限を超えます（ZIP・展開後各165 MiB、1ファイル40 MiB、2,200件、目録1 MiB）。" + Advice);
    }

    // Work in a new private staging tree on the output volume. Only publish verified files.
    public static (T Result, WebFiles Files) Write<T>(string parent, WebFormat format, Func<string,T> generate,
        Func<T,string> folderOf, CancellationToken token=default)
    {
        if (!Enum.IsDefined(format)) throw new ArgumentOutOfRangeException(nameof(format));
        var stage = Directory.CreateDirectory(Path.Combine(parent, ".ral-" + Guid.NewGuid().ToString("N")));
        try
        {
            token.ThrowIfCancellationRequested();
            var result = generate(stage.FullName);
            var source = new DirectoryInfo(folderOf(result));
            if (source.Parent?.FullName != stage.FullName || !source.Exists || source.LinkTarget != null)
                throw new InvalidDataException("曲の書き出し先を確認してください。");
            var song = PlayerPackage.ReadAndValidate(source.FullName);
            string? folder = format == WebFormat.Zip ? null : Path.Combine(parent, source.Name);
            string? archive = null;
            var temp = Path.Combine(stage.FullName, "song.partial");
            if (format != WebFormat.Folder)
            {
                var invalid = Path.GetInvalidFileNameChars();
                var name = string.Concat(song.Title.EnumerateRunes().Take(48).Select(c =>
                    c.IsBmp && invalid.Contains((char)c.Value) ? "_" : c.ToString())).Trim(' ','.');
                archive = Path.Combine(parent, $"{(name.Length==0?"曲":name)}-{source.Name}.zip");
                Pack(source, song, temp, token);
            }
            token.ThrowIfCancellationRequested();
            if (folder != null) Directory.Move(source.FullName, folder);
            if (archive != null)
            {
                try { File.Move(temp,archive); }
                catch (IOException ex) when (folder!=null)
                {
                    throw new IOException($"ZIPを配置できませんでした。検証済み曲フォルダは {folder} にあります。",ex);
                }
            }
            return (result,new(folder,archive));
        }
        finally
        {
            // No user-supplied input directory is ever removed.
            stage.Delete(true);
        }
    }

    private static void Pack(DirectoryInfo source, PlayerPackage.Manifest song, string temp, CancellationToken token)
    {
        var files = source.EnumerateFiles("*", SearchOption.AllDirectories)
            .ToDictionary(f=>Path.GetRelativePath(source.FullName,f.FullName).Replace('\\','/'),StringComparer.Ordinal);
        var expected = song.KeySounds.Select(k=>k.File).ToHashSet(StringComparer.Ordinal);
        expected.Add("song.json");
        if (song.Version==2)
        {
            expected.UnionWith(["chart.json",song.Background,song.AutoReference]);
            if(song.Original!=null)expected.Add(song.Original);
            var chart = PlayerPackage.ReadAndValidate(source.FullName,"chart.json");
            var keys=song.KeySounds.ToDictionary(k=>k.Id);
            var legacy=chart.Notes.ToDictionary(n=>n.Id);
            var tracks=chart.KeySounds.ToDictionary(k=>k.Id);
            if(chart.Notes.Length!=song.Notes.Length || song.Notes.Any(n=>!legacy.TryGetValue(n.Id,out var other)
                || n.Lane!=other.Lane || n.JudgeSample!=other.JudgeSample || n.PlaybackSample!=other.PlaybackSample
                || keys[n.KeySoundId].File!=tracks[other.KeySoundId].File))
                throw new InvalidDataException("song.json と chart.json のノートまたはキー音が一致しません。");
        }
        else
        {
            // v3 has no single background WAV and cannot be represented by the legacy chart schema.
            expected.UnionWith(song.BackgroundChunks!.Select(c=>c.File));
            expected.Add("validation.json");
        }
        if(!expected.SetEquals(files.Keys) ||
           !song.Notes.Concat(song.InitialKeys??[]).Select(n=>n.KeySoundId).ToHashSet().SetEquals(song.KeySounds.Select(k=>k.Id)))
            throw new InvalidDataException("曲フォルダの内容と譜面の参照が一致しません。");
        long bytes=files.Values.Sum(f=>f.Length);
        long largest=files.Values.Max(f=>f.Length);
        long directory=files.Keys.Sum(k=>46L+Encoding.UTF8.GetByteCount(k));
        CheckLimits(files.Count,bytes,largest,0,directory);
        using(var zip=ZipFile.Open(temp,ZipArchiveMode.Create,Encoding.UTF8))
            foreach(var (path,file) in files)
            {
                token.ThrowIfCancellationRequested();
                CheckName(path);
                zip.CreateEntryFromFile(file.FullName,path,CompressionLevel.Fastest);
            }
        CheckLimits(files.Count,bytes,largest,new FileInfo(temp).Length,directory);
        using var check=ZipFile.OpenRead(temp);
        var buffer=new byte[65536];
        var reference=new byte[buffer.Length];
        foreach(var entry in check.Entries)
        {
            token.ThrowIfCancellationRequested();
            if(!files.Remove(entry.FullName,out var file) || entry.Length!=file.Length ||
                WebReplay.Fingerprint(file.FullName)!=entry.Crc32.ToString("x8"))
                throw new InvalidDataException("ZIPの件数、サイズまたはCRCが一致しません。");
            using var src=file.OpenRead();
            using var dst=entry.Open();
            for(int count;(count=src.Read(reference))>0;)
            {
                dst.ReadExactly(buffer.AsSpan(0,count));
                if(!reference.AsSpan(0,count).SequenceEqual(buffer.AsSpan(0,count)))
                    throw new InvalidDataException($"ZIPの展開内容が異なります。{entry.FullName}");
            }
            if(dst.ReadByte()!=-1)throw new InvalidDataException("ZIP内に余分なデータがあります。");
        }
        if(files.Count!=0)throw new InvalidDataException("ZIPに含まれないファイルがあります。");
    }

    private static void CheckName(string path)
    {
        if(Encoding.UTF8.GetByteCount(path)>1024 || path.IndexOfAny(['\\',':','%','?','#'])>=0 ||
            path.Split('/').Any(part=>part is "" or "." or ".." || part.IndexOfAny(Path.GetInvalidFileNameChars())>=0) ||
            Path.GetExtension(path) is not (".json" or ".wav"))
            throw new InvalidDataException("ZIP内のファイル名を確認してください。");
    }

    // Tutorial log matching and full-song boundary audition still use the folder reader.
    public static T WithFolder<T>(string package, Func<string,T> use)
    {
        if(Directory.Exists(package))return use(package);
        if(new FileInfo(package).Length>Limit)throw new InvalidDataException("ZIPが165 MiBを超えています。");
        using var zip=ZipFile.OpenRead(package);
        CheckLimits(zip.Entries.Count,zip.Entries.Sum(e=>e.Length),zip.Entries.Select(e=>e.Length).DefaultIfEmpty().Max(),0,
            zip.Entries.Sum(e=>46L+Encoding.UTF8.GetByteCount(e.FullName)));
        var temp=Directory.CreateTempSubdirectory("ral-review-");
        try
        {
            var buffer=new byte[65536];
            foreach(var e in zip.Entries)
            {
                CheckName(e.FullName);
                string path=Path.Combine(temp.FullName,e.FullName);
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                using var file=File.Open(path,FileMode.CreateNew,FileAccess.Write);
                using var data=e.Open();
                for(long left=e.Length;left>0;)
                {
                    int n=(int)Math.Min(buffer.Length,left);
                    data.ReadExactly(buffer.AsSpan(0,n));
                    file.Write(buffer,0,n);
                    left-=n;
                }
                if(data.ReadByte()!=-1)throw new InvalidDataException("ZIPのサイズが一致しません。");
            }
            return use(temp.FullName);
        }
        finally { temp.Delete(true); }
    }
}
