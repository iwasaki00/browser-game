using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task RunWorkspaceSmokeAsync(string directory, bool restoring)
    {
        var project = Path.Combine(directory, "workspace-project.json");
        if (restoring)
        {
            if (WindowState != FormWindowState.Maximized || output.Active)
                throw new InvalidOperationException("最大化・最小化後の表示を復元できません。");
            await RestoreProjectAsync(project);
            for (var i = 0; i < 75 && !assistOpen; i++) await Task.Delay(16);
            if (assistPanel?.CaptureWorkspace() is not
                {
                    Open: true, Vertical: true, Focused: true, LeftWidth: 440, Groups: 27,
                    Seconds: 8, Follow: TimelineFollow.Page, AdoptedOnly: true, CandidateFilter: 2, AudioMode: 2, Volume: 72,
                    Marker: > 0, First: > 0
                } || output.Active)
                throw new InvalidOperationException($"再起動後の画面設定が一致しません。{assistPanel?.CaptureWorkspace()}");
            resetWorkspace.PerformClick();
            if (WindowState != FormWindowState.Normal || assistPanel.CaptureWorkspace() is not
                {
                    Focused: false, Groups: 31,
                    LeftWidth: 402, Follow: TimelineFollow.Smooth, AdoptedOnly: false, Volume: 50
                })
                throw new InvalidOperationException("初期配置に戻せません。");
            CaptureControl(this, Path.Combine(directory, "workspace-reset.png"));
            StudyJson.Save(Path.Combine(directory, "workspace-restored.json"), new { Restored = true, Reset = true });
            return;
        }
        const int rate = 24000;
        var files = await Task.Run(() => WriteVerticalFixture(directory, rate, 84));
        await LoadWavAsync(files[0], false);
        await RegisterWavsAsync(files[1..]);
        var drums = stems.Single(stem => stem.Spec.Path == files[1]);
        stemPicker.SelectedItem = drums;
        ShowAssistPanel(stemId: drums.Spec.Id, vertical: true);
        var measurement = await assistPanel!.ExerciseWorkspaceAsync(directory);
        StudyJson.Save(project, StudyJson.RelativePaths(project, CaptureProject()));
        var exported = await ExportAsync(directory, true);
        StudyJson.Save(Path.Combine(directory, "workspace-result.json"), new { Measurement = measurement, Package = exported!.Path });
        WindowState = FormWindowState.Maximized;
        await Task.Delay(40);
        WindowState = FormWindowState.Minimized;
    }

    private sealed partial class ChartAssistPanel
    {
        private async Task ExerciseDesignAsync(string directory)
        {
            var size = editor.Size;
            var previous = editor.notes;
            foreach (var stage in editor.stages) stage.PerformClick();
            if (!ReferenceEquals(previous, editor.notes) || !editor.assistOpen) throw new InvalidOperationException("工程移動で編集が変化しました。");
            var minimum = editor.MinimumSize;
            editor.MinimumSize = new(900,500);
            foreach (var scale in new[] { 1.25, 1.5 })
            {
                // Logical client space at the two target scale factors, without changing the OS display.
                editor.Size = new((int)(1366 / scale), (int)(768 / scale));
                editor.PerformLayout();
                if (vertical.Height < editor.ClientSize.Height / 2 || vertical.Width < 228 || !playChart.Visible || !adopt.Visible)
                    throw new InvalidOperationException($"論理サイズ {editor.Size} で操作欄か譜面が不足 {vertical.Size}");
            }
            editor.MinimumSize = minimum;
            editor.Size = new(1920, 1080);
            leftScroll.AutoScrollPosition = Point.Empty;
            SelectVertical(marks[5], Keys.None);
            await Task.Delay(100);
            CaptureControl(editor, Path.Combine(directory, "editor-wide.png"));
            foreach (var command in new[] { playChart, stopChart, playMarked, listenKeys, adopt, exclude, resetState, analyze, notePlay, editor.exportPlayer })
                if (command.Image == null || string.IsNullOrWhiteSpace(editor.hints.GetToolTip(command))) throw new InvalidOperationException(command.Text);
            if (!editor.Explanation(adopt).Contains("候補")) throw new InvalidOperationException("無効な操作の説明がありません。");
            playMarked.Focus();
            if (!editor.status.Text.Contains("F10")) throw new InvalidOperationException("フォーカス時のヒントがありません。");
            CaptureControl(editor, Path.Combine(directory, "button-help.png"));
            Capture(editor.status, "focus-hint");
            editor.ShowHelp(null);
            Capture(transportKeys.Parent!, "transport");
            Capture(editStack, "editing");
            Capture(chartWorkspace.Panel2, "chart-inspector");
            editor.Size = new(1366, 768);
            await Task.Delay(80);
            CaptureControl(editor, Path.Combine(directory, "editor-compact.png"));
            if (vertical.Width < 400 || vertical.Height < editor.ClientSize.Height / 2) throw new InvalidOperationException("譜面領域不足");
            editor.Size = size;
            displayToggle.Checked = false;
            suggestionToggle.Checked = false;
            hideInspector.Checked = true;
            var snapshot = CaptureWorkspace();
            ApplyWorkspace(new(), false);
            ApplyWorkspace(snapshot, false);
            if (displayToggle.Checked || suggestionToggle.Checked || !hideInspector.Checked) throw new InvalidOperationException("開閉状態を復元できません。");
            ApplyWorkspace(new(), false);
            void Capture(Control control, string name)
            {
                using var picture = new Bitmap(control.Width, control.Height);
                control.DrawToBitmap(picture, new(Point.Empty, control.Size));
                picture.Save(Path.Combine(directory, name + ".png"), System.Drawing.Imaging.ImageFormat.Png);
            }
        }

        internal async Task<object> ExerciseWorkspaceAsync(string directory)
        {
            editor.wave.Select(raw.Extent);
            UseWaveRange();
            cycle.Text = "1,2,3,4,5,6";
            await AnalyzeAsync();
            var candidates = visibleCandidates.Values.OrderBy(item => item.Onset).ToArray();
            await AdoptAsync(candidates.Take(30).Select(item => item.Id).ToHashSet());
            await ExerciseDesignAsync(directory);
            var state = editor.assist;
            var left = vertical.Width;
            Verify(VerticalMode && candidates.Length == 281 && leftScroll.Left == 0 && left >= LogicalToDeviceUnits(550)
                && vertical.Height >= editor.ClientSize.Height * .65, "縦型譜面の右側表示が十分ではありません。");
            CaptureControl(editor, Path.Combine(directory, "workspace-normal.png"));
            SetChartFocus(true);
            Verify(ChartFocused && vertical.Width > left && compactKeys.Controls.Contains(playChart) && editor.assist == state,
                "集中モードの切り替えで配置か譜面が変わりました。");
            CaptureControl(editor, Path.Combine(directory, "workspace-focus.png"));
            SetChartFocus(false);
            followMode.SelectedIndex = (int)TimelineFollow.None;
            foreach (var seconds in new[] { 1, 8, 30 })
            {
                secondsView.Value = seconds;
                SetVerticalWindow(12 * raw.Rate);
                var point = new Point(16, vertical.Header + (vertical.Height - vertical.Header) * 3 / 8);
                vertical.BeginGesture(point, MouseButtons.Left, Keys.None);
                vertical.EndGesture(point);
                var expected = TimelineViewport.SampleAt((point.Y - vertical.Header) / (double)(vertical.Height - vertical.Header),
                    12 * raw.Rate, seconds * raw.Rate, raw.Frames);
                Verify(markedFrame == expected, "画面目盛りと開始サンプルが一致しません。");
            }
            secondsView.Value = 8;
            SetVerticalWindow(0);
            MarkStart(raw.Rate * 2);
            CaptureControl(editor, Path.Combine(directory, "workspace-marker.png"));
            jump.Focus();
            await Press(Keys.F8);
            Verify(!editor.output.Active, "数値欄の操作中にF8が発火しました。");
            vertical.Focus();
            var priorBounds = playChart.Bounds;
            await Press(Keys.F8);
            Verify(playChart.Bounds == priorBounds && playChart.Text.Contains("一時停止"), "F8表示の更新");
            var request = editor.timelinePreview;
            Verify(request?.Range.Start == markedFrame && editor.output.Active, "F8で指定位置から開始できません。");
            await Press(Keys.F8);
            Verify(editor.output.Paused, "F8で一時停止できません。");
            await Press(Keys.F8);
            Verify(!editor.output.Paused && editor.timelinePreview == request, "F8で同じ場所から再開できません。");

            for (var i = 0; i < 4; i++)
            {
                chartMode.SelectedIndex = i;
                MarkStart(raw.Rate * (i + 3));
                SetChartFocus(true);
                vertical.Focus();
                await Press(Keys.F10, message: 0x0104);
                Verify(editor.timelinePreview is { } started && started.Range.Start == markedFrame && started.Mode ==
                    (i switch { 0 => PreviewMode.Original, 1 => PreviewMode.Stem, 2 => PreviewMode.Adopted, _ => PreviewMode.Auto }),
                    $"F10がモード {i} のマーカーから開始しません。");
                var first = editor.timelinePreview;
                MarkStart(markedFrame!.Value + raw.Rate);
                await Press(Keys.F10);
                Verify(editor.timelinePreview?.Range.Start == markedFrame && editor.timelinePreview != first, "再生中のF10で再開できません。");
                await Press(Keys.F9);
                Verify(!editor.output.Active && markedFrame.HasValue && vertical.GlowingCandidates == 0, "F9の停止状態が不正です。");
            }
            SetChartFocus(false);
            MarkStart(0);
            var paintTimes = new List<double>();
            using var bitmap = new Bitmap(vertical.Width, vertical.Height);
            followMode.SelectedIndex = (int)TimelineFollow.Page;
            SetVerticalWindow(0);
            SetVerticalPlayhead(raw.Rate * 8 - 1);
            SetVerticalPlayhead(raw.Rate * 8);
            Verify(verticalStart == raw.Rate * 8, "8秒境界でページ送りが行われません。");
            followMode.SelectedIndex = (int)TimelineFollow.None;
            SetVerticalPlayhead(raw.Rate * 30);
            Verify(verticalStart == raw.Rate * 8, "追従なしで譜面が移動しました。");
            followMode.SelectedIndex = (int)TimelineFollow.Smooth;
            SetVerticalWindow(0);
            var prior = 0;
            await PlayChartAsync(0);
            for (var i = 0; i < 80 && !editor.output.Started; i++) await Task.Delay(16);
            Verify(editor.output.Started, "Windowsの再生クロックが進みません。");
            for (var tick = 0; tick < 100; tick++)
            {
                var frame = raw.Rate * 7 + tick * raw.Rate * 3 / 100;
                var stopwatch = Stopwatch.StartNew();
                SetVerticalPlayhead(frame);
                vertical.DrawToBitmap(bitmap, new(Point.Empty, bitmap.Size));
                paintTimes.Add(stopwatch.Elapsed.TotalMilliseconds);
                Verify(tick == 0 || verticalStart - prior <= raw.Rate * 3 / 100, "滑らかなスクロールにページ境界のジャンプがあります。");
                prior = verticalStart;
            }
            Verify(editor.output.Active && editor.output.Diagnostics?.Saw("first-nonzero-pcm") == true, "描画中に音声が不正に停止しました。");
            editor.StopPlayback();
            ApplyWorkspace(CaptureWorkspace() with
            {
                Focused = true,
                LeftWidth = 440,
                Groups = 27,
                CandidateFilter = 2,
                AdoptedOnly = true,
                Follow = TimelineFollow.Page,
                AudioMode = 2,
                Volume = 72,
                First = 3 * raw.Rate,
                Marker = 4 * raw.Rate
            },
                restorePosition: true);
            return new { Width = left, vertical.Height, MeanMs = paintTimes.Average(), MaxMs = paintTimes.Max(), Frames = paintTimes.Count };

            async Task Press(Keys key, int message = 0x0100)
            {
                var input = Message.Create(editor.Handle, message, (IntPtr)key, IntPtr.Zero);
                editor.ProcessCmdKey(ref input, key);
                for (var i = 0; i < 100 && (editor.output.Preparing || key == Keys.F10 && editor.timelinePreview?.Range.Start != markedFrame); i++)
                    await Task.Delay(15);
            }

            static void Verify(bool value, string message) { if (!value) throw new InvalidOperationException(message); }
        }
    }
}
