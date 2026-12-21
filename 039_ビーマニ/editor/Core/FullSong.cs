namespace RhythmAudioLab;

public static class FullSong
{
    public const int MaxSeconds = 300;
    public const int ChunkSeconds = 30;
    public sealed record Boundary(long Sample, double AutoMaximum, double AutoRms, double OriginalRms, double BackgroundRms,
        double ExcessStep, int Clipped, int Tails);
    public sealed record Result(string Path, int Chunks, int Notes, long Bytes, double Maximum, double Rms, int Clipped, Boundary[] Boundaries);
    public sealed record Window(long Start, AudioTrack Original, AudioTrack Background, AudioTrack Auto, AudioTrack? Manual);

    public static Result Write(string parent, SectionProject project, SectionAudioCache cache, bool split,
        IProgress<string>? progress = null, CancellationToken token = default)
    {
        var original = project.Original;
        if (project.DemoOriginal || project.OriginalPath is null || original.Frames > original.Rate * (long)MaxSeconds
            || project.Original != WaveFiles.Inspect(project.OriginalPath))
            throw new InvalidDataException("保存時と同じ300秒以内の原曲WAVを指定してください。");
        var game=project.GameLength?.Checked(original.Frames);
        var origin=game?.Start??0;
        var duration=game?.Frames??(int)original.Frames;
        var sections = project.Sections.Where(section => section.State.Notes.Length > 0).OrderBy(section => section.Start).ToArray();
        var ordered = sections.SelectMany(section => section.State.Notes.Select(note => (Section: section, Note: note))).ToArray();
        if (ordered.Length is < 1 or > PlayerPackage.MaxNotes) throw new InvalidDataException("全曲に1～2,000ノートを配置してください。");
        // v2 plays simultaneous keys on one lane as a single input. Keep that
        // behavior within a trimmed section, but never merge two sections.
        var duplicate = ordered.GroupBy(item => (item.Section.ToOriginal(item.Note.Start), item.Note.Lane))
            .FirstOrDefault(group => group.Count() > 1 && (game==null || group.Select(t=>t.Section.Id).Distinct().Count()>1));
        if (duplicate is not null) throw new InvalidDataException($"原曲サンプル {duplicate.Key.Item1}、レーン {duplicate.Key.Lane} に重複ノートがあります。");
        for (var i = 1; i < sections.Length; i++)
            if (sections[i].Start < sections[i - 1].End)
                throw new InvalidDataException($"編集区間「{sections[i - 1].Name}」と「{sections[i].Name}」が重複しています。全曲出力前に境界を整理してください。");
        if (sections.Any(section => section.State.Levels.Original != 1))
            throw new InvalidDataException("全曲出力では各編集区間の原曲音量を100%にしてください。");
        var chunkFrames = split ? original.Rate * ChunkSeconds : duration;
        if (!split && duration > original.Rate * AudioTrack.MaxSeconds)
            throw new InvalidDataException("180秒を超える曲はチャンク分割で出力してください。");
        if ((long)chunkFrames * original.Channels * 2 + 1024 > 40 * 1024 * 1024
            || duration + ordered.Sum(item => (long)item.Note.Length) > PlayerPackage.MaxPcmBytes / (original.Channels * 2))
            throw new InvalidDataException("単一WAV 40 MiBまたはPCM16合計160 MiBを超えます。チャンク分割を選ぶかキー音を短くしてください。");

        var final = Path.Combine(parent, $"rhythm-full-{Guid.NewGuid():N}");
        var pending = final + ".writing";
        Directory.CreateDirectory(Path.Combine(pending, "keys"));
        try
        {
            var assets = new List<PlayerPackage.KeySound>();
            var notes = new List<PlayerPackage.PlayNote>();
            PlayerPackage.PlayNote[]? initial=null;
            if(game!=null)
            {
                var prepared=new PracticeSong(project,token);
                if(prepared.Clips.Count==0) throw new InvalidDataException("ゲーム使用範囲に採用ノートがありません。");
                initial=PlayerPackage.WriteInitial(pending,prepared.InitialKeys,assets,1);
                foreach(var c in prepared.Clips)
                {
                    token.ThrowIfCancellationRequested();
                    if(Reconstructor.Peak(c.Audio)>32767f/32768) throw new InvalidDataException("キー音の音量を下げてください。");
                    var n=c.Note;
                    var key=$"key-{n.Id:D4}";
                    var file=$"keys/note-{n.Id:D4}.wav";
                    WaveFiles.WritePcm16(Path.Combine(pending,file),c.Audio,1);
                    assets.Add(new(key,file,c.Audio.Frames));
                    notes.Add(new(n.Id,n.Lane,n.Start,n.PlaybackStart,key,0,n.Length,1,n.Cut.Start,n.Length,n.SourceId,c.ResolvedSourceId));
                }
            }
            else foreach (var section in sections)
            {
                token.ThrowIfCancellationRequested();
                progress?.Report($"キー音を準備しています。{section.Name}");
                var (raw, stems) = cache.Load(project, section, token: token);
                var state = section.State;
                var mix = Reconstructor.BuildStems(raw, stems, state.UseFullMix, state.Notes, state.Levels);
                if (mix.CrossStemOverlapFrames > 0)
                    throw new InvalidDataException($"「{section.Name}」で別音源の切り抜きが重なっています。分離音の重複を確認して範囲を整理してください。");
                foreach (var clip in mix.Clips.OrderBy(clip => clip.Note.Start).ThenBy(clip => clip.Note.Id))
                {
                    token.ThrowIfCancellationRequested();
                    var id = notes.Count + 1;
                    var play = checked((int)section.ToOriginal(clip.Note.PlaybackStart));
                    if (!clip.HasAssignedAudio || play < 0 || (long)play + clip.Audio.Frames > duration || Reconstructor.Peak(clip.Audio) > 32767f / 32768)
                        throw new InvalidDataException($"「{section.Name}」ノート #{clip.Note.Id} の元音源、曲の端、音量を確認してください。");
                    var file = $"keys/note-{id:D4}.wav";
                    ProtectBoundary(clip, section.Length);
                    WaveFiles.WritePcm16(Path.Combine(pending, file), clip.Audio, 1);
                    var key = $"key-{id:D4}";
                    assets.Add(new(key, file, clip.Audio.Frames));
                    notes.Add(new(id, clip.Note.Lane, (int)section.ToOriginal(clip.Note.Start), play, key, 0,
                        clip.Audio.Frames, 1, (int)section.ToOriginal(clip.Note.Cut.Start), clip.Note.Length, clip.Note.SourceId, clip.ResolvedSourceId));
                }
            }
            var chunks = new List<PlayerPackage.BackgroundChunk>();
            var keyFiles = assets.ToDictionary(asset => asset.Id);
            double max = 0, squared = 0;
            var clipping = 0;
            // Smaller validation windows also keep the 120-second single WAV path bounded.
            var block = original.Rate * 5;
            for (var start = 0; start < duration; start += chunkFrames)
            {
                var count = Math.Min(chunkFrames, duration - start);
                var name = $"background-{chunks.Count + 1:D3}.wav";
                progress?.Report($"連続背景を書き出しています。{start / original.Rate} / {duration / original.Rate} 秒");
                using var writer = new NAudio.Wave.WaveFileWriter(Path.Combine(pending, name), new(original.Rate, 16, original.Channels));
                for (var from = start; from < start + count; from += block)
                {
                    token.ThrowIfCancellationRequested();
                    var frames = Math.Min(block, start + count - from);
                    var raw = WaveFiles.ReadFrames(project.OriginalPath, from+origin, frames, token);
                    game?.Envelope(raw,from+origin);
                    var bed = raw with { Samples = (float[])raw.Samples.Clone() };
                    MixKeys(pending, bed, from, notes, keyFiles, note => game==null?note.SourceCutStartSample:note.PlaybackSample, -1, token);
                    if (bed.Samples.Any(value => value < -1 || value > 32767f / 32768))
                        throw new InvalidDataException($"{from / original.Rate}秒付近で背景がクリッピングします。区間の除去量を下げてください。");
                    WaveFiles.WritePcm16(writer, bed, 1);
                    for (var i = 0; i < bed.Samples.Length; i++) bed.Samples[i] = (float)(Math.Round(bed.Samples[i] * 32768) / 32768);
                    MixKeys(pending, bed, from, notes, keyFiles, note => note.PlaybackSample, 1, token);
                    for (var i = 0; i < bed.Samples.Length; i++)
                    {
                        var error = (double)bed.Samples[i] - raw.Samples[i];
                        squared += error * error;
                        max = Math.Max(max, Math.Abs(error));
                        if (Math.Abs(bed.Samples[i]) > 1) clipping++;
                    }
                }
                chunks.Add(new(name, start, count));
            }
            var manifest = new PlayerPackage.Manifest("rhythm-audio-lab-song", 3, project.Title[..Math.Min(project.Title.Length, 200)],
                sections[0].State.Bpm, original.Rate, original.Channels, duration, 0, null!, null!, assets.ToArray(), notes.ToArray(),
                BackgroundChunks: chunks.ToArray(), Sections: sections.Select(project.Metadata)
                    .Where(s=>s.StartSample<origin+duration && s.EndSample>origin)
                    .Select(s=>s with {StartSample=Math.Max(0,s.StartSample-origin),EndSample=Math.Min(duration,s.EndSample-origin)}).ToArray(),
                InitialKeys:initial, GameLength:game,
                SourceFingerprint: WebReplay.Fingerprint(project.OriginalPath));
            PlayerPackage.WriteManifest(pending, manifest);
            var boundaries = sections.SelectMany(section => new[] { section.Start-origin, section.End-origin }).Distinct().Order()
                .Where(frame => frame > 0 && frame < duration).Select(frame =>
                {
                    var offset = Math.Max(0, frame - original.Rate / 20);
                    var count = (int)(Math.Min(duration, frame + original.Rate / 20) - offset);
                    var window = ReadWindow(pending, manifest, project.OriginalPath, offset, count);
                    var result = SignalStats.Of(window.Auto, window.Auto.Extent, window.Original);
                    var at = (int)(frame - offset) * original.Channels;
                    var jump = 0d;
                    for (var channel = 0; channel < original.Channels; channel++)
                    {
                        var i = at + channel;
                        var a = window.Background.Samples[i] - window.Background.Samples[i - original.Channels];
                        var b = window.Original.Samples[i] - window.Original.Samples[i - original.Channels];
                        jump = Math.Max(jump, Math.Abs(a - b));
                    }
                    return new Boundary(frame, result.MaxDifference, result.RmsDifference, SignalStats.Of(window.Original, window.Original.Extent).Rms,
                        SignalStats.Of(window.Background, window.Background.Extent).Rms, jump, (int)result.Clipped,
                        notes.Count(note => note.PlaybackSample < frame && (long)note.PlaybackSample + note.SliceLengthSamples > frame));
                }).ToArray();
            token.ThrowIfCancellationRequested();
            var bytes = Directory.EnumerateFiles(pending, "*.wav", SearchOption.AllDirectories).Sum(file => new FileInfo(file).Length);
            var summary = new Result(final, chunks.Count, notes.Count, bytes, max, Math.Sqrt(squared / (duration * (double)original.Channels)), clipping, boundaries);
            StudyJson.Save(Path.Combine(pending, "validation.json"), summary with { Path = "." });
            Directory.Move(pending, final);
            return summary;
        }
        catch { Directory.Delete(pending, true); throw; }
    }

    public static Window ReadWindow(string folder, PlayerPackage.Manifest song, string original, long start, int frames,
        IReadOnlyDictionary<int, int>? manual = null, IEnumerable<WebReplay.FreeSound>? extras = null)
    {
        var absolute=checked((int)start+(song.GameLength?.Start??0));
        var raw = WaveFiles.ReadFrames(original, absolute, frames, default);
        song.GameLength?.Envelope(raw,absolute);
        var bed = raw with { Name = "背景", Samples = new float[raw.Samples.Length] };
        foreach (var chunk in song.BackgroundChunks!)
        {
            var first = Math.Max(start, chunk.StartSample);
            var end = Math.Min(start + frames, (long)chunk.StartSample + chunk.Frames);
            if (end <= first) continue;
            var audio = WaveFiles.ReadFrames(Path.Combine(folder, chunk.File), first - chunk.StartSample, (int)(end - first), default);
            audio.Samples.CopyTo(bed.Samples, (int)(first - start) * raw.Channels);
        }
        var keys = song.KeySounds.ToDictionary(key => key.Id);
        var auto = bed with { Name = "オート", Samples = (float[])bed.Samples.Clone() };
        MixKeys(folder, auto, (int)start, song.Notes, keys, note => note.PlaybackSample, 1, default);
        if (manual is null) return new(start, raw, bed, auto, null);
        var played = bed with { Name = "手動", Samples = (float[])bed.Samples.Clone() };
        var baked=song.Notes.ToDictionary(n=>n.Id,n=>n.PlaybackSample);
        float Voice(int id,int at,int frame)=>song.GameLength is {} window
            ? window.VoiceGain(window.Start+frame,baked.TryGetValue(id,out int b)?window.Start+b+frame-at:null) : 1;
        MixKeys(folder, played, (int)start, song.Notes, keys, note => manual.TryGetValue(note.Id, out var frame) ? frame : null, 1, default,Voice);
        if(extras!=null)
        {
            var lookup=song.Notes.Concat(song.InitialKeys??[]).ToDictionary(n=>n.Id);
            var free=extras.Select(hit=>{
                var n=lookup[hit.NoteId];
                return n with {PlaybackSample=hit.ScheduledFrame,Gain=n.Gain*hit.Gain};
            });
            MixKeys(folder,played,(int)start,free,keys,n=>n.PlaybackSample,1,default,Voice);
        }
        return new(start, raw, bed, auto, played);
    }

    internal static void ProtectBoundary(NoteClip clip, int sectionLength)
    {
        var audio = clip.Audio;
        var samples = audio.Samples;
        var channels = audio.Channels;
        var leading = clip.Note.Cut.Start == 0 && samples.AsSpan(0, channels).IndexOfAnyExcept(0f) >= 0;
        var trailing = clip.Note.Cut.End == sectionLength && samples.AsSpan(samples.Length - channels).IndexOfAnyExcept(0f) >= 0;
        if (!leading && !trailing) return;
        var frames = Math.Min(audio.Frames, Math.Max(2, audio.Rate / 500));
        for (var frame = 0; frame < frames; frame++)
        {
            var gain = frame / (float)frames;
            for (var channel = 0; channel < channels; channel++)
            {
                if (leading) samples[frame * channels + channel] *= gain;
                if (trailing) samples[(audio.Frames - 1 - frame) * channels + channel] *= gain;
            }
        }
    }

    private static void MixKeys(string folder, AudioTrack destination, int start, IEnumerable<PlayerPackage.PlayNote> notes,
        IReadOnlyDictionary<string, PlayerPackage.KeySound> keys, Func<PlayerPackage.PlayNote, int?> position, int sign, CancellationToken token, Func<int,int,int,float>? level=null)
    {
        foreach (var note in notes)
        {
            if (position(note) is not int at) continue;
            var first = Math.Max(at, start);
            var end = Math.Min(at + note.SliceLengthSamples, start + destination.Frames);
            if (first >= end) continue;
            var key = WaveFiles.ReadFrames(Path.Combine(folder, keys[note.KeySoundId].File), note.SliceStartSample + first - at, end - first, token);
            var offset = (first - start) * destination.Channels;
            for (var i = 0; i < key.Samples.Length; i++) destination.Samples[offset + i] += sign * note.Gain * key.Samples[i] * (level?.Invoke(note.Id,at,(int)first+i/destination.Channels)??1);
        }
    }
}
