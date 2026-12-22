namespace RhythmAudioLab.Editor;

// Also works under "dotnet RhythmAudioLab.Editor.dll", where the process EXE is dotnet.
internal static class LabIcon
{
    internal static Icon Current { get; } = Load();
    private static Icon Load()
    {
        using var resource = typeof(LabIcon).Assembly.GetManifestResourceStream("RhythmAudioLab.ico")
            ?? throw new InvalidOperationException("アプリアイコンのリソースがありません。");
        return new Icon(resource, SystemInformation.IconSize);
    }
}
