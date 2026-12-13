namespace RhythmAudioLab;

public sealed class SectionAudioCache(long budget = 96L * 1024 * 1024)
{
    private readonly record struct Slice(string Path, long Stamp, long Bytes, long Start, int Frames);
    private readonly LinkedList<(Slice Key, AudioTrack Audio)> recent = new();
    public long Bytes { get; private set; }
    public int Hits { get; private set; }
    public int Misses { get; private set; }

    public void Clear() { recent.Clear(); Bytes = 0; Hits = 0; Misses = 0; }

    public void RetainMedia(SectionProject project)
    {
        var used = project.Media.Select(stem => stem.Path).Append(project.OriginalPath).Where(path => path is not null)
            .Select(path => Path.GetFullPath(path!)).ToHashSet(OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal);
        for (var node = recent.First; node is not null;)
        {
            var next = node.Next;
            if (!used.Contains(node.Value.Key.Path))
            {
                Bytes -= node.Value.Audio.Samples.LongLength * sizeof(float);
                recent.Remove(node);
            }
            node = next;
        }
    }

    public AudioTrack Read(string path, long start, int frames, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        var file = new FileInfo(path);
        var key = new Slice(file.FullName, file.LastWriteTimeUtc.Ticks, file.Length, start, frames);
        for (var entry = recent.First; entry is not null; entry = entry.Next)
        {
            if (entry.Value.Key != key) continue;
            recent.Remove(entry);
            recent.AddFirst(entry);
            Hits++;
            return entry.Value.Audio;
        }
        Misses++;
        var audio = WaveFiles.ReadFrames(path, start, frames, token);
        var size = audio.Samples.LongLength * sizeof(float);
        if (size > budget) return audio;
        while (Bytes + size > budget && recent.Last is { } oldest)
        {
            Bytes -= oldest.Value.Audio.Samples.LongLength * sizeof(float);
            recent.RemoveLast();
        }
        recent.AddFirst((key, audio));
        Bytes += size;
        return audio;
    }

    public (AudioTrack Original, LoadedStem[] Stems) Load(SectionProject project, EditSection section,
        IProgress<string>? progress = null, CancellationToken token = default)
    {
        token.ThrowIfCancellationRequested();
        var state = project.Bind(section);
        var demo = project.DemoOriginal || state.Stems!.Any(stem => stem.Demo) ? DemoAudio.Create() : default;
        progress?.Report("原曲の区間を読み込んでいます。");
        if (!project.DemoOriginal && WaveFiles.Inspect(project.OriginalPath!) != project.Original)
            throw new InvalidDataException("原曲のレート・チャンネル・長さが保存時と異なります。元のWAVを指定してください。");
        var raw = project.DemoOriginal ? demo.Original with
        { Samples = demo.Original.Samples.AsSpan(checked((int)section.Start * project.Original.Channels), section.Length * project.Original.Channels).ToArray() }
            : Read(project.OriginalPath!, section.Start, section.Length, token);
        var stems = new List<LoadedStem>();
        foreach (var spec in state.Stems!)
        {
            token.ThrowIfCancellationRequested();
            progress?.Report($"分離音源 {stems.Count + 1}/{state.Stems.Length}　{spec.Name}");
            stems.Add(LoadStem(raw, section.Start, spec, spec.Demo ? demo.Target : null, token));
            if (stems.Sum(stem => stem.Raw.Samples.LongLength + (ReferenceEquals(stem.Raw, stem.Aligned!.Track) ? 0 : stem.Aligned.Track.Samples.LongLength)) > 128_000_000)
                throw new InvalidDataException("この区間の分離音源が処理上限を超えます。区間を短くするか、使用する音源を減らしてください。");
        }
        return (raw, stems.ToArray());
    }

    public LoadedStem LoadStem(AudioTrack original, long sectionStart, StemSpec spec, AudioTrack? demo = null, CancellationToken token = default)
    {
        var header = demo is null ? WaveFiles.Inspect(spec.Path!) : new WaveFiles.Header(demo.Rate, demo.Channels, demo.Frames);
        var physicalOffset = original.FramesFromMs(spec.OffsetMs);
        var first = (sectionStart - physicalOffset) / (double)original.Rate * header.Rate;
        var last = (sectionStart + original.Frames - physicalOffset) / (double)original.Rate * header.Rate;
        // A whole number of rate-ratio periods keeps the resampler phase tied to the original timeline.
        var divisor = original.Rate;
        for (var remainder = header.Rate % divisor; remainder != 0;)
            (divisor, remainder) = (remainder, divisor % remainder);
        var period = header.Rate / divisor;
        var margin = Math.Max(128, header.Rate / 10);
        var start = Math.Max(0, (long)Math.Floor((first - margin) / period) * period);
        var end = Math.Min(header.Frames, (long)Math.Ceiling(last) + margin);
        if (start >= end)
        {
            var empty = new AudioTrack(spec.Name, original.Rate, original.Channels, new float[original.Channels]);
            return new(spec, empty, new(original with { Name = spec.Name, Samples = new float[original.Samples.Length] }, new(0, 0), physicalOffset));
        }
        var frames = checked((int)(end - start));
        var raw = demo is null ? Read(spec.Path!, start, frames, token)
            : demo with { Samples = demo.Samples.AsSpan((int)start * demo.Channels, frames * demo.Channels).ToArray() };
        var relativeOffset = checked((int)(start / period * (original.Rate / divisor) + physicalOffset - sectionStart));
        return new(spec, raw, Alignment.Fit(original, raw, relativeOffset, token) with { OffsetFrames = physicalOffset }, relativeOffset);
    }
}
