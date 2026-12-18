namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task TestNoteMenuAsync(string directory)
    {
        Size = new(1366, 768);
        var prior = Path.GetFullPath(Path.Combine(directory, "../v939c/real.json"));
        testProjectPicker = save => save ? null : prior;
        await ShortcutAsync(Keys.Control | Keys.O);
        if (Unsaved || notes.Length != 144 || assist.Candidates.Length != 239)
            throw new InvalidOperationException("検証譜面の復元に失敗 " + status.Text);
        ShowAssistPanel(stemId: stems.Single().Spec.Id, vertical: true);
        await assistPanel!.ExerciseMenuAsync(directory);
        testProjectPicker = save => save ? Path.Combine(directory, "real.json") : null;
        await ShortcutAsync(Keys.Control | Keys.Shift | Keys.S);
        if (Unsaved || !File.Exists(Path.Combine(directory, "real.json"))) throw new InvalidOperationException(status.Text);
    }

    private sealed partial class ChartAssistPanel
    {
        [System.Runtime.InteropServices.DllImport("user32.dll", EntryPoint="SendMessageW")]
        private static extern nint MouseMessage(nint hwnd, int message, nint buttons, nint location);

        internal async Task ExerciseMenuAsync(string directory)
        {
            var results = new List<string>();
            void Check(bool ok, string test)
            {
                if (!ok) throw new InvalidOperationException(test + " / " + feedback.Text + " / " + editor.status.Text);
                results.Add(test);
                StudyJson.Save(Path.Combine(directory,"menu-tests.json"), results);
            }
            void Image(Control c, string name, bool menu = false)
            {
                using var bitmap = new Bitmap(c.Width,c.Height);
                c.DrawToBitmap(bitmap,new(Point.Empty,c.Size));
                if (menu)
                {
                    using var popup = new Bitmap(noteMenu.Width,noteMenu.Height);
                    noteMenu.DrawToBitmap(popup,new(Point.Empty,popup.Size));
                    using var g = Graphics.FromImage(bitmap);
                    g.DrawImageUnscaled(popup, noteMenu.Left-editor.Left, noteMenu.Top-editor.Top);
                }
                bitmap.Save(Path.Combine(directory,name+".png"),System.Drawing.Imaging.ImageFormat.Png);
            }
            Point AtId(int id) => vertical.PointFor(marks.Single(m => m.CandidateId == id));
            void Click(Point p, Keys key = Keys.None)
            {
                vertical.BeginGesture(p,MouseButtons.Left,key);
                vertical.EndGesture(p);
            }
            void Right(Point p)
            {
                nint packed = p.X | (p.Y << 16);
                MouseMessage(vertical.Handle,0x204,2,packed);
                MouseMessage(vertical.Handle,0x205,0,packed);
            }
            async Task Command(Keys key)
            {
                var entry = noteMenu.Items.OfType<ToolStripMenuItem>().Single(i => i.ShortcutKeyDisplayString == key.ToString());
                if (!entry.Enabled) throw new InvalidOperationException(entry.Text);
                entry.PerformClick();
                noteMenu.Close();
                await editor.WaitForWorkAsync();
                await Task.Delay(50);
            }
            SetAdoptedFocus(false);
            filter.SelectedIndex = 0;
            tool.SelectedIndex = 0;
            SetChartFocus(false);
            RevealWorkspaceControl(playChart);
            secondsView.Value = 8;
            SetVerticalWindow(raw.Rate);
            await Task.Delay(130);
            Check(listenKeys.Visible && listenKeys.Left > playMarked.Left && listenKeys.Top == playMarked.Top
                && editor.hints.GetToolTip(listenKeys)!.Contains("HDMI") && listenKeys.Image != null,"F10・F11配置と出力注意");
            Image(transportKeys.Parent!,"panel");
            var before = editor.notes;
            var state = editor.assist.Candidates;
            var first = AtId(7);
            var last = AtId(10);
            var a = new Point((AtId(8).X+first.X)/2, first.Y-12);
            var b = new Point((AtId(2).X+last.X)/2, last.Y+12);
            Click(a);
            await editor.ShortcutAsync(Keys.F11);
            Check(Selection().Count == 0 && editor.status.Text.Contains("選んで") && !trial.Active,"空白解除・F11未選択");
            Click(last);
            Click(first, Keys.Control);
            Check(Selection().SetEquals([7,10]) && editor.selectedCount.Text=="選択：2件","Ctrl追加・選択件数");
            Image(editor,"ctrl");
            Click(first, Keys.Control);
            Check(Selection().SetEquals([10]) && focusedId==10,"Ctrl解除");
            vertical.BeginGesture(a,MouseButtons.Left,Keys.None);
            vertical.MoveGesture(b);
            var esc = Message.Create(vertical.Handle,0x100,(nint)Keys.Escape,0);
            Check(vertical.PreProcessMessage(ref esc) && !vertical.Capture && Selection().SetEquals([10]),"Escで矩形取消");
            Click(AtId(8));
            vertical.BeginGesture(a,MouseButtons.Left,Keys.Control);
            vertical.MoveGesture(b);
            vertical.EndGesture(b);
            Check(Selection().SetEquals([7,8,10]),"Ctrl矩形追加");
            vertical.BeginGesture(a,MouseButtons.Left,Keys.None);
            vertical.MoveGesture(b);
            Image(editor,"rectangle");
            vertical.EndGesture(b);
            Check(Selection().SetEquals([7,10]) && !editor.Unsaved,"矩形選択・保存状態");
            tool.SelectedIndex = 2;
            Right(first);
            await Task.Delay(150);
            Check(noteMenu.Visible && Selection().SetEquals([7,10]) && !editor.Unsaved && noteMenu.Items[0].Text!.Contains("2件")
                && Screen.FromControl(vertical).WorkingArea.Contains(noteMenu.Bounds),"右クリック選択維持・メニュー件数・配置");
            Image(editor,"context",true);
            await Command(Keys.F5);
            Check(editor.notes.Length==146 && editor.assist.Candidates.Where(c=>c.Id is 7 or 10).All(c=>c.Status==CandidateStatus.Adopted),"右クリック一括採用");
            await editor.ShortcutAsync(Keys.Control|Keys.Z);
            Check(editor.notes.SequenceEqual(before) && editor.assist.Candidates.SequenceEqual(state),"一回のCtrl+Zで復元");
            await editor.ShortcutAsync(Keys.Control|Keys.Y);
            Check(editor.notes.Length==146,"Ctrl+Yで再適用");
            await editor.ShortcutAsync(Keys.Control|Keys.Z);
            Right(first);
            await Command(Keys.F6);
            Check(editor.assist.Candidates.Count(c=>c.Status==CandidateStatus.Excluded)==2,"右クリック一括除外");
            Right(first);
            await Command(Keys.F7);
            Check(editor.assist.Candidates.SequenceEqual(state),"右クリック保留");
            tool.SelectedIndex = 0;
            Right(AtId(8));
            Check(Selection().SetEquals([8]),"右クリック単独選択");
            await Command(Keys.F11);
            await auditionWork;
            Check(feedback.Text.Contains("1件の試聴が完了"),"右クリック試聴");
            await editor.ShortcutAsync(Keys.F11);
            await auditionWork;
            Check(feedback.Text.Contains("1件の試聴が完了") && trial.Diagnostics?.Saw("first-nonzero-pcm")==true,"F11単独試聴");
            Click(last);
            Click(first,Keys.Control);
            var order = new List<string>();
            void Observe(object? sender, EventArgs args) { if (feedback.Text.Contains("発音順")) order.Add(feedback.Text); }
            feedback.TextChanged += Observe;
            var earliest = PrepareNote(visibleCandidates[7], null)!.Clip.Name;
            var later = PrepareNote(visibleCandidates[10], null)!.Clip.Name;
            await editor.ShortcutAsync(Keys.F11);
            await auditionWork;
            feedback.TextChanged -= Observe;
            Check(order.Count == 2 && order[0].StartsWith(earliest) && order[1].StartsWith(later),"選択順に依存しない発音順");
            Check(feedback.Text.Contains("2件の試聴が完了"),"F11連続試聴");
            listenKeys.PerformClick();
            await Task.Delay(120);
            await editor.ShortcutAsync(Keys.F9);
            await auditionWork;
            Check(!trial.Active && !editor.output.Active,"試聴ボタンとF9");
            await PlayChartAsync(0);
            Right(last);
            Check(editor.output.Active && noteMenu.Visible,"再生中の右クリック");
            noteMenu.Close();
            editor.TogglePlaybackPause();
            Right(first);
            Check(editor.output.Paused && noteMenu.Visible,"一時停止中の右クリック");
            await Command(Keys.F11);
            Check(!editor.output.Active && !auditionWork.IsCompleted,"一時停止から試聴へ切替");
            await PlayChartAsync(0);
            await auditionWork;
            Check(editor.output.Active && !trial.Active,"試聴から原曲へ切替");
            StopChartPlayback();
            jump.Focus();
            var msg = Message.Create(editor.Handle,0x100,(nint)Keys.F11,0);
            editor.ProcessCmdKey(ref msg, Keys.F11);
            Check(auditionWork.IsCompleted && !trial.Active,"数値入力時のF11抑止");
            vertical.Focus();
            SetAdoptedFocus(true);
            vertical.BeginGesture(a,MouseButtons.Left,Keys.None);
            vertical.MoveGesture(b);
            vertical.EndGesture(b);
            Right(first);
            Check(!noteMenu.Visible && !Selection().Overlaps([7,10]) && !TryCandidateShortcut(Keys.F5,false),"非表示ノートの誤操作防止");
            SetAdoptedFocus(false);
            secondsView.Value = 30;
            SetVerticalWindow(0);
            var dense = marks.Select(vertical.PointFor).First(p=>vertical.ClientRectangle.Contains(p) && p.Y>vertical.Header && vertical.HitItems(p).Length>=2);
            Click(a with { X = vertical.Gutter + 1 });
            Right(dense);
            var choice = noteMenu.Items.OfType<ToolStripMenuItem>().Last();
            Check(noteMenu.Visible && choice.Text!.Contains("候補"),"密集ノートの右クリック");
            choice.PerformClick();
            noteMenu.Close();
            await Task.Delay(100);
            Check(noteMenu.Visible && Selection().Count==1,"密集ノートの対象を確定");
            noteMenu.Close();
            secondsView.Value=1;
            SetVerticalWindow(marks.Single(m=>m.CandidateId==8).Frame-raw.Rate/2);
            Right(AtId(8));
            Check(noteMenu.Visible && Selection().SetEquals([8]),"1秒ズーム");
            noteMenu.Close();
            await OpenTailAsync(dialog =>
            {
                dialog.ToggleOutputHelp();
                dialog.PerformLayout();
                Image(dialog,"audio-help");
                dialog.Close();
            });
            Check(editor.notes.SequenceEqual(before) && editor.assist.Candidates.SequenceEqual(state),"選択・試聴で譜面変更なし");
        }
    }
}
