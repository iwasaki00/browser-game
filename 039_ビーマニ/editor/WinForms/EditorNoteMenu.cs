namespace RhythmAudioLab.Editor;

internal static class NoteHelp
{
    internal const string Output = "短いキー音が『プッ』としか聞こえない場合は、音声出力経路を確認してください。"
        + "HDMI経由でディスプレイのヘッドホン端子を使用すると、環境によっては音の冒頭が聞こえにくくなることがあります。"
        + "PC本体の音声端子へ直接接続するなど、別の出力方法でも比較してください。";
    internal const string Sequence = "複数選択時は発音順に間隔を空けて鳴らします。曲のリズムで聴くには「全音源の採用ノートを聴く」を使います。";
    internal const string Audition = "選択しているノートのキー音だけを試聴します。ショートカット：F11\n"
        + Sequence + "\n\n" + Output;
}

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private const string SelectFirst = "試聴するノートがありません。譜面でノートを選んでからF11を押してください。";
        private const string ChooseFirst = "右の「重なった音」から試聴する音を選んでください。";
        private readonly ContextMenuStrip noteMenu = new() { ShowImageMargin = false };
        private bool HasStandalone => VerticalMode && standaloneNote is int noteId &&
            marks.Any(m => InActiveColumn(m) && m.CandidateId == null && m.NoteId == noteId);

        private void SelectBox(int[] ids, bool extend)
        {
            if (occupied || editor.busy) return;
            ClearDenseChoices();
            if (!extend) selection.Clear();
            standaloneNote = null;
            var targets = ids.Where(visibleCandidates.ContainsKey).ToArray();
            selection.UnionWith(targets);
            anchor = targets.Length > 0 ? targets[0] : Selection().Cast<int?>().FirstOrDefault();
            FocusVertical(anchor ?? 0);
        }

        private Task ListenToSelectionAsync()
        {
            if (editor.busy || occupied) return Task.CompletedTask;
            var selected = Selection();
            var solo = HasStandalone && selected.Count == 0;
            if (denseAwaitingChoice || (!solo && selected.Count == 0))
            {
                var message = denseAwaitingChoice ? ChooseFirst : SelectFirst;
                Report(message);
                editor.SetStatus(message);
                return Task.CompletedTask;
            }
            if (solo && preparedNote == null)
            {
                editor.SetStatus("選択したノートの音源と切り抜き範囲を確認してください。");
                return Task.CompletedTask;
            }
            if (selected.Count > 30 && MessageBox.Show(editor,
                $"選択した{selected.Count}件を順番に試聴しますか？ F9で途中停止できます。", "選択ノートを試聴",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                return Task.CompletedTask;
            return solo ? PlaySelectionAsync(null, false, preparedNote) : PlaySelectionAsync();
        }

        private void OpenNoteMenu(VerticalChartView.Item[] hits, Point location)
        {
            if (!VerticalMode || editor.busy || occupied || !editor.assistOpen) return;
            var targets = hits.Where(mark => mark.CandidateId is int id ? visibleCandidates.ContainsKey(id)
                : mark.NoteId.HasValue).ToArray();
            if (targets.Length == 0) return;
            ClearDenseChoices();
            var current = targets.FirstOrDefault(mark => mark.CandidateId is int id
                ? selection.Contains(id) : mark.NoteId == standaloneNote);
            if (current is null && targets.Length == 1)
            {
                current = targets[0];
                SelectVertical(current, Keys.None);
            }
            UpdateAdoption();
            while (noteMenu.Items.Count > 0) noteMenu.Items[0].Dispose();
            if (current is not null)
            {
                var selected = Selection();
                var count = selected.Count;
                var single = count <= 1;
                var subject = single ? "選択ノート（1件）" : $"{count}件";
                if (count > 0)
                {
                    ActionItem($"✓  {subject}を採用", Keys.F5, adopt);
                    ActionItem($"×  {subject}を除外", Keys.F6, exclude);
                    ActionItem($"↶  {subject}を保留に戻す", Keys.F7, resetState);
                    noteMenu.Items.Add(new ToolStripSeparator());
                }
                ActionItem($"♪  {subject}を{(single ? "" : "順番に")}試聴", Keys.F11, listenKeys);

                void ActionItem(string label, Keys key, Button command)
                {
                    var entry = new ToolStripMenuItem(label)
                    {
                        ShortcutKeyDisplayString = key.ToString(), Enabled = command.Enabled,
                        ToolTipText = key == Keys.F11 ? NoteHelp.Sequence : ""
                    };
                    entry.Click += (_, _) =>
                    {
                        if (editor.busy || occupied || !selected.SetEquals(Selection()) ||
                            (selected.Count == 0 && standaloneNote != current.NoteId)) return;
                        vertical.Focus();
                        if (key == Keys.F11) _ = ListenToSelectionAsync();
                        else TryCandidateShortcut(key, false);
                    };
                    noteMenu.Items.Add(entry);
                }
            }
            if (targets.Length > 1)
            {
                if (current is not null) noteMenu.Items.Add(new ToolStripSeparator());
                noteMenu.Items.Add(new ToolStripMenuItem($"重なった{targets.Length}件から対象を選ぶ") { Enabled = false });
                foreach (var mark in targets)
                {
                    var id = mark.CandidateId is int c ? $"候補 #{c}" : $"譜面 #{mark.NoteId}";
                    var option = new ToolStripMenuItem($"{id}   {mark.Frame / (double)raw.Rate:F3} 秒   {CandidateStatusText(mark.State)}");
                    option.Click += (_, _) => BeginInvoke(() =>
                    {
                        if (IsDisposed || !marks.Contains(mark) || editor.busy || occupied) return;
                        OpenNoteMenu([mark], location);
                    });
                    noteMenu.Items.Add(option);
                }
            }
            noteMenu.Show(vertical, location);
        }
    }
}
