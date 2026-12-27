namespace RhythmAudioLab;

public sealed record StemSpec(string Id, string Group, string Name, string Method, string? Path, bool Demo = false,
    float Gain = 1, bool Mute = false, bool Solo = false, double OffsetMs = 0, bool IncludeInBackground = true,
    bool Active = true, bool Invert = false, string Category = "", StemOrigin? Origin = null);

public sealed record LoadedStem(StemSpec Spec, AudioTrack Raw, AlignedTarget? Aligned = null, int? RawWindowOffset = null)
{
    public int RawTimelineOffset => RawWindowOffset ?? Aligned?.OffsetFrames ?? 0;

    public override string ToString() => $"{(Spec.Active ? "●" : "○")} {Spec.Name}";
}

public static class StemLibrary
{
    public const string OriginalId = "@original";
    public const int MaxStems = 12;

    public static void Validate(IReadOnlyList<StemSpec> stems)
    {
        if (stems.Count > MaxStems || stems.Any(stem => stem is null || string.IsNullOrWhiteSpace(stem.Id) || stem.Id == OriginalId
            || string.IsNullOrWhiteSpace(stem.Group) || string.IsNullOrWhiteSpace(stem.Name) || !float.IsFinite(stem.Gain)
            || stem.Gain is < 0 or > 2 || !double.IsFinite(stem.OffsetMs) || Math.Abs(stem.OffsetMs) > 180000 || (!stem.Demo && string.IsNullOrWhiteSpace(stem.Path)))
            || stems.Select(stem => stem.Id).Distinct().Count() != stems.Count || stems.GroupBy(stem => stem.Group, StringComparer.OrdinalIgnoreCase).Any(group => group.Count(stem => stem.Active) != 1))
            throw new InvalidDataException("分離音源は最大12件で、音源IDは一意、各グループの採用音源は1件です。音源名・参照・設定を確認してください。");
    }

    public static LoadedStem[] Prepare(AudioTrack original, IReadOnlyList<LoadedStem> stems, CancellationToken token=default)
    {
        Validate(stems.Select(stem => stem.Spec).ToArray());
        if (stems.Sum(stem => (long)stem.Raw.Samples.Length) > 128_000_000 || stems.Sum(stem => NeedsBuffer(stem) ? original.Samples.LongLength : 0) > 128_000_000)
            throw new InvalidDataException("登録した音源または補正後の音源がメモリ上限を超えます。区間を短く書き出したWAVを使用してください。");
        return stems.Select(stem =>
        {
            var offset = original.FramesFromMs(stem.Spec.OffsetMs);
            return stem.Aligned?.OffsetFrames == offset ? stem : stem with { Aligned = Alignment.Fit(original, stem.Raw, offset, token) };
        }).ToArray();

        bool NeedsBuffer(LoadedStem stem) => original.FramesFromMs(stem.Spec.OffsetMs) != 0 || stem.Raw.Frames != original.Frames
            || stem.Raw.Rate != original.Rate || stem.Raw.Channels != original.Channels;
    }

    public static LoadedStem[] Activate(IReadOnlyList<LoadedStem> stems, string id)
    {
        var group = stems.Single(stem => stem.Spec.Id == id).Spec.Group;
        return stems.Select(stem => string.Equals(stem.Spec.Group, group, StringComparison.OrdinalIgnoreCase)
            ? stem with { Spec = stem.Spec with { Active = stem.Spec.Id == id } } : stem).ToArray();
    }
}
