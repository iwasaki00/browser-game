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
                Focus();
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
                selection.Clear();
                focusedId = anchor = null;
                draft = null;
                feedback.Text = "";
                filling = true;
                filter.SelectedIndex = 0;
                filling = false;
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
                source.Items.Clear();
                source.Items.AddRange(loadedStems);
                source.SelectedIndex = Math.Max(0, index);
                filling = false;
                if (refreshOptions) RestoreSourceOptions();
                draft = null;
            }
            Reload(focusedId);
        }

        internal void SetMode()
        {
            tabs.Visible = !editor.Simple;
            layout.ColumnStyles[1].Width = editor.Simple ? 0 : LogicalToDeviceUnits(280);
            foreach (var column in new[] { 3, 4 }) rows.Columns[column].Visible = !editor.Simple;
            compareDraft.Visible = !editor.Simple;
            applyGrid.Visible = editor.CurrentLesson?.Id == "grid";
        }

        internal void SetTutorial(string? step, bool ready)
        {
            applyGrid.Visible = step == "grid";
            gridFrame.BackColor = step is ("audition" or "exclude" or "adopt") && !ready
                ? Color.OrangeRed : step == "detect" && ready ? Color.DodgerBlue : SystemColors.Control;
        }

        private static double Milliseconds(AudioTrack track, int frames) => track.MsFromFrames(frames);

        private void Reload(int? keep = null)
        {
            if (source.SelectedItem is not LoadedStem stem) return;
            var column = rows.SortedColumn;
            var order = rows.SortOrder;
            var focused = keep ?? focusedId;
            selection.IntersectWith(editor.assist.Candidates.Select(item => item.Id));
            filling = true;
            rows.SuspendLayout();
            try
            {
                rows.Rows.Clear();
                visibleCandidates.Clear();
                foreach (var item in editor.assist.Candidates.Where(item => item.SourceId == stem.Spec.Id
                    && (currentFilter is null || item.Status == currentFilter)))
                {
                    var state = item.Status switch
                    {
                        CandidateStatus.Adopted => $"採用済み #{item.ChartNoteId}",
                        CandidateStatus.Excluded => "除外",
                        _ => item.Edited ? "未採用・編集済" : "未採用",
                    };
                    var flag = item.SourceOffset != stem.Aligned?.OffsetFrames ? "位置補正が変更済み"
                        : item.Overlap ? "次の発音と重複" : item.QuietTail ? "無音を検出" : "長さ上限";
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
                    visibleCandidates[item.Id] = item;
                }
                if (column is not null && rows.RowCount != 0 && order != SortOrder.None)
                    rows.Sort(column, order == SortOrder.Ascending ? ListSortDirection.Ascending : ListSortDirection.Descending);
                var match = rows.Rows.Cast<DataGridViewRow>().FirstOrDefault(row => (int)row.Tag! == focused);
                rows.CurrentCell = match?.Cells[1];
            }
            finally { rows.ResumeLayout(); filling = false; }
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
            filling = true;
            foreach (DataGridViewRow row in rows.Rows)
            {
                var selected = row.Tag is int id && selection.Contains(id);
                row.Cells[0].Value = selected;
                row.Selected = selected;
            }
            filling = false;
            ShowCandidate();
            UpdateAdoption();
        }

        private void SelectVisible()
        {
            selection.UnionWith(visibleCandidates.Keys);
            ShowSelection();
        }

        private void SelectCandidate(int id)
        {
            if (!visibleCandidates.ContainsKey(id) && currentFilter is not null) filter.SelectedIndex = 0;
            var row = rows.Rows.Cast<DataGridViewRow>().FirstOrDefault(row => row.Tag is int value && value == id);
            if (row is null) return;
            SelectRow(row.Index, false, Keys.None);
            if (!row.Displayed) rows.FirstDisplayedScrollingRowIndex = row.Index;
        }

        private void UpdateAdoption()
        {
            var selected = Selection();
            var count = selected.Count;
            var items = SelectedSourceCandidates();
            audition.Enabled = count > 0;
            adopt.Enabled = selected.Any(id => visibleCandidates[id].Status == CandidateStatus.Pending);
            exclude.Enabled = selected.Any(id => visibleCandidates[id].Status != CandidateStatus.Excluded);
            resetState.Enabled = selected.Any(id => visibleCandidates[id].Status != CandidateStatus.Pending);
            undo.Enabled = editor.assistUndo.Count > 0;
            redo.Enabled = editor.assistRedo.Count > 0;
            var hidden = selection.Count - count;
            counts.Text = $"{items.Length}件検出 / {visibleCandidates.Count}件表示 / {count}件選択 / "
                + $"{items.Count(item => item.Status == CandidateStatus.Adopted)}件採用済み"
                + (hidden > 0 ? $" / 非表示の選択 {hidden}件" : "");
        }

        private NoteCandidate[] SelectedSourceCandidates() => source.SelectedItem is LoadedStem stem
            ? editor.assist.Candidates.Where(item => item.SourceId == stem.Spec.Id).ToArray() : [];

        private HashSet<int> Selection() => selection.Where(visibleCandidates.ContainsKey).ToHashSet();

        private void Report(string message, bool guide = false)
        {
            feedback.Text = message;
            if (guide) editor.TutorialError(message);
        }

        internal void StopTrial()
        {
            auditionCancellation?.Cancel();
            trial.Stop();
        }

        private Task PlaySelectionAsync()
        {
            if (!auditionWork.IsCompleted) StopTrial();
            var previous = auditionWork;
            auditionWork = PlayAfterAsync(previous);
            return auditionWork;
        }

        private async Task PlayAfterAsync(Task previous)
        {
            await previous;
            if (IsDisposed || occupied || editor.busy || source.SelectedItem is not LoadedStem stem || stem.Aligned is not { } aligned) return;
            var items = Selection().Select(id => visibleCandidates[id]).OrderBy(item => item.Onset).ThenBy(item => item.Id).ToArray();
            if (items.Length == 0) return;
            if (items.Any(item => item.SourceOffset != aligned.OffsetFrames || item.Cut.Intersect(aligned.Coverage) != item.Cut))
            {
                Report("現在の音源設定に合わせて再解析してください。", true);
                return;
            }
            editor.StopPlayback();
            using var cancellation = new CancellationTokenSource();
            auditionCancellation = cancellation;
            var token = cancellation.Token;
            try
            {
                foreach (var item in items)
                {
                    token.ThrowIfCancellationRequested();
                    var ended = new TaskCompletionSource<Exception?>();
                    void Finished(Exception? error, long _) => ended.TrySetResult(error);
                    trial.Ended += Finished;
                    try
                    {
                        var clip = ChartAssist.Preview(aligned.Track, item, stem.Spec.Gain * (stem.Spec.Invert ? -1 : 1));
                        Report($"候補 #{item.Id} を試聴しています。{items.Length}件を発音順に再生します。");
                        if (!await trial.StartAsync(PreviewMode.Monitor, clip, clip.Extent, .75f)) return;
                        if (await ended.Task.WaitAsync(TimeSpan.FromSeconds(Math.Max(3, clip.Frames / (double)clip.Rate + 3)), token) is { } error)
                            throw error;
                        editor.RecordTutorial("audition");
                        editor.UpdateTutorial();
                    }
                    finally { trial.Ended -= Finished; }
                    if (items.Length > 1) await Task.Delay(100, token);
                }
                Report($"{items.Length}件の試聴が完了しました。");
            }
            catch (OperationCanceledException) { }
            catch (Exception error) { Report(error.Message, true); trial.Stop(); }
            finally { auditionCancellation = null; }
        }
    }
}
