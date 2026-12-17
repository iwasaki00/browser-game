using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task RunVerticalSmokeAsync(string directory)
    {
        Directory.CreateDirectory(directory);
        const int rate = 24000;
        const int seconds = 84;
        var files = await Task.Run(() => WriteVerticalFixture(directory, rate, seconds));
        await LoadWavAsync(files[0], false);
        await RegisterWavsAsync(files[1..]);
        if (original is null || original.Frames != rate * seconds || stems.Length != 4)
            throw new InvalidOperationException("84秒・4パートを読み込めませんでした。");
        song.Text = "84秒の自作デモ";
        wave.Select(original.Extent);
        ShowAssistPanel(stemId: stems.Single(stem => stem.Spec.Path == files[1] || stem.Spec.Name.Contains("drums", StringComparison.OrdinalIgnoreCase)).Spec.Id);
        var measured = await assistPanel!.ExerciseVerticalAsync(directory);
        stemPicker.SelectedItem = stems.Single(stem => stem.Spec.Path == files[1]);
        await RemoveFocusedStemAsync(directory, dialog => { dialog.DialogResult = DialogResult.Yes; });
        if (stems.Length != 4 || notes.Length == 0)
            throw new InvalidOperationException("参照される音源の登録解除を防止できません。");
        var removable = stems.Single(stem => stem.Spec.Path == files[4]);
        stemPicker.SelectedItem = removable;
        await RemoveFocusedStemAsync(directory, dialog =>
        {
            CaptureControl(dialog, Path.Combine(directory, "stem-removal-confirm.png"));
            dialog.DialogResult = DialogResult.No;
        });
        if (stems.Length != 4) throw new InvalidOperationException("キャンセルで登録が変更されました。");
        await RemoveFocusedStemAsync(directory, dialog => { dialog.DialogResult = DialogResult.Yes; });
        var backup = Directory.GetFiles(directory, "before-stem-removal-*.json").Single();
        if (stems.Any(stem => stem.Spec.Id == removable.Spec.Id) || !File.Exists(files[4]) || StudyJson.ReadProject(backup).Stems?.Length != 4)
            throw new InvalidOperationException("登録解除後の参照、元WAV、バックアップのいずれかが不正です。");
        var expected = notes;
        var expectedCandidates = assist.Candidates;
        var project = Path.Combine(directory, "vertical-project.json");
        StudyJson.Save(project, StudyJson.RelativePaths(project, CaptureProject()));
        await RestoreProjectAsync(project);
        if (!notes.SequenceEqual(expected) || !assist.Candidates.SequenceEqual(expectedCandidates) || stems.Length != 3 ||
            stems.Any(stem => stem.Spec.Id == removable.Spec.Id))
            throw new InvalidOperationException("縦型編集後の候補とノートを復元できませんでした。");
        var result = mix!.Compare(original.Extent);
        if (result.MaxAbsoluteError > 0.000001) throw new InvalidOperationException("再構成誤差が許容値を超えました。");
        var export = await ExportAsync(directory, true);
        if (export is null || export.Notes != notes.Length || export.Verification?.MaxVsAuto > 0.0001)
            throw new InvalidOperationException("採用したノートをWeb用に書き出せませんでした。");
        StudyJson.Save(Path.Combine(directory, "vertical-result.json"), new { seconds, stems = stems.Length, measured, result, export });
    }

    private static string[] WriteVerticalFixture(string directory, int rate, int seconds, int hits = 281)
    {
        var names = new[] { "original", "drums", "bass", "guitar", "vocals" };
        var paths = names.Select(name => Path.Combine(directory, name + ".wav")).ToArray();
        var frames = rate * seconds;
        var drums = new float[frames];
        for (var hit = 0; hit < hits; hit++)
        {
            var start = rate / 2 + hit * (rate * 295 / 1000);
            for (var i = 0; i < rate / 18; i++)
            {
                var time = i / (double)rate;
                drums[start + i] = (float)(.28 * Math.Exp(-time * 90) * Math.Cos(2 * Math.PI * (75 + hit % 4 * 28) * time));
            }
        }
        var mix = (float[])drums.Clone();
        WaveFiles.WritePcm16(paths[1], new(names[1], rate, 1, drums), 1);
        for (var stem = 2; stem < paths.Length; stem++)
        {
            var samples = new float[frames];
            for (var frame = 0; frame < frames; frame++)
            {
                samples[frame] = (float)(.065 * Math.Sin(2 * Math.PI * (stem * 81d) * frame / rate));
                mix[frame] += samples[frame];
            }
            WaveFiles.WritePcm16(paths[stem], new(names[stem], rate, 1, samples), 1);
        }
        WaveFiles.WritePcm16(paths[0], new(names[0], rate, 1, mix), 1);
        return paths;
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task<object> ExerciseVerticalAsync(string directory)
        {
            Check(VerticalMode, "かんたん編集で縦型譜面が開きません。");
            byBars.Checked = true;
            Check(!waveform.Visible && editor.trackPane.Parent == TrackSlot, "縦型編集の初期配置が正しくありません。");
            var chartHeight = vertical.Height;
            var chartWidth = vertical.Width;
            toggleWave.PerformClick();
            Check(waveform.Visible && vertical.Height < chartHeight, "横波形を展開できません。");
            toggleWave.PerformClick();
            Check(!waveform.Visible && vertical.Height == chartHeight, "横波形を閉じると譜面が元の高さに戻りません。");
            cycle.Text = "1,2,3,4,5,6";
            var watch = Stopwatch.StartNew();
            await AnalyzeAsync();
            var analysisMs = watch.Elapsed.TotalMilliseconds;
            Check(marks.Length == 281 && visibleCandidates.Count == 281, $"281候補を検出できません。{feedback.Text}");
            await PlayChartAsync(2);
            Check(!editor.output.Active && feedback.Text.Contains("採用ノートがありません"), "0ノートで再生が始まりました。");
            var fourBars = verticalSpan;
            measures.SelectedIndex = 4;
            Check(verticalSpan == fourBars * 2, "4・8小節で表示範囲が変わりません。");
            SetVerticalWindow(raw.FramesFromMs(39000));
            Check(verticalStart == raw.FramesFromMs(39000), "時刻ジャンプが反映されません。");
            chartScroll.Value += chartScroll.SmallChange;
            Check(verticalStart > raw.FramesFromMs(39000), "時間軸をスクロールできません。");
            vertical.ScrollByWheel(120);
            Check(verticalStart == raw.FramesFromMs(39000), "ホイールで時間軸を戻れません。");
            measures.SelectedIndex = 3;
            SetVerticalWindow(0);
            ShowSuggestions();
            var proposed = suggestions.ToArray();
            ShowSuggestions();
            Check(proposed.Length > 0 && suggestions.SetEquals(proposed) && editor.notes.Length == 0, "採用提案に再現性がありません。");
            var first = marks.Take(5).ToArray();
            var ids = first.Select(mark => mark.CandidateId!.Value).ToArray();
            var boxFrom = new Point(3, vertical.Header + 1);
            var boxTo = new Point(vertical.Width - 1, vertical.PointFor(first[2]).Y);
            vertical.BeginGesture(boxFrom, MouseButtons.Left, Keys.None);
            vertical.MoveGesture(boxTo);
            vertical.EndGesture(boxTo);
            Check(Selection().IsSupersetOf(ids.Take(3)), "矩形選択に候補が含まれません。");
            tool.SelectedIndex = 2;
            await ClickAsync(first[1]);
            Check(visibleCandidates[ids[1]].Status == CandidateStatus.Excluded, "クリックで除外できません。");
            tool.SelectedIndex = 1;
            await ClickAsync(first[1]);
            Check(visibleCandidates[ids[1]].Status == CandidateStatus.Adopted, "除外から直接採用できません。");
            tool.SelectedIndex = 0;
            await ClickAsync(first[0]);
            await ClickAsync(first[2], Keys.Shift);
            await ClickAsync(first[4], Keys.Control);
            Check(Selection().SetEquals([ids[0], ids[1], ids[2], ids[4]]), "縦型レーンの複数選択が一致しません。");
            CaptureControl(editor, Path.Combine(directory, "function-keys.png"));
            await ExerciseFunctionKeysAsync(ids);
            CaptureControl(editor, Path.Combine(directory, "function-keys-adopted.png"));
            await SetStateAsync(CandidateStatus.Excluded, (count, affected) => count == 4 && affected == 4);
            Check(editor.notes.Length == 0, "一括除外で対応ノートを削除できません。");
            CaptureControl(editor, Path.Combine(directory, "vertical-batch.png"));
            await TravelAsync(true);
            Check(editor.notes.Length == 4, "一括除外をUndoできません。");
            await TravelAsync(false);
            Check(editor.notes.Length == 0, "一括除外をRedoできません。");
            await TravelAsync(true);
            var adopted = marks.Single(mark => mark.CandidateId == ids[1]);
            var note = editor.notes.Single(item => item.Id == adopted.NoteId);
            var toLane = note.Lane % 6 + 1;
            var origin = vertical.PointFor(adopted);
            var target = vertical.PointFor(adopted with { Lane = toLane });
            vertical.BeginGesture(origin, MouseButtons.Left, Keys.None);
            vertical.MoveGesture(target);
            vertical.EndGesture(target);
            await editor.WaitForWorkAsync();
            Check(editor.notes.Single(item => item.Id == note.Id) == note with { Lane = toLane }, "レーン移動で時刻または切り抜きが変わりました。");
            measures.SelectedIndex = 1;
            SetVerticalWindow(0);
            var moved = marks.Single(mark => mark.CandidateId == ids[1]);
            var current = vertical.PointFor(moved);
            var later = vertical.PointFor(moved with { Frame = moved.Frame + raw.Rate / 2 });
            vertical.BeginGesture(current, MouseButtons.Left, Keys.Alt);
            vertical.MoveGesture(later);
            vertical.EndGesture(later);
            await editor.WaitForWorkAsync();
            var shifted = editor.notes.Single(item => item.Id == note.Id);
            Check(shifted.Start > note.Start && shifted.Cut == note.Cut && shifted.PlaybackStart == note.PlaybackStart && shifted.Lane == toLane,
                "Alt＋ドラッグで切り抜きまたは発音位置が変わりました。");
            await TravelAsync(true);
            measures.SelectedIndex = 3;
            SetVerticalWindow(0);

            var area = VerticalPreviewRange();
            Check(area.Length < raw.Rate * 3 && area.Start < note.Start && area.End > note.Cut.End, "選択音の試聴範囲が正しくありません。");
            var originalMode = editor.output.Mode;
            for (var mode = 0; mode < 3; mode++)
            {
                previewMode.SelectedIndex = mode;
                Check(VerticalPreviewRange() == area, "試聴モード間で開始位置が変わりました。");
                await PlayVerticalRangeAsync();
                Check(editor.output.Active && editor.output.Mode == (mode == 0 ? PreviewMode.Original : mode == 1 ? PreviewMode.Background : PreviewMode.Auto),
                    $"{previewMode.Text}の出力を開始できません。");
                editor.StopPlayback();
            }
            previewMode.SelectedIndex = 0;
            loop.Checked = true;
            await PlayVerticalRangeAsync();
            var ends = 0;
            void Finished(Exception? error, long _) { if (error is null) ends++; }
            editor.output.Ended += Finished;
            try
            {
                for (var waits = 0; ends < 2 && waits < 160; waits++) await Task.Delay(35);
                Check(ends >= 2 && editor.verticalLoop?.Range == area, "同じ範囲をループ試聴できません。");
            }
            finally { editor.output.Ended -= Finished; editor.StopPlayback(); loop.Checked = false; }
            CaptureControl(editor, Path.Combine(directory, "vertical-editor.png"));
            Check(preparedNote is not null && miniature.Visible, "選んだ採用ノートのミニ波形が表示されません。");
            var noteAt = focusedId is int selectedId ? visibleCandidates[selectedId].ChartNoteId : null;
            Check(editor.mix!.Clips.Single(clip => clip.Note.Id == noteAt).Audio == preparedNote!.Clip, "採用ノートのPCMが書き出し対象と一致しません。");
            auditionBoost.Checked = false;
            Check(auditionLevels.Text.Contains("1×"), "試聴ゲイン補正を解除できません。");
            auditionBoost.Checked = true;
            previewMode.SelectedIndex = 3;
            await PlayVerticalRangeAsync();
            Check(trial.Diagnostics?.Saw("first-nonzero-pcm") == true && auditionDevice.Text.Contains("信号を供給"), "非ゼロの試聴PCMを供給できません。");
            CaptureControl(editor, Path.Combine(directory, "note-mini-wave.png"));
            var shortAudio = await ExerciseQuietAuditionAsync(directory);
            await ExerciseChartPlaybackAsync(directory);
            await ExerciseDenseAsync(directory);
            viewMode.SelectedIndex = 1;
            Check(rows.Visible && rows.RowCount == 281 && !verticalPane.Visible, "横波形と一覧表に切り替えられません。");
            viewMode.SelectedIndex = 0;
            Check(marks.Count(mark => mark.CandidateId.HasValue) == 281, "表示切り替えで候補が失われました。");

            using var bitmap = new Bitmap(vertical.Width, vertical.Height);
            var normal = MeasurePaint(281);
            const int count = 2000;
            var stress = Enumerable.Range(0, count).Select(i => new VerticalChartView.Item(i * (raw.Frames / count), i % 6 + 1, i + 1000, null, CandidateStatus.Adopted)).ToArray();
            vertical.SetChart(stress, waveform.PeaksFor(SelectedSource.Spec.Id), raw.Rate, raw.Frames, editor.assist.Grid, editor.bpm.Value);
            var heavy = MeasurePaint(count);
            Check(heavy.MaxVisible < count && heavy.MaxVisible > 1, "画面外のノートが描画対象になっています。");
            vertical.SetWindow(0, verticalSpan);
            vertical.Refresh();
            var staticPaints = vertical.ScenePaints;
            var overlayWatch = Stopwatch.StartNew();
            for (var i = 0; i < 120; i++)
            {
                vertical.SetCandidatePulses([new(1000 + i, 1)]);
                vertical.Update();
            }
            Check(vertical.ScenePaints == staticPaints, "2,000候補で発光が静止画を再描画しました。");
            RefreshVerticalChart();
            return new { candidates = 281, analysisMs, proposed = proposed.Length, chartNotes = editor.notes.Length, normal, heavy,
                chartWidth, chartHeight, windowHeight = editor.Height, pulseUpdateMs2000 = overlayWatch.Elapsed.TotalMilliseconds / 120, shortAudio };

            async Task ClickAsync(VerticalChartView.Item mark, Keys keys = Keys.None)
            {
                var point = vertical.PointFor(mark);
                vertical.BeginGesture(point, MouseButtons.Left, keys);
                vertical.EndGesture(point);
                await editor.WaitForWorkAsync();
            }

            PaintMeasurement MeasurePaint(int total)
            {
                var times = new double[60];
                var visible = 0;
                for (var i = 0; i < times.Length; i++)
                {
                    vertical.SetWindow((raw.Frames - verticalSpan) * i / (times.Length - 1), verticalSpan);
                    var timer = Stopwatch.StartNew();
                    vertical.DrawToBitmap(bitmap, new Rectangle(Point.Empty, bitmap.Size));
                    times[i] = timer.Elapsed.TotalMilliseconds;
                    visible = Math.Max(visible, vertical.LastDrawn);
                }
                return new(times.Average(), times.Max(), Math.Min(visible, total));
            }

            static void Check(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
        }

        private async Task ExerciseFunctionKeysAsync(int[] ids)
        {
            var selected = Selection();
            tool.SelectedIndex = 0;
            vertical.Focus();
            SelectVertical(marks.First(item => item.CandidateId == ids[0]), Keys.None);
            jump.Focus();
            await Press(Keys.F6);
            if (visibleCandidates[ids[0]].Status != CandidateStatus.Pending)
                throw new InvalidOperationException("数値入力中に候補が変更されました。");
            vertical.Focus();
            await Press(Keys.F6, repeat: true);
            if (visibleCandidates[ids[0]].Status != CandidateStatus.Pending)
                throw new InvalidOperationException("長押しのキーリピートで候補が変更されました。");
            await Press(Keys.F6);
            if (visibleCandidates[ids[0]].Status != CandidateStatus.Excluded)
                throw new InvalidOperationException("F6で候補を除外できません。");
            await Press(Keys.F7);
            if (visibleCandidates[ids[0]].Status != CandidateStatus.Pending)
                throw new InvalidOperationException($"F7で候補を保留に戻せません。フォーカス {vertical.Focused}/{editor.ContainsFocus}, 選択 {Selection().Count}, 操作 {resetState.Enabled}。");
            await TravelAsync(true);
            if (visibleCandidates[ids[0]].Status != CandidateStatus.Excluded)
                throw new InvalidOperationException("F7を元に戻せません。");
            await TravelAsync(false);
            selection.UnionWith(selected);
            ShowSelection();
            vertical.Focus();
            await Press(Keys.F5);
            if (editor.notes.Length != 4 || !selected.All(id => visibleCandidates[id].Status == CandidateStatus.Adopted))
                throw new InvalidOperationException("F5で複数選択を一括採用できません。");

            async Task Press(Keys key, bool repeat = false)
            {
                var message = Message.Create(editor.Handle, 0x0100, (IntPtr)key, (IntPtr)(repeat ? 1L << 30 : 0));
                editor.ProcessCmdKey(ref message, key);
                await editor.WaitForWorkAsync();
            }
        }
    }

    private sealed partial class ChartAssistPanel
    {
        private async Task ExerciseChartPlaybackAsync(string directory)
        {
            var track = SelectedSource;
            editor.stemPicker.SelectedItem = track;
            byBars.Checked = false;
            var height = vertical.Height;
            var chart = editor.notes.ToArray();
            foreach (var seconds in new[] { 1, 30 })
            {
                secondsView.Value = seconds;
                SetVerticalWindow(0);
                if (verticalSpan != raw.Rate * seconds || vertical.Height != height || !chart.SequenceEqual(editor.notes))
                    throw new InvalidOperationException("秒数ズームで譜面・高さが変更されました。");
                var marker = marks.First(item => item.CandidateId.HasValue);
                if (!vertical.HitItems(vertical.PointFor(marker)).Contains(marker)) throw new InvalidOperationException("ズーム後のクリック時刻がずれました。");
                CaptureControl(editor, Path.Combine(directory, $"zoom-{seconds}.png"));
            }
            secondsView.Value = 8;
            SetVerticalWindow(0);
            await PlayChartAsync(1);
            var selected = editor.timelinePreview;
            if (selected is null || selected.Track != track.Raw || selected.Range != track.Raw.Extent)
                throw new InvalidOperationException("選択した分離WAVの単独再生が原音と一致しません。");
            for (var i = 0; i < 50 && !editor.output.Started; i++) await Task.Delay(20);
            if (!editor.output.Started || lastPlayhead is null) throw new InvalidOperationException("確定したデバイス時刻を譜面に同期できません。");
            CaptureControl(editor, Path.Combine(directory, "stem-playing.png"));
            followMode.SelectedIndex = (int)TimelineFollow.None;
            var selectionBefore = Selection();
            for (var i = 0; i < 100 && vertical.GlowingCandidates == 0; i++) await Task.Delay(15);
            if (vertical.GlowingCandidates == 0 || !Selection().SetEquals(selectionBefore))
                throw new InvalidOperationException("発音候補が同期しないか、選択状態が変わりました。");
            CaptureControl(editor, Path.Combine(directory, "stem-candidate-glow.png"));
            for (var i = 0; i < 40 && vertical.GlowingCandidates > 0; i++) await Task.Delay(12);
            if (vertical.GlowingCandidates != 0) throw new InvalidOperationException("候補発光が減衰しません。");
            CaptureControl(editor, Path.Combine(directory, "stem-candidate-faded.png"));
            for (var i = 0; i < 40 && vertical.GlowingCandidates == 0; i++) await Task.Delay(12);
            if (vertical.GlowingCandidates == 0) throw new InvalidOperationException("次の候補が発光しません。");
            CaptureControl(editor, Path.Combine(directory, "stem-candidate-next.png"));
            var stable = (vertical.Bounds, chartPlaying.Bounds, actions.Bounds, editor.status.Bounds);
            var scenePaints = vertical.ScenePaints;
            await Task.Delay(180);
            if (vertical.ScenePaints != scenePaints) throw new InvalidOperationException("カーソル更新が譜面全体を再描画しました。");
            editor.TogglePlaybackPause();
            if (!editor.output.Paused || vertical.GlowingCandidates != 0)
                throw new InvalidOperationException("分離WAVを一時停止したときに発光を解除できません。");
            editor.TogglePlaybackPause();
            jump.Value = 12.18m;
            await JumpToAsync();
            if (editor.timelinePreview?.Range.Start != raw.FramesFromMs(12180) || vertical.GlowingCandidates != 0)
                throw new InvalidOperationException("選択音源再生中のシークで再生位置と発光を切り替えられません。");
            StopChartPlayback();
            editor.PerformLayout();
            if (stable != (vertical.Bounds, chartPlaying.Bounds, actions.Bounds, editor.status.Bounds))
                throw new InvalidOperationException("再生・一時停止・停止によってボタンの位置が変化しました。");
            editor.stemPicker.SelectedIndex = (editor.stemPicker.SelectedIndex + 1) % editor.stems.Length;
            await PlayChartAsync(1);
            if (editor.timelinePreview?.Track != editor.FocusedStem?.Raw || editor.timelinePreview?.Track == track.Raw)
                throw new InvalidOperationException("別パートのWAVへ切り替えられません。");
            await Task.Delay(680);
            if (vertical.GlowingCandidates != 0) throw new InvalidOperationException("別音源由来の候補が発光しました。");
            editor.StopPlayback();
            editor.stemPicker.SelectedItem = track;
            secondsView.Value = 1;
            SetVerticalWindow(raw.Rate);
            chartLoop.Checked = true;
            alignedStem.Checked = true;
            await PlayChartAsync(1);
            if (editor.timelinePreview is not { Loop: true, Offset: 0 } corrected || corrected.Track != track.Aligned!.Track
                || corrected.Range.Start != raw.Rate)
                throw new InvalidOperationException("補正後の音源を区間シークから再生できません。");
            var ends = 0;
            void Ended(Exception? error, long _) { if (error is null) ends++; }
            editor.output.Ended += Ended;
            try
            {
                for (var i = 0; i < 130 && (ends == 0 || vertical.GlowingCandidates == 0); i++) await Task.Delay(25);
                if (ends == 0 || vertical.GlowingCandidates == 0)
                    throw new InvalidOperationException("シークした範囲をループした後に発光しません。");
            }
            finally { editor.output.Ended -= Ended; editor.StopPlayback(); }
            chartLoop.Checked = alignedStem.Checked = false;
            followMode.SelectedIndex = (int)TimelineFollow.Smooth;
            secondsView.Value = 8;
            SetVerticalWindow(0);
            await PlayChartAsync(2);
            for (var i = 0; i < 50 && !editor.output.Started; i++) await Task.Delay(20);
            if (editor.timelinePreview is not { Mode: PreviewMode.Adopted } keyMode || !editor.output.Started
                || keyMode.Track.Samples[0] != 0 || SignalLevel.Measure(keyMode.Track.Samples).Peak == 0)
                throw new InvalidOperationException("採用ノートのみの再生ができません。");
            CaptureControl(editor, Path.Combine(directory, "keys-playing.png"));
            editor.StopPlayback();
            if (preparedNote is { } note)
                WriteAuditionFiles(Path.Combine(directory, "diagnostics"), note, NativeContext(note), boost: true, repeats: 3, raw);
            byBars.Checked = true;
            measures.SelectedIndex = 3;
            SetVerticalWindow(0);
        }
    }

    private sealed partial class ChartAssistPanel
    {
        private async Task ExerciseDenseAsync(string directory)
        {
            var old = editor.assist;
            var existing = editor.notes;
            var nearby = SelectedSourceCandidates().Skip(8).Take(3).ToArray();
            var ids = nearby.Select(item => item.Id).ToArray();
            var center = nearby[1].Judge;
            var gap = raw.Rate * 5 / 100;
            var compact = nearby.Select((item, index) => item with
            {
                Lane = 6, Judge = center + (index - 1) * gap,
                Status = index == 1 ? CandidateStatus.Excluded : CandidateStatus.Pending,
                Edited = index == 2,
            }).ToDictionary(item => item.Id);
            await editor.ApplyAssistAsync(old with { Candidates = old.Candidates.Select(item => compact.GetValueOrDefault(item.Id, item)).ToArray() });
            Reload();
            measures.SelectedIndex = 3;
            SetVerticalWindow(center - verticalSpan / 3);
            tool.SelectedIndex = 1;
            var mark = marks.Single(item => item.CandidateId == ids[1]);
            var point = vertical.PointFor(mark);
            if (!vertical.HitItems(point).Select(item => item.CandidateId).ToHashSet().IsSupersetOf(ids.Select(id => (int?)id)))
                throw new InvalidOperationException("重なりの対象候補が正しくありません。");
            vertical.BeginGesture(point, MouseButtons.Left, Keys.None);
            vertical.EndGesture(point);
            if (!denseList.Visible || editor.notes.Length != existing.Length) throw new InvalidOperationException("重なりをクリックすると候補が勝手に採用されます。");
            denseList.SelectedIndex = denseList.Items.Cast<DenseChoice>().TakeWhile(item => item.Item.CandidateId != ids[1]).Count();
            if (focusedId != ids[1] || !Selection().SetEquals([ids[1]]) || editor.notes.Length != existing.Length)
                throw new InvalidOperationException("一覧で除外済み候補を正確に選択できません。");
            CaptureControl(editor, Path.Combine(directory, "dense-picker.png"));

            measures.SelectedIndex = 0;
            var isolated = vertical.HitItems(vertical.PointFor(mark));
            if (isolated.Length != 1 || isolated[0].CandidateId != ids[1]) throw new InvalidOperationException("拡大後の候補位置が不正です。");
            var selectionBeforeAdopt = Selection();
            previewMode.SelectedIndex = 0;
            loop.Checked = true;
            await PlayVerticalRangeAsync();
            var currentLoop = editor.verticalLoop;
            if (!editor.verticalListening || currentLoop is not { } auditionState) throw new InvalidOperationException("区間試聴を開始できません。");
            var auditionRange = auditionState.Range;
            previewMode.SelectedIndex = 1;
            for (var i = 0; i < 50 && !editor.output.Active; i++) await Task.Delay(20);
            if (!editor.output.Active || editor.output.Mode != PreviewMode.Background || editor.verticalLoop?.Range != auditionRange)
                throw new InvalidOperationException("再生中に同じ区間の背景へ切り替えられません。");
            SelectVertical(marks.Single(item => item.CandidateId == ids[2]), Keys.None);
            if (editor.verticalListening || editor.output.Active || editor.verticalLoop is not null)
                throw new InvalidOperationException("候補を切り替えても前の区間音が停止しません。");
            previewMode.SelectedIndex = 3;
            var audition = PlayVerticalRangeAsync();
            for (var i = 0; i < 50 && !trial.Active && !audition.IsCompleted; i++) await Task.Delay(20);
            if (!trial.Active) throw new InvalidOperationException("候補音のループを開始できません。");
            SelectVertical(mark, Keys.None);
            await audition.WaitAsync(TimeSpan.FromSeconds(2));
            if (trial.Active || !Selection().SetEquals(selectionBeforeAdopt)) throw new InvalidOperationException("候補音の試聴が選択変更で停止しません。");
            loop.Checked = false;
            await AdoptAsync();
            if (visibleCandidates[ids[1]].Status != CandidateStatus.Adopted || editor.notes.Length != existing.Length + 1
                || visibleCandidates[ids[0]].Status != CandidateStatus.Pending)
                throw new InvalidOperationException("密集した除外済み候補を単独で採用できません。");
            await TravelAsync(true);
            ShowSuggestions();
            var confirmed = 0;
            await AdoptSuggestionsAsync(count => { confirmed = count; return false; });
            if (confirmed <= 1 || !editor.notes.SequenceEqual(existing)) throw new InvalidOperationException("提案の採用取消確認が働きません。");
            await AdoptSuggestionsAsync(count => count == confirmed);
            if (editor.notes.Length != existing.Length + confirmed || visibleCandidates[ids[1]].Status != CandidateStatus.Excluded
                || visibleCandidates[ids[2]].Status != CandidateStatus.Pending)
                throw new InvalidOperationException($"選択中の提案 {confirmed}件を一括採用できないか、手作業で決めた状態が変わりました。{feedback.Text}");
            await TravelAsync(true);
            if (!editor.notes.SequenceEqual(existing)) throw new InvalidOperationException("提案の一括採用を1回で取り消せません。");
            await TravelAsync(false);
            if (editor.notes.Length != existing.Length + confirmed) throw new InvalidOperationException("提案の一括採用をRedoできません。");
            await TravelAsync(true);
            await TravelAsync(true);
            if (!editor.assist.Candidates.SequenceEqual(old.Candidates)) throw new InvalidOperationException("重なり検証後の譜面復元に失敗しました。");
            previewMode.SelectedIndex = 0;
            tool.SelectedIndex = 0;
            measures.SelectedIndex = 3;
            SetVerticalWindow(0);
            Reload();
        }
    }

    private sealed partial class ChartAssistPanel
    {
        private async Task<object> ExerciseQuietAuditionAsync(string directory)
        {
            var file = Path.Combine(directory, "quiet-short-fixture.wav");
            var pcm = new float[4800];
            pcm[49] = 2 / 32768f;
            pcm[299] = .12f;
            WaveFiles.WritePcm16(file, new("小音量・無音・極短音の試験素材", 48000, 1, pcm), 1);
            var rawFixture = WaveFiles.Read(file);
            async Task<bool> Verify(AudioTrack fixture, FrameRange range, bool enabled)
            {
                var item = new NoteCandidate(1, "fixture", 0, 1, range.End - 1, range, .1, 1, range.Start, 0, 0, false, true);
                var cut = new NoteAudition(fixture, ChartAssist.Preview(fixture, item), range, item.Onset, 0, 0, range.Start);
                var prepared = PreviewAudio.PadClip(cut.Clip, cut.Gain(enabled), 3);
                var finished = new TaskCompletionSource<Exception?>(TaskCreationOptions.RunContinuationsAsynchronously);
                void Ended(Exception? error, long _) => finished.TrySetResult(error);
                trial.Ended += Ended;
                try
                {
                    if (!await trial.StartAsync(PreviewMode.Monitor, prepared, prepared.Extent, 1, preparedClip: true)
                        || await finished.Task.WaitAsync(TimeSpan.FromSeconds(3)) is not null) throw new InvalidOperationException("極短音のデバイス試験が失敗しました。");
                    return trial.Diagnostics?.Saw("first-nonzero-pcm") == true;
                }
                finally { trial.Ended -= Ended; trial.Stop(); }
            }
            var quiet = await Verify(rawFixture, new(45, 50), true);
            var silent = await Verify(rawFixture, new(100, 105), true);
            var shortSignal = await Verify(rawFixture, new(298, 300), false);
            var nativeFile = Path.Combine(directory, "44k1-native.wav");
            WaveFiles.WritePcm16(nativeFile, rawFixture with { Rate = 44100 }, 1);
            var native = await Verify(WaveFiles.Read(nativeFile), new(298, 300), false);
            if (!quiet || silent || !shortSignal || !native) throw new InvalidOperationException("小音量・無音・極短音のPCM供給を区別できません。");
            return new { QuietSignal = quiet, SilentSignal = silent, TwoFrameSignal = shortSignal, Native44K1Signal = native };
        }
    }

    private sealed record PaintMeasurement(double MeanMs, double MaxMs, int MaxVisible);
}
