namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button openAssist = ButtonFor("ノート候補生成");
    private readonly Button undoAssist = ButtonFor("元に戻す Ctrl＋Z");
    private readonly Button redoAssist = ButtonFor("やり直す Ctrl＋Y");
    private AssistState assist = AssistState.Empty;
    private readonly List<AssistEdit> assistUndo = [], assistRedo = [];
    private decimal observedBpm = 120;
    private bool settingAssistTempo;
    private ChartAssistPanel? assistPanel;
    private int assistPanelHeight;
    private bool fittingAssistSplit;
    private bool assistOpen => assistPanel is not null && !candidateSplit.Panel2Collapsed;
    private sealed record AssistEdit(AssistState State, ChartNote[] Notes, decimal Bpm, int[]? Selected = null, int? Focus = null, int? Standalone = null, GameLength? Length = null, LibraryState? Library=null);

    private void BindAssistActions()
    {
        openAssist.Click += (_, _) => ShowAssistPanel(showGrid: CurrentLesson?.Id == "grid", vertical: CurrentLesson?.Id == "compare");
        undoAssist.Click += async (_, _) => await WorkAsync("譜面編集を元に戻しています。", () => TravelAssistAsync(true));
        redoAssist.Click += async (_, _) => await WorkAsync("譜面編集をやり直しています。", () => TravelAssistAsync(false));
        bpm.ValueChanged += (_, _) =>
        {
            if (!busy && !settingAssistTempo && original is not null)
            {
                RememberAssist(AssistSnapshot() with { Bpm=observedBpm });
                assist = assist with { Grid = assist.Grid with { OriginConfirmed = false } };
            }
            observedBpm = bpm.Value;
            RefreshAssist();
        };
        wave.CandidatePicked += id => ShowAssistPanel(id);
        wave.RangeChanged += () => { if (!selectingNote && assistOpen) assistPanel!.UseWaveRange(); };
        editMode.SelectedIndexChanged += (_, _) => assistPanel?.ResetViewMode();
        candidateSplit.Resize += (_, _) => FitAssistSplit();
        candidateSplit.SplitterMoved += (_, _) => { if (assistOpen && !fittingAssistSplit && !candidateSplit.Panel1Collapsed) assistPanelHeight = candidateSplit.Panel2.Height; };
        FormClosing += (_, args) => { if (assistPanel?.Busy == true) args.Cancel = true; };
        FormClosed += (_, _) => assistPanel?.Dispose();
    }

    private void ShowAssistPanel(int? candidateId = null, string? stemId = null, bool showGrid = false, bool vertical = false)
    {
        if (!openAssist.Enabled || original is null) return;
        StopPlayback();
        var opening = !assistOpen;
        if (assistPanel is null)
        {
            assistPanel = new ChartAssistPanel(this);
            candidateSplit.Panel2.Controls.Add(assistPanel);
            if (tutorial is null && workspaceSettings.Chart is { } settings)
                assistPanel.ApplyWorkspace(settings, restorePosition: false);
        }
        if (vertical) assistPanel.ShowVertical();
        if (opening)
        {
            fittingAssistSplit = true;
            try { candidateSplit.Panel2Collapsed = false; }
            finally { fittingAssistSplit = false; }
            FitAssistSplit();
        }
        assistPanel.Open(candidateId, stemId, showGrid);
        if (tutorial is null && candidateId is null && stemId is null && !workspacePositionApplied &&
            workspaceSettings.Chart is { Project: { } project } saved && project == WorkspaceProject)
        {
            assistPanel.RestoreWorkspacePosition(saved);
            workspacePositionApplied = true;
        }
        UpdateTutorial();
    }

    private void HideAssistPanel()
    {
        if (!assistOpen || assistPanel!.Busy) return;
        assistPanelHeight = candidateSplit.Panel2.Height;
        assistPanel.StopTrial();
        assistPanel.TintSelectors(null);
        if (verticalListening) StopPlayback();
        SetVerticalWorkspace(false);
        candidateSplit.Panel2Collapsed = true;
        selectedCount.Text = "";
        RefreshAssist();
        UpdateTutorial();
    }

    private void FitAssistSplit()
    {
        if (!assistOpen || fittingAssistSplit) return;
        SetVerticalWorkspace(assistPanel!.VerticalMode);
        if (candidateSplit.Panel1Collapsed) return;
        var available = candidateSplit.ClientSize.Height - candidateSplit.SplitterWidth;
        if (available < 2) return;
        var minimum = Math.Min(LogicalToDeviceUnits(150), available / 2);
        fittingAssistSplit = true;
        try
        {
            candidateSplit.Panel1MinSize = minimum;
            candidateSplit.Panel2MinSize = minimum;
            var current = assistPanelHeight > 0 ? assistPanelHeight : available * (assistPanel!.VerticalMode ? 76 : 53) / 100;
            candidateSplit.SplitterDistance = Math.Clamp(available - current, minimum, available - minimum);
        }
        finally { fittingAssistSplit = false; }
    }

    private void SetVerticalWorkspace(bool enabled)
    {
        if (trackPane is null || fittingAssistSplit) return;
        fittingAssistSplit = true;
        try
        {
            if (enabled && trackPane.Parent != assistPanel!.TrackSlot)
            {
                assistPanel.TrackSlot.Controls.Add(trackPane);
            }
            if (!enabled && trackPane.Parent != horizontalWorkspace) horizontalWorkspace.Controls.Add(trackPane, 0, 0);
            if (enabled && workspaceTransport.Parent != assistPanel!.WorkflowSlot)
                assistPanel.WorkflowSlot.Controls.Add(workspaceTransport, 0, 0);
            if (!enabled && workspaceTransport.Parent != workspaceShell)
                workspaceShell.Controls.Add(workspaceTransport, 0, 1);
            var collapse = enabled && !assistPanel!.ShowHorizontalWave;
            if (candidateSplit.Panel1Collapsed != collapse) candidateSplit.Panel1Collapsed = collapse;
            keySummary.Visible = false;
        }
        finally { fittingAssistSplit = false; }
    }

    private void RefreshAssist()
    {
        wave.ShowAssist(assist.Candidates, assist == AssistState.Empty ? null : assist.Grid, bpm.Value);
        assistPanel?.RefreshProject();
        UpdateAssistButtons();
    }

    private void UpdateAssistButtons()
    {
        openAssist.Enabled = !busy && original is not null && stems.Any(stem => stem.Aligned is not null);
        if (openAssist.Enabled) RestoreOpenWorkspace();
        undoAssist.Enabled = !busy && assistUndo.Count > 0;
        redoAssist.Enabled = !busy && assistRedo.Count > 0;
    }

    private AssistEdit AssistSnapshot() => (assistOpen ? assistPanel!.Snapshot() : new AssistEdit(assist, notes, bpm.Value)) with { Length=gameLength };

    private static void PushEdit(List<AssistEdit> stack, AssistEdit snapshot)
    {
        stack.Add(snapshot);
        if (stack.Count > 30) stack.RemoveAt(0);
    }

    private void RememberAssist(AssistEdit? previous = null)
    {
        PushEdit(assistUndo, previous ?? AssistSnapshot());
        assistRedo.Clear();
    }

    private void SetAssistTempo(decimal value)
    {
        settingAssistTempo = true;
        try { bpm.Value = value; }
        finally { settingAssistTempo = false; }
    }

    private async Task ApplyAssistAsync(AssistState state, decimal? nextTempo = null, ChartNote[]? chart = null, int? newId = null)
    {
        var previous = AssistSnapshot();
        if (chart is not null) await InstallProjectAsync(original!, stems, chart, applied, false, chart.LastOrDefault()?.Id, recordAssistUndo: false);
        RememberAssist(previous);
        assist = state;
        if (nextTempo is decimal value) SetAssistTempo(value);
        if (newId is int id) nextNoteId = Math.Max(nextNoteId, id);
        RefreshAssist();
    }

    private async Task TravelAssistAsync(bool backwards)
    {
        var from = backwards ? assistUndo : assistRedo;
        if (from.Count == 0) return;
        var previous = AssistSnapshot();
        var target = from[^1];
        if (target.Library is {} library)
        {
            previous=previous with { Library=CaptureLibrary() };
            await ApplyLibraryAsync(target,library);
        }
        else if (!notes.SequenceEqual(target.Notes))
            await InstallProjectAsync(original!, stems, target.Notes, applied, false, recordAssistUndo: false);
        from.RemoveAt(from.Count - 1);
        PushEdit(backwards ? assistRedo : assistUndo, previous);
        assist = target.Library is not null ? target.State : ChartAssist.Record(target.State with { History = previous.State.History }, backwards ? "元に戻す" : "やり直す", []);
        SetLength(target.Length);
        SetAssistTempo(target.Bpm);
        RefreshAssist();
        assistPanel?.RestoreSelection(target);
        SetStatus(backwards ? "直前の譜面編集を元に戻しました。" : "譜面編集をやり直しました。");
    }

    private Dictionary<string, AlignedTarget> AssistSources() => stems
        .Where(stem => stem.Spec.Active && stem.Spec.IncludeInBackground && stem.Aligned is not null)
        .ToDictionary(stem => stem.Spec.Id, stem => stem.Aligned!);

    private (AssistState State, ChartNote[] Notes, int NextId) PrepareAdoption(IReadOnlySet<int> ids)
    {
        if (settingsDirty || applied.UseFullMix)
            throw new InvalidOperationException("メイン画面で「取り出し元」をノート割り当て先にし、処理設定を反映してください。");
        return ChartAssist.Adopt(assist, notes, ids, nextNoteId, AssistSources(), original!);
    }

    private sealed partial class ChartAssistPanel : UserControl
    {
        private readonly EditorForm editor;
        private AudioTrack raw = null!;
        private readonly AudioOutput trial = new();
        private WaveTimeline waveform => editor.wave;
        private readonly ComboBox source = Choice(), division = Choice(), policy = Choice(), chosenLane = Choice(), editLane = Choice();
        private readonly NumericUpDown from = Number(0, 20000000, 0, 2), to = Number(0, 20000000, 0, 2), sensitivity = Number(0, 100, 64),
            gap = Number(10, 2000, 85), noise = Number(-90, -3, -45), pre = Number(0, 120, 8), tail = Number(0, 250, 22),
            maximum = Number(20, 2000, 340), fadeHead = Number(0, 100, 2), fadeTail = Number(0, 250, 14), tempo = Number(1, 999, 120, 2),
            origin = Number(-20000000, 20000000, 0, 2), editStart = Number(0, 20000000, 0, 3), editEnd = Number(0, 20000000, 0, 3),
            editJudge = Number(0, 20000000, 0, 3), editFadeHead = Number(0, 100, 2, 3), editFadeTail = Number(0, 250, 14, 3);
        private readonly TextBox cycle = new() { Text = "1,2,3,4,5", Dock = DockStyle.Fill };
        private readonly CheckBox snap = new() { Text = "判定位置を吸着", AutoSize = true }, showGrid = new() { Text = "拍グリッド表示", AutoSize = true, Checked = true };
        private readonly Label feedback = new() { Dock = DockStyle.Fill, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft },
            counts = new() { Dock = DockStyle.Fill, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft },
            details = Info("候補を選ぶと編集できます。", 270);
        private readonly Button cancel = ButtonFor("解析をキャンセル");
        private readonly Button analyze, applyGrid, audition, adopt, exclude, resetState, compareDraft, undo, redo;
        private readonly ComboBox filter = Choice();
        private readonly TabControl tabs = new() { Dock = DockStyle.Fill };
        private readonly FlowLayoutPanel actions;
        private readonly Label sourceCaption = Info("対象音源");
        private readonly FlowLayoutPanel candidateHeader;
        private readonly CandidateGrid rows = new()
        {
            Dock = DockStyle.Fill, ReadOnly = true, MultiSelect = true, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
            AllowUserToAddRows = false, AllowUserToDeleteRows = false, RowHeadersVisible = false, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
            BackgroundColor = SystemColors.Window, AccessibleName = "発音の候補一覧",
        };
        private readonly HashSet<int> selection = [];
        private readonly Dictionary<int, NoteCandidate> visibleCandidates = [];
        private CandidateStatus? currentFilter => filter.SelectedIndex > 0 ? (CandidateStatus)(filter.SelectedIndex - 1) : null;
        private int? anchor, focusedId;
        private Task auditionWork = Task.CompletedTask;
        private CancellationTokenSource? auditionCancellation;
        private bool programmaticRange;
        private readonly Panel gridFrame = new() { Dock = DockStyle.Fill, Padding = new(3) };
        private readonly TableLayoutPanel layout;
        internal bool Busy => occupied;
        internal Control CandidateTarget => gridFrame;
        internal Button AnalyzeTarget => analyze;
        internal Button GridTarget => applyGrid;
        internal Button AuditionTarget => VerticalMode ? notePlay : audition;
        internal Button ExcludeTarget => exclude;
        internal Button AdoptTarget => adopt;
        private CancellationTokenSource? processing;
        private bool occupied, filling;
        private int? editingCandidate;
        private (string Key, Reconstruction Mix)? draft;

        public ChartAssistPanel(EditorForm editor)
        {
            this.editor = editor;
            Dock = DockStyle.Fill;
            AccessibleName = "ノート候補";
            AutoScaleMode = AutoScaleMode.Dpi;
            rows.Columns.Add(new DataGridViewCheckBoxColumn { HeaderText = "選択", SortMode = DataGridViewColumnSortMode.NotSortable,
                AutoSizeMode = DataGridViewAutoSizeColumnMode.None, Width = 44 });
            foreach (var header in new[] { "ID", "発音 (ms)", "判定 (ms)", "切り抜き (ms)", "強度", "レーン", "状態", "音の長さ・重なり" })
                rows.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = header, SortMode = DataGridViewColumnSortMode.Programmatic });
            foreach (var column in new[] { 1, 2, 3, 5 }) rows.Columns[column].DefaultCellStyle.Format = column == 5 ? "F4" : column == 1 ? "0" : "F2";
            rows.Columns[1].FillWeight = 42;
            rows.Columns[8].FillWeight = 155;
            layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 4, Padding = new(3) };
            layout.ColumnStyles.Add(new(SizeType.Percent, 100));
            layout.ColumnStyles.Add(new(SizeType.Absolute, 280));
            layout.RowStyles.Add(new(SizeType.AutoSize));
            layout.RowStyles.Add(new(SizeType.Percent, 100));
            layout.RowStyles.Add(new(SizeType.AutoSize));
            layout.RowStyles.Add(new(SizeType.AutoSize));
            filter.Items.AddRange(["すべて", "保留", "採用", "除外"]);
            filter.SelectedIndex = 0;
            source.Width = 173; filter.Width = 90;
            source.AccessibleName = "対象音源"; filter.AccessibleName = "候補の状態";
            analyze = ActionButton("発音を解析", AnalyzeAsync);
            applyGrid = ActionButton("拍グリッドを適用", ApplyGridAsync);
            var close = ActionButton("折りたたむ", () => { editor.HideAssistPanel(); return Task.CompletedTask; });
            candidateHeader = Buttons(Heading("ノート候補"), sourceCaption, source, analyze, applyGrid, viewMode, Info("表示"), filter, close, cancel);
            layout.Controls.Add(candidateHeader, 0, 0);
            layout.SetColumnSpan(candidateHeader, 2);
            gridFrame.Controls.Add(rows);
            layout.Controls.Add(gridFrame, 0, 1);
            layout.Controls.Add(tabs, 1, 1);
            audition = ActionButton("選択を試聴", PlaySelectionAsync);
            adopt = ActionButton("選択を採用 (F5)", AdoptAsync);
            exclude = ActionButton("選択を除外 (F6)", () => SetStateAsync(CandidateStatus.Excluded));
            resetState = ActionButton("保留に戻す (F7)", () => SetStateAsync(CandidateStatus.Pending));
            compareDraft = ActionButton("配置案 A/B/C 比較", CompareDraftAsync);
            undo = ActionButton("元に戻す Ctrl＋Z", () => TravelAsync(true));
            redo = ActionButton("やり直す Ctrl＋Y", () => TravelAsync(false));
            actions = Buttons(audition, ActionButton("試聴停止", () => { StopTrial(); return Task.CompletedTask; }), adopt, exclude, resetState,
                ActionButton("表示分を全選択", () => { SelectVisible(); return Task.CompletedTask; }),
                ActionButton("選択解除", () => { ClearDenseChoices(); selection.Clear(); ShowSelection(); return Task.CompletedTask; }), undo, redo, compareDraft);
            layout.Controls.Add(actions, 0, 2); layout.SetColumnSpan(actions, 2);
            var messages = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, Height = 24 };
            messages.ColumnStyles.Add(new(SizeType.Percent, 58));
            messages.ColumnStyles.Add(new(SizeType.Percent, 42));
            messages.Controls.Add(counts, 0, 0);
            messages.Controls.Add(feedback, 1, 0);
            layout.Controls.Add(messages, 0, 3); layout.SetColumnSpan(messages, 2);
            Controls.Add(layout);
            cancel.Visible = false;
            cancel.Click += (_, _) => processing?.Cancel();
            Disposed += (_, _) => { StopTrial(); trial.Dispose(); };

            division.Items.AddRange(new object[] { "1/4", "1/8", "1/16" });
            policy.Items.AddRange(new object[] { "A 指定レーン", "B 順番に振り分け", "C 音源別に指定", "D 手動配置" });
            foreach (var list in new[] { chosenLane, editLane }) list.Items.AddRange(Enumerable.Range(0, 7).Select(lane => (object)LaneLabel(lane)).ToArray());
            policy.SelectedIndex = (int)LanePolicy.Cycle;
            chosenLane.SelectedIndex = 1;
            AddTabs();
            BuildVertical();
            editor.StyleTree(this);
            ResetViewMode();
            source.SelectedIndexChanged += (_, _) => SourceChanged();
            filter.SelectedIndexChanged += (_, _) => { if (!filling) Reload(); };
            rows.RowPressed += SelectRow;
            rows.SelectionChanged += (_, _) => { if (!filling) SyncKeyboardSelection(); };
            rows.ColumnHeaderMouseClick += (_, args) =>
            {
                if (args.ColumnIndex <= 0 || rows.RowCount == 0) return;
                var column = rows.Columns[args.ColumnIndex];
                var order = rows.SortedColumn == column && rows.SortOrder == SortOrder.Ascending
                    ? System.ComponentModel.ListSortDirection.Descending : System.ComponentModel.ListSortDirection.Ascending;
                SortCandidates(column, order);
            };
        }

        private static ComboBox Choice() => new() { DropDownStyle = ComboBoxStyle.DropDownList };
        private static string LaneLabel(int lane) => lane == 0 ? "未配置" : lane == 6 ? "SCRATCH" : $"KEY{lane}";
        private LoadedStem SelectedSource => (LoadedStem)source.SelectedItem!;
        private int Frame(NumericUpDown field) => raw.FramesFromMs((double)field.Value);
        private string Ms(int frames) => raw.MsFromFrames(frames).ToString("F2");
        private int? columnFocus;
        private NoteCandidate? Selected => (BySource ? columnFocus : rows.CurrentRow?.Tag as int?) is int id
            ? visibleCandidates.GetValueOrDefault(id) : null;

        private void AddTabs()
        {
            var scan = Stack();
            AddRow(scan, Info("採用中の分離WAVを解析します。発音の検出結果から楽器名は判定しません。", 260));
            AddRow(scan, Field("範囲 開始 (ms)", from)); AddRow(scan, Field("終了 (ms)", to));
            AddRow(scan, Field("感度", sensitivity)); AddRow(scan, Field("最小間隔 (ms)", gap)); AddRow(scan, Field("ノイズ下限 (dBFS)", noise));
            AddRow(scan, Info("強い音の直後や連打は最小間隔を短く、弱い発音や子音は感度・ノイズ下限を調整してください。同じ区間で一項目ずつ比較できます。", 260));
            AddRow(scan, ActionButton("この音源の前回条件に戻す", () => Call(() =>
            {
                RestoreSourceOptions();
                var prior = editor.assist.Runs.LastOrDefault(run => run.SourceId == SelectedSource.Spec.Id);
                feedback.Text = prior is null ? "保存済みの解析条件がないため、音源分類の初期値を表示しました。"
                    : $"解析 #{prior.Id} の検出・切り抜き・レーン条件を表示しました。前回の検出は {prior.Options.Range.Length * 1000d / raw.Rate:F0} ms の区間です。現在の区間と拍グリッドは保持しています。";
            })));
            AddRow(scan, Field("レーン方式", policy)); AddRow(scan, Field("指定レーン", chosenLane)); AddRow(scan, Field("順番 (1〜6)", cycle));
            AddRow(scan, Buttons(ActionButton("範囲を拡大", () => Call(ZoomToRange)),
                ActionButton("全体表示", () => Call(waveform.Fit))));
            AddTab("検出", scan);
            var trim = Stack();
            AddRow(trim, Field("発音前マージン (ms)", pre)); AddRow(trim, Field("無音後の余裕 (ms)", tail));
            AddRow(trim, Field("発音後の長さ上限 (ms)", maximum));
            AddRow(trim, Field("フェードイン (ms)", fadeHead)); AddRow(trim, Field("フェードアウト (ms)", fadeTail));
            AddRow(trim, Info("発音後の無音を探し、余韻を残します。次の発音が入る区間は一覧に表示します。", 260));
            AddRow(trim, ActionButton("この設定で再解析", AnalyzeAsync));
            AddTab("切り抜き", trim);
            var placement = Stack();
            AddRow(placement, Field("BPM", tempo)); AddRow(placement, Field("第1拍 (ms)", origin)); AddRow(placement, Field("分割", division));
            AddRow(placement, snap); AddRow(placement, showGrid);
            AddRow(placement, ActionButton("拍グリッドを適用", ApplyGridAsync));
            AddRow(placement, Info("未採用・未編集の判定位置を発音位置から再計算します。切り抜き位置を保持します。", 260));
            AddTab("拍グリッド", placement);
            var edit = Stack();
            AddRow(edit, details);
            AddRow(edit, Field("レーン", editLane)); AddRow(edit, Field("判定 (ms)", editJudge));
            AddRow(edit, Field("切り抜き開始 (ms)", editStart)); AddRow(edit, Field("切り抜き終了 (ms)", editEnd));
            AddRow(edit, Field("フェードイン (ms)", editFadeHead)); AddRow(edit, Field("フェードアウト (ms)", editFadeTail));
            AddRow(edit, ActionButton("候補を更新", EditCandidateAsync));
            AddTab("候補編集", edit);
        }

        private void AddTab(string title, Control contents)
        {
            var page = new TabPage(title);
            page.Controls.Add(ScrollPane(contents));
            tabs.TabPages.Add(page);
        }

        private static Button ActionButton(string title, Func<Task> action)
        {
            var button = ButtonFor(title);
            button.Click += async (_, _) => await action();
            return button;
        }

        private async Task GuardAsync(Func<Task> action, bool cancellable = false)
        {
            if (occupied || editor.busy || source.SelectedItem is null) return;
            Control? editFocus = vertical.Focused ? vertical : rows.ContainsFocus ? rows : null;
            occupied = true;
            editor.busy = true;
            StopTrial();
            editor.StopPlayback();
            actions.Enabled = tabs.Enabled = source.Enabled = filter.Enabled = analyze.Enabled = applyGrid.Enabled = rows.Enabled = false;
            sourceView.Enabled = viewMode.Enabled = false;
            editor.candidateSplit.Panel1.Enabled = false;
            editor.trackPane.Enabled = false;
            cancel.Visible = cancellable;
            editor.SynchronizeButtons();
            editor.UpdateTutorial();
            try
            {
                if (cancellable) processing = new();
                await action();
                editor.SaveTutorialDraft();
            }
            catch (OperationCanceledException) { Report("解析をキャンセルしました。", cancellable); }
            catch (Exception error) { Report(error.Message, cancellable); }
            finally
            {
                processing?.Dispose();
                processing = null;
                cancel.Visible = false;
                actions.Enabled = tabs.Enabled = source.Enabled = filter.Enabled = analyze.Enabled = applyGrid.Enabled = rows.Enabled = true;
                sourceView.Enabled = viewMode.Enabled = true;
                editor.candidateSplit.Panel1.Enabled = true;
                editor.trackPane.Enabled = true;
                editor.busy = occupied = false;
                if (BySource && loadedStems != editor.stems) RefreshProject();
                UpdateAdoption();
                editor.SynchronizeButtons();
                editor.UpdateTutorial();
                if (editFocus is not null && (editor.ContainsFocus || Form.ActiveForm == editor)) editFocus.Focus();
            }
        }

        private Task Call(Action action) => GuardAsync(() => { action(); return Task.CompletedTask; });

        internal void UseWaveRange()
        {
            if (programmaticRange || raw is null || waveform.Selection.Length <= 0) return;
            SetNumber(from, raw.MsFromFrames(waveform.Selection.Start));
            SetNumber(to, raw.MsFromFrames(waveform.Selection.End));
        }

        private void ZoomToRange()
        {
            var range = new FrameRange(Frame(from), Frame(to));
            range.Validate(raw.Frames);
            programmaticRange = true;
            try
            {
            waveform.Fit();
            waveform.Select(range);
            waveform.Zoom(range.Length * 1.16 / raw.Frames);
            }
            finally { programmaticRange = false; }
        }

        private void ReadGrid()
        {
            var grid = editor.assist.Grid;
            tempo.Value = editor.bpm.Value;
            SetNumber(origin, raw.MsFromFrames(grid.Origin));
            division.SelectedIndex = grid.Division == 16 ? 2 : grid.Division == 8 ? 1 : 0;
            snap.Checked = grid.Snap;
            showGrid.Checked = grid.Visible;
        }

        private BeatGrid GridFromFields() => new(Frame(origin), 4 << division.SelectedIndex, snap.Checked, showGrid.Checked, editor.assist.Grid.Meter,
            editor.assist.Grid.OriginConfirmed && Frame(origin) == editor.assist.Grid.Origin && tempo.Value == editor.bpm.Value);

        private void RestoreSourceOptions()
        {
            var data = editor.assist.Runs.LastOrDefault(run => run.SourceId == SelectedSource.Spec.Id)?.Options
                ?? StemWorkflow.Preset(SelectedSource.Spec.Category, waveform.Selection);
            SetNumber(sensitivity, data.Sensitivity); SetNumber(gap, data.MinGapMs); SetNumber(noise, data.NoiseDb);
            SetNumber(pre, data.PreMs); SetNumber(tail, data.TailMs); SetNumber(maximum, data.MaxClipMs);
            SetNumber(fadeHead, data.FadeInMs); SetNumber(fadeTail, data.FadeOutMs);
            policy.SelectedIndex = (int)data.LanePolicy; chosenLane.SelectedIndex = data.Lane;
            cycle.Text = string.Join(",", data.Cycle ?? (editor.tutorial?.Course == 1 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5]));
        }

        private AssistOptions CurrentDetectionOptions()
        {
            var layout = (LanePolicy)policy.SelectedIndex;
            int[]? lanes = layout == LanePolicy.Cycle
                ? cycle.Text.Split(',', StringSplitOptions.TrimEntries).Select(text => int.TryParse(text, out var lane) ? lane : 0).ToArray() : null;
            return new AssistOptions(new(Frame(from), Frame(to)), (int)sensitivity.Value, (double)gap.Value, (double)noise.Value,
                (double)pre.Value, (double)tail.Value, (double)maximum.Value, (double)fadeHead.Value, (double)fadeTail.Value,
                layout, layout == LanePolicy.Manual ? 0 : chosenLane.SelectedIndex, lanes);
        }

        private Task AnalyzeAsync() => GuardAsync(async () =>
        {
            var stem = SelectedSource;
            if (!stem.Spec.Active || !stem.Spec.IncludeInBackground || stem.Aligned is not { } aligned)
                throw new InvalidOperationException("音源設定で採用中かつ背景生成の対象になっている分離WAVを選んでください。");
            if (editor.assist.Runs.Length >= 2000) throw new InvalidOperationException("解析履歴が2,000件に達しました。");
            var options=CurrentDetectionOptions();
            var grid = GridFromFields();
            var bpm = editor.Simple ? editor.bpm.Value : tempo.Value;
            var token = processing!.Token;
            feedback.Text = "分離WAVの立ち上がりを解析しています。";
            if (editor.switchProbe is { } probe) probe.Analysis++;
            var found = await Task.Run(() => ChartAssist.Detect(aligned, stem.Spec.Id, options, grid, bpm, token), token);
            token.ThrowIfCancellationRequested();
            var run = new AnalysisRun(editor.assist.Runs.Length + 1, stem.Spec.Id, aligned.OffsetFrames, options, DateTimeOffset.Now, found.Length, Bpm: bpm, Grid: grid);
            var next = ChartAssist.Merge(editor.assist with { Grid = grid }, run, found, raw.Rate);
            await editor.ApplyAssistAsync(next, bpm);
            suggestions.Clear();
            editor.workflow = editor.workflow.Advance(WorkflowStep.Candidates);
            ZoomToRange();
            Reload();
            if (found.FirstOrDefault() is { } first && (first.Judge < verticalStart || first.Judge >= verticalStart + verticalSpan))
                SetVerticalWindow(first.Judge);
            if (editor.CurrentLesson?.Id == "detect")
            {
                if (found.Length > 0) editor.RecordTutorial("detect");
                else editor.tutorial = editor.tutorial!.Retry("detect");
            }
            Report(found.Length == 0 ? "候補が0件でした。波形で音のある範囲を選び直すか、詳細編集で感度とノイズ下限を調整してください。"
                : $"解析 {found.Length}件。譜面上で使う音を選べます。", found.Length == 0);
        }, true);

        private Task ApplyGridAsync() => GuardAsync(async () =>
        {
            var grid = GridFromFields();
            var bpm = editor.Simple ? editor.bpm.Value : tempo.Value;
            ChartAssist.ValidateGrid(grid, raw.Frames);
            var next = editor.assist.Candidates.Select(item => item.Status == CandidateStatus.Pending && !item.Edited
                ? item with { Judge = grid.Place(item.Onset, raw.Rate, raw.Frames, bpm) } : item).ToArray();
            await editor.ApplyAssistAsync(ChartAssist.Record(editor.assist with { Grid = grid, Candidates = next }, "拍グリッド", []), bpm);
            editor.RecordTutorial("grid");
            editor.workflow = editor.workflow.Advance(WorkflowStep.Grid);
            Reload(Selected?.Id);
            feedback.Text = "拍グリッドを反映しました。";
        });


        private void ShowCandidate()
        {
            var item = Selected is { } current && selection.Contains(current.Id) ? current : null;
            focusedId = item?.Id;
            editingCandidate = item?.Id;
            if (item is not null)
            {
                details.Text = $"候補 #{item.Id} ・元の発音 {Ms(item.Onset)} ms";
                SetNumber(editStart, raw.MsFromFrames(item.Cut.Start)); SetNumber(editEnd, raw.MsFromFrames(item.Cut.End));
                SetNumber(editJudge, raw.MsFromFrames(item.Judge)); SetNumber(editFadeHead, raw.MsFromFrames(item.FadeIn)); SetNumber(editFadeTail, raw.MsFromFrames(item.FadeOut));
                editLane.SelectedIndex = item.Lane;
            }
            else details.Text = "候補を選ぶと編集できます。";
            waveform.ShowAssist(editor.assist.Candidates, editor.assist.Grid, editor.bpm.Value, item?.Id);
            if (item is not null && editor.assistOpen)
            {
                waveform.RevealStem(item.SourceId);
                var view = waveform.View;
                if (item.Onset < view.Start || item.Onset >= view.Start + view.Length)
                    waveform.Pan(item.Onset - view.Length / 2);
            }
        }


        private Task EditCandidateAsync() => GuardAsync(async () =>
        {
            if (Selected is not { Status: not CandidateStatus.Adopted } item || item.Id != editingCandidate || SelectedSource.Aligned is not { } aligned)
                throw new InvalidOperationException("未採用または除外した候補を選んでください。採用済みノートはメイン画面で編集できます。");
            var cut = new FrameRange(Frame(editStart), Frame(editEnd));
            cut.Validate(raw.Frames);
            var judge = Frame(editJudge);
            var head = Frame(editFadeHead);
            var tail = Frame(editFadeTail);
            if (item.SourceOffset != aligned.OffsetFrames || cut.Intersect(aligned.Coverage) != cut || judge >= raw.Frames
                || Math.Abs(cut.Start - judge) > raw.Rate || head + tail > cut.Length || editLane.SelectedIndex < 0)
                throw new InvalidOperationException("音源範囲、フェードの合計、判定と切り抜きの差（±1秒）を確認してください。");
            var nextOnset = SelectedSourceCandidates().Where(candidate => candidate.Onset > item.Onset).Select(candidate => candidate.Onset).DefaultIfEmpty(int.MaxValue).Min();
            var edited = item with { Lane = editLane.SelectedIndex, Judge = judge, Cut = cut, FadeIn = head, FadeOut = tail,
                Edited = true, Overlap = nextOnset < cut.End, QuietTail = item.QuietTail && item.Cut == cut };
            var state = editor.assist with { Candidates = editor.assist.Candidates.Select(candidate => candidate.Id == item.Id ? edited : candidate).ToArray() };
            await editor.ApplyAssistAsync(ChartAssist.Record(state, "候補編集", [item.Id]));
            Reload(item.Id);
            feedback.Text = $"候補 #{item.Id} を更新しました。";
        });

        private Task SetStateAsync(CandidateStatus status) => GuardAsync(async () =>
        {
            var ids = Selection();
            var changes = visibleCandidates.Values.Where(item => ids.Contains(item.Id) && item.Status != status).ToArray();
            var changed = changes.Select(item => item.Id).ToHashSet();
            if (changed.Count == 0) return;
            var linked = changes.Where(item => item.Status == CandidateStatus.Adopted && item.ChartNoteId.HasValue)
                .Select(item => item.ChartNoteId!.Value).ToHashSet();
            var remaining = linked.Count == 0 ? null : editor.notes.Where(note => !linked.Contains(note.Id)).ToArray();
            var state = editor.assist with { Candidates = editor.assist.Candidates.Select(item => changed.Contains(item.Id)
                ? item with { Status = status, ChartNoteId = null } : item).ToArray() };
            await editor.ApplyAssistAsync(ChartAssist.Record(state, status == CandidateStatus.Excluded ? "除外" : "未採用へ戻す", changed),
                chart: remaining);
            Reload(Selected?.Id);
            var sources = changes.Select(item => item.SourceId).Distinct().ToArray();
            var name = sources.Length == 1
                ? editor.stems.FirstOrDefault(s => s.Spec.Id == sources[0])?.Spec.Name ?? "統合譜面"
                : $"{sources.Length}音源";
            var verb = status == CandidateStatus.Excluded ? "除外" : "保留に";
            var message = $"{name}：選択した{changed.Count}件を{verb}しました。Ctrl＋Zで戻せます。";
            Report(message);
            editor.SetStatus(message);
        });

        private Task AdoptAsync() => AdoptAsync(Selection());

        private Task AdoptAsync(IReadOnlySet<int> selectedIds) => GuardAsync(async () =>
        {
            var pending = selectedIds.Where(id => visibleCandidates.GetValueOrDefault(id) is { Status: not CandidateStatus.Adopted }).ToHashSet();
            if (pending.Count == 0) return;
            Report($"{pending.Count}件を採用しています。");
            var previous=editor.assist;
            try
            {
                var next = editor.PrepareAdoption(pending);
                await editor.ApplyAssistAsync(next.State, chart: next.Notes, newId: next.NextId);
            }
            catch(Exception e) when (editor.assist==previous)
            {
                var reason=$"採用失敗・未採用 {pending.Count}件　{e.Message}";
                Report(reason);
                editor.SetStatus(reason,true);
                return;
            }
            editor.workflow = editor.workflow.Advance(WorkflowStep.Adopted);
            Reload(Selected?.Id);
            var result=$"{pending.Count}件を採用しました。譜面全体 {editor.notes.Length}ノート ／ 保留 {editor.assist.Candidates.Count(n=>n.Status==CandidateStatus.Pending)}件";
            Report(result);
            editor.SetStatus(result);
        });

        internal AssistEdit Snapshot() => new(editor.assist,editor.notes,editor.bpm.Value,selection.ToArray(),focusedId,standaloneNote);
        internal void RestoreSelection(AssistEdit target)
        {
            selection.Clear();
            selection.UnionWith(target.Selected ?? []);
            anchor=focusedId=target.Focus;
            standaloneNote=target.Standalone;
            if (!occupied && editor.assistOpen) { ReadGrid(); Reload(focusedId); }
        }
        internal Task TravelShortcutAsync(bool backwards) => TravelAsync(backwards);
        private Task TravelAsync(bool backwards)
        {
            var stack=backwards?editor.assistUndo:editor.assistRedo;
            // Source changes must rebuild the picker even when the last column disappears.
            if(stack.LastOrDefault()?.Library!=null)
                return editor.WorkAsync("音源と譜面を復元しています。",()=>editor.TravelAssistAsync(backwards),saveDraft:false);
            return GuardAsync(async () =>
            {
                await editor.TravelAssistAsync(backwards);
                ReadGrid();
                Reload(focusedId);
            });
        }

        private Task CompareDraftAsync() => GuardAsync(async () =>
        {
            var pending = Selection().Where(id => visibleCandidates[id].Status == CandidateStatus.Pending).ToHashSet();
            if (pending.Count == 0) pending = visibleCandidates.Values.Where(item => item.Status == CandidateStatus.Pending).Select(item => item.Id).ToHashSet();
            var proposed = editor.PrepareAdoption(pending);
            var range = new FrameRange(Frame(from), Frame(to));
            range.Validate(raw.Frames);
            var key = System.Text.Json.JsonSerializer.Serialize(proposed.Notes);
            if (draft is not { } saved || saved.Key != key)
            {
                var currentStems = editor.stems;
                var settings = editor.applied;
                feedback.Text = "配置案を再構成しています。";
                var mix = await Task.Run(() => Reconstructor.BuildStems(raw, currentStems, false, proposed.Notes, settings.Levels));
                draft = (key, mix);
            }
            var preview = draft!.Value.Mix;
            var comparison = await Task.Run(() => preview.Compare(range));
            var project = editor.CaptureProject(false) with { Notes = proposed.Notes, Range = range };
            Audition[] sounds = [new("A 原曲", preview.Original), new("B 背景のみ", preview.Background), new("C オート", preview.Auto)];
            using var viewer = new CompareDialog(sounds, project, comparison, null, null, [], default, SelectedSource.Spec.Name, raw.Name,
                variantCaption: "採用前の配置案。同じ区間の背景とオートを試聴できます。Dの手動再演奏は採用後にメイン画面で行います。");
            editor.RememberWindow(viewer);
            viewer.ShowDialog(editor);
        });

        internal async Task ExerciseAsync(string directory)
        {
            snap.Checked = true;
            division.SelectedIndex = 2;
            cycle.Text = "1,2,3,4,5,6";
            noise.Value = -44;
            await AnalyzeAsync();
            if (visibleCandidates.Count < 10) throw new InvalidOperationException(feedback.Text);
            var initial = editor.notes.Length;
            var ids = visibleCandidates.Keys.ToArray();
            var laneChange = editor.assist.Candidates.Single(item => item.Id == ids[1]);
            SelectCandidate(ids[0]);
            await PlaySelectionAsync();
            if (!feedback.Text.Contains("試聴が完了")) throw new InvalidOperationException("候補を試聴できませんでした。");
            await SetStateAsync(CandidateStatus.Excluded);
            SelectCandidate(ids[1]);
            tabs.SelectedIndex = 3;
            editLane.SelectedIndex = 3;
            await EditCandidateAsync();
            await AnalyzeAsync();
            var revised = editor.assist.Candidates.Single(item => item.Id == ids[1]);
            if (editor.assist.Candidates.Single(item => item.Id == ids[0]).Status != CandidateStatus.Excluded
                || revised.Lane != 3 || revised.Cut != laneChange.Cut || revised.Judge != laneChange.Judge)
                throw new InvalidOperationException("再解析で候補の修正が消えました。");
            tabs.SelectedIndex = 0;
            CaptureControl(editor, Path.Combine(directory, "chart-candidates.png"));
            SelectVisible();
            await AdoptAsync();
            var adopted = editor.notes.Length - initial;
            if (adopted < 9) throw new InvalidOperationException(feedback.Text);
            await TravelAsync(true);
            if (editor.notes.Length != initial || editor.assist.Candidates.Any(item => item.Status == CandidateStatus.Adopted))
                throw new InvalidOperationException("採用を取り消せませんでした。");
            await TravelAsync(false);
            if (editor.notes.Length != initial + adopted || editor.assist.Candidates.Count(item => item.Status == CandidateStatus.Adopted) != adopted)
                throw new InvalidOperationException("採用をやり直せませんでした。");
        }
    }

    internal async Task RunAssistSmokeAsync(string directory)
    {
        await LoadWavAsync(Path.Combine(directory, "fixture-original.wav"), false);
        await RegisterWavsAsync([Path.Combine(directory, "fixture-stem.wav")]);
        var raw = original!;
        editMode.SelectedIndex = 1;
        song.Text = "CHART ASSIST デモ";
        wave.Select(raw.Extent);
        ShowAssistPanel();
        await assistPanel!.ExerciseAsync(directory);
        var result = mix!.Compare(raw.Extent);
        SelectList(notes[0].Id);
        ShowComparison(result);
        wave.Fit();
        CaptureControl(this, Path.Combine(directory, "wave-editor.png"));
        var project = Path.Combine(directory, "assist-project.json");
        StudyJson.Save(project, StudyJson.RelativePaths(project, CaptureProject()));
        var expected = notes;
        var candidates = assist.Candidates;
        await RestoreProjectAsync(project);
        if (!notes.SequenceEqual(expected) || !assist.Candidates.SequenceEqual(candidates))
            throw new InvalidOperationException("候補とノートを復元できませんでした。");
        var export = await ExportAsync(directory, true);
        StudyJson.Save(Path.Combine(directory, "assist-result.json"), new { candidates = candidates.Length, adopted = expected.Length, result, export });
    }

    private static void CaptureControl(Form form, string path)
    {
        using var capture = new Bitmap(form.Width, form.Height);
        form.DrawToBitmap(capture, new Rectangle(Point.Empty, capture.Size));
        capture.Save(path, System.Drawing.Imaging.ImageFormat.Png);
    }
}
