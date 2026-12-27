namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal Task QuickStateTestAsync(string folder) => assistPanel!.ExerciseQuickStateAsync(folder);

    private sealed partial class ChartAssistPanel
    {
        internal async Task ExerciseQuickStateAsync(string folder)
        {
            var results = new List<string>();
            void Check(bool ok, string test)
            {
                if (!ok) throw new InvalidOperationException(test + " / " + editor.status.Text + " / " + feedback.Text);
                results.Add(test);
                StudyJson.Save(Path.Combine(folder, "quick-state.json"), results);
            }

            StartSourcesTest();
            SetAdoptedFocus(false);
            filter.SelectedIndex = 0;
            tool.SelectedIndex = 0;
            var drums = editor.stems.First(s => s.Spec.Name.Contains("Drum", StringComparison.OrdinalIgnoreCase));
            ChooseColumn(drums.Spec.Id);
            var chart = editor.notes;
            var originalCandidates = editor.assist.Candidates;
            var first = visibleCandidates.Values.Where(c => c.Status == CandidateStatus.Adopted)
                .OrderBy(c => c.Judge).Take(12).ToArray();
            var batch = first.Select(c => c.Id).ToArray();
            var linked = first.Select(c => c.ChartNoteId!.Value).ToHashSet();
            var expected = chart.Where(n => !linked.Contains(n.Id)).ToArray();
            int baseline = editor.assistUndo.Count;
            bool Restored() => chart.SequenceEqual(editor.notes) && originalCandidates.SequenceEqual(editor.assist.Candidates);
            bool Changed(CandidateStatus state) => expected.SequenceEqual(editor.notes)
                && batch.All(id => visibleCandidates[id].Status == state && visibleCandidates[id].ChartNoteId is null);
            SetVerticalWindow(Math.Max(0, first[0].Judge - raw.Rate));
            SelectBox(batch, false);
            Check(batch.Length == 12 && Selection().SetEquals(batch), "Drums 採用済み12件を選択");
            editor.Activate();
            vertical.Focus();
            await editor.ShortcutAsync(Keys.F6);
            Check(Changed(CandidateStatus.Excluded) && editor.assistUndo.Count == baseline + 1, "F6で一括除外、他ノート保持");
            Check(editor.status.Text.Contains(drums.Spec.Name) && editor.status.Text.Contains("12件を除外")
                && editor.status.Text.Contains("Ctrl＋Z"), "除外の音源名と件数、取消方法を表示");
            await editor.ShortcutAsync(Keys.Control | Keys.Z);
            Check(Restored(), "Ctrl＋Zで採用状態とノートを復元");
            await editor.ShortcutAsync(Keys.Control | Keys.Y);
            Check(Changed(CandidateStatus.Excluded), "Ctrl＋Yで一括除外を再適用");
            await editor.ShortcutAsync(Keys.Control | Keys.Z);
            SelectBox(batch, false);
            await editor.ShortcutAsync(Keys.F7);
            Check(Changed(CandidateStatus.Pending) && editor.status.Text.Contains("12件を保留"), "F7で採用済み12件を保留");
            CaptureControl(editor, Path.Combine(folder, "quick-state.png"));
            await TravelAsync(true);
            Check(Restored(), "一括保留を一度に取り消し");
            foreach (var key in new[] { Keys.F6, Keys.F7 })
            {
                SelectBox(batch, false);
                var mark = marks.Single(m => m.CandidateId == batch[0]);
                OpenNoteMenu([mark], vertical.PointFor(mark));
                var command = noteMenu.Items.OfType<ToolStripMenuItem>().Single(m => m.ShortcutKeyDisplayString == key.ToString());
                command.PerformClick();
                noteMenu.Close();
                await editor.WaitForWorkAsync();
                Check(Changed(key == Keys.F6 ? CandidateStatus.Excluded : CandidateStatus.Pending), "右クリック一括 " + key);
                await TravelAsync(true);
                Check(Restored(), "右クリック後の復元 " + key);
            }
            SelectBox([batch[0]], false);
            exclude.PerformClick();
            await editor.WaitForWorkAsync();
            Check(editor.notes.Length == chart.Length - 1 && visibleCandidates[batch[0]].Status == CandidateStatus.Excluded, "パネルで1件除外");
            await TravelAsync(true);
            SelectBox([batch[0]], false);
            resetState.PerformClick();
            await editor.WaitForWorkAsync();
            Check(editor.notes.Length == chart.Length - 1 && visibleCandidates[batch[0]].Status == CandidateStatus.Pending, "パネルで1件保留");
            await TravelAsync(true);
            Check(Restored() && editor.assistUndo.Count == baseline, "全譜面の編集内容を復元");
            EndSourcesTest();
        }
    }
}
