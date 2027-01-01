using System.ComponentModel;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed class CandidateGrid : DataGridView
    {
        internal event Action<int, bool, Keys>? RowPressed;

        protected override void OnMouseDown(MouseEventArgs e)
        {
            var target = HitTest(e.X, e.Y);
            if (e.Button == MouseButtons.Left && target.Type == DataGridViewHitTestType.Cell)
            {
                RowPressed?.Invoke(target.RowIndex, target.ColumnIndex == 0, ModifierKeys);
                return;
            }
            base.OnMouseDown(e);
        }

        protected override bool ProcessDialogKey(Keys keyData)
        {
            if (keyData == Keys.Space && CurrentCell is { ColumnIndex: 0 } cell)
            {
                RowPressed?.Invoke(cell.RowIndex, true, Keys.None);
                return true;
            }
            return base.ProcessDialogKey(keyData);
        }
    }

    private sealed partial class ChartAssistPanel
    {
        private LoadedStem[] loadedStems = [];
        private DataGridViewColumn? sortColumn;
        private ListSortDirection sortDirection;

        internal async Task ExerciseTutorialAsync(string directory)
        {
            var guide = editor.tutorialGuide!;
            var forms = Application.OpenForms.Count;
            if (guide.Next.Enabled || !analyze.Visible) throw new InvalidOperationException("解析前から「次へ」が有効です。");
            editor.wave.Select(new(0, raw.FramesFromMs(100)));
            analyze.PerformClick();
            await editor.WaitForWorkAsync();
            if (rows.RowCount != 0 || guide.Next.Enabled || !feedback.Text.Contains("候補が0件"))
                throw new InvalidOperationException("候補が0件のときに理由が表示されません。");
            to.Value = from.Value;
            analyze.PerformClick();
            await editor.WaitForWorkAsync();
            if (guide.Next.Enabled || string.IsNullOrWhiteSpace(feedback.Text) || feedback.Text.Contains("候補が0件"))
                throw new InvalidOperationException("解析エラーをガイドへ伝えられません。");
            editor.wave.Select(raw.Extent);
            analyze.PerformClick();
            await editor.WaitForWorkAsync();
            if (forms != Application.OpenForms.Count || rows.RowCount != 48 || !guide.Next.Enabled)
                throw new InvalidOperationException($"48件表示と非モーダルの進行を確認できません。{counts.Text} {feedback.Text}");
            var priorSize = editor.Size;
            try
            {
                foreach (var size in new[] { new Size(1920, 1080), new Size(1366, 768), editor.MinimumSize })
                {
                    editor.Size = size;
                    editor.PerformLayout();
                    PerformLayout();
                    if (!VerticalMode || vertical.Height < editor.ClientSize.Height / 2 || waveform.Visible || !adopt.Visible || !analyze.Visible
                        || !ClientRectangle.Contains(PointToClient(adopt.PointToScreen(new Point(1, 1)))))
                        throw new InvalidOperationException($"画面サイズ {size.Width}×{size.Height} で候補操作が隠れます。縦型 {vertical.Height}, 波形 {waveform.Height}, 候補パネル {Height}, 採用ボタン {adopt.Visible}, 解析 {analyze.Visible}。");
                }
            }
            finally { editor.Size = priorSize; }
            editor.CaptureEditorAndGuide(Path.Combine(directory, "guide-and-candidates.png"));
            guide.Next.PerformClick();
            if (!editor.assistOpen || editor.CurrentLesson?.Id != "audition" || gridFrame.BackColor != Color.OrangeRed)
                throw new InvalidOperationException("一覧を開いたまま試聴へ進めませんでした。");
            var ids = rows.Rows.Cast<DataGridViewRow>().Select(row => (int)row.Tag!).ToArray();
            SelectRow(0, false, Keys.None);
            SelectRow(2, false, Keys.Shift);
            SelectRow(4, false, Keys.Control);
            SelectRow(2, true, Keys.None);
            if (!Selection().SetEquals([ids[0], ids[1], ids[4]]))
                throw new InvalidOperationException("Ctrl・Shift・チェックの選択状態が一致しません。");
            SortCandidates(rows.Columns[2], ListSortDirection.Descending);
            filter.SelectedIndex = 3;
            if (Selection().Count != 0 || selection.Count != 3) throw new InvalidOperationException("非表示の選択が失われました。");
            filter.SelectedIndex = 0;
            editor.HideAssistPanel();
            editor.ShowAssistPanel();
            if (!Selection().SetEquals([ids[0], ids[1], ids[4]])) throw new InvalidOperationException("一覧の復帰で選択IDが変わりました。");
            var focus = ids[4];
            editor.ShowAssistPanel(focus);
            if (Selected?.Id != focus || !Selection().SetEquals([focus])) throw new InvalidOperationException("波形から候補に移れません。");
            if (!miniature.Visible || preparedNote is null || previewMode.SelectedIndex != 3)
                throw new InvalidOperationException("チュートリアルで候補音とミニ波形を確認できません。");
            await PlayVerticalRangeAsync();
            if (!guide.Next.Enabled) throw new InvalidOperationException("選んだ候補を試聴できません。");
            guide.Next.PerformClick();
            var batch = ids.Take(3).ToArray();
            foreach (var id in batch.Skip(1)) SelectRow(rows.Rows.Cast<DataGridViewRow>().Single(row => (int)row.Tag! == id).Index, true, Keys.None);
            SelectRow(rows.Rows.Cast<DataGridViewRow>().Single(row => (int)row.Tag! == focus).Index, true, Keys.None);
            SelectRow(rows.Rows.Cast<DataGridViewRow>().Single(row => (int)row.Tag! == batch[0]).Index, true, Keys.None);
            await SetStateAsync(CandidateStatus.Excluded);
            CheckBatch(batch, CandidateStatus.Excluded);
            await TravelAsync(true);
            CheckBatch(batch, CandidateStatus.Pending);
            await TravelAsync(false);
            CheckBatch(batch, CandidateStatus.Excluded);
            await SetStateAsync(CandidateStatus.Pending);
            CheckBatch(batch, CandidateStatus.Pending);
            SelectCandidate(batch[0]);
            await SetStateAsync(CandidateStatus.Excluded);
            guide.Next.PerformClick();
            editor.CaptureEditorAndGuide(Path.Combine(directory, "vertical-tutorial.png"));
            SetVerticalWindow(0);
            tool.SelectedIndex = 1;
            var firstMark = marks.Single(mark => mark.CandidateId == batch[1]);
            var firstPoint = vertical.PointFor(firstMark);
            vertical.BeginGesture(firstPoint, MouseButtons.Left, Keys.None);
            vertical.EndGesture(firstPoint);
            await editor.WaitForWorkAsync();
            if (editor.notes.Length != 1 || !guide.Next.Enabled) throw new InvalidOperationException("縦型譜面での採用がガイドに反映されません。");
            tool.SelectedIndex = 0;
            filter.SelectedIndex = 1;
            SelectVisible();
            await AdoptAsync();
            if (editor.notes.Length != 47 || !guide.Next.Enabled) throw new InvalidOperationException("選択した未採用候補を一括採用できません。");
            filter.SelectedIndex = 2;
            SelectCandidate(batch[1]);
            SelectRow(rows.Rows.Cast<DataGridViewRow>().Single(row => (int)row.Tag! == batch[2]).Index, true, Keys.None);
            await SetStateAsync(CandidateStatus.Excluded);
            if (editor.notes.Length != 45) throw new InvalidOperationException("採用済みの2件を取り消せません。");
            await TravelAsync(true);
            if (editor.notes.Length != 47) throw new InvalidOperationException("採用済み2件の除外を一度に戻せません。");
            guide.Next.PerformClick();
            var setting = noise.Value;
            editor.editMode.SelectedIndex = 1;
            if (!tabs.Visible || !rows.Columns[4].Visible) throw new InvalidOperationException("詳細欄が表示されません。");
            editor.editMode.SelectedIndex = 0;
            if (tabs.Visible || rows.Columns[4].Visible || noise.Value != setting) throw new InvalidOperationException("モード切り替えで表示や設定が変化しました。");
            editor.HideAssistPanel();

            void CheckBatch(int[] batchIds, CandidateStatus wanted)
            {
                foreach (var id in batchIds)
                    if (editor.assist.Candidates.Single(item => item.Id == id).Status != wanted)
                        throw new InvalidOperationException("複数候補の処理が選択IDに反映されません。");
            }
        }

        internal void Open(int? candidateId, string? stemId, bool showGrid)
        {
            if (editor.original is null) return;
            RefreshProject();
            stemId ??= editor.assist.Candidates.FirstOrDefault(candidate => candidate.Id == candidateId)?.SourceId;
            if (stemId is not null)
            {
                var index = Array.FindIndex(editor.stems, stem => stem.Spec.Id == stemId);
                if (index >= 0) source.SelectedIndex = index;
            }
            if (showGrid && !editor.Simple) tabs.SelectedIndex = 2;
            if (candidateId is int id) SelectCandidate(id);
            SetMode();
        }

        internal void RefreshProject()
        {
            if (occupied) return;
            if (editor.original is null || editor.stems.Length == 0)
            {
                if (editor.assistOpen) editor.HideAssistPanel();
                return;
            }
            var replaced = raw != editor.original;
            if (replaced)
            {
                StopTrial();
                raw = editor.original;
                ResetVerticalProject();
                selection.Clear();
                focusedId = anchor = null;
                draft = null;
                feedback.Text = "";
                ReadGrid();
                UseWaveRange();
            }
            if (replaced || loadedStems != editor.stems)
            {
                var id = replaced ? editor.FocusedStem?.Spec.Id : (source.SelectedItem as LoadedStem)?.Spec.Id;
                loadedStems = editor.stems;
                var index = Array.FindIndex(loadedStems, stem => stem.Spec.Id == id);
                var refreshOptions = replaced || index < 0;
                filling = true;
                source.BeginUpdate();
                try
                {
                    source.SelectedIndex = -1;
                    source.Items.Clear();
                    source.Items.AddRange(loadedStems);
                    source.SelectedIndex = Math.Max(0, index);
                }
                finally { source.EndUpdate(); filling = false; }
                if (refreshOptions) { RestoreSourceOptions(); if (BySource) ClearSourceSelection(); }
                draft = null;
            }
            Reload(focusedId);
        }

        internal void SetMode()
        {
            if (VerticalMode && candidateHeader.Parent != analysisStack)
            {
                candidateHeader.Dock = DockStyle.Fill;
                analysisStack.Controls.Add(candidateHeader, 0, 0);
                editStack.Controls.Add(actions, 0, 1);
            }
            else if (!VerticalMode && candidateHeader.Parent != layout)
            {
                candidateHeader.Dock = DockStyle.Fill;
                layout.Controls.Add(candidateHeader, 0, 0);
                layout.SetColumnSpan(candidateHeader, 2);
                layout.Controls.Add(actions, 0, 2);
                layout.SetColumnSpan(actions, 2);
            }
            audition.Visible = actions.Controls[1].Visible = !VerticalMode;
            actions.SetFlowBreak(resetState, VerticalMode);
            actions.SetFlowBreak(actions.Controls[6], VerticalMode);
            tabs.Visible = !editor.Simple && !VerticalMode;
            layout.ColumnStyles[1].Width = tabs.Visible ? LogicalToDeviceUnits(280) : 0;
            rows.Visible = !VerticalMode;
            verticalPane.Visible = VerticalMode;
            animateSources.Visible = BySource;
            foreach (var column in new[] { 3, 4 }) rows.Columns[column].Visible = !editor.Simple;
            compareDraft.Visible = !editor.Simple;
            applyGrid.Visible = editor.CurrentLesson?.Id == "grid";
        }

        internal void ReloadSavedOptions()
        {
            if (source.SelectedItem is null || raw is null) return;
            ReadGrid();
            RestoreSourceOptions();
        }

        internal void SetTutorial(string? step, bool ready)
        {
            if (step == "audition" && tutorialSelectionStep != step && VerticalMode && !editor.verticalListening && auditionWork.IsCompleted)
                previewMode.SelectedIndex = 3;
            if (step == "detect" && ready && VerticalMode && gridFrame.BackColor != Color.DodgerBlue) RevealEditing();
            tutorialSelectionStep = step;
            applyGrid.Visible = step == "grid";
            gridFrame.BackColor = step is ("audition" or "exclude" or "adopt" or "lanes") && !ready
                ? Color.OrangeRed : ready && step is ("detect" or "adopt" or "lanes") ? Color.DodgerBlue : SystemColors.Control;
            adoptedFocus.BackColor = step == "compare" && !ready && editor.tutorial?.Has("show-keys") != true
                ? Color.PeachPuff : SystemColors.Control;
        }

        private string? tutorialSelectionStep;

        private static double Milliseconds(AudioTrack track, int frames) => track.MsFromFrames(frames);

        private void Reload(int? keep = null, bool sourceSwitch = false)
        {
            if (source.SelectedItem is not LoadedStem stem) return;
            SyncRegisteredStem();
            editor.switchProbe?.Mark("listStart");
            var focused = keep ?? focusedId;
            if (selection.Count != 0) selection.IntersectWith(editor.assist.Candidates.Select(item => item.Id));
            filling = true;
            rows.SuspendLayout();
            try
            {
                rows.Rows.Clear();
                visibleCandidates.Clear();
                var noteIds = AdoptedFocus ? editor.notes.Select(note => note.Id).ToHashSet() : null;
                var offsets = loadedStems.ToDictionary(item => item.Spec.Id, item => item.Aligned?.OffsetFrames);
                var pool = AdoptedFocus && !BySource ? editor.assist.Candidates : SelectedSourceCandidates();
                foreach (var item in pool.Where(item => noteIds is not null
                    ? (!BySource || item.SourceId == stem.Spec.Id) && item.Status == CandidateStatus.Adopted && item.ChartNoteId is int id && noteIds.Contains(id)
                    : item.SourceId == stem.Spec.Id && (currentFilter is null || item.Status == currentFilter)))
                {
                    visibleCandidates[item.Id] = item;
                    // The multi-source canvas tracks focus by ID and never shows the grid.
                    if (BySource) continue;
                    var state = item.Status switch
                    {
                        CandidateStatus.Adopted => $"採用 #{item.ChartNoteId}",
                        CandidateStatus.Excluded => "除外",
                        _ => item.Edited ? "保留・編集済" : "保留",
                    };
                    var flag = item.SourceOffset != offsets.GetValueOrDefault(item.SourceId) ? "位置補正が変更済み"
                        : CandidateHint(item);
                    var index = rows.Rows.Add(selection.Contains(item.Id), item.Id, Milliseconds(raw, item.Onset),
                        Milliseconds(raw, item.Judge), $"{Ms(item.Cut.Start)}〜{Ms(item.Cut.End)}", item.Strength, LaneLabel(item.Lane), state, flag);
                    var row = rows.Rows[index];
                    row.Tag = item.Id;
                    row.DefaultCellStyle.BackColor = item.Status switch
                    {
                        CandidateStatus.Adopted => Color.Honeydew,
                        CandidateStatus.Excluded => Color.Gainsboro,
                        _ => Color.LightGoldenrodYellow,
                    };
                }
                if (sortColumn is not null && rows.RowCount != 0) rows.Sort(sortColumn, sortDirection);
                if (BySource)
                {
                    columnFocus = focused;
                    selection.IntersectWith(visibleCandidates.Keys);
                    if (standaloneNote is int solo && !editor.notes.Any(n => n.Id == solo && n.SourceId == stem.Spec.Id))
                        standaloneNote = null;
                }
                var match = rows.Rows.Cast<DataGridViewRow>().FirstOrDefault(row => (int)row.Tag! == focused);
                rows.CurrentCell = match?.Cells[1];
            }
            finally { rows.ResumeLayout(); filling = false; }
            editor.switchProbe?.Mark("listEnd");
            RefreshVerticalChart(sourceSwitch && BySource, refreshSelection: false);
            editor.switchProbe?.Mark("chartEnd");
            ShowSelection();
            editor.switchProbe?.Mark("selectionEnd");
        }

        private void SortCandidates(DataGridViewColumn column, ListSortDirection order)
        {
            filling = true;
            try
            {
                var former = rows.SortedColumn;
                rows.Sort(column, order);
                sortColumn = column;
                sortDirection = order;
                if (former is not null && former != column) former.HeaderCell.SortGlyphDirection = SortOrder.None;
                column.HeaderCell.SortGlyphDirection = order == ListSortDirection.Ascending ? SortOrder.Ascending : SortOrder.Descending;
                var match = rows.Rows.Cast<DataGridViewRow>().FirstOrDefault(row => (int)row.Tag! == focusedId);
                rows.CurrentCell = match?.Cells[1];
            }
            finally { filling = false; }
            ShowSelection();
        }

        private void SelectRow(int index, bool checkbox, Keys modifiers)
        {
            if (occupied || index < 0 || index >= rows.RowCount || rows.Rows[index].Tag is not int id) return;
            var ordered = rows.Rows.Cast<DataGridViewRow>().Select(row => (int)row.Tag!).ToArray();
            if (!checkbox && modifiers.HasFlag(Keys.Shift) && anchor is int previous && Array.IndexOf(ordered, previous) is var start && start >= 0)
            {
                if (!modifiers.HasFlag(Keys.Control)) selection.Clear();
                var first = Math.Min(start, index);
                var last = Math.Max(start, index);
                for (var i = first; i <= last; i++) selection.Add(ordered[i]);
            }
            else if (checkbox || modifiers.HasFlag(Keys.Control))
            {
                if (!selection.Add(id)) selection.Remove(id);
                anchor = id;
            }
            else
            {
                selection.Clear();
                selection.Add(id);
                anchor = id;
            }
            filling = true;
            if (rows.Visible) rows.Focus();
            rows.CurrentCell = rows.Rows[index].Cells[checkbox ? 0 : 1];
            filling = false;
            ShowSelection();
        }

        private void SyncKeyboardSelection()
        {
            selection.ExceptWith(visibleCandidates.Keys);
            selection.UnionWith(rows.SelectedRows.Cast<DataGridViewRow>().Where(row => row.Tag is int).Select(row => (int)row.Tag!));
            anchor = Selected?.Id;
            ShowSelection();
        }

        private void ShowSelection()
        {
            if (filling) return;
            var previousFocus = focusedId;
            filling = true;
            foreach (DataGridViewRow row in rows.Rows)
            {
                var selected = row.Tag is int id && selection.Contains(id);
                row.Cells[0].Value = selected;
                row.Selected = selected;
            }
            filling = false;
            ShowCandidate();
            if (previousFocus != focusedId || (auditionIds is not null && !auditionIds.SetEquals(Selection())))
            {
                if (!auditionWork.IsCompleted) StopTrial();
                if (editor.verticalListening && editor.timelinePreview?.ChartTransport != true) editor.StopPlayback();
            }
            UpdateAdoption();
            RefreshVerticalSelection();
        }

        private void SelectVisible()
        {
            ClearDenseChoices();
            selection.UnionWith(visibleCandidates.Keys);
            ShowSelection();
        }

        private void SelectCandidate(int id)
        {
            if (AdoptedFocus && !visibleCandidates.ContainsKey(id)) return;
            if (!visibleCandidates.ContainsKey(id) && currentFilter is not null) filter.SelectedIndex = 0;
            if (BySource)
            {
                if (!visibleCandidates.ContainsKey(id)) return;
                SelectBox([id], false);
                var target = marks.FirstOrDefault(mark => mark.CandidateId == id);
                if (target != null && (target.Frame < verticalStart || target.Frame >= verticalStart + verticalSpan))
                    SetVerticalWindow(target.Frame - verticalSpan / 3);
                return;
            }
            var row = rows.Rows.Cast<DataGridViewRow>().FirstOrDefault(row => row.Tag is int value && value == id);
            if (row is null) return;
            SelectRow(row.Index, false, Keys.None);
            if (VerticalMode)
            {
                var mark = marks.FirstOrDefault(item => item.CandidateId == id);
                if (mark is not null && (mark.Frame < verticalStart || mark.Frame >= verticalStart + verticalSpan))
                    SetVerticalWindow(mark.Frame - verticalSpan / 3);
            }
            else if (rows.Visible && !row.Displayed && rows.DisplayedRowCount(true) > 0)
                rows.FirstDisplayedScrollingRowIndex = row.Index;
        }

        private void UpdateAdoption()
        {
            var selected = Selection();
            var count = selected.Count;
            if (!denseAwaitingChoice && (count > 0 || HasStandalone))
            {
                if (feedback.Text is SelectFirst or ChooseFirst) Report("");
                if (editor.status.Text is SelectFirst or ChooseFirst) editor.SetStatus("F11で選択した音を試聴できます。");
            }
            editor.selectedCount.Text = editor.assistOpen ? $"選択：{count + (HasStandalone ? 1 : 0)}件" : "";
            var items = AdoptedFocus && !BySource ? editor.assist.Candidates : SelectedSourceCandidates();
            filter.Enabled = !AdoptedFocus && !occupied;
            audition.Enabled = !denseAwaitingChoice && count > 0;
            adopt.Enabled = !denseAwaitingChoice && selected.Any(id => visibleCandidates[id].Status != CandidateStatus.Adopted);
            exclude.Enabled = !denseAwaitingChoice && selected.Any(id => visibleCandidates[id].Status != CandidateStatus.Excluded);
            resetState.Enabled = !denseAwaitingChoice && selected.Any(id => visibleCandidates[id].Status != CandidateStatus.Pending);
            undo.Enabled = editor.assistUndo.Count > 0;
            redo.Enabled = editor.assistRedo.Count > 0;
            editor.UpdateNavigation();
            var hidden = selection.Count - count;
            var shown = AdoptedFocus ? $"採用{(BySource ? visibleCandidates.Count : editor.notes.Length)}件を表示中（候補{items.Length - visibleCandidates.Count}件を非表示）"
                : $"{visibleCandidates.Count}件表示";
            counts.Text = $"{items.Length}件検出 / {shown} / {count}件選択 / "
                + $"採用 {items.Count(item => item.Status == CandidateStatus.Adopted)} / 保留 {items.Count(item => item.Status == CandidateStatus.Pending)} / 除外 {items.Count(item => item.Status == CandidateStatus.Excluded)}"
                + (hidden > 0 ? $" / 非表示の選択 {hidden}件" : "");
        }

        internal bool TryCandidateShortcut(Keys key, bool repeat)
        {
            var button = key switch { Keys.F5 => adopt, Keys.F6 => exclude, Keys.F7 => resetState, _ => null };
            if (button is null || denseAwaitingChoice || Selection().Count == 0) return false;
            if (!repeat && button.Enabled)
                _ = key switch { Keys.F5 => AdoptAsync(), Keys.F6 => SetStateAsync(CandidateStatus.Excluded), _ => SetStateAsync(CandidateStatus.Pending) };
            return true;
        }

        private NoteCandidate[]? groupedCandidates;
        private Dictionary<string, NoteCandidate[]> byStem = [];

        private NoteCandidate[] SelectedSourceCandidates()
        {
            if (source.SelectedItem is not LoadedStem stem) return [];
            // Assist edits, including undo, replace the candidate array.
            var items = editor.assist.Candidates;
            if (!ReferenceEquals(items, groupedCandidates))
            {
                byStem = items.GroupBy(c => c.SourceId).ToDictionary(g => g.Key, g => g.ToArray());
                groupedCandidates = items;
            }
            return byStem.GetValueOrDefault(stem.Spec.Id) ?? [];
        }

        private HashSet<int> Selection() => selection.Where(visibleCandidates.ContainsKey).ToHashSet();

        private void Report(string message, bool guide = false)
        {
            feedback.Text = message;
            if (guide) editor.TutorialError(message);
        }

        internal void StopTrial()
        {
            auditionRevision++;
            auditionCancellation?.Cancel();
            trial.Stop();
            if (chartPlaying.Text.StartsWith("試聴中")) chartPlaying.Text = "停止中";
        }

        private int auditionRevision;
        private HashSet<int>? auditionIds;

        private Task PlaySelectionAsync() => PlaySelectionAsync(null, false);

        private Task PlaySelectionAsync(int? singleId, bool repeat, NoteAudition? prepared = null, FrameRange? mixRange = null)
        {
            chartRequest++;
            StopTrial();
            var previous = auditionWork;
            auditionWork = PlayAfterAsync(previous, auditionRevision, Selection(), singleId, repeat, prepared, mixRange);
            return auditionWork;
        }

        private async Task PlayAfterAsync(Task previous, int revision, HashSet<int> selected, int? singleId, bool repeat,
            NoteAudition? prepared, FrameRange? mixRange)
        {
            await previous;
            if (revision != auditionRevision || IsDisposed || occupied || editor.busy) return;
            int[] ids = singleId is int id ? [id] : selected.ToArray();
            var items = ids.Where(visibleCandidates.ContainsKey).Select(key => visibleCandidates[key]).OrderBy(item => item.Onset).ThenBy(item => item.Id).ToArray();
            var count = prepared is null ? items.Length : 1;
            if (count == 0) return;
            editor.StopPlayback();
            using var cancellation = new CancellationTokenSource();
            auditionCancellation = cancellation;
            auditionIds = selected;
            var token = cancellation.Token;
            try
            {
                var played = 0;
                for (var index = 0; index < count; index = repeat ? (index + 1) % count : index + 1)
                {
                    token.ThrowIfCancellationRequested();
                    var sound = prepared ?? PrepareNote(items[index], items[index].ChartNoteId);
                    if (sound is null) { Report("音源が見つからないか位置が変わりました。曲と音源の設定を確認してください。", true); return; }
                    if (sound.ClipLevel.Peak == 0 && mixRange is null)
                    {
                        auditionDevice.Text = sound.SourceLevel.Peak == 0 ? "音声が検出されません。" : "元の音には信号がありますが、処理後は無音です。";
                        if (repeat) return;
                        continue;
                    }
                    var ended = new TaskCompletionSource<Exception?>(TaskCreationOptions.RunContinuationsAsynchronously);
                    void Finished(Exception? error, long _) => ended.TrySetResult(error);
                    trial.Ended += Finished;
                    try
                    {
                        var clip = mixRange is { } range ? sound.WithOriginal(editor.mix?.Original ?? raw, range, auditionBoost.Checked)
                            : PreviewAudio.PadClip(sound.Clip, sound.Gain(auditionBoost.Checked), count == 1 && threeRepeats.Checked ? 3 : 1);
                        Report($"{sound.Clip.Name} を試聴しています。{(count > 1 ? $"{count}件を発音順に再生します。" : "")}");
                        chartPlaying.Text = $"試聴中 {index + 1}/{count} 件　F9 停止";
                        auditionDevice.Text = "音声出力を準備しています。";
                        inspectAudition?.Invoke(clip);
                        if (!await trial.StartAsync(PreviewMode.Monitor, clip, clip.Extent, 1, preparedClip: mixRange is null)) return;
                        if (await ended.Task.WaitAsync(TimeSpan.FromSeconds(Math.Max(3, clip.Frames / (double)clip.Rate + 3)), token) is { } error)
                            throw error;
                        var sent = trial.Diagnostics?.Saw("first-nonzero-pcm") == true;
                        auditionDevice.Text = sent ? "Windows出力へ信号を供給しました。" : "出力へ非ゼロのPCMを供給できませんでした。";
                        if (sent && sound.ClipLevel.Peak > 0) { played++; editor.RecordTutorial("audition"); }
                        editor.UpdateTutorial();
                    }
                    finally { trial.Ended -= Finished; }
                    if (index + 1 < count || repeat) await Task.Delay(100, token);
                }
                Report(played > 0 ? $"{played}件の試聴が完了しました。" : "再生できる信号がありません。試聴の波形とレベルを確認してください。");
            }
            catch (OperationCanceledException) { }
            catch (Exception error) { Report(error.Message, true); trial.Stop(); }
            finally
            {
                auditionCancellation = null;
                auditionIds = null;
                if (!IsDisposed && revision == auditionRevision) chartPlaying.Text = "停止中";
            }
        }
    }
}
