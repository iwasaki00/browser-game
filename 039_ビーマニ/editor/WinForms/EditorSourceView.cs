namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private readonly ComboBox sourceView = Choice();
        private readonly CheckBox animateSources = new() { Text = "切替アニメーション", Checked = true, AutoSize = true };
        private string[] sourceOrder = [];
        private SourceColumn[] columns = [];
        internal bool BySource => VerticalMode && sourceView.SelectedIndex == 1;

        private void BuildSourceToolbar(TableLayoutPanel toolbar)
        {
            sourceView.Items.AddRange(["統合譜面", "音源別ノート編集"]);
            sourceView.SelectedIndex = 0;
            sourceView.Width = 155;
            sourceView.AccessibleName = "縦型譜面の表示";
            animateSources.Visible = false;
            editor.hints.SetToolTip(sourceView, "音源別では列の見出しをクリックして編集します。右クリックで並び替えられます。");
            var options = Buttons(sourceView, animateSources);
            AddRow(toolbar, options);
            int slot = toolbar.RowCount - 1;
            // Use the existing scrollable left panel on short, high-DPI desktops.
            void FitSourceOptions()
            {
                bool compact = VerticalMode && !ChartFocused && editor.ClientSize.Height < LogicalToDeviceUnits(600);
                if (compact && options.Parent != candidateHeader)
                {
                    options.Dock = DockStyle.None;
                    candidateHeader.Controls.Add(options);
                }
                else if (!compact && options.Parent != toolbar)
                {
                    options.Dock = DockStyle.Fill;
                    toolbar.Controls.Add(options, 0, slot);
                }
            }
            chartWorkspace.Resize += (_,_) => FitSourceOptions();
            chartWorkspace.Panel2.Resize += (_,_) => FitSourceOptions();
            viewMode.SelectedIndexChanged += (_,_) => FitSourceOptions();
            sourceView.SelectedIndexChanged += (_,_) =>
            {
                animateSources.Visible = BySource;
                ClearSourceSelection();
                SyncRegisteredStem();
                if (raw != null) Reload();
                SizeChartSurface();
            };
            animateSources.CheckedChanged += (_,_) => { if (BySource) RefreshVerticalChart(); };
            vertical.ActivateSource += ChooseColumn;
            vertical.ShowCombined += () => { if (!occupied && !editor.busy) sourceView.SelectedIndex = 0; };
            vertical.MoveSource += ReorderSource;
        }

        private void ReorderSource(string id, int step)
        {
            if (occupied || editor.busy) return;
            var order = columns.Where(c => c.Kind != 5).Select(c => c.Id).ToArray();
            int i = Array.IndexOf(order, id), j = i + step;
            if (i < 0 || j < 0 || j >= order.Length) return;
            (order[i], order[j]) = (order[j], order[i]);
            sourceOrder = order;
            RefreshVerticalChart();
        }

        internal void ChooseColumn(string id)
        {
            if (!BySource || loadedStems != editor.stems) return;
            if (occupied || editor.busy) { SyncRegisteredStem(); return; }
            var i = Array.FindIndex(loadedStems, stem => stem.Spec.Id == id);
            if (i >= 0 && source.SelectedIndex != i) source.SelectedIndex = i;
        }

        private static string Counts(NoteCandidate[] items) =>
            $"採用{items.Count(c=>c.Status==CandidateStatus.Adopted)}／保留{items.Count(c=>c.Status==CandidateStatus.Pending)}／除外{items.Count(c=>c.Status==CandidateStatus.Excluded)}";

        internal void TintSelectors(SourceColumn? column)
        {
            var tint = column == null ? Color.Empty : VerticalChartView.SourceTint(column.Kind);
            sourceCaption.BackColor = tint;
            if (editor.stemPicker.Parent is TableLayoutPanel field) field.BackColor = tint;
        }

        private void ClearSourceSelection()
        {
            vertical.CancelGesture();
            noteMenu.Close();
            selection.Clear();
            columnFocus = focusedId = anchor = standaloneNote = null;
            suggestions.Clear();
            ClearDenseChoices();
        }

        private void SyncRegisteredStem()
        {
            if (!BySource || source.SelectedItem is not LoadedStem stem || loadedStems != editor.stems) return;
            int i = Array.FindIndex(editor.stems, s => s.Spec.Id == stem.Spec.Id);
            if (i >= 0 && editor.stemPicker.SelectedIndex != i) editor.stemPicker.SelectedIndex = i;
        }

        private void SourceChanged()
        {
            if (filling || source.SelectedItem == null) return;
            StopTrial();
            if (BySource)
            {
                ClearSourceSelection();
                SyncRegisteredStem();
            }
            RestoreSourceOptions();
            Reload(sourceSwitch: BySource && columns.Length != 0 && loadedStems == editor.stems);
        }

        private bool InActiveColumn(VerticalChartView.Item item) => !BySource || item.SourceId == SelectedSource.Spec.Id;

        private IEnumerable<NoteCandidate> DisplayCandidates()
        {
            if (!BySource) return visibleCandidates.Values;
            return editor.assist.Candidates.Where(c => AdoptedFocus
                ? c.Status == CandidateStatus.Adopted
                : currentFilter is null || c.Status == currentFilter);
        }
    }
}
