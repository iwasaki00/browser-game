using System.Text.Json;

namespace RhythmAudioLab;

public static class WebReplay
{
    private static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    private static readonly string[] Lanes = ["KEY1", "KEY2", "KEY3", "KEY4", "KEY5", "SCRATCH"];
    private static readonly uint[] CrcTable = Enumerable.Range(0, 256).Select(start =>
    {
        var value = (uint)start;
        for (var bit = 0; bit < 8; bit++) value = (value >> 1) ^ ((value & 1) == 0 ? 0u : 0xedb88320u);
        return value;
    }).ToArray();

    public sealed record WaveHash(string Path, string Crc32);
    public sealed record PackageId(string Id, string Manifest, string ManifestCrc32, WaveHash[] Waves);
    public sealed record ChartPosition(int Id, string Lane, int JudgeSample, int PlaybackSample, string KeySoundId,
        int SliceStartSample, int SliceLengthSamples, float Gain);
    public sealed record FreeSound(int NoteId,int ScheduledFrame,string KeySoundId,float Gain);
    public sealed record Sound(int NoteId, int ScheduledFrame);
    public sealed record Input(string Lane, string? Grade, int? InputFrame, int? CorrectedInputFrame, Sound[] Sounds, int[]? NoteIds = null, Timing? Correction = null,
        FreeSound[]? FreeSounds = null, int? ClockFrame = null);
    public sealed record Miss(int NoteId);
    public sealed record Transition(string State, int Frame);
    public sealed record Timing(string Profile, int DisplayMs, int InputMs, string? Memo);
    public sealed record TakeScore(int Score, int MaxCombo, Dictionary<string, int>? Counts);
    public sealed record Take(string Format, int Version, string Title, string Mode, int ChartFormatVersion, int SourceSampleRate,
        int DurationSamples, int ChartOffsetSamples, PackageId? Package, ChartPosition[] ChartNotes, Input[] Inputs,
        Transition[] Transitions, int? CapturedThroughFrame, Miss[]? Misses = null, string? TakeId = null, DateTimeOffset? StartedAt = null,
        Timing? InitialTiming = null, string[]? InputDevices = null, TakeScore? Summary = null, int StartFrame = 0,bool FreeKeys = false);
    public sealed record Row(int Id, string Lane, string Result, int JudgeFrame, int? InputFrame, int? ScheduledFrame,
        int? CorrectedFrame, double? RawDeltaMs, double? CorrectedDeltaMs, string? Judgment = null);
    public sealed record Result(string Title, AudioTrack Original, AudioTrack Recorded, AudioTrack Corrected, AudioTrack Auto,
        Row[] Rows, int CapturedThroughFrame, string Validation, SignalStats AutoVsReference);
    public sealed record Inspection(Take Take, PlayerPackage.Manifest Song, Row[] Rows, int Limit, string Validation);

    public static Inspection Inspect(string logPath, string directory) => new PackageSession(directory).Inspect(logPath);

    public sealed class PackageSession(string directory)
    {
        private readonly Dictionary<string, PlayerPackage.Manifest> manifests = new(StringComparer.Ordinal);
        private readonly Dictionary<string, string> hashes = new(StringComparer.Ordinal);
        public Inspection Inspect(string logPath) => InspectCore(logPath, Manifest, Hash);

        private PlayerPackage.Manifest Manifest(string name)
        {
            if (!manifests.TryGetValue(name, out var manifest)) manifests.Add(name, manifest = PlayerPackage.ReadAndValidate(directory, name));
            return manifest;
        }

        private string Hash(string name)
        {
            if (!hashes.TryGetValue(name, out var hash)) hashes.Add(name, hash = Fingerprint(Path.Combine(directory, name)));
            return hash;
        }
    }

    private static Inspection InspectCore(string logPath, Func<string, PlayerPackage.Manifest> readSong, Func<string, string> fingerprint)
    {
        if (new FileInfo(logPath).Length > 32 * 1024 * 1024) throw new InvalidDataException("演奏ログが32 MiBを超えています。");
        var take = JsonSerializer.Deserialize<Take>(File.ReadAllText(logPath), Json)
            ?? throw new InvalidDataException("演奏ログが空です。");
        if (take is not { Format: "rhythm-audio-lab-input", Version: 1 or 2, Mode: "manual", ChartFormatVersion: 1 or 2 or 3 }
            || take.Inputs is null || take.Inputs.Length > 20000 || take.Transitions is null)
            throw new InvalidDataException("対応する形式の手動演奏ログを選んでください。");
        var manifest = take.ChartFormatVersion >= 2 ? "song.json" : "chart.json";
        if (take.Version == 2 && take.Package is null)
            throw new InvalidDataException("曲フォルダ由来の照合情報がありません。内蔵デモはWindowsの曲パッケージを使った演奏で代替してください。");
        var song = readSong(manifest);
        if (song.Version != take.ChartFormatVersion || song.Title != take.Title || song.SampleRate != take.SourceSampleRate || song.DurationSamples != take.DurationSamples
            || song.ChartOffsetSamples != take.ChartOffsetSamples || take.ChartNotes is null || take.ChartNotes.Length != song.Notes.Length)
            throw new InvalidDataException("選んだ曲パッケージとログの譜面が一致しません。");

        var keys = song.KeySounds.ToDictionary(key => key.Id);
        var notes = song.Notes.ToDictionary(note => note.Id);
        var files = keys.Values.Select(item => item.File).Concat(song.Version == 3 ? song.BackgroundChunks!.Select(chunk => chunk.File)
            : [song.Background, song.AutoReference]).ToHashSet(StringComparer.Ordinal);
        if (song.Version == 2 && song.Original is not null) files.Add(song.Original);
        if (take.Package is { } identity)
        {
            var crc = fingerprint(manifest);
            if (identity.Manifest != manifest || identity.ManifestCrc32 != crc || identity.Id != $"crc32-{crc}" || identity.Waves is null || identity.Waves.Length != files.Count)
                throw new InvalidDataException("曲の識別情報が一致しません。");
            foreach (var hash in identity.Waves)
                if (hash is null || !files.Remove(hash.Path) || hash.Crc32 != fingerprint(hash.Path))
                    throw new InvalidDataException($"ログ作成時のWAVと一致しません。{hash?.Path}");
        }
        var seen = new HashSet<int>();
        foreach (var item in take.ChartNotes)
        {
            if (item is null || !seen.Add(item.Id) || !notes.TryGetValue(item.Id, out var note) || item.Lane != Lanes[note.Lane - 1]
                || item.JudgeSample != note.JudgeSample + song.ChartOffsetSamples || item.PlaybackSample != note.PlaybackSample + song.ChartOffsetSamples
                || item.KeySoundId != note.KeySoundId || item.SliceStartSample != note.SliceStartSample
                || item.SliceLengthSamples != note.SliceLengthSamples || item.Gain != note.Gain)
                throw new InvalidDataException("個別ノートの判定・発音位置または音源参照が一致しません。");
        }

        var lastStop = take.Transitions.LastOrDefault(transition => transition?.State == "stopped");
        var limit = take.CapturedThroughFrame ?? lastStop?.Frame ?? song.DurationSamples;
        if (take.StartFrame < 0 || limit < take.StartFrame || limit > song.DurationSamples) throw new InvalidDataException("ログの記録範囲が不正です。");
        var hits = new Dictionary<int, Row>();
        var freeKeys=song.Notes.Concat(song.InitialKeys??[]).ToDictionary(n=>n.Id);
        long freeFrames=0;
        foreach (var input in take.Inputs)
        {
            if (input is null || input.Sounds is null || input.Sounds.Length > notes.Count || Array.IndexOf(Lanes, input.Lane) < 0)
                throw new InvalidDataException("無効な入力イベントです。");
            if (input.InputFrame is < 0 || input.InputFrame >= song.DurationSamples || input.CorrectedInputFrame is < 0
                || input.CorrectedInputFrame > song.DurationSamples + song.SampleRate)
                throw new InvalidDataException("入力補正のサンプル位置が不正です。");
            if(input.FreeSounds is {Length:>0} free)
            {
                if(free.Length>Practice.MaxFreeVoices || input.Grade!=null || input.Sounds.Length!=0 || input.NoteIds?.Length>0 ||
                   input.ClockFrame is not int clock || clock<take.StartFrame || clock>=song.DurationSamples)
                    throw new InvalidDataException("アドリブ入力の時刻または判定が不正です。");
                foreach(var s in free)
                {
                    if(s==null || !freeKeys.TryGetValue(s.NoteId,out var n) || input.Lane!=Lanes[n.Lane-1] ||
                        n.KeySoundId!=s.KeySoundId || n.JudgeSample+song.ChartOffsetSamples>clock ||
                        s.ScheduledFrame<clock || s.ScheduledFrame>=song.DurationSamples || !float.IsFinite(s.Gain) ||
                        s.Gain is <=0 or >1 || (freeFrames+=n.SliceLengthSamples)>Practice.MaxFreeVoices*(long)song.DurationSamples)
                        throw new InvalidDataException("アドリブ音の参照・長さ・音量を確認してください。");
                }
            }
            foreach (var sound in input.Sounds)
            {
                if (sound is null || !notes.TryGetValue(sound.NoteId, out var note) || input.Lane != Lanes[note.Lane - 1]
                    || sound.ScheduledFrame < 0 || sound.ScheduledFrame >= song.DurationSamples || hits.ContainsKey(sound.NoteId))
                    throw new InvalidDataException("発音予約に重複、レーン不一致、または範囲外の値があります。");
                var judge = note.JudgeSample + song.ChartOffsetSamples;
                double? Delta(int? at) => at is int frame ? 1000d * (frame - judge) / song.SampleRate : null;
                var audible = sound.ScheduledFrame < limit;
                hits.Add(note.Id, new(note.Id, input.Lane, audible ? input.Grade ?? "予約" : "終了後の予約", judge, input.InputFrame,
                    sound.ScheduledFrame, input.CorrectedInputFrame, Delta(input.InputFrame), Delta(input.CorrectedInputFrame), input.Grade));
            }
            if (input.NoteIds is null) continue;
            if (input.NoteIds.Length > notes.Count) throw new InvalidDataException("入力に関連するノートが多すぎます。");
            foreach (var id in input.NoteIds)
            {
                if (!notes.TryGetValue(id, out var note) || input.Lane != Lanes[note.Lane - 1])
                    throw new InvalidDataException("入力記録のノートIDまたはレーンが一致しません。");
                if (hits.ContainsKey(id)) continue;
                var judge = note.JudgeSample + song.ChartOffsetSamples;
                hits.Add(id, new(id, input.Lane, "入力あり・発音なし", judge, input.InputFrame, null, input.CorrectedInputFrame,
                    1000d * (input.InputFrame - judge) / song.SampleRate, 1000d * (input.CorrectedInputFrame - judge) / song.SampleRate, input.Grade));
            }
        }
        var misses = take.Misses?.Where(miss => miss is not null).Select(miss => miss.NoteId).ToHashSet() ?? [];
        var rows = song.Notes.OrderBy(note => note.JudgeSample).ThenBy(note => note.Id).Select(note => hits.GetValueOrDefault(note.Id)
            ?? new(note.Id, Lanes[note.Lane - 1], misses.Contains(note.Id) ? "MISS" : note.JudgeSample + song.ChartOffsetSamples < limit ? "発音予約なし" : "記録範囲外",
                note.JudgeSample + song.ChartOffsetSamples, null, null, null, null, null)).ToArray();
        var description = take.Package is null ? "v1ログ。譜面のみ照合。入力補正位置・WAV照合情報は未記録です。"
            : "譜面と参照WAVのCRC32を照合しました。";
        if (take.Package is not null && (song.Version == 1 || song.Original is null)) description += "旧パッケージの原曲WAVはCRC照合の対象外です。";
        var missingCorrection = rows.Count(row => row.ScheduledFrame < limit && row.CorrectedFrame is null);
        if (missingCorrection > 0) description += $" Bで補正入力位置が不明な{missingCorrection}件には発音予約位置を使用。";
        if (take.CapturedThroughFrame is null && lastStop is null) description += " ログの終端が不明なため曲末まで合成。";
        return new(take, song, rows, limit, description);
    }

    public static Result Read(string logPath, string directory)
    {
        var review = Inspect(logPath, directory);
        var (take, song, rows, limit, description) = review;
        if (song.Version == 3) throw new InvalidDataException("全曲のログは区間一覧の「全曲プレイ用に書き出し」から比較してください。");
        AudioTrack ReadWave(string file) => WaveFiles.Read(Path.Combine(directory, file));
        var original = ReadWave(song.Original ?? "original.wav");
        var background = ReadWave(song.Background);
        var reference = ReadWave(song.AutoReference);
        if (original.Extent != background.Extent || original.Rate != background.Rate || original.Channels != background.Channels)
            throw new InvalidDataException("原曲WAVのサンプルグリッドが一致しません。");
        var recorded = background with { Name = "A 記録どおり", Samples = new float[background.Samples.Length] };
        background.Samples.AsSpan(0, limit * background.Channels).CopyTo(recorded.Samples);
        var corrected = recorded with { Name = "B 入力補正後", Samples = (float[])recorded.Samples.Clone() };
        var auto = background with { Name = "C オート再構成", Samples = (float[])background.Samples.Clone() };
        var keys = song.KeySounds.ToDictionary(key => key.Id);
        var notes = song.Notes.ToDictionary(note => note.Id);
        var origin=(int)(song.Section?.StartSample??song.GameLength?.Start??0);
        var initialIds=(song.InitialKeys??[]).Select(n=>n.Id).ToHashSet();
        var samples = keys.Values.Select(key => key.File).Distinct(StringComparer.Ordinal).ToDictionary(path => path, ReadWave);
        void Add(AudioTrack output, PlayerPackage.PlayNote note, int at, int end)
        {
            var clip = samples[keys[note.KeySoundId].File];
            var count = Math.Clamp(end - at, 0, note.SliceLengthSamples) * output.Channels;
            for (var i = 0; i < count; i++)
            {
                int step=origin+i/output.Channels;
                float factor=song.GameLength?.VoiceGain(step+at,initialIds.Contains(note.Id)?null:step+note.PlaybackSample)??1;
                output.Samples[at * output.Channels + i] += clip.Samples[note.SliceStartSample * output.Channels + i] * note.Gain*factor;
            }
        }
        foreach (var note in song.Notes.OrderBy(note => note.JudgeSample).ThenBy(note => note.Id))
            Add(auto, note, note.PlaybackSample + song.ChartOffsetSamples, song.DurationSamples);
        var byId = rows.ToDictionary(row => row.Id);
        foreach (var sound in take.Inputs.SelectMany(input => input.Sounds))
        {
            if (sound.ScheduledFrame >= limit) continue;
            Add(recorded, notes[sound.NoteId], sound.ScheduledFrame, limit);
            Add(corrected, notes[sound.NoteId], byId[sound.NoteId].CorrectedFrame ?? sound.ScheduledFrame, limit);
        }
        // Free hits can reuse an ID many times. They never enter scored rows or the auto mix.
        foreach(var sound in take.Inputs.SelectMany(input=>input.FreeSounds??[]))
        {
            if(sound.ScheduledFrame>=limit)continue;
            var note=notes.GetValueOrDefault(sound.NoteId) ?? song.InitialKeys!.Single(n=>n.Id==sound.NoteId);
            var extra=note with {Gain=note.Gain*sound.Gain};
            Add(recorded,extra,sound.ScheduledFrame,limit);
            Add(corrected,extra,sound.ScheduledFrame,limit);
        }
        return new(song.Title, original, recorded, corrected, auto, rows, limit, description, SignalStats.Of(auto, auto.Extent, reference));
    }

    public static string Fingerprint(string path)
    {
        var crc = 0xffffffffu;
        using var file = File.OpenRead(path);
        var buffer = new byte[16384];
        for (int read; (read = file.Read(buffer)) > 0;)
            for (var i = 0; i < read; i++) crc = CrcTable[(crc ^ buffer[i]) & 255] ^ (crc >> 8);
        return (~crc).ToString("x8");
    }
}
