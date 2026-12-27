using System.Text.Json;
using NAudio.Wave;

namespace RhythmAudioLab;

public static class PlayerPackage
{
    public const int MaxNotes = 2000;
    public const long MaxPcmBytes = 160L * 1024 * 1024;
    internal const long MaxZipEntryBytes = 40L * 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true };
    public sealed record KeySound(string Id, string File, int Frames);
    public sealed record BackgroundChunk(string File, int StartSample, int Frames);
    public sealed record PlayNote(int Id, int Lane, int JudgeSample, int PlaybackSample, string KeySoundId,
        int SliceStartSample, int SliceLengthSamples, float Gain, int SourceCutStartSample, int SourceCutLengthSamples,
        string? SourceId, string? ResolvedSourceId);
    public sealed record Manifest(string Format, int Version, string Title, decimal Bpm, int SampleRate, int Channels,
        int DurationSamples, int ChartOffsetSamples, string Background, string AutoReference, KeySound[] KeySounds, PlayNote[] Notes,
        string? Original = null, SectionMetadata? Section = null, BackgroundChunk[]? BackgroundChunks = null, SectionMetadata[]? Sections = null,
        string? SourceFingerprint = null,
        [property: System.Text.Json.Serialization.JsonIgnore(Condition=System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        PlayNote[]? InitialKeys = null,
        [property: System.Text.Json.Serialization.JsonIgnore(Condition=System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        GameLength? GameLength = null);
    private sealed record LegacyTrack(int SampleRate, int OriginSample, int DurationSamples);
    private sealed record LegacyFiles(string Original, string Background, string Auto);
    private sealed record LegacyNote(int Id, int Lane, int StartSample, int? NoteStartSample, string AudioFile, int Frames,
        float Gain, int? CutStartSample, int? CutLengthSamples);
    private sealed record LegacyManifest(string Schema, int SchemaVersion, string Title, decimal Bpm, int Channels,
        LegacyTrack Timeline, LegacyFiles Audio, LegacyNote[] Notes);

    public static void CheckMix(string title, decimal bpm, Reconstruction mix)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Length > 200 || bpm is < 1 or > 999 || mix.Clips.Count is < 1 or > Reconstructor.MaxNotes)
            throw new InvalidDataException("曲名、BPM（1〜999）、1件以上のノートを確認してください。");
        if (mix.Clips.Select(clip => clip.Note.Id).Distinct().Count() != mix.Clips.Count)
            throw new InvalidDataException("ノートIDが重複しています。");
        CheckPcmCapacity(mix.Original.Frames, mix.Original.Channels,
            mix.Clips.Sum(clip => (long)Math.Max(0, clip.Playback.Intersect(mix.Original.Extent).Length)));
        foreach (var clip in mix.Clips)
        {
            var note = clip.Note;
            if (string.IsNullOrWhiteSpace(note.SourceId) || string.IsNullOrWhiteSpace(clip.ResolvedSourceId) || !clip.HasAssignedAudio)
                throw new InvalidDataException($"ノート #{note.Id} の元音源が未割り当て、無効、またはWAVの有効区間外です。");
            if (note.Id <= 0 || note.Lane is < 1 or > 6 || note.Start < 0 || note.Start >= mix.Original.Frames
                || clip.Playback.Intersect(mix.Original.Extent).Length <= 0)
                throw new InvalidDataException($"ノート #{note.Id} のレーン、判定時刻、発音区間を確認してください。");
        }
    }

    public static void CheckPcmCapacity(int durationFrames, int channels, long keyFrames)
    {
        var songBytes = (long)durationFrames * channels * 2;
        if (songBytes + 44 > MaxZipEntryBytes || songBytes * 3 + keyFrames * channels * 2 > MaxPcmBytes)
            throw new InvalidDataException("Web曲データの音声容量を超えます。15～30秒の実験区間を作るか、ノート数・切り抜き長さを減らしてから書き出してください。");
    }

    internal static PlayNote[]? WriteInitial(string directory, NoteClip[] initial, List<KeySound> assets,double scale)
    {
        if(initial.Length==0) return null;
        return initial.Select(c=>{
            string id=$"key-{c.Note.Id:D4}", file=$"free-{c.Note.Id:D4}.wav";
            if(Reconstructor.Peak(c.Audio)*scale>1) throw new InvalidDataException("アドリブ用キー音のピークを下げてください。");
            WaveFiles.WritePcm16(Path.Combine(directory,file),c.Audio,scale);
            assets.Add(new(id,file,c.Audio.Frames));
            return new PlayNote(c.Note.Id,c.Note.Lane,0,0,id,0,c.Audio.Frames,1,0,c.Audio.Frames,c.Note.SourceId,c.ResolvedSourceId);
        }).ToArray();
    }

    internal static void WriteAndVerify(string directory, string title, decimal bpm, Reconstruction mix, SectionMetadata? section, double scale)
    {
        var assets = new List<KeySound>();
        var notes = new List<PlayNote>();
        foreach (var clip in mix.Clips.OrderBy(clip => clip.Note.Start).ThenBy(clip => clip.Note.Id))
        {
            var span = clip.Playback.Intersect(mix.Original.Extent);
            var note = clip.Note;
            var id = $"key-{note.Id:D4}";
            assets.Add(new(id, $"notes/{clip.Audio.Name}.wav", span.Length));
            notes.Add(new(note.Id, note.Lane, note.Start, span.Start, id, 0, span.Length, 1,
                note.Cut.Start, note.Length, note.SourceId, clip.ResolvedSourceId));
        }
        var initial=WriteInitial(directory,mix.InitialKeys,assets,scale);
        var manifest = new Manifest("rhythm-audio-lab-song", 2, title, bpm, mix.Original.Rate, mix.Original.Channels,
            mix.Original.Frames, 0, "background.wav", "auto.wav", assets.ToArray(), notes.ToArray(), "original.wav", section,InitialKeys:initial,GameLength:mix.GameLength);
        WriteManifest(directory, manifest);
    }

    internal static void WriteManifest(string directory, Manifest manifest)
    {
        File.WriteAllText(Path.Combine(directory, "song.json"), JsonSerializer.Serialize(manifest, Json) + "\n");
        ReadAndValidate(directory);
    }

    public static Manifest ReadAndValidate(string directory, string manifest = "song.json")
    {
        if (manifest is not ("song.json" or "chart.json")) throw new InvalidDataException("曲データのファイル名が不正です。");
        var filePath = Path.Combine(directory, manifest);
        if (new FileInfo(filePath).Length > 2 * 1024 * 1024) throw new InvalidDataException("曲データJSONが大きすぎます。");
        var json = File.ReadAllText(filePath);
        var song = manifest == "song.json" ? JsonSerializer.Deserialize<Manifest>(json, Json) : UpgradeLegacy(json);
        if (song is null || song.Format != "rhythm-audio-lab-song" || (manifest == "song.json" ? song.Version is not (2 or 3) : song.Version != 1) || song.Bpm is < 1 or > 999
            || string.IsNullOrWhiteSpace(song.Title) || song.Notes is null || song.KeySounds is null
            || song.Notes.Length > MaxNotes || song.KeySounds.Length > MaxNotes
            || song.Version >= 2 && (song.Notes.Length == 0 || song.KeySounds.Length == 0)
            || song.SampleRate is < 8000 or > 192000 || song.Channels is < 1 or > 2 || song.DurationSamples < 1
            || (song.Version == 3 ? song.DurationSamples > (long)song.SampleRate * 300 || song.ChartOffsetSamples != 0
                : song.DurationSamples > song.SampleRate * AudioTrack.MaxSeconds || song.DurationSamples > AudioTrack.MaxSamples / song.Channels))
            throw new InvalidDataException("song.json の形式、曲名、BPMまたはノートが不正です。");
        var assets = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        if (song.Section is { } section && (section.Id == Guid.Empty || string.IsNullOrWhiteSpace(section.Name) || section.StartSample < 0
            || section.EndSample <= section.StartSample || section.EndSample - section.StartSample != song.DurationSamples || section.SampleRate != song.SampleRate))
            throw new InvalidDataException("区間の原曲位置が曲データと一致しません。");
        long bytes = 0;
        long pcmBytes = 0;
        void CheckWave(string file, int frames)
        {
            if (string.IsNullOrWhiteSpace(file) || file.Length > 240 || file.Any(char.IsControl) || file.IndexOfAny(['\\', ':', '%', '?', '#']) >= 0
                || !file.EndsWith(".wav", StringComparison.OrdinalIgnoreCase) || file.Split('/').Any(part => part is "" or "." or ".."))
                throw new InvalidDataException($"パッケージ外のWAV参照です。{file}");
            if (assets.TryGetValue(file, out var known))
            {
                if (known != frames) throw new InvalidDataException($"WAVの長さ指定が一致しません。{file}");
                return;
            }
            assets.Add(file, frames);
            var path = Path.Combine(directory, file);
            if (!File.Exists(path)) throw new FileNotFoundException($"必要なWAVが見つかりません。再書き出しするか不足したWAVを戻してください。{file}", path);
            var length = new FileInfo(path).Length;
            bytes += length;
            pcmBytes += (long)frames * song.Channels * 2;
            if (length > (long)frames * song.Channels * 2 + 1024 * 1024 || bytes > 165 * 1024 * 1024 || pcmBytes > MaxPcmBytes
                || song.Version == 3 && length > MaxZipEntryBytes)
                throw new InvalidDataException("WAVのサイズが上限を超えています。曲の区間または切り抜き長さを短くして書き出してください。");
            using var wav = new WaveFileReader(path);
            var format = wav.WaveFormat;
            if (format.Encoding != WaveFormatEncoding.Pcm || format.BitsPerSample != 16 || format.SampleRate != song.SampleRate
                || format.Channels != song.Channels || format.BlockAlign != song.Channels * 2 || wav.Length != (long)frames * format.BlockAlign || frames <= 0)
                throw new InvalidDataException($"サンプルグリッドが合わないWAVです。{file}");
            wav.Position = wav.Length - format.BlockAlign;
            var tail = new byte[format.BlockAlign];
            if (wav.Read(tail, 0, tail.Length) != tail.Length) throw new InvalidDataException($"WAVが途中で切れています。{file}");
        }
        if (song.Version == 3)
        {
            var cursor = 0;
            if (song.BackgroundChunks is not { Length: >= 1 and <= 300 }) throw new InvalidDataException("連続背景の一覧がありません。");
            foreach (var chunk in song.BackgroundChunks)
            {
                if (chunk is null || chunk.StartSample != cursor || chunk.Frames < 1 || chunk.Frames > song.DurationSamples - cursor
                    || string.IsNullOrWhiteSpace(chunk.File) || assets.ContainsKey(chunk.File))
                    throw new InvalidDataException("連続背景に欠損、重複、または不正な長さがあります。");
                CheckWave(chunk.File, chunk.Frames);
                cursor += chunk.Frames;
            }
            if (cursor != song.DurationSamples || song.AutoReference is not null || song.Original is not null || song.Background is not null)
                throw new InvalidDataException("連続背景の長さまたは参照が不正です。");
            if (song.Sections is not { Length: >= 1 and <= SectionProject.MaxSections }
                || song.Sections.Any(item => item is null || item.Id == Guid.Empty || item.SampleRate != song.SampleRate || item.StartSample < 0
                    || item.StartSample >= item.EndSample || item.EndSample > song.DurationSamples))
                throw new InvalidDataException("全曲の区間情報が不正です。");
        }
        else
        {
            CheckWave(song.Background, song.DurationSamples);
            CheckWave(song.AutoReference, song.DurationSamples);
        }
        if (song.Original is not null) CheckWave(song.Original, song.DurationSamples);
        var keys = new Dictionary<string, KeySound>(StringComparer.Ordinal);
        var backgroundFiles = song.Version == 3 ? song.BackgroundChunks!.Select(chunk => chunk.File).ToHashSet(StringComparer.OrdinalIgnoreCase) : null;
        foreach (var key in song.KeySounds)
        {
            if (key is null || string.IsNullOrWhiteSpace(key.Id) || !keys.TryAdd(key.Id, key)) throw new InvalidDataException("キー音IDが不正または重複しています。");
            if (song.Version == 3 && backgroundFiles!.Contains(key.File)) throw new InvalidDataException("背景WAVをキー音に指定できません。");
            CheckWave(key.File, key.Frames);
        }
        var ids = new HashSet<int>();
        if(song.GameLength is { } game && (game.Checked(int.MaxValue)==null || (song.Section is {} part ? part.StartSample<game.Start || part.EndSample>game.End : game.Frames!=song.DurationSamples)))
            throw new InvalidDataException("ゲーム使用時間と曲の長さが一致しません。");
        if(song.InitialKeys is { } initial && (initial.Length+song.Notes.Length>MaxNotes || initial.Any(n=>n==null || n.JudgeSample!=0 || n.PlaybackSample!=0)))
            throw new InvalidDataException("開始時のアドリブ設定を確認してください。");
        foreach (var note in song.Notes.Concat(song.InitialKeys??[]))
        {
            if (note is null || note.Id <= 0 || !ids.Add(note.Id) || note.Lane is < 1 or > 6 || note.KeySoundId is null || !keys.TryGetValue(note.KeySoundId, out var key)
                || note.SliceStartSample < 0 || note.SliceLengthSamples < 1 || (long)note.SliceStartSample + note.SliceLengthSamples > key.Frames
                || !float.IsFinite(note.Gain) || note.Gain is < 0 or > 2 || note.SourceCutStartSample < 0 || note.SourceCutLengthSamples < 1
                || (long)note.SourceCutStartSample + note.SourceCutLengthSamples > song.DurationSamples)
                throw new InvalidDataException("ノートの参照、切り抜き範囲または音量が不正です。");
            var judge = (long)note.JudgeSample + song.ChartOffsetSamples;
            var play = (long)note.PlaybackSample + song.ChartOffsetSamples;
            if (note.JudgeSample < 0 || note.PlaybackSample < 0 || judge < 0 || judge >= song.DurationSamples || play < 0 || play + note.SliceLengthSamples > song.DurationSamples)
                throw new InvalidDataException($"ノート #{note.Id} が曲の範囲外です。");
        }
        return song;
    }

    private static Manifest UpgradeLegacy(string json)
    {
        var old = JsonSerializer.Deserialize<LegacyManifest>(json, Json);
        if (old is null || old.Schema != "rhythm-audio-lab-preview" || old.SchemaVersion != 1 || old.Timeline is null
            || old.Timeline.OriginSample != 0 || old.Audio is null || old.Notes is null || old.Notes.Length > MaxNotes
            || old.Notes.Any(note => note is null)) throw new InvalidDataException("旧形式の譜面が不正です。");
        return new("rhythm-audio-lab-song", 1, old.Title, old.Bpm, old.Timeline.SampleRate, old.Channels, old.Timeline.DurationSamples,
            0, old.Audio.Background, old.Audio.Auto, old.Notes.Select(note => new KeySound($"legacy-{note.Id}", note.AudioFile, note.Frames)).ToArray(),
            old.Notes.Select(note => new PlayNote(note.Id, note.Lane, note.NoteStartSample ?? note.StartSample, note.StartSample, $"legacy-{note.Id}",
                0, note.Frames, note.Gain, note.CutStartSample ?? note.StartSample, note.CutLengthSamples ?? note.Frames, null, null)).ToArray(),
            old.Audio.Original);
    }
}
