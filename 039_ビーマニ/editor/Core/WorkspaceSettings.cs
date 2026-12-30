using System.Drawing;
using System.Text.Json;

namespace RhythmAudioLab;

public sealed record WorkspaceSettings(int Version = 2, WindowPlacement? Window = null, ChartWorkspaceSettings? Chart = null, bool FreeKeys = true, int AssignmentLine = 70, bool ReverseAssignmentWheel = false,
    Dictionary<string,WindowPlacement>? Windows = null, double? AssignmentSpeed = null, bool? AssignmentPitch = null,
    bool IncludeAdopted = true, bool IncludeExcluded = false)
{
    public static WorkspaceSettings Read(string path)
    {
        try
        {
            var settings = JsonSerializer.Deserialize<WorkspaceSettings>(File.ReadAllText(path));
            // v1 saved false even when the player had never changed the option.
            return settings switch
            {
                { Version: 1 } => settings with { Version = 2, FreeKeys = true },
                { Version: 2 } => settings,
                _ => new()
            };
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException) { return new(); }
    }
}

public sealed record WindowPlacement(int X, int Y, int Width, int Height, int Dpi, bool Maximized)
{
    public Rectangle SafeBounds(Rectangle screen, Size minimum, int dpi)
    {
        var scale = Math.Clamp(dpi, 72, 480) / (double)Math.Clamp(Dpi, 72, 480);
        var width = Dimension(Width, minimum.Width, screen.Width);
        var height = Dimension(Height, minimum.Height, screen.Height);
        return new(Math.Clamp(X, screen.Left, screen.Right - width), Math.Clamp(Y, screen.Top, screen.Bottom - height), width, height);

        int Dimension(int saved, int min, int max) => (int)Math.Clamp(saved * scale, Math.Min(min, max), max);
    }
}

public sealed record ChartWorkspaceSettings(bool Open = false, bool Vertical = true, bool Focused = false, int LeftWidth = 402, int Groups = 31,
    int Seconds = 8, TimelineFollow Follow = TimelineFollow.Smooth, bool AdoptedOnly = false, int CandidateFilter = 0, int AudioMode = 0,
    int Volume = 50, string? Project = null, string? SourceId = null, int First = 0, int? Marker = null, bool ShowWave = false,
    string? PlaybackStemId = null, bool DisplayOpen = true, bool SuggestionsOpen = true, bool InspectorHidden = false, int PanelScroll = 0,
    bool SourceView = false, bool AnimateSources = true, string[]? SourceOrder = null, double Speed = 1, bool PreservePitch = true);
