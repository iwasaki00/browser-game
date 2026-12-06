namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button openAssist = ButtonFor("ノート候補生成");
    private readonly Button undoAssist = ButtonFor("元に戻す");
    private readonly Button redoAssist = ButtonFor("やり直す");
    private AssistState assist = AssistState.Empty;
    private readonly List<AssistEdit> assistUndo = [], assistRedo = [];
    private decimal observedBpm = 120;
    private bool settingAssistTempo;
    private sealed record AssistEdit(AssistState State, ChartNote[] Notes, decimal Bpm);

    private void BindAssistActions()
    {
        openAssist.Click += (_, _) => ShowAssistDialog(showGrid: CurrentLesson?.Id == "grid");
        undoAssist.Click += async (_, _) => await WorkAsync("譜面編集を元に戻しています。", () => TravelAssistAsync(true));
        redoAssist.Click += async (_, _) => await WorkAsync("譜面編集をやり直しています。", () => TravelAssistAsync(false));
        bpm.ValueChanged += (_, _) =>
        {
            if (!busy && !settingAssistTempo && original is not null) RememberAssist(new(assist, notes, observedBpm));
            observedBpm = bpm.Value;
            RefreshAssist();
        };
        wave.CandidatePicked += id => ShowAssistDialog(id);
    }

    private void ShowAssistDialog(int? candidateId = null, string? stemId = null, bool showGrid = false)
    {
        if (!openAssist.Enabled || original is null) return;
        StopPlayback();
        using var dialog = new ChartAssistDialog(this, candidateId, stemId, showGrid);
        dialog.ShowDialog(this);
        RefreshAssist();
    }

    private void RefreshAssist()
    {
        wave.ShowAssist(assist.Candidates, assist == AssistState.Empty ? null : assist.Grid, bpm.Value);
        UpdateAssistButtons();
    }

    private void UpdateAssistButtons()
    {
        openAssist.Enabled = !busy && original is not null && stems.Any(stem => stem.Aligned is not null);
        undoAssist.Enabled = !busy && assistUndo.Count > 0;
        redoAssist.Enabled = !busy && assistRedo.Count > 0;
    }

    private AssistEdit AssistSnapshot() => new(assist, notes, bpm.Value);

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
        if (!notes.SequenceEqual(target.Notes))
            await InstallProjectAsync(original!, stems, target.Notes, applied, false, recordAssistUndo: false);
        from.RemoveAt(from.Count - 1);
        PushEdit(backwards ? assistRedo : assistUndo, previous);
        assist = ChartAssist.Record(target.State with { History = previous.State.History }, backwards ? "元に戻す" : "やり直す", []);
        SetAssistTempo(target.Bpm);
        RefreshAssist();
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

    private sealed class ChartAssistDialog : Form
    {
        private readonly EditorForm editor;
        private readonly AudioTrack raw;
        private readonly AudioOutput trial = new();
        private readonly WaveTimeline waveform = new() { Dock = DockStyle.Fill };
        private readonly ComboBox source = Choice(), division = Choice(), policy = Choice(), chosenLane = Choice(), editLane = Choice();
        private readonly NumericUpDown from = Number(0, 180000, 0, 2), to = Number(0, 180000, 0, 2), sensitivity = Number(0, 100, 64),
            gap = Number(10, 2000, 85), noise = Number(-90, -3, -45), pre = Number(0, 120, 8), tail = Number(0, 250, 22),
            maximum = Number(20, 2000, 340), fadeHead = Number(0, 100, 2), fadeTail = Number(0, 250, 14), tempo = Number(1, 999, 120, 2),
            origin = Number(-180000, 180000, 0, 2), editStart = Number(0, 180000, 0, 3), editEnd = Number(0, 180000, 0, 3),
            editJudge = Number(0, 180000, 0, 3), editFadeHead = Number(0, 100, 2, 3), editFadeTail = Number(0, 250, 14, 3);
        private readonly TextBox cycle = new() { Text = "1,2,3,4,5", Dock = DockStyle.Fill };
        private readonly CheckBox snap = new() { Text = "判定位置を吸着", AutoSize = true }, showGrid = new() { Text = "拍グリッド表示", AutoSize = true, Checked = true };
        private readonly Label feedback = Info("", 1080), counts = Info("", 1080), details = Info("候補を選ぶと編集できます。", 270);
        private readonly Button cancel = ButtonFor("解析をキャンセル");
        private readonly TabControl tabs = new() { Dock = DockStyle.Fill };
        private readonly FlowLayoutPanel actions;
        private readonly DataGridView rows = new()
        {
            Dock = DockStyle.Fill, ReadOnly = true, MultiSelect = true, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
            AllowUserToAddRows = false, AllowUserToDeleteRows = false, RowHeadersVisible = false, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
            BackgroundColor = SystemColors.Window, AccessibleName = "発音の候補一覧",
        };
        private readonly Dictionary<int, int> candidateRows = [];
        private readonly Dictionary<int, NoteCandidate> visibleCandidates = [];
        private CancellationTokenSource? processing;
        private bool occupied, filling;
        private int? editingCandidate;
        private (string Key, Reconstruction Mix)? draft;

        public ChartAssistDialog(EditorForm editor, int? focus = null, string? sourceId = null, bool gridTab = false)
        {
            this.editor = editor;
            raw = editor.original!;
            Text = "CHART ASSIST LAB | ノート候補生成";
            ClientSize = new(1210, 745);
            MinimumSize = new(980, 615);
            StartPosition = FormStartPosition.CenterParent;
            AutoScaleMode = AutoScaleMode.Dpi;
            foreach (var header in new[] { "ID", "発音 (ms)", "判定 (ms)", "切り抜き (ms)", "強度", "レーン", "状態", "余韻・重なり" })
                rows.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = header, SortMode = DataGridViewColumnSortMode.NotSortable });
            var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 5, Padding = new(10) };
            layout.ColumnStyles.Add(new(SizeType.Absolute, 308));
            layout.ColumnStyles.Add(new(SizeType.Percent, 100));
            layout.RowStyles.Add(new(SizeType.Percent, 54));
            layout.RowStyles.Add(new(SizeType.Percent, 46));
            for (var i = 0; i < 3; i++) layout.RowStyles.Add(new(SizeType.AutoSize));
            layout.Controls.Add(tabs, 0, 0);
            layout.SetRowSpan(tabs, 2);
            layout.Controls.Add(waveform, 1, 0);
            layout.Controls.Add(rows, 1, 1);
            actions = Buttons(ActionButton("候補だけ試聴", () => GuardAsync(PlayCandidateAsync)), ActionButton("試聴停止", () => Call(() => trial.Stop())),
                ActionButton("選択を採用", () => AdoptAsync(false)), ActionButton("表示した候補を一括採用", () => AdoptAsync(true)),
                ActionButton("除外", () => SetStateAsync(CandidateStatus.Excluded)), ActionButton("除外を解除", () => SetStateAsync(CandidateStatus.Pending)),
                ActionButton("配置案 A/B/C 比較", CompareDraftAsync), ActionButton("元に戻す", () => TravelAsync(true)),
                ActionButton("やり直す", () => TravelAsync(false)));
            layout.Controls.Add(actions, 0, 2);
            layout.SetColumnSpan(actions, 2);
            layout.Controls.Add(counts, 0, 3);
            layout.SetColumnSpan(counts, 2);
            layout.Controls.Add(Buttons(cancel, feedback), 0, 4);
            layout.SetColumnSpan(layout.GetControlFromPosition(0, 4)!, 2);
            if (editor.CurrentLesson is { } lesson)
            {
                layout.RowCount++;
                layout.RowStyles.Add(new(SizeType.AutoSize));
                var learning = Info($"練習中　{lesson.Title}　{lesson.Hint}", 1030);
                learning.BackColor = Color.LightSkyBlue;
                layout.Controls.Add(learning, 0, 5);
                layout.SetColumnSpan(learning, 2);
                var label = lesson.Id switch { "audition" => "候補だけ試聴", "exclude" => "除外", "adopt" => "表示した候補を一括採用", _ => null };
                if (label is not null && actions.Controls.OfType<Button>().FirstOrDefault(button => button.Text == label) is { } action)
                    action.BackColor = Color.LightSkyBlue;
            }
            Controls.Add(layout);
            cancel.Visible = false;
            cancel.Click += (_, _) => processing?.Cancel();
            FormClosing += (_, args) => { if (occupied) { processing?.Cancel(); args.Cancel = true; } };
            FormClosed += (_, _) => trial.Dispose();

            division.Items.AddRange(new object[] { "1/4", "1/8", "1/16" });
            policy.Items.AddRange(new object[] { "A 指定レーン", "B 順番に振り分け", "C 音源別に指定", "D 手動配置" });
            foreach (var list in new[] { chosenLane, editLane }) list.Items.AddRange(Enumerable.Range(0, 7).Select(lane => (object)LaneLabel(lane)).ToArray());
            policy.SelectedIndex = (int)LanePolicy.Cycle;
            chosenLane.SelectedIndex = 1;
            source.Items.AddRange(editor.stems);
            var id = sourceId ?? editor.assist.Candidates.FirstOrDefault(candidate => candidate.Id == focus)?.SourceId ?? editor.FocusedStem?.Spec.Id;
            source.SelectedIndex = Math.Max(0, Array.FindIndex(editor.stems, item => item.Spec.Id == id));
            waveform.SetAudio(raw, WaveTimeline.BuildBands(raw, editor.stems), editor.notes, true);
            waveform.Select(editor.wave.Selection);
            CopyRangeFromWave();
            ReadGrid();
            AddTabs();
            if (gridTab) tabs.SelectedIndex = editor.Simple ? 1 : 2;
            source.SelectedIndexChanged += (_, _) => { trial.Stop(); RestoreSourceOptions(); Reload(); };
            waveform.RangeChanged += CopyRangeFromWave;
            waveform.CandidatePicked += id => { SelectCandidate(id); _ = GuardAsync(PlayCandidateAsync); };
            rows.CurrentCellChanged += (_, _) => { if (!filling) ShowCandidate(); };
            rows.SelectionChanged += (_, _) => { if (!filling) UpdateAdoption(); };
            rows.CellClick += (_, args) =>
            {
                if (args.RowIndex >= 0 && !occupied && rows.SelectedRows.Count == 1) _ = GuardAsync(PlayCandidateAsync);
            };
            trial.Ended += (error, _) => { if (error is not null) feedback.Text = error.Message; };
            RestoreSourceOptions();
            Reload(focus);
        }

        private static ComboBox Choice() => new() { DropDownStyle = ComboBoxStyle.DropDownList };
        private static string LaneLabel(int lane) => lane == 0 ? "未配置" : lane == 6 ? "SCRATCH" : $"KEY{lane}";
        private LoadedStem SelectedSource => (LoadedStem)source.SelectedItem!;
        private int Frame(NumericUpDown field) => raw.FramesFromMs((double)field.Value);
        private string Ms(int frames) => raw.MsFromFrames(frames).ToString("F2");
        private NoteCandidate? Selected => rows.CurrentRow?.Tag is int id ? visibleCandidates.GetValueOrDefault(id) : null;

        private void AddTabs()
        {
            if (editor.Simple)
            {
                var guide = Stack();
                AddRow(guide, Field("対象音源", source));
                AddRow(guide, Info("波形で範囲を選び、「発音を解析」を押します。候補を選ぶと試聴できます。詳細な検出条件・切り抜き・フェードは詳細編集で変更できます。", 260));
                AddRow(guide, ActionButton("発音を解析", AnalyzeAsync));
                AddTab("候補を作る", guide);
                var beat = Stack();
                AddRow(beat, Field("BPM", tempo));
                AddRow(beat, showGrid);
                AddRow(beat, ActionButton("拍グリッドを適用", ApplyGridAsync));
                AddTab("拍を確認", beat);
                foreach (var button in actions.Controls.OfType<Button>())
                    if (button.Text == "配置案 A/B/C 比較") button.Visible = false;
                return;
            }
            var scan = Stack();
            AddRow(scan, Field("対象音源", source));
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
            AddRow(scan, Buttons(ActionButton("発音を解析", AnalyzeAsync), ActionButton("範囲を拡大", () => Call(ZoomToRange)),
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
            if (occupied) return;
            occupied = true;
            trial.Stop();
            actions.Enabled = tabs.Enabled = waveform.Enabled = rows.Enabled = false;
            cancel.Visible = cancellable;
            try
            {
                if (cancellable) processing = new();
                await action();
                editor.SaveTutorialDraft();
            }
            catch (OperationCanceledException) { feedback.Text = "解析をキャンセルしました。"; }
            catch (Exception error) { feedback.Text = error.Message; }
            finally
            {
                processing?.Dispose();
                processing = null;
                cancel.Visible = false;
                actions.Enabled = tabs.Enabled = waveform.Enabled = rows.Enabled = true;
                occupied = false;
            }
        }

        private Task Call(Action action) => GuardAsync(() => { action(); return Task.CompletedTask; });

        private void CopyRangeFromWave()
        {
            SetNumber(from, raw.MsFromFrames(waveform.Selection.Start));
            SetNumber(to, raw.MsFromFrames(waveform.Selection.End));
        }

        private void ZoomToRange()
        {
            var range = new FrameRange(Frame(from), Frame(to));
            range.Validate(raw.Frames);
            waveform.Fit();
            waveform.Select(range);
            waveform.Zoom(range.Length * 1.16 / raw.Frames);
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

        private BeatGrid GridFromFields() => new(Frame(origin), 4 << division.SelectedIndex, snap.Checked, showGrid.Checked);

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

        private Task AnalyzeAsync() => GuardAsync(async () =>
        {
            var stem = SelectedSource;
            if (!stem.Spec.Active || !stem.Spec.IncludeInBackground || stem.Aligned is not { } aligned)
                throw new InvalidOperationException("音源設定で採用中かつ背景生成の対象になっている分離WAVを選んでください。");
            if (editor.assist.Runs.Length >= 2000) throw new InvalidOperationException("解析履歴が2,000件に達しました。");
            var layout = editor.Simple ? LanePolicy.Cycle : (LanePolicy)policy.SelectedIndex;
            int[]? lanes = editor.Simple ? [1, 2, 3, 4, 5, 6] : layout == LanePolicy.Cycle
                ? cycle.Text.Split(',', StringSplitOptions.TrimEntries).Select(text => int.TryParse(text, out var lane) ? lane : 0).ToArray() : null;
            var options = new AssistOptions(new(Frame(from), Frame(to)), (int)sensitivity.Value, (double)gap.Value, (double)noise.Value,
                (double)pre.Value, (double)tail.Value, (double)maximum.Value, (double)fadeHead.Value, (double)fadeTail.Value,
                layout, layout == LanePolicy.Manual ? 0 : chosenLane.SelectedIndex, lanes);
            var grid = GridFromFields();
            var bpm = tempo.Value;
            var token = processing!.Token;
            feedback.Text = "分離WAVの立ち上がりを解析しています。";
            var found = await Task.Run(() => ChartAssist.Detect(aligned, stem.Spec.Id, options, grid, bpm, token), token);
            token.ThrowIfCancellationRequested();
            var run = new AnalysisRun(editor.assist.Runs.Length + 1, stem.Spec.Id, aligned.OffsetFrames, options, DateTimeOffset.Now, found.Length, Bpm: bpm, Grid: grid);
            var next = ChartAssist.Merge(editor.assist with { Grid = grid }, run, found, raw.Rate);
            await editor.ApplyAssistAsync(next, bpm);
            editor.workflow = editor.workflow.Advance(WorkflowStep.Candidates);
            ZoomToRange();
            Reload();
            feedback.Text = $"解析 {found.Length}件。金色は未採用、緑は採用済みです。";
        }, true);

        private Task ApplyGridAsync() => GuardAsync(async () =>
        {
            var grid = GridFromFields();
            var bpm = tempo.Value;
            ChartAssist.ValidateGrid(grid, raw.Frames);
            var next = editor.assist.Candidates.Select(item => item.Status == CandidateStatus.Pending && !item.Edited
                ? item with { Judge = grid.Place(item.Onset, raw.Rate, raw.Frames, bpm) } : item).ToArray();
            await editor.ApplyAssistAsync(ChartAssist.Record(editor.assist with { Grid = grid, Candidates = next }, "拍グリッド", []), bpm);
            editor.RecordTutorial("grid");
            editor.workflow = editor.workflow.Advance(WorkflowStep.Grid);
            Reload(Selected?.Id);
            feedback.Text = "拍グリッドを反映しました。";
        });

        private void Reload(int? keep = null)
        {
            filling = true;
            rows.SuspendLayout();
            rows.Rows.Clear();
            candidateRows.Clear();
            visibleCandidates.Clear();
            var id = SelectedSource.Spec.Id;
            var items = editor.assist.Candidates.Where(item => item.SourceId == id).ToArray();
            foreach (var item in items)
            {
                var state = item.Status switch { CandidateStatus.Adopted => $"採用 #{item.ChartNoteId}", CandidateStatus.Excluded => "除外", _ => item.Edited ? "未採用・編集済" : "未採用" };
                var flag = item.Overlap ? "次の発音と重複" : item.QuietTail ? "無音を検出" : "長さ上限";
                if (item.SourceOffset != SelectedSource.Aligned?.OffsetFrames) flag = "位置補正が変更済み";
                var index = rows.Rows.Add(item.Id, Ms(item.Onset), Ms(item.Judge), $"{Ms(item.Cut.Start)}〜{Ms(item.Cut.End)}",
                    item.Strength.ToString("F4"), LaneLabel(item.Lane), state, flag);
                rows.Rows[index].Tag = item.Id;
                rows.Rows[index].DefaultCellStyle.BackColor = item.Status switch
                {
                    CandidateStatus.Adopted => Color.Honeydew, CandidateStatus.Excluded => Color.Gainsboro, _ => Color.LightGoldenrodYellow,
                };
                candidateRows[item.Id] = index;
                visibleCandidates[item.Id] = item;
            }
            rows.ResumeLayout();
            filling = false;
            if (keep is int wanted) SelectCandidate(wanted);
            waveform.RevealStem(id);
            waveform.SetAudio(raw, WaveTimeline.BuildBands(raw, editor.stems), editor.notes, false);
            UpdateDensity();
            ShowCandidate();
            UpdateAdoption();
        }

        private void UpdateAdoption()
        {
            foreach (var button in actions.Controls.OfType<Button>())
            {
                if (button.Text == "選択を採用") button.Enabled = rows.SelectedRows.Cast<DataGridViewRow>().Any(row =>
                    row.Tag is int id && visibleCandidates.TryGetValue(id, out var candidate) && candidate.Status == CandidateStatus.Pending);
                if (button.Text == "表示した候補を一括採用") button.Enabled = visibleCandidates.Values.Any(row => row.Status == CandidateStatus.Pending);
            }
        }

        private void UpdateDensity()
        {
            var pending = editor.assist.Candidates.Where(item => item.Status == CandidateStatus.Pending).ToArray();
            counts.Text = $"表示 {candidateRows.Count}件 ／ 全音源の未採用 {pending.Length}件 ／ "
                + ChartAssist.Density(editor.notes.Select(note => (note.Start, note.Lane)).Concat(pending.Select(item => (item.Judge, item.Lane))), raw.Rate);
        }

        private void SelectCandidate(int id)
        {
            if (candidateRows.TryGetValue(id, out var row))
            {
                rows.ClearSelection();
                rows.CurrentCell = rows.Rows[row].Cells[0];
                rows.Rows[row].Selected = true;
                ShowCandidate();
            }
        }

        private void ShowCandidate()
        {
            var item = Selected;
            editingCandidate = item?.Id;
            if (item is not null)
            {
                details.Text = $"候補 #{item.Id} ・元の発音 {Ms(item.Onset)} ms";
                SetNumber(editStart, raw.MsFromFrames(item.Cut.Start)); SetNumber(editEnd, raw.MsFromFrames(item.Cut.End));
                SetNumber(editJudge, raw.MsFromFrames(item.Judge)); SetNumber(editFadeHead, raw.MsFromFrames(item.FadeIn)); SetNumber(editFadeTail, raw.MsFromFrames(item.FadeOut));
                editLane.SelectedIndex = item.Lane;
            }
            else details.Text = "候補を選ぶと編集できます。";
            waveform.ShowAssist(visibleCandidates.Values.ToArray(), editor.assist.Grid, editor.bpm.Value, item?.Id);
        }

        private async Task PlayCandidateAsync()
        {
            if (Selected is not { } item || SelectedSource.Aligned is not { } aligned) return;
            if (item.SourceOffset != aligned.OffsetFrames || item.Cut.Intersect(aligned.Coverage) != item.Cut)
                throw new InvalidOperationException("現在の音源設定に合わせて再解析してください。");
            var spec = SelectedSource.Spec;
            var clip = ChartAssist.Preview(aligned.Track, item, spec.Gain * (spec.Invert ? -1 : 1));
            feedback.Text = "候補の音声出力を準備しています。";
            if (!await trial.StartAsync(PreviewMode.Monitor, clip, clip.Extent, 0.75f)) return;
            editor.RecordTutorial("audition");
            feedback.Text = $"候補 #{item.Id} を試聴  ·  {Ms(item.Cut.Length)} ms";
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
            var nextOnset = visibleCandidates.Values.Where(candidate => candidate.Onset > item.Onset).Select(candidate => candidate.Onset).DefaultIfEmpty(int.MaxValue).Min();
            var edited = item with { Lane = editLane.SelectedIndex, Judge = judge, Cut = cut, FadeIn = head, FadeOut = tail,
                Edited = true, Overlap = nextOnset < cut.End, QuietTail = item.QuietTail && item.Cut == cut };
            var state = editor.assist with { Candidates = editor.assist.Candidates.Select(candidate => candidate.Id == item.Id ? edited : candidate).ToArray() };
            await editor.ApplyAssistAsync(ChartAssist.Record(state, "候補編集", [item.Id]));
            Reload(item.Id);
            feedback.Text = $"候補 #{item.Id} を更新しました。";
        });

        private HashSet<int> Selection(bool all = false) => all ? visibleCandidates.Keys.ToHashSet()
            : rows.SelectedRows.Cast<DataGridViewRow>().Select(row => (int)row.Tag!).ToHashSet();

        private Task SetStateAsync(CandidateStatus status) => GuardAsync(async () =>
        {
            var ids = Selection();
            var changed = editor.assist.Candidates.Where(item => ids.Contains(item.Id) && item.Status != status && item.Status != CandidateStatus.Adopted)
                .Select(item => item.Id).ToHashSet();
            if (changed.Count == 0) return;
            var state = editor.assist with { Candidates = editor.assist.Candidates.Select(item => changed.Contains(item.Id) ? item with { Status = status } : item).ToArray() };
            await editor.ApplyAssistAsync(ChartAssist.Record(state, status == CandidateStatus.Excluded ? "除外" : "除外解除", changed));
            Reload(Selected?.Id);
        });

        private Task AdoptAsync(bool all) => GuardAsync(async () =>
        {
            var selection = Selection(all);
            var next = editor.PrepareAdoption(selection);
            var count = next.Notes.Length - editor.notes.Length;
            await editor.ApplyAssistAsync(next.State, chart: next.Notes, newId: next.NextId);
            editor.workflow = editor.workflow.Advance(WorkflowStep.Adopted);
            Reload(Selected?.Id);
            feedback.Text = $"{count}件を採用しました。メイン画面のA/B/C/D比較で試聴できます。";
        });

        private Task TravelAsync(bool backwards) => GuardAsync(async () =>
        {
            await editor.TravelAssistAsync(backwards);
            ReadGrid();
            Reload(Selected?.Id);
        });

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
            viewer.ShowDialog(this);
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
            await PlayCandidateAsync();
            if (!trial.Active) throw new InvalidOperationException("候補を試聴できませんでした。");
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
            CaptureControl(this, Path.Combine(directory, "chart-candidates.png"));
            await AdoptAsync(true);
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
        song.Text = "CHART ASSIST デモ";
        wave.Select(raw.Extent);
        using (var dialog = new ChartAssistDialog(this))
        {
            Exception? failure = null;
            dialog.Shown += async (_, _) =>
            {
                try { await dialog.ExerciseAsync(directory); }
                catch (Exception error) { failure = error; }
                finally { dialog.Close(); }
            };
            dialog.ShowDialog(this);
            if (failure is not null) throw new InvalidOperationException("候補画面のスモークテストに失敗しました。", failure);
        }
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
