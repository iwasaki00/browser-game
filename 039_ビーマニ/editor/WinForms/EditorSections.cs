using System.Runtime.ExceptionServices;
using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button sectionManager = ButtonFor("区間一覧");
    private readonly Label sectionPosition = Info("");
    private SectionAudioCache sectionCache = new();
    private SectionProject? sectionProject;
    private (double PeaksMs, double ReconstructMs) sectionCompute;
    private double sectionReadMs;

    private async Task ShowSectionsAsync()
    {
        if (busy) return;
        StopPlayback();
        if (settingsDirty && sectionProject is not null)
        {
            SetStatus("区間を切り替える前に「処理設定を反映」を押してください。", true);
            return;
        }
        if (sectionProject is { } project) sectionProject = project.Capture(CaptureProject());
        using var dialog = new SectionsDialog(this);
        RememberWindow(dialog);
        dialog.ShowDialog(this);
        if (CurrentLesson?.Id == "sections" && sectionProject is not null) RecordTutorial("sections");
        SynchronizeButtons();
        await Task.CompletedTask;
    }

    private void ShowActiveSection()
    {
        var entry = sectionProject?.Find(sectionProject.Active);
        sectionManager.Text = entry is null ? "区間一覧" : $"区間一覧 ({sectionProject!.Sections.Length})";
        ShowAbsoluteSelection();
        if (entry is not null)
        {
            var warning = sectionProject!.Warnings(entry.Id).FirstOrDefault();
            SetStatus($"{entry.Name} を編集中。波形・判定位置は区間内の相対時刻です。{warning}");
        }
        SynchronizeButtons();
    }

    private void ShowAbsoluteSelection()
    {
        if (sectionProject is not { } project) { sectionPosition.Text = ""; return; }
        var entry = project.Find(project.Active);
        var from = entry.ToOriginal(wave.Selection.Start);
        var to = entry.ToOriginal(wave.Selection.End);
        sectionPosition.Text = $"{entry.Name} ／ 原曲の選択位置 {from / (double)project.Original.Rate:F3}～{to / (double)project.Original.Rate:F3} 秒";
    }

    private async Task OpenSectionAsync(SectionProject next, IProgress<string> progress, CancellationToken token)
    {
        var entry = next.Find(next.Active);
        var data = next.Bind(entry);
        var start = System.Diagnostics.Stopwatch.GetTimestamp();
        var (raw, tracks) = await Task.Run(() => sectionCache.Load(next, entry, progress, token), token);
        sectionReadMs = System.Diagnostics.Stopwatch.GetElapsedTime(start).TotalMilliseconds;
        await RestoreSectionStateAsync(data, raw, tracks, true, token, progress);
        sectionProject = next;
        RefreshAssist();
        sectionCache.RetainMedia(next);
        ShowActiveSection();
    }

    private (FrameRange Range, int? NoteId)? ReadSectionEvaluation(JsonElement entry, AudioTrack audio)
    {
        if (sectionProject is not { } sections || entry.ValueKind != JsonValueKind.Object
            || !entry.TryGetProperty("sectionOriginSample", out var origin) || origin.ValueKind != JsonValueKind.Number || !origin.TryGetInt64(out var prior))
            return EvaluationLocation.Read(entry, audio, originalPath);
        if (!entry.TryGetProperty("project", out var state) || state.ValueKind != JsonValueKind.Object
            || !state.TryGetProperty("Frames", out var length) || length.ValueKind != JsonValueKind.Number || !length.TryGetInt32(out var frames)
            || frames < 1 || frames > Array.MaxLength / audio.Channels || prior < 0 || prior > sections.Original.Frames - frames)
            return null;
        var adjusted = EvaluationLocation.Read(entry, audio, originalPath, frames);
        if (adjusted is not { } match) return null;
        var current = sections.Find(sections.Active);
        var range = new FrameRange(current.ToLocal(prior + match.Range.Start), current.ToLocal(prior + match.Range.End)).Intersect(audio.Extent);
        return range.Length > 0 ? (range, match.NoteId) : null;
    }

    private async Task AddSharedStemsAsync()
    {
        using var picker = new OpenFileDialog { Title = "全区間で参照する分離WAVを追加", Filter = "WAV (*.wav)|*.wav", Multiselect = true };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await WorkAsync("分離音源を追加しています。", () => WithSectionProgressAsync("共通の分離音源を追加する", (progress, token) =>
            RegisterSharedStemsAsync(picker.FileNames,progress,token)));
    }

    private async Task RegisterSharedStemsAsync(string[] paths, IProgress<string> progress, CancellationToken token)
    {
        if (settingsDirty) throw new InvalidOperationException("「処理設定を反映」を押してから音源を追加してください。");
        ConfirmLongAudio(paths);
        var current = sectionProject!.Capture(CaptureProject());
        var initial = await Task.Run(() => SectionProject.Create(current.OriginalPath
            ?? throw new InvalidOperationException("デモにWAVを追加するには、まず通常のWAVで区間プロジェクトを作成してください。"),
            current.Media.Where(item => !item.Demo).Select(item => item.Path!).Concat(paths).ToArray()), token);
        var newMedia = initial.Media.TakeLast(paths.Length).ToArray();
        var sourceSpecs = (initial with { Media = newMedia }).Add("仮", 0, 1).Sections[0].State.Stems!;
        var entries = current.Sections.Select(section => section with { State = section.State with
        {
            Stems = [.. section.State.Stems!, .. sourceSpecs.Select(spec => spec with { Group = $"{spec.Group} {spec.Id[..6]}" })],
        } }).ToArray();
        var next = current with { Media = [.. current.Media, .. newMedia], Sections = entries };
        var entry = next.Find(next.Active);
        var (_, tracks) = await Task.Run(() => sectionCache.Load(next, entry, progress, token), token);
        await CommitAddedStemsAsync(tracks, next, token, progress);
        ShowActiveSection();
    }

    private async Task WithSectionProgressAsync(string title, Func<IProgress<string>, CancellationToken, Task> run)
    {
        using var wait = new Form { Text = title, Width = 560, Height = 195, StartPosition = FormStartPosition.CenterParent };
        using var cancellation = new CancellationTokenSource();
        var steps = Info("準備しています。", 505);
        var cancel = ButtonFor("キャンセル");
        cancel.Click += (_, _) => { cancellation.Cancel(); cancel.Enabled = false; steps.Text = "キャンセルを待っています。"; };
        var body = Stack();
        body.Padding = new(10);
        AddRow(body, steps);
        AddRow(body, new ProgressBar { Style = ProgressBarStyle.Marquee, Width = 480 });
        AddRow(body, cancel);
        wait.Controls.Add(body);
        bool running = true;
        ExceptionDispatchInfo? failure = null;
        wait.FormClosing += (_, args) => { if (running) { args.Cancel = true; cancel.PerformClick(); } };
        wait.Shown += async (_, _) =>
        {
            try { await run(new Progress<string>(message => { if (!cancellation.IsCancellationRequested) steps.Text = message; }), cancellation.Token); }
            catch (Exception error) { failure = ExceptionDispatchInfo.Capture(error); }
            finally { running = false; wait.Close(); }
        };
        wait.ShowDialog(ActiveForm ?? this);
        failure?.Throw();
        await Task.CompletedTask;
    }

    private sealed class SectionsDialog : Form
    {
        private readonly EditorForm editor;
        private readonly DataGridView rows = new() { Dock = DockStyle.Fill, ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
            AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, RowHeadersVisible = false, MultiSelect = false, SelectionMode = DataGridViewSelectionMode.FullRowSelect };
        private readonly SectionOverview overview = new() { Dock = DockStyle.Fill };
        private readonly Label report = Info("", 950);
        private Guid? Selected => rows.CurrentRow?.Tag as Guid?;
        private SectionProject? Project => editor.sectionProject;
        private bool running;

        public SectionsDialog(EditorForm editor)
        {
            this.editor = editor;
            Text = "MULTI SECTION EDITOR | 区間一覧";
            ClientSize = new(1050, 590);
            MinimumSize = new(860, 470);
            StartPosition = FormStartPosition.CenterParent;
            AutoScaleMode = AutoScaleMode.Dpi;
            foreach (var heading in new[] { "区間名", "原曲 開始 / 終了 (秒)", "原曲 開始 / 終了 (サンプル)", "編集状態" }) rows.Columns.Add(heading, heading);
            var root = Stack();
            root.Dock = DockStyle.Fill;
            root.Padding = new(12);
            AddRow(root, Buttons(Action("新しい区間プロジェクト", New), Action("今の編集を区間化", Convert),
                Action("区間を追加", Add), Action("名前・範囲を変更", Edit), Action("複製", Copy), Action("削除", Remove), Action("この区間を開く", Switch)));
            var crest = root.RowCount++;
            root.RowStyles.Add(new(SizeType.Absolute, 148));
            root.Controls.Add(overview, 0, crest);
            var table = root.RowCount++;
            root.RowStyles.Add(new(SizeType.Percent, 100));
            root.Controls.Add(rows, 0, table);
            AddRow(root, report);
            AddRow(root, Buttons(Action("選択区間をWebへ出力", () => Export(false)), Action("全区間を一括Web出力", () => Export(true)),
                Action("全曲プレイ用に書き出し", () => CallFullSong())));
            rows.CellDoubleClick += async (_, args) => { if (args.RowIndex >= 0) await Run(Switch); };
            rows.SelectionChanged += (_, _) => UpdateStatus();
            Controls.Add(root);
            RefreshList();
        }

        private Button Action(string title, Func<Task> action)
        {
            var button = ButtonFor(title);
            button.Click += async (_, _) => await Run(action);
            return button;
        }

        private async Task Run(Func<Task> action)
        {
            if (running) return;
            running = true;
            try { await action(); }
            catch (Exception error) { report.Text = error.Message; }
            finally { running = false; }
        }

        private void RefreshList()
        {
            rows.Rows.Clear();
            overview.Project = Project;
            overview.Invalidate();
            if (Project is { } project)
            {
                foreach (var item in project.Sections.OrderBy(item => item.Start).ThenBy(item => item.Name))
                {
                    var i = rows.Rows.Add(item.Name, $"{item.Start / (decimal)project.Original.Rate:F3} / {item.End / (decimal)project.Original.Rate:F3}",
                        $"{item.Start:N0} / {item.End:N0}", $"{(project.Active == item.Id ? "編集中 · " : "")}{item.State.Notes.Length}ノート · {(item.State.ChartAssist?.Candidates.Length ?? 0)}候補 · {(item.State.Evaluations?.Length ?? 0)}評価");
                    rows.Rows[i].Tag = item.Id;
                    if (item.Id == project.Active) rows.CurrentCell = rows.Rows[i].Cells[0];
                }
            }
            UpdateStatus();
        }

        private void UpdateStatus()
        {
            if (Project is not { } project) { report.Text = "長時間WAVを扱うときは新しい区間プロジェクトを作成します。既存の編集は単一区間に変換できます。"; return; }
            var warnings = Selected is Guid id ? project.Warnings(id) : [];
            report.Text = warnings.Length == 0 ? "原曲と分離WAVは共通です。各区間を個別に編集・出力できます。"
                : string.Join("\n", warnings.Take(3)) + (warnings.Length > 3 ? $"\nほか {warnings.Length - 3}件" : "");
        }

        private SectionProject Required() => Project ?? throw new InvalidOperationException("区間プロジェクトを作成するか、今の編集を区間化してください。");
        private Task CallFullSong()
        {
            using var dialog = new FullSongDialog(editor, Required());
            dialog.ShowDialog(this);
            return Task.CompletedTask;
        }
        private Guid Picked() => Selected ?? throw new InvalidOperationException("一覧から対象区間を選んでください。");

        private async Task Open(SectionProject next)
        {
            await editor.WithSectionProgressAsync("区間を開く", (progress, token) => editor.OpenSectionAsync(next, progress, token));
            RefreshList();
        }

        private async Task New()
        {
            if (!await editor.ConfirmSwitchAsync("新しい曲に切り替えます")) return;
            using var raw = new OpenFileDialog { Title = "長時間でも読み込める原曲WAVを選ぶ", Filter = "WAV (*.wav)|*.wav" };
            if (raw.ShowDialog(this) != DialogResult.OK) return;
            using var tracks = new OpenFileDialog { Title = "共通の分離WAVを選ぶ（原曲のみの場合はキャンセル）", Filter = "WAV (*.wav)|*.wav", Multiselect = true };
            var paths = tracks.ShowDialog(this) == DialogResult.OK ? tracks.FileNames : [];
            editor.ConfirmLongAudio(paths.Prepend(raw.FileName));
            var project = await Task.Run(() => SectionProject.Create(raw.FileName, paths));
            using var range = new SectionRangeDialog(project, null);
            if (range.ShowDialog(this) == DialogResult.OK) { await Open(project.Add(range.SectionName, range.First, range.Last)); editor.projectFile=null; }
        }

        private Task Convert()
        {
            if (Project is not null || editor.original is null || editor.settingsDirty)
                throw new InvalidOperationException("通常の編集を開き、処理設定を反映してから区間に変換してください。");
            editor.sectionProject = SectionProject.FromLegacy(editor.CaptureProject());
            editor.projectFile=null;
            editor.ShowActiveSection();
            RefreshList();
            return Task.CompletedTask;
        }

        private async Task Add()
        {
            var project = Required();
            using var range = new SectionRangeDialog(project, null);
            if (range.ShowDialog(this) == DialogResult.OK) await Open(project.Add(range.SectionName, range.First, range.Last));
        }

        private async Task Edit()
        {
            var project = Required();
            var entry = project.Find(Picked());
            using var range = new SectionRangeDialog(project, entry);
            if (range.ShowDialog(this) != DialogResult.OK) return;
            var next = project.Resize(entry.Id, range.SectionName, range.First, range.Last);
            if (entry.Id == project.Active && (range.First != entry.Start || range.Last != entry.End)) await Open(next);
            else { editor.sectionProject = next; editor.ShowActiveSection(); RefreshList(); }
        }

        private Task Copy() => Open(Required().Copy(Picked()));
        private async Task Remove()
        {
            var project = Required();
            var id = Picked();
            if (MessageBox.Show(this, $"「{project.Find(id).Name}」のノート・候補・評価を区間一覧から削除しますか？", "区間を削除",
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            var next = project.Remove(id);
            if (project.Active == id) await Open(next);
            else { editor.sectionProject = next; RefreshList(); }
        }
        private Task Switch()
        {
            var project = Required();
            var id = Picked();
            return project.Active == id ? Task.CompletedTask : Open(project with { Active = id });
        }

        private async Task Export(bool all)
        {
            var project = Required();
            var ids = all ? project.Sections.Select(item => item.Id).ToArray() : [Picked()];
            if (ids.SelectMany(id => project.Warnings(id)).Any(message => message.Contains("余韻"))
                && MessageBox.Show(this, "区間外に伸びる発音があります。区間外の音は出力時に切れます。続けますか？", "区間境界と余韻",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            using var folder = new FolderBrowserDialog { Description = "Web用パッケージの出力先を選ぶ" };
            if (folder.ShowDialog(this) != DialogResult.OK) return;
            await ExportToAsync(project, ids, folder.SelectedPath);
        }

        private async Task ExportToAsync(SectionProject project, Guid[] ids, string path)
        {
            SectionExport.Item[] exports = [];
            await editor.WithSectionProgressAsync("Web用パッケージを出力する", async (progress, token) =>
            {
                exports = await Task.Run(() => SectionExport.Write(path, project, ids, editor.sectionCache, progress, token), token);
            });
            ShowExports(exports, this);
        }
    }

    internal async Task RunSectionsSmokeAsync(string directory)
    {
        var reports = new List<object>();
        SectionExport.Item[] final = [];
        var process = System.Diagnostics.Process.GetCurrentProcess();
        var quiet = new Progress<string>();
        foreach (var seconds in new[] { 210, 300 })
        {
            var folder = Path.Combine(directory, seconds.ToString());
            var root = SectionProject.Create(Path.Combine(folder, "original.wav"), [Path.Combine(folder, "test_drums.wav")]);
            var rate = root.Original.Rate;
            foreach (var count in new[] { 1, 3, 5 })
            {
                var test = root;
                var starts = seconds == 210 ? new[] { 0, 48, 90, 120, 174 } : new[] { 0, 48, 90, 180, 264 };
                foreach (var start in starts.Take(count))
                {
                    test = test.Add($"区間{test.Sections.Length + 1}", start * (long)rate, (start + 24L) * rate);
                    var entry = test.Find(test.Active);
                    var stem = entry.State.Stems!.Single();
                    var clips = Enumerable.Range(1, 47).Select(id => new ChartNote(id, (id - 1) % 6 + 1,
                        id * rate / 2, rate / 5, 96, 480, .75f, TimingOffset: -96, CutStart: id * rate / 2 - 96, SourceId: stem.Id)).ToArray();
                    test = test.Update(entry with { State = entry.State with { Notes = clips, Stems = [stem with { OffsetMs = 11.25 }] } });
                }
                sectionCache.Clear();
                GC.Collect();
                process.Refresh();
                var baseline = process.WorkingSet64;
                var maxWorkingSet = baseline;
                var loads = new List<(double Switch, double Decode, double Peaks, double Paint, double Mix)>();
                double floatMax = 0, floatRms = 0;
                var clock = System.Diagnostics.Stopwatch.StartNew();
                for (var pass = 0; pass < 2; pass++)
                foreach (var entry in test.Sections)
                {
                    clock.Restart();
                    await OpenSectionAsync(test with { Active = entry.Id }, quiet, default);
                    var switchMs = clock.Elapsed.TotalMilliseconds;
                    clock.Restart();
                    using var bitmap = new Bitmap(wave.Width, wave.Height);
                    wave.DrawToBitmap(bitmap, wave.ClientRectangle);
                    loads.Add((switchMs, sectionReadMs, sectionCompute.PeaksMs, clock.Elapsed.TotalMilliseconds, sectionCompute.ReconstructMs));
                    var comparison = mix!.Compare(original!.Extent);
                    floatMax = Math.Max(floatMax, comparison.MaxAbsoluteError);
                    floatRms = Math.Max(floatRms, comparison.RmsError);
                    process.Refresh();
                    maxWorkingSet = Math.Max(maxWorkingSet, process.WorkingSet64);
                }
                var hit = sectionCache.Hits;
                var miss = sectionCache.Misses;
                var retained = sectionCache.Bytes;
                clock.Restart();
                final = await Task.Run(() => SectionExport.Write(directory, test, test.Sections.Select(section => section.Id).ToArray(), sectionCache));
                var exportMs = clock.Elapsed.TotalMilliseconds;
                var bytes = final.Sum(item => Directory.EnumerateFiles(item.Package.Path, "*", SearchOption.AllDirectories).Sum(file => new FileInfo(file).Length));
                process.Refresh();
                maxWorkingSet = Math.Max(maxWorkingSet, process.WorkingSet64);
                reports.Add(new
                {
                    seconds, count, firstOpenMs = loads[0].Switch, firstDecodeMs = loads[0].Decode,
                    meanColdSwitchMs = loads.Take(count).Average(run => run.Switch), meanWarmSwitchMs = loads.Skip(count).Average(run => run.Switch),
                    meanWavePeaksMs = loads.Average(run => run.Peaks), meanWavePaintMs = loads.Average(run => run.Paint),
                    meanReconstructionMs = loads.Average(run => run.Mix), hit, miss, retained, baseline, maxWorkingSet, exportMs, bytes,
                    floatMax, floatRms, pcmMax = final.Max(item => item.Package.Verification.MaxVsAuto),
                    pcmRms = final.Max(item => item.Package.Verification.RmsVsAuto), pcmClipped = final.Sum(item => item.Package.Verification.Clipped),
                });
            }
        }
        var saved = Path.Combine(directory, "section-project.json");
        var current = sectionProject!.Capture(CaptureProject());
        current.Save(saved);
        var restored = SectionProject.Read(saved);
        await OpenSectionAsync(restored, quiet, default);
        if (!notes.SequenceEqual(current.Find(current.Active).State.Notes) || restored.Sections.Length != 5 || final.Length != 5)
            throw new InvalidOperationException("区間の保存・復元が一致しません。");
        using (var dialog = new SectionsDialog(this))
        {
            dialog.Shown += (_, _) => { CaptureControl(dialog, Path.Combine(directory, "section-list.png")); dialog.Close(); };
            dialog.ShowDialog(this);
        }
        CaptureControl(this, Path.Combine(directory, "section-waveform.png"));
        ShowExports(final, this, Path.Combine(directory, "section-web-export.png"));
        StudyJson.Save(Path.Combine(directory, "section-results.json"), new { Measurements = reports, Packages = final });
    }

    private static void ShowExports(SectionExport.Item[] exports, IWin32Window owner, string? screenshot = null)
    {
        using var window = new Form { Text = "Web出力 | 区間別パッケージ", ClientSize = new(900, 380), StartPosition = FormStartPosition.CenterParent };
        var root = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new(12), RowCount = 4, ColumnCount = 1 };
        root.RowStyles.Add(new(SizeType.AutoSize));
        root.RowStyles.Add(new(SizeType.Percent, 100));
        root.Controls.Add(Info($"{exports.Length}区間を書き出しました。プレイヤーでは各パッケージのフォルダを個別に開きます。", 830), 0, 0);
        root.RowStyles.Add(new(SizeType.AutoSize));
        root.RowStyles.Add(new(SizeType.AutoSize));
        var list = new DataGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
            RowHeadersVisible = false, SelectionMode = DataGridViewSelectionMode.FullRowSelect, MultiSelect = false,
            AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, BackgroundColor = SystemColors.Window };
        foreach (var header in new[] { "区間", "原曲 (秒)", "ノート", "PCM16 RMS", "出力フォルダ" }) list.Columns.Add(header, header);
        list.Columns[4].FillWeight = 260;
        foreach (var item in exports)
        {
            var index = list.Rows.Add(item.Section.Name, $"{item.Section.StartSeconds:F3}～{item.Section.EndSeconds:F3}",
                item.Package.Notes, $"{item.Package.Verification.RmsVsAuto:E3}", Path.GetFileName(item.Package.Path));
            list.Rows[index].Tag = item.Package.Path;
        }
        var path = new TextBox { Dock = DockStyle.Fill, ReadOnly = true, Text = exports[0].Package.Path, AccessibleName = "選択したパッケージの出力先" };
        list.SelectionChanged += (_, _) => { if (list.CurrentRow?.Tag is string selected) path.Text = selected; };
        var copy = ButtonFor("出力フォルダのパスをコピー");
        copy.Click += (_, _) =>
        {
            try { Clipboard.SetText(path.Text); }
            catch (System.Runtime.InteropServices.ExternalException)
            { MessageBox.Show(window, "クリップボードを使用できません。パス欄の文字列を選択してコピーしてください。"); }
        };
        var close = ButtonFor("閉じる"); close.DialogResult = DialogResult.OK;
        root.Controls.Add(list, 0, 1);
        root.Controls.Add(path, 0, 2);
        root.Controls.Add(Buttons(copy, close), 0, 3);
        window.AcceptButton = close;
        window.Controls.Add(root);
        if (screenshot is not null) window.Shown += (_, _) => { CaptureControl(window, screenshot); window.Close(); };
        window.ShowDialog(owner);
    }

    private sealed class SectionRangeDialog : Form
    {
        private readonly TextBox name = new() { Dock = DockStyle.Fill, MaxLength = 80 };
        private readonly NumericUpDown from, to;
        private readonly int rate;
        public string SectionName => name.Text.Trim();
        public long First => (long)Math.Round(from.Value * rate, MidpointRounding.AwayFromZero);
        public long Last => (long)Math.Round(to.Value * rate, MidpointRounding.AwayFromZero);

        public SectionRangeDialog(SectionProject project, EditSection? entry)
        {
            Text = "区間の名前・原曲上の範囲";
            ClientSize = new(525, 185);
            StartPosition = FormStartPosition.CenterParent;
            rate = project.Original.Rate;
            var limit = project.Original.Frames / (decimal)rate;
            var proposed = project.Sections.Select(item => item.End).DefaultIfEmpty().Max();
            if (proposed >= project.Original.Frames) proposed = 0;
            name.Text = entry?.Name ?? $"区間{project.Sections.Length + 1}";
            from = Number(0, limit, (entry?.Start ?? proposed) / (decimal)rate, 6);
            to = Number(0, limit, (entry?.End ?? Math.Min(project.Original.Frames, proposed + rate * 24L)) / (decimal)rate, 6);
            from.Increment = to.Increment = .001m;
            var fields = Stack();
            fields.Padding = new(10);
            AddRow(fields, Info($"原曲 {limit:F3} 秒 ／ {rate:N0} Hz。開始を変更しても既存ノートは原曲上の位置を保持します。", 480));
            AddRow(fields, Field("名前", name));
            AddRow(fields, Field("開始 (秒)", from));
            AddRow(fields, Field("終了 (秒)", to));
            var ok = ButtonFor("適用"); ok.DialogResult = DialogResult.OK;
            AddRow(fields, ok);
            Controls.Add(fields);
            AcceptButton = ok;
        }
    }

    private sealed class SectionOverview : Control
    {
        internal SectionProject? Project;

        public SectionOverview() { DoubleBuffered = true; AccessibleName = "原曲全体に対する区間の位置"; }

        protected override void OnPaint(PaintEventArgs args)
        {
            base.OnPaint(args);
            var g = args.Graphics;
            g.Clear(Color.FromArgb(22, 30, 42));
            g.DrawString("原曲全体", Font, Brushes.White, 12, 8);
            if (Project is not { } project || Width < 48) return;
            var width = Width - 28;
            g.DrawLine(Pens.LightGray, 14, 40, 14 + width, 40);
            for (var i = 0; i <= 4; i++)
            {
                var x = 14 + i * width / 4;
                g.DrawLine(Pens.LightGray, x, 37, x, 43);
                g.DrawString($"{project.Original.Frames * (i / 4d) / project.Original.Rate:F1}s", Font, Brushes.White, Math.Min(Width - 55, x), 44);
            }
            using var selected = new SolidBrush(Color.FromArgb(144, 219, 244));
            using var other = new SolidBrush(Color.FromArgb(81, 135, 184));
            var ordered = project.Sections.OrderBy(item => item.Start).ToArray();
            for (var i = 0; i < ordered.Length; i++)
            {
                var item = ordered[i];
                var left = 14 + (float)(width * (item.Start / (double)project.Original.Frames));
                var right = 14 + (float)(width * (item.End / (double)project.Original.Frames));
                var y = 67 + i % 4 * 18;
                g.FillRectangle(item.Id == project.Active ? selected : other, left, y, Math.Max(2, right - left), 15);
                var labelX = Math.Min(right + 2, Width - 72);
                g.DrawString(item.Name, Font, item.Id == project.Active && labelX < right ? Brushes.Black : Brushes.White, labelX, y - 1);
            }
        }
    }
}
