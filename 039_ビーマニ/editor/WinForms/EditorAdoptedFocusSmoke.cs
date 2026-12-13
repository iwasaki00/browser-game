namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task RunAdoptedFocusSmokeAsync(string directory)
    {
        const int rate = 24000;
        var files = await Task.Run(() => WriteVerticalFixture(directory, rate, 84, 239));
        await LoadWavAsync(files[0], false);
        await RegisterWavsAsync(files[1..]);
        ShowAssistPanel(stemId: stems.Single(stem => stem.Spec.Path == files[1]).Spec.Id, vertical: true);
        await assistPanel!.ExerciseAdoptedFocusAsync(directory);
        var state = CaptureProject();
        var project = Path.Combine(directory, "adopted-focus-project.json");
        StudyJson.Save(project, StudyJson.RelativePaths(project, state));
        await RestoreProjectAsync(project);
        if (!notes.SequenceEqual(state.Notes) || !assist.Candidates.SequenceEqual(state.ChartAssist!.Candidates))
            throw new InvalidOperationException("再読込後の採用ノートまたは候補が一致しません。");
        var export = await ExportAsync(directory, true);
        if (export is null || PlayerPackage.ReadAndValidate(export.Path).Notes.Length != 84)
            throw new InvalidOperationException("表示フィルターによって書き出すノートが変わりました。");
        StudyJson.Save(Path.Combine(directory, "focus-result.json"), new { Candidates = 239, Adopted = 84, Pending = 155, Package = export.Path,
            Comparison = mix!.Compare(original!.Extent), export.Verification });
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task ExerciseAdoptedFocusAsync(string directory)
        {
            editor.wave.Select(raw.Extent);
            UseWaveRange();
            cycle.Text = "1,2,3,4,5,6";
            await AnalyzeAsync();
            var candidates = visibleCandidates.Values.OrderBy(item => item.Onset).ToArray();
            Verify(candidates.Length == 239, $"候補{candidates.Length}件。239件のはずです。");
            var picked = candidates.Where((_, index) => index % 3 == 0 || index >= 233).Take(84).Select(item => item.Id).ToHashSet();
            await AdoptAsync(picked);
            Verify(editor.notes.Length == 84 && editor.assist.Candidates.Count(item => item.Status == CandidateStatus.Pending) == 155,
                "採用84件・保留155件が揃いません。");
            var chart = editor.notes;
            var state = editor.assist;
            byBars.Checked = false;
            secondsView.Value = 8;
            SetVerticalWindow(raw.Rate / 4);
            var window = (verticalStart, verticalSpan);
            var pending = marks.First(item => item.CandidateId == candidates[1].Id);
            var hiddenPoint = vertical.PointFor(pending);
            var adopted = marks.First(item => item.CandidateId == candidates[0].Id);
            var bounds = (vertical.Bounds, actions.Bounds, counts.Bounds);
            CaptureControl(editor, Path.Combine(directory, "all-candidates.png"));
            selection.Clear();
            selection.Add(pending.CandidateId!.Value);
            ShowSelection();
            adoptedFocus.Checked = true;
            Verify(marks.Length == 84 && visibleCandidates.Count == 84 && marks.All(item => item.State == CandidateStatus.Adopted)
                && counts.Text.Contains("採用84件を表示中（候補155件を非表示）") && (verticalStart, verticalSpan) == window
                && ReferenceEquals(editor.assist, state) && bounds == (vertical.Bounds, actions.Bounds, counts.Bounds),
                "採用フィルターで譜面の状態・時間軸・配置が変わりました。");
            Verify(Selection().Count == 0 && !TryCandidateShortcut(Keys.F5, false) && !TryCandidateShortcut(Keys.F6, false) &&
                !TryCandidateShortcut(Keys.F7, false) && vertical.HitItems(hiddenPoint).All(item => item.CandidateId != pending.CandidateId),
                "非表示の候補が選択されるか、ファンクションキーの対象に残りました。");
            CaptureControl(editor, Path.Combine(directory, "adopted-only.png"));

            vertical.BeginGesture(hiddenPoint, MouseButtons.Left, Keys.Control);
            vertical.EndGesture(hiddenPoint);
            SelectVertical(adopted, Keys.None);
            var later = marks[2];
            SelectVertical(later, Keys.Shift);
            Verify(Selection().Count == 3 && Selection().IsSubsetOf(picked), "Shift範囲に非表示の候補が入りました。");
            vertical.BeginGesture(new Point(3, vertical.Header + 1), MouseButtons.Left, Keys.None);
            var end = new Point(vertical.Width - 1, vertical.PointFor(later).Y + 5);
            vertical.MoveGesture(end);
            vertical.EndGesture(end);
            Verify(Selection().Count == 3 && Selection().IsSubsetOf(picked), "矩形選択が表示中の候補に限定されません。");
            SelectVisible();
            Verify(Selection().SetEquals(picked), "表示分の全選択は84件に限定されません。");
            await SetStateAsync(CandidateStatus.Excluded, (count, affected) => count == 84 && affected == 84);
            Verify(editor.notes.Length == 0 && marks.Length == 0
                && editor.assist.Candidates.Count(item => item.Status == CandidateStatus.Pending) == 155, "一括除外が保留候補に影響しました。");
            playAdopted.PerformClick();
            Verify(!editor.output.Active && chartPlaying.Text == "採用ノートがありません", "空の採用ノート再生が始まりました。");
            await TravelAsync(true);
            Verify(marks.Length == 84 && editor.notes.SequenceEqual(chart), "フィルター中に一括操作を元に戻せません。");
            await TravelAsync(false);
            Verify(marks.Length == 0, "フィルター中に一括操作をやり直せません。");
            await TravelAsync(true);
            adoptedFocus.Checked = false;
            Verify(marks.Length == 239 && (verticalStart, verticalSpan) == window && editor.assist.Candidates.SequenceEqual(state.Candidates),
                "再表示で元の候補や表示範囲が戻りません。");
            filter.SelectedIndex = 3; // 除外表示を復元できることも確認
            adoptedFocus.Checked = true;
            Verify(marks.Length == 84 && !filter.Enabled, "採用専用表示が既存候補フィルターに上書きされました。");
            secondsView.Value = 4;
            Verify(verticalSpan == 4 * raw.Rate && editor.notes.SequenceEqual(chart), "ズームが譜面に影響しました。");
            SetVerticalWindow(0);
            await PlayChartAsync(0);
            Verify(AdoptedFocus && editor.timelinePreview?.Mode == PreviewMode.Original, "採用専用表示から原曲を再生できません。");
            playAdopted.PerformClick();
            for (var i = 0; i < 130 && (editor.timelinePreview?.Mode != PreviewMode.Adopted || vertical.GlowingCandidates == 0); i++)
                await Task.Delay(15);
            Verify(editor.timelinePreview is { Mode: PreviewMode.Adopted } playing && playing.Track == editor.adoptedPreview
                && editor.output.Started && vertical.GlowingCandidates > 0, "採用ノート再生・発光を確認できません。");
            CaptureControl(editor, Path.Combine(directory, "adopted-playing.png"));
            editor.TogglePlaybackPause();
            Verify(editor.output.Paused && vertical.GlowingCandidates == 0, "採用ノートを一時停止しても発光が消えません。");
            editor.TogglePlaybackPause();
            var request = editor.timelinePreview;
            adoptedFocus.Checked = false;
            Verify(filter.SelectedIndex == 3 && editor.timelinePreview == request, "表示切り替えで再生や候補フィルターが変わりました。");
            filter.SelectedIndex = 0;
            jump.Value = 12;
            await JumpToAsync();
            Verify(editor.timelinePreview is { Mode: PreviewMode.Adopted } seek && seek.Range.Start == 12 * raw.Rate, "採用ノート再生をシークできません。");
            editor.TogglePlaybackPause();
            jump.Value = 18;
            await JumpToAsync();
            Verify(editor.output.Paused && editor.timelinePreview?.Range.Start == 18 * raw.Rate && vertical.GlowingCandidates == 0,
                "シークで一時停止状態を保持できません。");
            editor.TogglePlaybackPause();
            Verify(editor.output.Active && !editor.output.Paused, "シーク後に再開できません。");
            editor.StopPlayback();
            secondsView.Value = 1;
            SetVerticalWindow(0);
            chartLoop.Checked = true;
            var ends = 0;
            void Ended(Exception? error, long _) { if (error is null) ends++; }
            editor.output.Ended += Ended;
            try
            {
                await PlayChartAsync(2);
                for (var i = 0; i < 130 && (ends == 0 || vertical.GlowingCandidates == 0); i++) await Task.Delay(25);
                Verify(ends > 0 && vertical.GlowingCandidates > 0 && editor.timelinePreview?.Range == new FrameRange(0, raw.Rate),
                    "採用ノートの範囲ループ後に発光が再開しません。");
            }
            finally
            {
                editor.output.Ended -= Ended;
                editor.StopPlayback();
                chartLoop.Checked = false;
            }
            adoptedFocus.Checked = true;

            static void Verify(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
        }
    }
}
