namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task RealTestAsync(string directory, bool restore)
    {
        Size = new(1366, 768);
        var project = Path.Combine(directory, "real.json");
        if (restore)
        {
            testProjectPicker = save => save ? null : project;
            await ShortcutAsync(Keys.Control | Keys.O);
            var saved = StudyJson.ReadProject(project);
            if (Unsaved || !notes.SequenceEqual(saved.Notes) || bpm.Value != saved.Bpm || assist.Grid != saved.ChartAssist!.Grid
                || !assist.Candidates.SequenceEqual(saved.ChartAssist.Candidates)
                || System.Text.Json.JsonSerializer.Serialize(assist.Runs) != System.Text.Json.JsonSerializer.Serialize(saved.ChartAssist.Runs)
                || originalPath != StudyJson.ResolvePath(project, saved.OriginalPath)
                || stems.Single().Spec.Path != StudyJson.ResolvePath(project, saved.Stems!.Single().Path))
                throw new InvalidOperationException("復元不一致 " + status.Text);
            var package = await ExportAsync(directory, true);
            StudyJson.Save(Path.Combine(directory, "export.json"), new
            {
                package.Path,
                package.Notes,
                package.Verification,
                bytes = Directory.GetFiles(package.Path, "*", SearchOption.AllDirectories).Sum(x => new FileInfo(x).Length)
            });
            return;
        }
        var samples = Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "../../_sample_wav"));
        await LoadWavAsync(Path.Combine(samples, "LazySong.wav"), false);
        await RegisterWavsAsync([Path.Combine(samples, "1_LazySong_(Other).wav")]);
        ShowAssistPanel(stemId: stems.Single().Spec.Id, vertical: true);
        await assistPanel!.RealAsync(directory);
        testProjectPicker = save => save ? project : null;
        await ShortcutAsync(Keys.Control | Keys.S);
        if (Unsaved || !File.Exists(project)) throw new InvalidOperationException(status.Text);
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task RealAsync(string directory)
        {
            var track = SelectedSource;
            var estimate = await Task.Run(() => BeatTools.Analyze(raw)) ?? throw new InvalidOperationException("周期なし");
            var align = await Task.Run(() => AlignmentAnalysis.Estimate(raw, track.Raw, raw.Extent, 0, raw.FramesFromMs(250)));
            void Save(string name, object data) => StudyJson.Save(Path.Combine(directory, name + ".json"), data);
            Save("analysis", new { estimate, align, raw.Rate, raw.Channels, raw.Frames, track.RawTimelineOffset });
            async Task Play(int mode, int at)
            {
                await PlayChartAsync(mode, at);
                for (int i = 0; i < 120 && !editor.output.Started; i++) await Task.Delay(20);
                if (!editor.output.Started || editor.timelinePreview?.Range.Start != at ||
                    (mode == 1 && editor.timelinePreview.Track != track.Raw))
                    throw new InvalidOperationException("再生 " + mode + " " + chartPlaying.Text);
                await Task.Delay(400);
                editor.StopPlayback();
            }
            await Play(0, 0);
            await Play(0, raw.Rate * 12);
            await Play(1, 0);
            editor.wave.Select(raw.Extent);
            UseWaveRange();
            await AnalyzeAsync();
            var all = editor.assist.Candidates;
            if (all.Length != 239) throw new InvalidOperationException("解析 " + feedback.Text);
            Save("detected", all);
            SetVerticalWindow(0);
            CaptureControl(editor, Path.Combine(directory, "candidates.png"));
            foreach (var c in new[] { 1, 8, 120, 207 }.Select(id => all.Single(c => c.Id == id)))
            {
                var clip = PrepareNote(c, null)!;
                var native = NativeContext(clip);
                var dir = Path.Combine(directory, "note-" + c.Id);
                WriteAuditionFiles(dir, clip, native, true, 1, raw);
                if (c.Id == 8)
                {
                    var next = all.Where(x => x.Onset > c.Onset).Min(x => x.Onset);
                    var options = new List<object>();
                    foreach (int extra in new[] { 0, 50, 100 })
                    {
                        var end = Math.Min(next, c.Cut.End + raw.FramesFromMs(extra));
                        var test = c with { Cut = new(c.Cut.Start, end) };
                        var sound = ChartAssist.Preview(clip.Source, test);
                        var padded = PreviewAudio.PadClip(sound, clip.Gain(true), 1);
                        if (extra > 0) PreviewAudio.WriteDevicePcm(Path.Combine(dir, $"C-plus-{extra}ms.wav"), padded);
                        double energy = sound.Samples.Sum(x => (double)x * x);
                        options.Add(new { extra, next, end, energy, level = PreviewAudio.Measure(sound) });
                    }
                    Save("tail-8", options);
                }
                await PlaySelectionAsync(c.Id, false, clip, null);
                if (trial.Diagnostics?.Saw("first-nonzero-pcm") != true) throw new InvalidOperationException("試聴信号なし " + c.Id);
                StopTrial();
            }
            var ids = all.Take(4).Select(x => x.Id).ToArray();
            selection.Clear();
            selection.UnionWith(ids);
            ShowSelection();
            await ExerciseFunctionKeysAsync(ids);
            await AdoptAsync(all.Skip(4).Where((_, i) => i % 3 != 2).Take(140).Select(x => x.Id).ToHashSet());
            var before = editor.notes;
            secondsView.Value = 4;
            SetVerticalWindow(0);
            foreach (var index in new[] { 0, 1 })
            {
                var mark = marks.Single(m => m.CandidateId == ids[index]);
                var dest = vertical.PointFor(mark with { Lane = index == 0 ? 5 : 6 });
                vertical.BeginGesture(vertical.PointFor(mark), MouseButtons.Left, Keys.None);
                vertical.MoveGesture(dest);
                vertical.EndGesture(dest);
                await editor.WaitForWorkAsync();
            }
            var manual = editor.notes;
            if (before.Zip(manual).Count(z => z.First.Lane != z.Second.Lane) != 2) throw new InvalidOperationException("ドラッグ " + feedback.Text + " " + string.Join(",", manual.Take(4).Select(x => x.Lane)));
            vertical.Focus();
            await editor.ShortcutAsync(Keys.Control | Keys.Z);
            if (manual.SequenceEqual(editor.notes)) throw new InvalidOperationException("取消");
            await editor.ShortcutAsync(Keys.Control | Keys.Y);
            adoptedFocus.Checked = true;
            if (marks.Length != manual.Length) throw new InvalidOperationException("表示");
            await Play(2, 0);
            adoptedFocus.Checked = false;
            var original = editor.assist;
            var attacks = Attacks(original);
            var rows = new List<object>();
            foreach (var style in Enum.GetValues<ArrangementStyle>())
                foreach (int size in new[] { 4, 8, 16, 32 })
                {
                    if (size == 32 && (int)style < 3) continue;
                    var plan = BeatArrangement.Preview(original, manual, raw.Rate, new(estimate.Bpm, estimate.Origin, size, ArrangementScope.Both, style), sounds: attacks);
                    rows.Add(new { style = style.ToString(), bars = size / 4, plan.Moved, adoptedMoved = plan.Rows.Count(x => x.NoteId.HasValue && x.Before != x.After), plan.Adopted, plan.All, plan.Pattern, plan.Conflicts, plan.Density });
                    if (plan.Adopted.Total != 144 || plan.Adopted.ManualProtected != 2 || plan.Rows.Any(x => !x.Eligible && x.Before != x.After))
                        throw new InvalidOperationException("手動保護または採用件数");
                    if (plan.Conflicts > 0) throw new InvalidOperationException("同時押し");
                    if (size == 8 && style is ArrangementStyle.Pattern or ArrangementStyle.Spread or ArrangementStyle.Hybrid)
                    {
                        var proposal = plan.Apply(original, manual);
                        if (proposal.Notes[0] != manual[0] || proposal.Notes[1] != manual[1] ||
                            proposal.Notes.Zip(manual).Any(z => (z.First with { Lane = z.Second.Lane }) != z.Second))
                            throw new InvalidOperationException("時刻または保護対象が変化しました");
                        var folder = Directory.CreateDirectory(Path.Combine(directory, style.ToString())).FullName;
                        var loaded = editor.stems;
                        var settings = editor.applied;
                        var title = editor.song.Text;
                        var exported = await Task.Run(() =>
                        {
                            var mix = Reconstructor.BuildStems(raw, loaded, settings.UseFullMix, proposal.Notes, settings.Levels);
                            return ChartExport.Write(folder, title, estimate.Bpm, mix, loaded.Select(s => s.Spec).ToArray(), true);
                        });
                        if (PlayerPackage.ReadAndValidate(exported.Path).Notes.Length != 144) throw new InvalidOperationException("出力件数");
                        StudyJson.Save(Path.Combine(folder, "export.json"), new { exported.Path, exported.Verification, proposal.Notes });
                    }
                }
            Save("patterns", rows);

            Exception? failure = null;
            await ArrangeAsync(async window =>
            {
                try
                {
                    var fields = window.Controls[0].Controls.Cast<Control>().SelectMany(x => x.Controls.Cast<Control>()).ToArray();
                    var estimateButton = fields.OfType<Button>().Single(x => x.Text == "原曲から推定");
                    estimateButton.PerformClick();
                    for (int i = 0; i < 200 && !estimateButton.Enabled; i++) await Task.Delay(50);
                    if (fields.OfType<NumericUpDown>().First().Value != estimate.Bpm) throw new InvalidOperationException("推定失敗");
                    fields.OfType<CheckBox>().Single(x => x.Text == "拍音").Checked = true;
                    var listen = fields.OfType<Button>().Single(x => x.Text == "原曲を聴く");
                    listen.PerformClick();
                    for (int i = 0; i < 100 && !listen.Enabled; i++) await Task.Delay(50);
                    await Task.Delay(900);
                    if (listen.Text != "原曲を停止") throw new InvalidOperationException("拍音再生失敗");
                    CaptureControl(window, Path.Combine(directory, "tempo.png"));
                    var toggle = fields.OfType<Button>().Single(x => x.Text == "半分で比較");
                    foreach (decimal tempo in new[] { 87.49m, 174.97m })
                    {
                        toggle.PerformClick();
                        for (int i = 0; i < 100 && !listen.Enabled; i++) await Task.Delay(50);
                        await Task.Delay(900);
                        if (listen.Text != "原曲を停止" || fields.OfType<NumericUpDown>().First().Value != tempo)
                            throw new InvalidOperationException("テンポ比較 " + tempo);
                        if (tempo < 100) CaptureControl(window, Path.Combine(directory, "half.png"));
                    }
                    fields.OfType<Button>().Single(x => x.Text == "ここを第1拍に").PerformClick();
                    if (fields.OfType<NumericUpDown>().Last().Value < 200) throw new InvalidOperationException("第1拍指定");
                }
                catch (Exception ex) { failure = ex; }
                finally { window.DialogResult = DialogResult.Cancel; }
            });
            if (failure != null) throw failure;
            if (original != editor.assist) throw new InvalidOperationException("試聴だけで変更されました");
            await ArrangeAsync(window =>
            {
                var controls = window.Controls[0].Controls.Cast<Control>().SelectMany(x => x.Controls.Cast<Control>()).ToArray();
                controls.OfType<ComboBox>().First().SelectedIndex = 2;
                controls.OfType<NumericUpDown>().First().Value = estimate.Bpm;
                controls.OfType<NumericUpDown>().Last().Value = estimate.Origin * 1000m / raw.Rate;
                var scroll = window.Controls[0].Controls.OfType<Panel>().SelectMany(x => x.Controls.OfType<VScrollBar>()).Single();
                scroll.Value = 0;
                CaptureControl(window, Path.Combine(directory, "beat.png"));
                scroll.Value = 1200;
                foreach (int style in new[] { 3, 4, 5 })
                {
                    controls.OfType<ComboBox>().ElementAt(1).SelectedIndex = style;
                    CaptureControl(window, Path.Combine(directory, $"style-{style}.png"));
                }
                scroll.Value = 3200;
                CaptureControl(window, Path.Combine(directory, "comparison.png"));
                var button = controls.OfType<Button>().Single(x => x.Text == "この配置を採用");
                if (button.Enabled) button.PerformClick(); else window.Close();
            });
            var changed = editor.notes;
            if (changed.SequenceEqual(manual) || changed[0] != manual[0] || changed[1] != manual[1] ||
                !changed.Zip(manual).All(z => (z.First with { Lane = z.Second.Lane }) == z.Second))
                throw new InvalidOperationException("配置 " + feedback.Text);
            vertical.Focus();
            await editor.ShortcutAsync(Keys.Control | Keys.Z);
            if (!manual.SequenceEqual(editor.notes) || !editor.assist.Candidates.SequenceEqual(original.Candidates)) throw new InvalidOperationException("配置取消");
            await editor.ShortcutAsync(Keys.Control | Keys.Y);
            if (!changed.SequenceEqual(editor.notes)) throw new InvalidOperationException("再配置");
        }
    }
}
