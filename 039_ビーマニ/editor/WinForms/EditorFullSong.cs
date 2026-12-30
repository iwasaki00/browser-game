namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed class FullSongDialog : Form
    {
        private readonly EditorForm editor;
        private readonly SectionProject project;
        private readonly ComboBox boundaries = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 270 };
        private readonly ComboBox encoding = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 270 };
        private readonly NumericUpDown position;
        private readonly NumericUpDown length = Number(1, 15, 4, 1);
        private readonly Label status = Info("全曲用の背景とキー音を書き出し、境界を比較できます。", 805);
        private readonly TextBox summary = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical };
        private string? folder;
        private string? logPath;
        private bool busy;

        internal FullSongDialog(EditorForm editor, SectionProject project)
        {
            this.editor = editor;
            this.project = project;
            Text = "FULL SONG PLAYBACK LAB | 全曲編集・境界比較";
            ClientSize = new(930, 595);
            MinimumSize = new(760, 440);
            StartPosition = FormStartPosition.CenterParent;
            editor.RememberWindow(this);
            var seconds = (project.GameLength?.Frames??project.Original.Frames) / (decimal)project.Original.Rate;
            position = Number(0, seconds, 0, 3);
            encoding.Items.AddRange(["単一PCM16 WAV（40 MiBまで）", "30秒チャンク（長時間曲）"]);
            encoding.SelectedIndex = seconds > AudioTrack.MaxSeconds || seconds * project.Original.Rate * project.Original.Channels > AudioTrack.MaxSamples || seconds * project.Original.Rate * project.Original.Channels * 2 + 1024 > 40 * 1024 * 1024 ? 1 : 0;
            foreach (var frame in project.Sections.Where(section => section.State.Notes.Length > 0)
                .SelectMany(section => new[] { section.Start, section.End }).Select(f=>f-(project.GameLength?.Start??0)).Where(f=>f>=0 && f<=seconds*project.Original.Rate).Distinct().Order()) boundaries.Items.Add(frame / (decimal)project.Original.Rate);
            boundaries.SelectedIndexChanged += (_, _) => { if (boundaries.SelectedItem is decimal value) position.Value = value; };
            if (boundaries.Items.Count > 1) boundaries.SelectedIndex = 1;
            var root = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new(12), ColumnCount = 1, RowCount = 7 };
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.RowStyles.Add(new(SizeType.Percent, 100));
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.Controls.Add(Heading($"{project.Title}   {seconds:F2} 秒 ／ {project.Sections.Count(section => section.State.Notes.Length > 0)} 編集区間"), 0, 0);
            root.Controls.Add(Buttons(encoding, Action("全曲プレイ用に書き出し", Export), Action("出力済みの曲を開く", OpenPackage)), 0, 1);
            root.Controls.Add(status, 0, 2);
            root.Controls.Add(summary, 0, 3);
            root.Controls.Add(Buttons(Field("境界（ゲーム秒）", boundaries), Field("試聴中心（秒）", position), Field("ループ長（秒）", length)), 0, 4);
            root.Controls.Add(Buttons(Action("手動ログを選ぶ", ChooseLog), Action("原曲・背景・オート・手動を比較", Compare)), 0, 5);
            root.Controls.Add(Info("試聴はゲーム使用範囲の先頭を0秒として指定します。手動はWebで保存した演奏ログの収録範囲で比較できます。", 805), 0, 6);
            Controls.Add(root);
            summary.Text = string.Join(Environment.NewLine, project.Sections.OrderBy(section => section.Start).Select(section =>
                $"{section.Name}   {section.Start / (double)project.Original.Rate:F3}～{section.End / (double)project.Original.Rate:F3}秒   {section.State.Notes.Length}ノート"));
        }

        private Button Action(string title, Func<Task> action)
        {
            var button = ButtonFor(title);
            button.Click += async (_, _) =>
            {
                if (busy) return;
                busy = true;
                try { await action(); }
                catch (Exception error) { status.Text = error.Message; }
                finally { busy = false; }
            };
            return button;
        }

        private async Task Export()
        {
            using var options=new WebExportDialog(project.Title);
            if (options.ShowDialog(this) != DialogResult.OK) return;
            var split = encoding.SelectedIndex == 1;
            var format=options.Format;
            var parent=options.Destination;
            WebFiles? files=null;
            await editor.WithSectionProgressAsync("全曲の背景とキー音を書き出し", async (progress, token) =>
            {
                var output = await Task.Run(() => WebOutput.Write(parent,format,dir=>
                    FullSong.Write(dir, project, editor.sectionCache, split, progress, token),r=>r.Path,token), token);
                files=output.Files;
                ShowResult(output.Result with{Path=files.Package});
                editor.OnDelivered(files);
            });
            using var complete=editor.ExportComplete(files!);
            complete.ShowDialog(this);
        }

        internal void ShowResult(FullSong.Result result)
        {
            folder = result.Path;
            logPath = null;
            status.Text = $"出力完了　{result.Chunks} WAV ／ {result.Notes}ノート ／ {(result.Bytes / 1048576d):F1} MiB";
            summary.Text = $"{result.Path}\r\n全曲オートと原曲　最大 {result.Maximum:E3} ／ RMS {result.Rms:E3} ／ ±1超 {result.Clipped}\r\n\r\n"
                + string.Join("\r\n", result.Boundaries.Select(item => $"{item.Sample / (double)project.Original.Rate:F3}秒　最大 {item.AutoMaximum:E3} ／ RMS {item.AutoRms:E3}"
                    + $" ／ 原曲→背景RMS {item.OriginalRms:F4}→{item.BackgroundRms:F4} ／ 境界ステップ差 {item.ExcessStep:E3} ／ 余韻 {item.Tails}件"));
        }

        private async Task OpenPackage()
        {
            using var picker = new FolderBrowserDialog { Description = "全曲の song.json が入ったフォルダ" };
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            await Task.Run(() => VerifyGrid(PlayerPackage.ReadAndValidate(picker.SelectedPath)));
            folder = picker.SelectedPath;
            logPath = null;
            status.Text = "全曲パッケージを開きました。";
            summary.Text = folder;
        }

        private Task ChooseLog()
        {
            using var picker = new OpenFileDialog { Filter = "演奏ログ (*.json)|*.json" };
            if (picker.ShowDialog(this) == DialogResult.OK) { logPath = picker.FileName; status.Text = $"手動ログ　{Path.GetFileName(logPath)}"; }
            return Task.CompletedTask;
        }

        private void VerifyGrid(PlayerPackage.Manifest song)
        {
            if (song.Version != 3 || project.DemoOriginal || project.OriginalPath is null || song.SampleRate != project.Original.Rate
                || song.Channels != project.Original.Channels || song.GameLength!=project.GameLength || song.DurationSamples != (project.GameLength?.Frames??project.Original.Frames)
                || song.SourceFingerprint is { } fingerprint && WebReplay.Fingerprint(project.OriginalPath) != fingerprint
                || !song.Sections!.Select(item => item.Id).ToHashSet().SetEquals(project.Sections.Where(item => item.State.Notes.Length > 0 && (project.GameLength is not {} game || item.Start<game.End && item.End>game.Start)).Select(item => item.Id)))
                throw new InvalidDataException("このプロジェクトから書き出した全曲パッケージを選んでください。");
        }

        private async Task Compare()
        {
            var package = folder ?? throw new InvalidOperationException("先に全曲を出力するか、出力済みの曲を開いてください。");
            var rate = project.Original.Rate;
            var center = (long)Math.Round(position.Value * rate);
            var half = (int)Math.Round(length.Value * rate / 2);
            var first = Math.Max(0, center - half);
            var frames = (int)(Math.Min(project.GameLength?.Frames??project.Original.Frames, center + half) - first);
            var take = logPath;
            var window = await Task.Run(() => WebOutput.WithFolder(package,path=>
            {
                var song = PlayerPackage.ReadAndValidate(path);
                VerifyGrid(song);
                Dictionary<int, int>? manual = null;
                IEnumerable<WebReplay.FreeSound>? extras=null;
                if (take is not null)
                {
                    var info = WebReplay.Inspect(take, path);
                    if (info.Take.StartFrame > first || info.Limit < first + frames)
                        throw new InvalidDataException("手動ログが選択した試聴範囲を収録していません。範囲を変更してください。");
                    extras=info.Take.Inputs.SelectMany(i=>i.FreeSounds??[]);
                    manual = info.Take.Inputs.SelectMany(input => input.Sounds).ToDictionary(sound => sound.NoteId, sound => sound.ScheduledFrame);
                }
                return FullSong.ReadWindow(path, song, project.OriginalPath!, first, frames, manual, extras);
            }));
            var raw = window.Original;
            var choices = new List<Audition> { new("A 原曲", raw), new("B 全曲背景", window.Background), new("C 全曲オート", window.Auto) };
            if (window.Manual is { } recorded) choices.Add(new("D 手動演奏ログ", recorded));
            var data = project.Bind(project.Find(project.Active)) with { Frames = frames, Range = raw.Extent, Notes = [], ChartAssist = null };
            var stats = new Reconstruction(raw, window.Background, window.Auto, [], 0, 0).Compare(raw.Extent);
            using var dialog = new CompareDialog(choices, data, stats, null, null, [], default, "全曲パッケージ", raw.Name,
                variantCaption: $"ゲーム {first / (double)rate:F3}～{(first + frames) / (double)rate:F3} 秒。再生時刻はこの抜粋の相対位置です。"
                    + (window.Manual is null ? "\nD は全曲編集画面の「手動ログを選ぶ」で、この区間を含むWeb演奏ログを指定すると比較できます。" : ""));
            editor.RememberWindow(dialog);
            dialog.ShowDialog(this);
        }
    }

    internal async Task RunFullSongSmokeAsync(string directory)
    {
        var results = new List<object>();
        foreach (var duration in new[] { 120, 300 })
        {
            var project = SectionProject.Read(Path.Combine(directory, duration.ToString(), "project.json"));
            var cache = new SectionAudioCache();
            using var process = System.Diagnostics.Process.GetCurrentProcess();
            var clock = System.Diagnostics.Stopwatch.StartNew();
            var result = await Task.Run(() => FullSong.Write(directory, project, cache, duration == 300));
            var elapsed = clock.Elapsed.TotalMilliseconds;
            process.Refresh();
            results.Add(new { duration, elapsed, workspace = process.WorkingSet64, processPeak = process.PeakWorkingSet64, cache.Bytes, Result = result });
            if (duration == 300)
            {
                using var dialog = new FullSongDialog(this, project);
                dialog.ShowResult(result);
                dialog.Shown += (_, _) => { CaptureControl(dialog, Path.Combine(directory, "full-editor.png")); dialog.Close(); };
                dialog.ShowDialog(this);
            }
        }
        StudyJson.Save(Path.Combine(directory, "full-results.json"), results);
    }
}
