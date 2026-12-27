namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly string? workspaceSettingsPath;
    private string UiSettingsFile => workspaceSettingsPath ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "RhythmAudioLab", "ui-settings.json");
    private WorkspaceSettings workspaceSettings = new();
    private bool restoreWorkspaceOnLoad, workspacePositionApplied, restoreMaximized;
    private Rectangle initialWindow;
    private ChartWorkspaceSettings? beforeTutorialView;

    private string? WorkspaceProject => originalPath is null && originalDemo ? "@demo" : originalPath is { } path
        ? $"{path}|{sectionProject?.Active}" : null;

    private void BindWorkspace()
    {
        initialWindow = Bounds;
        resetWorkspace.Click += (_, _) => ResetWorkspace();
        if (!useLocalViewPreferences) return;
        workspaceSettings = WorkspaceSettings.Read(UiSettingsFile);
        if (workspaceSettings.Chart is { } chart) normalAdoptedFocus = chart.AdoptedOnly;
        restoreWorkspaceOnLoad = workspaceSettings.Chart?.Open == true;
        if (workspaceSettings.Window is { } placement)
        {
            var saved = new Rectangle(Math.Clamp(placement.X, -100000, 100000), Math.Clamp(placement.Y, -100000, 100000),
                Math.Clamp(placement.Width, 1, 10000), Math.Clamp(placement.Height, 1, 10000));
            var screen = Screen.FromRectangle(saved);
            StartPosition = FormStartPosition.Manual;
            FitWindow(placement, screen.WorkingArea);
            Shown += (_, _) =>
            {
                FitWindow(placement, Screen.FromControl(this).WorkingArea);
                if (placement.Maximized) WindowState = FormWindowState.Maximized;
            };
        }
        Resize += (_, _) => { if (WindowState != FormWindowState.Minimized) restoreMaximized = WindowState == FormWindowState.Maximized; };
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (!e.Cancel && Interactive && tutorial is null && !closeConfirmed && Unsaved)
        {
            e.Cancel=true;
            if(!confirming) { confirming=true; BeginInvoke(async ()=>await ConfirmCloseAsync()); }
        }
        if (useLocalViewPreferences && !e.Cancel) SaveWorkspace();
    }

    private void FitWindow(WindowPlacement placement, Rectangle area)
    {
        MinimumSize = new(Math.Min(MinimumSize.Width, area.Width), Math.Min(MinimumSize.Height, area.Height));
        Bounds = placement.SafeBounds(area, MinimumSize, DeviceDpi);
    }

    private void SaveWorkspace()
    {
        var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        var chart = beforeTutorialView ?? assistPanel?.CaptureWorkspace()
            ?? workspaceSettings.Chart ?? new(AdoptedOnly: normalAdoptedFocus);
        var settings = new WorkspaceSettings(Window: new(bounds.X, bounds.Y, bounds.Width, bounds.Height, DeviceDpi, restoreMaximized), Chart: chart, FreeKeys: workspaceSettings.FreeKeys);
        try
        {
            var path = UiSettingsFile;
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            StudyJson.Save(path, settings);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
    }

    private void ResetWorkspace()
    {
        WindowState = FormWindowState.Normal;
        var screen = Screen.FromControl(this).WorkingArea;
        var size = new Size(Math.Min(initialWindow.Width, screen.Width), Math.Min(initialWindow.Height, screen.Height));
        Bounds = new(screen.Left + (screen.Width - size.Width) / 2, screen.Top + (screen.Height - size.Height) / 2, size.Width, size.Height);
        workspaceSettings = new(FreeKeys: workspaceSettings.FreeKeys);
        restoreWorkspaceOnLoad = false;
        workspacePositionApplied = true;
        normalAdoptedFocus = false;
        assistPanel?.ApplyWorkspace(new(Project: WorkspaceProject), restorePosition: true);
    }

    private void RestoreOpenWorkspace()
    {
        if (!restoreWorkspaceOnLoad || tutorial is not null || original is null || stems.Length == 0 || !IsHandleCreated) return;
        restoreWorkspaceOnLoad = false;
        BeginInvoke(() =>
        {
            if (!IsDisposed && !assistOpen && openAssist.Enabled && tutorial is null) ShowAssistPanel();
        });
    }

    private sealed partial class ChartAssistPanel
    {
        internal ChartWorkspaceSettings CaptureWorkspace() => new(editor.assistOpen, VerticalMode, ChartFocused, leftWidth,
            workspaceGroups.Select((group, index) => group.Switch.Checked ? 1 << index : 0).Sum(), (int)secondsView.Value,
            (TimelineFollow)followMode.SelectedIndex, adoptedFocus.Checked, filter.SelectedIndex, chartMode.SelectedIndex, (int)chartVolume.Value,
            editor.WorkspaceProject, (source.SelectedItem as LoadedStem)?.Spec.Id, verticalStart, markedFrame, ShowHorizontalWave,
            editor.FocusedStem?.Spec.Id, displayToggle.Checked, suggestionToggle.Checked, hideInspector.Checked, -leftScroll.AutoScrollPosition.Y,
            sourceView.SelectedIndex == 1, animateSources.Checked, sourceOrder);

        internal void ApplyWorkspace(ChartWorkspaceSettings settings, bool restorePosition)
        {
            sourceOrder = settings.SourceOrder ?? [];
            animateSources.Checked = settings.AnimateSources;
            sourceView.SelectedIndex = settings.SourceView ? 1 : 0;
            leftWidth = Math.Clamp(settings.LeftWidth, 280, 800);
            for (var i = 0; i < workspaceGroups.Count; i++) workspaceGroups[i].Switch.Checked = (settings.Groups & (1 << i)) != 0;
            displayToggle.Checked = settings.DisplayOpen;
            suggestionToggle.Checked = settings.SuggestionsOpen;
            compactInspectorOpen = false;
            hideInspector.Checked = settings.InspectorHidden;
            FitInspector();
            secondsView.Value = Math.Clamp(settings.Seconds, 1, 30);
            followMode.SelectedIndex = Math.Clamp((int)settings.Follow, 0, 2);
            chartMode.SelectedIndex = Math.Clamp(settings.AudioMode, 0, chartMode.Items.Count - 1);
            chartVolume.Value = Math.Clamp(settings.Volume, 0, 100);
            filter.SelectedIndex = Math.Clamp(settings.CandidateFilter, 0, 3);
            SetAdoptedFocus(settings.AdoptedOnly);
            viewMode.SelectedIndex = settings.Vertical ? 0 : 1;
            ShowHorizontalWave = settings.ShowWave;
            toggleWave.Text = ShowHorizontalWave ? "横波形を閉じる" : "横波形を表示";
            SetChartFocus(settings.Focused);
            SetWorkspaceWidth();
            if (restorePosition) RestoreWorkspacePosition(settings);
            editor.FitAssistSplit();
        }

        internal void RestoreWorkspacePosition(ChartWorkspaceSettings settings)
        {
            if (raw is null || raw.Frames == 0 || settings.Project is null || settings.Project != editor.WorkspaceProject) return;
            var selected = Array.FindIndex(loadedStems, item => item.Spec.Id == settings.SourceId);
            if (selected >= 0) source.SelectedIndex = selected;
            var playbackStem = Array.FindIndex(editor.stems, item => item.Spec.Id == settings.PlaybackStemId);
            if (!BySource && playbackStem >= 0) editor.stemPicker.SelectedIndex = playbackStem;
            MarkStart(settings.Marker is int frame ? Math.Clamp(frame, 0, raw.Frames - 1) : null);
            SetVerticalWindow(settings.First);
            leftScroll.AutoScrollPosition=new(0,Math.Clamp(settings.PanelScroll,0,leftScroll.VerticalScroll.Maximum));
        }
    }
}
