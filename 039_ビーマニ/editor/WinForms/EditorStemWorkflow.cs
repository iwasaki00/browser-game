using System.Drawing.Imaging;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button stemWorkflow = ButtonFor("音源分離・作成ガイド");
    private StemWorkflowState workflow = StemWorkflowState.Empty;

    private void BindWorkflowActions() => stemWorkflow.Click += async (_, _) =>
    {
        StopPlayback();
        using var dialog = new StemWorkflowDialog(this);
        dialog.ShowDialog(this);
        if (dialog.Next is { } next) await next();
    };

    private sealed class StemWorkflowDialog : Form
    {
        private readonly EditorForm editor;
        private readonly Label stage = Info("", 1100), state = Info("", 1100), metrics = Info("", 1100), songLabel = Info("", 250);
        private readonly ComboBox mode = Combo(), expected = Combo();
        private readonly TextBox method = TextField(), model = TextField(), gui = TextField(1024), cli = TextField(1024), folder = TextField(1024),
            softwareTerms = TextField(300), modelTerms = TextField(300);
        private readonly TextBox processLog = new() { Dock = DockStyle.Fill, ReadOnly = true, Multiline = true, ScrollBars = ScrollBars.Vertical };
        private readonly WaveTimeline wave = new() { Dock = DockStyle.Fill };
        private readonly DataGridView grid = new()
        {
            Dock = DockStyle.Fill, AllowUserToAddRows = false, AllowUserToDeleteRows = false, RowHeadersVisible = false, MultiSelect = false,
            SelectionMode = DataGridViewSelectionMode.FullRowSelect, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
            BackgroundColor = SystemColors.Window, AccessibleName = "分離結果一覧",
        };
        private readonly TabControl tabs = new() { Dock = DockStyle.Fill };
        private readonly Button cancel = ButtonFor("外部CLIをキャンセル");
        private readonly FlowLayoutPanel reviewActions;
        private readonly Dictionary<AudioTrack, SignalStats> levelCache = new(ReferenceEqualityComparer.Instance);
        private readonly Dictionary<string, LoadedStem> visible = new(StringComparer.Ordinal);
        private readonly System.Collections.Concurrent.ConcurrentQueue<string> cliLines = new();
        private readonly System.Windows.Forms.Timer cliTicker = new() { Interval = 150 };
        private LoadedStem[] staged = [];
        private StemReview? review;
        private LoadedStem[] prepared = [];
        private bool occupied;
        private CancellationTokenSource? cliCancel;
        public Func<Task>? Next { get; private set; }

        public StemWorkflowDialog(EditorForm editor)
        {
            this.editor = editor;
            Text = "STEM WORKFLOW | 音源分離";
            ClientSize = new(1230, 760);
            MinimumSize = new(980, 630);
            StartPosition = FormStartPosition.CenterParent;
            editor.RememberWindow(this);
            AutoScaleMode = AutoScaleMode.Dpi;
            var saved = editor.workflow;
            method.Text = saved.Details.Method;
            model.Text = saved.Details.Model;
            softwareTerms.Text = saved.Details.SoftwareTerms;
            modelTerms.Text = saved.Details.ModelTerms;
            gui.Text = saved.GuiExecutable;
            cli.Text = saved.CliExecutable;
            folder.Text = saved.OutputFolder;
            mode.Items.AddRange(["A 分離済みWAV", "B 外部GUI", "C ローカルCLIアダプター"]);
            mode.SelectedIndex = saved.Details.Tool switch { "外部GUI" => 1, "ローカルCLI" => 2, _ => 0 };
            expected.Items.AddRange(["任意のパート数", "4パート", "6パート"]);
            expected.SelectedIndex = 0;
            var root = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, Padding = new(10) };
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.RowStyles.Add(new(SizeType.Percent, 100));
            root.RowStyles.Add(new(SizeType.AutoSize));
            root.Controls.Add(stage, 0, 0);
            root.Controls.Add(tabs, 0, 1);
            root.Controls.Add(Buttons(cancel, state), 0, 2);
            Controls.Add(root);
            cancel.Visible = false;
            cancel.Click += (_, _) => cliCancel?.Cancel();
            cliTicker.Tick += (_, _) => ShowCliLines();
            FormClosing += (_, args) => { if (occupied) args.Cancel = true; };
            FormClosed += (_, _) => cliTicker.Dispose();

            var import = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1 };
            import.ColumnStyles.Add(new(SizeType.Absolute, 342));
            import.ColumnStyles.Add(new(SizeType.Percent, 100));
            var controls = Stack();
            AddRow(controls, Heading("原曲・分離方式"));
            AddRow(controls, Button("原曲WAVを選ぶ", PickOriginal));
            AddRow(controls, Button("15～30秒の実験区間を作る", MakeExcerpt));
            AddRow(controls, songLabel);
            AddRow(controls, Field("方式", mode)); AddRow(controls, Field("分離方式名", method));
            AddRow(controls, Field("モデル名", model)); AddRow(controls, Field("ソフトの利用条件", softwareTerms)); AddRow(controls, Field("モデルの利用条件", modelTerms));
            AddRow(controls, Field("想定パート数", expected));
            AddRow(controls, Buttons(Button("WAVを選ぶ", PickWavs), Button("結果フォルダを開く", PickResults)));
            AddRow(controls, Info("WAVの分類はファイル名からの候補です。「音源設定」で確認・修正できます。", 290));
            import.Controls.Add(ScrollPane(controls), 0, 0);
            var tools = Stack();
            AddRow(tools, Heading("外部ツール"));
            AddRow(tools, Field("外部GUI (.exe)", gui)); AddRow(tools, Buttons(Button("GUIのパスを選ぶ", () => PickExe(gui)), Button("外部GUIを起動", LaunchGui)));
            AddRow(tools, Info("GUIで分離・WAV出力を行い、曲ごとの出力フォルダを開きます。", 650));
            AddRow(tools, Field("CLIアダプター (.exe)", cli)); AddRow(tools, Button("CLIのパスを選ぶ", () => PickExe(cli)));
            AddRow(tools, Field("CLI出力先", folder));
            AddRow(tools, Buttons(Button("出力先を選ぶ", PickOutput), Button("設定を保持", () => Call(PersistDetails)), Button("ローカルCLIを実行", RunCli)));
            AddRow(tools, Info("CLIは所定の引数を受け取るローカルアダプター用です。利用条件とローカルモデルは事前に確認してください。", 650));
            var right = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2 };
            right.RowStyles.Add(new(SizeType.Percent, 68));
            right.RowStyles.Add(new(SizeType.Percent, 32));
            right.Controls.Add(ScrollPane(tools), 0, 0);
            right.Controls.Add(processLog, 0, 1);
            import.Controls.Add(right, 1, 0);
            AddTab("1–3  分離結果を取り込む", import);

            grid.Columns.Add(new DataGridViewCheckBoxColumn { HeaderText = "登録", FillWeight = 35, SortMode = DataGridViewColumnSortMode.NotSortable });
            foreach (var (label, width) in new (string, float)[] { ("音源名", 170), ("分類 / グループ", 105), ("形式", 118), ("長さ", 55), ("Hz / ch", 72),
                ("RMS / ピーク", 82), ("分離方式", 108), ("補正 ms", 70), ("状態", 74) })
                grid.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = label, FillWeight = width, ReadOnly = true, SortMode = DataGridViewColumnSortMode.NotSortable });
            grid.CurrentCellDirtyStateChanged += (_, _) => { if (grid.IsCurrentCellDirty) grid.CommitEdit(DataGridViewDataErrorContexts.Commit); };
            var check = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4 };
            check.RowStyles.Add(new(SizeType.Percent, 58));
            check.RowStyles.Add(new(SizeType.Percent, 42));
            check.RowStyles.Add(new(SizeType.AutoSize));
            check.RowStyles.Add(new(SizeType.AutoSize));
            check.Controls.Add(wave, 0, 0);
            check.Controls.Add(grid, 0, 1);
            reviewActions = Buttons(Button("波形・差分を更新", () => Guard(UpdateReview)), Button("同期比較・評価", Compare),
                Button("音源設定", EditSelected), Button("位置・極性を推定", Estimate), Button("選択したWAVを登録", Register),
                Button("ノート候補生成へ進む", () => GoAssist(false)));
            check.Controls.Add(reviewActions, 0, 2);
            check.Controls.Add(metrics, 0, 3);
            AddTab("4–5  確認・登録", check);

            var guide = Stack();
            AddRow(guide, Heading("曲からWebプレイ用パッケージまで"));
            AddRow(guide, Buttons(Button("原曲を読み込む", PickOriginal), Button("分離音源を用意する", () => Call(() => tabs.SelectedIndex = 0)),
                Button("分離結果を登録する", () => Call(() => tabs.SelectedIndex = 1))));
            AddRow(guide, Buttons(Button("BPM・拍位置を設定", () => GoAssist(true)), Button("候補を生成・試聴・採用", () => GoAssist(false)),
                Button("背景・再構成を比較", () => GoMainCompare()), Button("Webプレイ用に書き出す", () => GoExport())));
            AddRow(guide, Info("比較では分離音への混入、切り抜き境界、背景の欠落、オートと手動の自然さを記録できます。実楽曲では弱い音や強い音の直後も試してください。", 760));
            AddRow(guide, Info("長い曲は実験区間を作り、原曲と分離済みWAVを同じ開始秒から切り出せます。書き出したフォルダはWebプレイヤーの「曲フォルダ」で読み込みます。", 760));
            AddRow(guide, Info("「設定を保存」で曲・分離情報・変換履歴・候補解析条件・評価・進行をプロジェクトJSONに保持できます。", 760));
            AddTab("6–8  作成ガイド", ScrollPane(guide));
            RefreshRows();
        }

        private static ComboBox Combo() => new() { DropDownStyle = ComboBoxStyle.DropDownList };
        private static TextBox TextField(int maxLength = 160) => new() { Dock = DockStyle.Fill, MaxLength = maxLength };
        private static Button Button(string title, Func<Task> action)
        {
            var button = ButtonFor(title);
            button.Click += async (_, _) => await action();
            return button;
        }
        private void AddTab(string name, Control content)
        {
            var page = new TabPage(name);
            page.Controls.Add(content);
            tabs.TabPages.Add(page);
        }

        private Task Call(Action action) => Guard(() => { action(); return Task.CompletedTask; });
        private async Task Guard(Func<Task> action, bool external = false)
        {
            if (occupied) return;
            occupied = true;
            tabs.Enabled = false;
            cancel.Visible = external;
            try { await action(); }
            catch (OperationCanceledException) { state.Text = "CLIをキャンセルしました。途中の出力は指定先に保持されています。"; }
            catch (Exception error) { state.Text = error.Message; }
            finally
            {
                occupied = false;
                tabs.Enabled = true;
                cancel.Visible = false;
                RefreshStage();
            }
        }

        private SeparationDetails Details() => new(string.IsNullOrWhiteSpace(method.Text) ? "分離済みWAV" : method.Text.Trim(),
            mode.SelectedIndex switch { 1 => "外部GUI", 2 => "ローカルCLI", _ => "WAV取り込み" },
            model.Text.Trim(), softwareTerms.Text.Trim(), modelTerms.Text.Trim());
        private int Expected => expected.SelectedIndex == 1 ? 4 : expected.SelectedIndex == 2 ? 6 : 0;

        private void PersistDetails()
        {
            editor.workflow = editor.workflow with { Details = Details(), GuiExecutable = gui.Text.Trim(), CliExecutable = cli.Text.Trim(), OutputFolder = folder.Text.Trim() };
        }

        private Task PickOriginal() => Guard(async () =>
        {
            using var picker = new OpenFileDialog { Title = "原曲のWAVを選ぶ", Filter = "WAV (*.wav)|*.wav", CheckFileExists = true };
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            if (editor.original is not null && (editor.stems.Length != 0 || editor.notes.Length != 0)
                && MessageBox.Show(this, "新しい曲を開くと、現在の編集内容から切り替わります。続けますか？", "原曲を変更", MessageBoxButtons.OKCancel) != DialogResult.OK) return;
            await LoadOriginal(picker.FileName);
        });

        private Task MakeExcerpt() => Guard(async () =>
        {
            const string filter = "WAV (*.wav)|*.wav";
            using var original = new OpenFileDialog { Title = "実験区間の元になる原曲WAVを選ぶ", Filter = filter };
            if (original.ShowDialog(this) != DialogResult.OK) return;
            using var stems = new OpenFileDialog { Title = "対応する分離WAVをまとめて選ぶ（原曲だけならキャンセル）", Filter = filter, Multiselect = true };
            var sources = stems.ShowDialog(this) == DialogResult.OK ? stems.FileNames : [];
            using var range = new Form { Text = "実験区間の指定", ClientSize = new(580, 160), StartPosition = FormStartPosition.CenterParent };
            var start = Number(0, 100000, 0, 3);
            var length = Number(15, 30, 24);
            var fields = Stack();
            AddRow(fields, Info("元WAVの先頭を0秒として指定します。既知の位置ずれは登録後に補正してください。", 530));
            AddRow(fields, Field("開始（秒）", start));
            AddRow(fields, Field("長さ（秒）", length));
            var next = ButtonFor("保存先を選ぶ");
            next.DialogResult = DialogResult.OK;
            AddRow(fields, next);
            range.Controls.Add(fields);
            range.AcceptButton = next;
            if (range.ShowDialog(this) != DialogResult.OK) return;
            using var folderPicker = new FolderBrowserDialog { Description = "実験区間の新しいサブフォルダを作る場所" };
            if (folderPicker.ShowDialog(this) != DialogResult.OK) return;
            var startSeconds = start.Value;
            var seconds = (int)length.Value;
            state.Text = "指定した区間のWAVをコピーしています。";
            var result = await Task.Run(() => ExperimentExcerpt.Write(folderPicker.SelectedPath, original.FileName, sources, startSeconds, seconds));
            state.Text = $"実験用WAVを作成しました。{result.Folder}";
            if (MessageBox.Show(this, $"作成先\n{result.Folder}\n\n実験用WAVを開きますか？ 現在の編集内容から切り替わります。",
                "実験区間を作成しました", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            expected.SelectedIndex = sources.Length switch { 4 => 1, 6 => 2, _ => 0 };
            await LoadOriginal(result.Original);
            if (result.Stems.Length > 0) await Stage(result.Stems);
        });

        private async Task LoadOriginal(string path)
        {
            if (!await editor.ConfirmSwitchAsync("原曲を切り替えます")) throw new OperationCanceledException();
            await editor.LoadWavAsync(path, false, retainExistingStems: false);
            staged = [];
            PersistDetails();
            RefreshRows();
            state.Text = "原曲を読み込みました。分離済みWAVを選ぶか、外部GUIを起動してください。";
        }

        private Task PickWavs() => Guard(async () =>
        {
            using var picker = new OpenFileDialog { Title = "分離済みWAVをまとめて選ぶ", Filter = "WAV (*.wav)|*.wav", Multiselect = true };
            if (picker.ShowDialog(this) == DialogResult.OK) await Stage(picker.FileNames);
        });

        private Task PickResults() => Guard(async () =>
        {
            using var picker = new FolderBrowserDialog { Description = "曲ごとの分離WAVが直接入ったフォルダ" };
            if (picker.ShowDialog(this) == DialogResult.OK) await Stage(FindWavs(picker.SelectedPath));
        });

        private static string[] FindWavs(string folderPath) => Directory.EnumerateFiles(folderPath)
            .Where(path => Path.GetExtension(path).Equals(".wav", StringComparison.OrdinalIgnoreCase))
            .Order(StringComparer.OrdinalIgnoreCase).Take(StemLibrary.MaxStems + 1).ToArray();

        private async Task Stage(string[] paths)
        {
            var original = editor.original ?? throw new InvalidOperationException("先に原曲WAVを読み込んでください。");
            var rawPath = editor.originalPath;
            var settings = Details();
            var prior = editor.stems;
            var count = Expected;
            state.Text = "分離WAVを読み込んでいます。";
            await editor.ImportAudioAsync(paths, async (token,progress) =>
            {
                var next = await Task.Run(() => StemWorkflow.ReadBatch(original, rawPath, paths, settings, prior, count, token, progress), token);
                token.ThrowIfCancellationRequested();
                staged = next;
            });
            review = null;
            PersistDetails();
            editor.workflow = editor.workflow.Advance(WorkflowStep.ResultsPrepared);
            tabs.SelectedIndex = 1;
            RefreshRows();
            await UpdateReview();
            state.Text = $"{staged.Length}件を読み込みました。分類とチェックを確認して登録してください。";
        }

        private Task PickExe(TextBox field) => Call(() =>
        {
            using var picker = new OpenFileDialog { Title = "インストール済み実行ファイルを選択", Filter = "Windows 実行ファイル (*.exe)|*.exe" };
            if (picker.ShowDialog(this) == DialogResult.OK) field.Text = picker.FileName;
        });

        private Task PickOutput() => Call(() =>
        {
            using var picker = new FolderBrowserDialog { Description = "分離結果用サブフォルダを作成する場所" };
            if (picker.ShowDialog(this) == DialogResult.OK) folder.Text = picker.SelectedPath;
        });

        private Task LaunchGui() => Call(() =>
        {
            LocalStemTool.LaunchGui(gui.Text.Trim());
            mode.SelectedIndex = 1;
            PersistDetails();
            state.Text = "外部GUIを起動しました。原曲を指定してWAVを書き出した後、結果フォルダを選んでください。";
        });

        private Task RunCli() => Guard(async () =>
        {
            if (editor.originalPath is not { } sourcePath) throw new InvalidOperationException("CLIに渡す原曲WAVを読み込んでください。");
            mode.SelectedIndex = 2;
            PersistDetails();
            processLog.Clear();
            state.Text = "外部CLIを実行中です。出力とエラーを下に表示します。";
            using var cancellation = new CancellationTokenSource();
            cliCancel = cancellation;
            cliTicker.Start();
            try
            {
                var result = await LocalStemTool.RunAsync(cli.Text.Trim(), sourcePath, folder.Text.Trim(), model.Text.Trim(),
                    new CliProgress(cliLines), cancellation.Token);
                if (result.ExitCode != 0)
                    throw new InvalidOperationException($"外部CLIが終了コード {result.ExitCode} を返しました。出力を確認し、再実行またはWAVを手動で取り込めます。");
                await Stage(FindWavs(result.OutputDirectory));
            }
            finally { cliCancel = null; cliTicker.Stop(); ShowCliLines(); }
        }, true);

        private sealed class CliProgress(System.Collections.Concurrent.ConcurrentQueue<string> queue) : IProgress<string>
        {
            public void Report(string value) { queue.Enqueue(value); if (queue.Count > 800) queue.TryDequeue(out _); }
        }

        private void ShowCliLines()
        {
            var lines = new List<string>();
            while (lines.Count < 400 && cliLines.TryDequeue(out var line)) lines.Add(line.Length > 1000 ? line[..1000] : line);
            if (lines.Count == 0) return;
            if (processLog.TextLength > 30000) processLog.Text = processLog.Text[^20000..];
            processLog.AppendText(string.Join(Environment.NewLine, lines) + Environment.NewLine);
        }

        private LoadedStem? Selected => grid.CurrentRow?.Tag is string id ? visible.GetValueOrDefault(id) : null;

        private void RefreshStage()
        {
            var ready = editor.original is not null;
            var registered = editor.stems.Length > 0;
            var steps = new (string Label, bool Done)[] {
                ("曲", ready), ("分離", staged.Length != 0 || registered), ("登録", registered),
                ("拍", editor.workflow.Reached(WorkflowStep.Grid)), ("候補", editor.assist.Candidates.Length > 0),
                ("採用", editor.notes.Length > 0), ("比較", editor.workflow.Reached(WorkflowStep.Compared)), ("Web出力", editor.workflow.Reached(WorkflowStep.Exported))
            };
            var missing = Array.FindIndex(steps, step => !step.Done);
            stage.Text = string.Join("    ", steps.Select((step, i) => $"{(step.Done ? "✓" : "○")} {i + 1} {step.Label}"))
                + (missing < 0 ? "    ｜ 完了" : $"    ｜ 次は {missing + 1} {steps[missing].Label}");
            songLabel.Text = ready ? $"{editor.original!.Name}\n{editor.original.Format}" : "原曲が未選択です。";
        }

        private void RefreshRows(string? focus = null)
        {
            focus ??= Selected?.Spec.Id;
            var uncheckedIds = grid.Rows.Cast<DataGridViewRow>().Where(row => row.Tag is string && row.Cells[0].Value is false)
                .Select(row => (string)row.Tag!).ToHashSet();
            grid.Rows.Clear();
            visible.Clear();
            var display = staged.Length != 0 ? staged : editor.stems;
            foreach (var item in display)
            {
                var spec = item.Spec;
                if (!levelCache.TryGetValue(item.Raw, out var level)) levelCache[item.Raw] = level = SignalStats.Of(item.Raw, item.Raw.Extent);
                var index = grid.Rows.Add(staged.Length != 0 && !uncheckedIds.Contains(spec.Id), spec.Name,
                    $"{(string.IsNullOrEmpty(spec.Category) ? "要確認" : spec.Category)} / {spec.Group}", spec.Origin?.Format ?? "WAV",
                    $"{item.Raw.Frames / (double)item.Raw.Rate:F2}s", $"{item.Raw.Rate} / {item.Raw.Channels}ch",
                    $"{level.Rms:F3} / {level.Peak:F3}", spec.Method, $"{spec.OffsetMs:+0.000;-0.000;0.000}",
                    spec.Mute ? "ミュート" : spec.Solo ? "ソロ" : staged.Length != 0 ? "確認待ち" : spec.Active ? "採用中" : "別方式");
                grid.Rows[index].Tag = spec.Id;
                grid.Rows[index].Cells[0].ReadOnly = staged.Length == 0;
                visible[spec.Id] = item;
                if (focus == spec.Id) grid.CurrentCell = grid.Rows[index].Cells[1];
            }
            if (editor.original is { } raw && review is null)
            {
                var tracks = editor.stems.Where(item => item.Aligned is not null).ToArray();
                wave.SetAudio(raw, WaveTimeline.BuildBands(raw, tracks), [], true);
                wave.Select(editor.wave.Selection);
            }
            RefreshStage();
        }

        private async Task UpdateReview()
        {
            var raw = editor.original ?? throw new InvalidOperationException("先に原曲を読み込んでください。");
            var selected = Selected?.Spec.Id;
            var list = staged.Length == 0 ? editor.stems : StemWorkflow.ChooseVersions(Checked());
            if (list.Length == 0) throw new InvalidOperationException("確認するWAVにチェックを入れてください。");
            var result = await Task.Run(() =>
            {
                var aligned = StemLibrary.Prepare(raw, list);
                var checkedAudio = StemWorkflow.Review(raw, aligned);
                var stems = aligned.Where(item => item.Spec.Id == selected).ToArray();
                WaveTimeline.Band[] bands = [.. WaveTimeline.BuildBands(raw, stems),
                    new("@sum", "分離音源の合計", new(checkedAudio.Sum)), new("@residual", "原曲との差分", new(checkedAudio.Residual))];
                return (aligned, checkedAudio, bands);
            });
            prepared = result.aligned;
            review = result.checkedAudio;
            var keep = wave.Selection.Length > 0 ? wave.Selection : editor.wave.Selection;
            wave.SetAudio(raw, result.bands, [], true);
            wave.Select(keep);
            var inspected = prepared.FirstOrDefault(item => item.Spec.Id == selected)?.Aligned;
            var span = inspected is null ? "" : $" · 選択音源の有効範囲 {raw.MsFromFrames(inspected.Coverage.Start) / 1000:F3}〜{raw.MsFromFrames(inspected.Coverage.End) / 1000:F3}s";
            metrics.Text = $"合計 {review.IncludedIds.Length}音源 · 原曲との差 最大 {review.SumStats.MaxDifference:F5} / RMS {review.SumStats.RmsDifference:F5} · 合計ピーク {review.SumStats.Peak:F3} · ±1超 {review.SumStats.Clipped:N0}{span}";
        }

        private LoadedStem[] Checked() => grid.Rows.Cast<DataGridViewRow>()
            .Where(row => row.Cells[0].Value is true && row.Tag is string).Select(row => visible[(string)row.Tag!]).ToArray();

        private Task Register() => Guard(async () =>
        {
            if (staged.Length == 0) throw new InvalidOperationException("取り込む分離WAVを選んでください。");
            var chosen = Checked();
            StemWorkflow.ValidateCount(chosen.Length, editor.stems.Length, 0);
            var next = StemWorkflow.ChooseVersions(editor.stems.Concat(chosen));
            await editor.SetStemLibraryAsync(next, chosen[0].Spec.Id);
            PersistDetails();
            editor.workflow = editor.workflow.Advance(WorkflowStep.Registered);
            var selected = chosen.Select(item => item.Spec.Id).ToHashSet();
            staged = staged.Where(item => !selected.Contains(item.Spec.Id)).ToArray();
            review = null;
            RefreshRows(chosen[0].Spec.Id);
            if (staged.Length == 0) await UpdateReview();
            state.Text = $"{chosen.Length}件を登録しました。選択音源からノート候補生成へ進めます。";
        });

        private Task EditSelected() => Guard(async () =>
        {
            var item = Selected ?? throw new InvalidOperationException("音源を1件選んでください。");
            using var form = new StemSettingsDialog(item.Spec);
            editor.RememberWindow(form);
            if (form.ShowDialog(this) != DialogResult.OK) return;
            await Change(item, form.Result);
        });

        private async Task Change(LoadedStem old, StemSpec spec)
        {
            LoadedStem[] Apply(LoadedStem[] items) => items.Select(item => item.Spec.Id == old.Spec.Id
                ? item with { Spec = spec } : item).ToArray();
            if (staged.Length != 0) staged = Apply(staged);
            else
            {
                var updated = Apply(editor.stems);
                if (!string.Equals(spec.Group, old.Spec.Group, StringComparison.OrdinalIgnoreCase) &&
                    editor.stems.Any(other => other.Spec.Id != old.Spec.Id && string.Equals(other.Spec.Group, spec.Group, StringComparison.OrdinalIgnoreCase)))
                    updated = updated.Select(item => item.Spec.Id == spec.Id ? item with { Spec = item.Spec with { Active = false } } : item).ToArray();
                await editor.SetStemLibraryAsync(StemWorkflow.ChooseVersions(updated), spec.Id);
            }
            review = null;
            RefreshRows(spec.Id);
            await UpdateReview();
        }

        private Task Estimate() => Guard(async () =>
        {
            var raw = editor.original ?? throw new InvalidOperationException("原曲を読み込んでください。");
            var source = Selected ?? throw new InvalidOperationException("推定する音源を選んでください。");
            var range = wave.Selection;
            var search = raw.FramesFromMs(250);
            var result = await Task.Run(() => AlignmentAnalysis.Estimate(raw, source.Raw, range, raw.FramesFromMs(source.Spec.OffsetMs), search));
            var offset = raw.MsFromFrames(result.FrameOffset);
            var hint = $"適用中 {source.Spec.OffsetMs:+0.000;-0.000;0.000} ms · 位置候補 {offset:+0.000;-0.000;0.000} ms\n"
                + $"相関 {result.Correlation:F3} · 別候補 {result.RivalCorrelation:F3}\n相関の符号は波形の極性を確認するための目安です。";
            state.Text = hint;
            if (MessageBox.Show(this, hint + "\n位置候補を設定に適用しますか？", "開始位置・極性", MessageBoxButtons.YesNo) == DialogResult.Yes)
                await Change(source, source.Spec with { OffsetMs = offset });
        });

        private Task Compare() => Guard(async () =>
        {
            await UpdateReview();
            var raw = editor.original!;
            var range = wave.Selection;
            var reviewMix = review!;
            var chosen = prepared.FirstOrDefault(item => item.Spec.Id == Selected?.Spec.Id);
            var value = await Task.Run(() =>
            {
                var stats = SignalStats.Of(reviewMix.Sum, range, raw);
                var peak = SignalStats.Of(raw, range).Peak;
                return new Comparison(stats.MaxDifference, stats.RmsDifference, peak, reviewMix.ResidualStats.Peak, stats.Peak, stats.Clipped, range.Length * (long)raw.Channels);
            });
            var choices = new List<Audition> { new("原曲", raw), new("分離音源の合計", reviewMix.Sum), new("原曲との差分", reviewMix.Residual) };
            if (chosen is not null)
            {
                var isolated = await Task.Run(() => StemWorkflow.Review(raw, [chosen], chosen.Spec.Id).Sum);
                choices.Add(new("選択した分離音源", isolated));
            }
            var project = editor.CaptureProject(false) with { Range = range, Stems = prepared.Select(item => item.Spec).ToArray() };
            using var dialog = new CompareDialog(choices, project, value, null, null, [], default, chosen?.Spec.Name ?? "分離音源", raw.Name,
                editor.ArchiveEvaluation, "分離音源の合計と原曲を同期比較します。波形差分は「原曲 − 合計」です。",
                new { reviewMix.IncludedIds, Separation = Details(), Stems = prepared.Select(item => item.Spec).ToArray() });
            editor.RememberWindow(dialog);
            dialog.ShowDialog(this);
            editor.workflow = editor.workflow.Advance(WorkflowStep.Compared);
        });

        private Task GoAssist(bool gridTab)
        {
            var selected = Selected?.Spec.Id;
            if (selected is not null && staged.Any(item => item.Spec.Id == selected))
                return Call(() => throw new InvalidOperationException("選択した分離WAVを登録してから進んでください。"));
            var chosen = editor.stems.FirstOrDefault(item => item.Spec.Id == selected);
            if (chosen is not null && (!chosen.Spec.Active || !chosen.Spec.IncludeInBackground))
                return Call(() => throw new InvalidOperationException("選択音源を解析するには、メイン画面で採用し、背景生成の対象にしてください。"));
            var usable = chosen ?? editor.stems.FirstOrDefault(item => item.Spec.Active && item.Spec.IncludeInBackground);
            if (editor.original is null || usable is null)
                return Call(() => throw new InvalidOperationException("原曲を読み込み、背景生成に使う分離音源を登録してください。"));
            return CloseAndContinue(() => { editor.ShowAssistPanel(stemId: usable.Spec.Id, showGrid: gridTab); return Task.CompletedTask; });
        }

        private Task GoMainCompare() => editor.original is null || editor.notes.Length == 0 || editor.settingsDirty
            ? Call(() => throw new InvalidOperationException("原曲とノートを用意し、メイン画面の処理設定を反映してください。"))
            : CloseAndContinue(editor.OpenComparisonAsync);
        private Task GoExport() => editor.original is null || editor.notes.Length == 0 || editor.settingsDirty
            ? Call(() => throw new InvalidOperationException("書き出すノートを採用し、メイン画面で処理設定を反映してください。"))
            : CloseAndContinue(() => editor.ChooseExportAsync(true));

        private Task CloseAndContinue(Func<Task> next)
        {
            PersistDetails();
            Next = next;
            Close();
            return Task.CompletedTask;
        }

        internal async Task<string> ExerciseAsync(string directory)
        {
            method.Text = "自作4パート";
            model.Text = "合成による検証素材";
            softwareTerms.Text = "合成試験用ツール";
            modelTerms.Text = "外部モデルなし";
            expected.SelectedIndex = 1;
            await LoadOriginal(Path.Combine(directory, "fixture-original.wav"));
            await Stage(FindWavs(Path.Combine(directory, "results")));
            var drums = staged.Single(item => item.Spec.Category == "ドラム");
            RefreshRows(drums.Spec.Id);
            await UpdateReview();
            if (review!.IncludedIds.Length != 4 || review.SumStats.RmsDifference > 0.001) throw new InvalidOperationException("分離結果の合計が不正です。");
            using (var audio = new AudioOutput())
            {
                var raw = editor.original!;
                Audition[] choices = [new("原曲", raw), new("合計", review.Sum), new("差分", review.Residual)];
                var stream = new ComparePlayback(choices, raw.Extent, 0, 0, false, false, .75f);
                audio.StartComparison(stream);
                await Task.Delay(170);
                if (audio.Frame is not > 0) throw new InvalidOperationException("同期比較の音声が開始しませんでした。");
                stream.Switch(1);
                stream.Switch(2);
                audio.Stop();
            }
            CaptureControl(this, Path.Combine(directory, "stem-workflow.png"));
            await Register();
            if (editor.stems.Length != 4 || editor.stems.Any(item => item.Spec.Origin?.Separation.Method != "自作4パート")
                || editor.workflow.Conversions.Length != 4 || !editor.workflow.Reached(WorkflowStep.Registered))
                throw new InvalidOperationException("登録した音源の設定・履歴を確認できませんでした。");
            return drums.Spec.Id;
        }
    }

    internal async Task RunStemWorkflowSmokeAsync(string directory)
    {
        string? selected = null;
        Exception? failure = null;
        using (var dialog = new StemWorkflowDialog(this))
        {
            dialog.Shown += async (_, _) =>
            {
                try { selected = await dialog.ExerciseAsync(directory); }
                catch (Exception error) { failure = error; }
                finally { dialog.Close(); }
            };
            dialog.ShowDialog(this);
        }
        if (failure is not null) throw new InvalidOperationException("分離画面の試験が失敗しました。", failure);
        wave.Select(original!.Extent);
        ShowAssistPanel(stemId: selected);
        await assistPanel!.ExerciseAsync(directory);
        if (failure is not null || notes.Length == 0 || notes.Any(note => note.SourceId != selected))
            throw new InvalidOperationException("登録したドラムから候補を採用できませんでした。", failure);
        song.Text = "STEM WORKFLOW 自作デモ";
        if (original.Frames == 24 * original.Rate)
        {
            var first = notes[0];
            var second = notes[1];
            var rehearsal = (ChartNote[])notes.Clone();
            // Put two judgments together while preserving both authored key-sound positions.
            rehearsal[1] = second with { Lane = first.Lane == 2 ? 3 : 2, Start = first.Start,
                CutStart = second.Cut.Start, TimingOffset = second.PlaybackStart - first.Start };
            rehearsal[2] = rehearsal[2] with { Lane = 6 };
            await InstallProjectAsync(original, stems, rehearsal, applied, false);
            song.Text = "REAL SONG VALIDATION 自作デモ";
        }
        wave.Fit();
        wave.RevealStem(selected);
        if (notes.Length > 0) SelectList(notes[0].Id);
        SetStatus($"分離WAV {stems.Length}件を登録し、ドラムから {notes.Length}ノートを採用しました。");
        CaptureControl(this, Path.Combine(directory, "registered-editor.png"));
        var package = await ExportAsync(directory, true);
        workflow = workflow.Advance(WorkflowStep.Exported);
        var projectPath = Path.Combine(directory, "workflow-project.json");
        StudyJson.Save(projectPath, StudyJson.RelativePaths(projectPath, CaptureProject()));
        var count = notes.Length;
        await RestoreProjectAsync(projectPath);
        if (stems.Length != 4 || notes.Length != count || !workflow.Reached(WorkflowStep.Exported) || workflow.Conversions.Length != 4
            || assist.Runs.Any(run => run.SourceId != selected))
            throw new InvalidOperationException("分離情報と候補条件を復元できませんでした。");
        StudyJson.Save(Path.Combine(directory, "workflow-result.json"), new { stems = stems.Length, candidates = assist.Candidates.Length, notes = count, package });
    }
}
