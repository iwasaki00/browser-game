namespace RhythmAudioLab.Editor;

internal sealed class CompareDialog : Form
{
    private readonly AudioOutput output = new();
    private readonly System.Windows.Forms.Timer clock = new() { Interval = 30 };
    private readonly IReadOnlyList<Audition> choices;
    private readonly StudyProject project;
    private readonly Comparison internalPcm;
    private readonly ExportResult? export;
    private readonly StudyProject? previous;
    private readonly ManualInput[] inputs;
    private readonly FrameRange takeRange;
    private readonly string sourceName, originalName;
    private readonly Action<System.Text.Json.JsonElement>? archive;
    private readonly object? variantContext;
    private readonly PcmVerification? savedPcm;
    private readonly int? evaluationNoteId;
    private readonly Button play = new() { Text = "再生", AutoSize = true };
    private readonly CheckBox loop = new() { Text = "選択区間を繰り返す", Checked = true, AutoSize = true };
    private readonly CheckBox normalize = new() { Text = "区間RMSで音量をそろえる", AutoSize = true };
    private readonly Label positionLabel = new() { AutoSize = true };
    private readonly Label feedback = new() { AutoSize = true };
    private readonly TrackBar seek = new() { Dock = DockStyle.Fill, TickStyle = TickStyle.None, Maximum = 10000, SmallChange = 25, LargeChange = 200 };
    private readonly List<Button> targets = [];
    private readonly HashSet<(string Name, bool Normalized)> used = [];
    internal bool TutorialCompared => used.Any(item => item.Name == "B 背景のみ") && used.Any(item => item.Name == "C オート・現在");
    internal bool TutorialManualHeard => used.Any(item => item.Name == "D 手動・補正前");
    private ComparePlayback? stream;
    private (string Name, SignalStats Stats)[]? measurements;
    private int selected, position;
    private int preparation;
    private bool dragging, preparing;

    public CompareDialog(IReadOnlyList<Audition> choices, StudyProject project, Comparison internalPcm, ExportResult? export,
        StudyProject? previous, ManualInput[] inputs, FrameRange takeRange, string sourceName, string originalName,
        Action<System.Text.Json.JsonElement>? archive = null, string? variantCaption = null, object? variantContext = null, PcmVerification? savedPcm = null,
        int? evaluationNoteId = null, bool simple = false)
    {
        this.choices = choices;
        this.project = project;
        this.internalPcm = internalPcm;
        this.export = export;
        this.previous = previous;
        this.inputs = inputs;
        this.takeRange = takeRange;
        this.sourceName = sourceName;
        this.originalName = originalName;
        this.archive = archive;
        this.variantContext = variantContext;
        this.savedPcm = savedPcm;
        this.evaluationNoteId = evaluationNoteId;
        normalize.Checked = variantContext is not null;
        position = project.Range.Start;

        bool compareNotes = variantContext is null;
        Text = compareNotes ? "音の抜き出し・復元を比較" : "音源比較と聴感評価";
        ClientSize = new(880, compareNotes ? (simple ? 390 : 450) : 290);
        MinimumSize = new(650, 275);
        StartPosition = FormStartPosition.CenterParent;
        AutoScaleMode = AutoScaleMode.Dpi;
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, Padding = new(12), AutoScroll = true };
        layout.ColumnStyles.Add(new(SizeType.Percent, 100));
        if (compareNotes)
        {
            var missing = !choices.Any(c => c.Name.StartsWith("D ", StringComparison.Ordinal));
            layout.Controls.Add(ComparisonGuide(missing, variantCaption is not null));
        }
        var list = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true };
        for (var i = 0; i < choices.Count; i++)
        {
            var index = i;
            var button = Button(DisplayName(choices[i]), () => Choose(index));
            targets.Add(button);
            list.Controls.Add(button);
        }
        if (variantCaption is not null)
            layout.Controls.Add(new Label { Text = variantCaption, AutoSize = true, MaximumSize = new(810, 0) });
        layout.Controls.Add(list);
        layout.Controls.Add(positionLabel);
        layout.Controls.Add(seek);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true };
        actions.Controls.AddRange([play, Button("停止", Stop), Button("区間先頭", () => Seek(project.Range.Start)), loop]);
        if (!simple) actions.Controls.AddRange([normalize, Button("比較の数値", ShowMeasurements), Button("評価を記録", Record),
            Button("再生診断を保存", () =>
            {
                try { output.Diagnostics?.Save(this); }
                catch (Exception error) { feedback.Text = $"診断を保存できません。{error.Message}"; }
            })]);
        layout.Controls.Add(actions);
        layout.Controls.Add(new Label { AutoSize = true, ForeColor = Color.FromArgb(67, 85, 110),
            Text = "再生中に音を切り替えても、曲の位置はそのままです。最初から聴くには「区間先頭」を押します。" });
        layout.Controls.Add(feedback);
        Controls.Add(layout);
        play.Click += async (_, _) => await GuardAsync(async () =>
        {
            if (!output.Active) await StartAsync();
            else output.TogglePause();
            if (!output.Paused && output.Active) used.Add((choices[selected].Name, normalize.Checked));
            UpdateDisplay();
        });
        seek.MouseDown += (_, _) => dragging = true;
        seek.Scroll += (_, _) => { if (!dragging) SeekFromControl(); };
        seek.MouseUp += (_, _) => { if (dragging) { dragging = false; SeekFromControl(); } };
        seek.MouseCaptureChanged += (_, _) =>
        {
            if (dragging && !seek.Capture) { dragging = false; SeekFromControl(); }
        };
        loop.CheckedChanged += async (_, _) => await RestartAtPositionAsync();
        normalize.CheckedChanged += async (_, _) => await RestartAtPositionAsync();
        clock.Tick += (_, _) => Guard(() => { if (output.Frame is int frame) position = frame; UpdateDisplay(); });
        output.Ended += (error, _) =>
        {
            clock.Stop();
            stream = null;
            if (error is null) position = project.Range.End;
            else feedback.Text = error.Message;
            UpdateDisplay();
        };
        FormClosed += (_, _) => { preparation++; clock.Dispose(); output.Dispose(); };
        UpdateDisplay();
    }

    // Keep the original choice names in saved evaluation records and tutorial events.
    private static string DisplayName(Audition choice) =>
        choice.Name == "C オート・現在" ? "C オート再構成" : choice.Name;

    private static Control ComparisonGuide(bool missing, bool specialRange)
    {
        var guide = new TableLayoutPanel { Dock = DockStyle.Fill, AutoSize = true, ColumnCount = 2, RowCount = 7,
            BackColor = Color.White, ForeColor = Color.FromArgb(23, 48, 80), Margin = new(3, 2, 3, 8), Padding = new(8) };
        guide.ColumnStyles.Add(new(SizeType.Percent, 52));
        guide.ColumnStyles.Add(new(SizeType.Percent, 48));
        void Line(int column, int row, string text, bool span = false, bool notice = false)
        {
            var label = new Label { AutoSize = true, Dock = DockStyle.Fill, Text = text, Padding = new(6, 3, 6, 3),
                ForeColor = notice ? Color.FromArgb(125, 64, 0) : guide.ForeColor,
                BackColor = notice ? Color.FromArgb(255, 243, 215) : row == 0 ? Color.FromArgb(218, 235, 255) : Color.White };
            guide.Controls.Add(label, column, row);
            if (span) guide.SetColumnSpan(label, 2);
        }
        Line(0, 0, "音の抜き出しと復元を耳で確認できます。自動譜面作成の A/B 試奏（配置案の比較）とは別の機能です。", span: true);
        Line(0, 1, "A 原曲　　　　　比較の基準になる元の音です。");
        Line(0, 2, "B 背景のみ　　　採用したノートの音を抜いた背景です。");
        Line(0, 3, "C オート再構成　背景にキー音を自動で戻した音です。");
        Line(0, 4, "D 手動再演奏　　キー入力の記録から再現した音です。");
        Line(1, 1, "使い方　 1　聴きたい区間を選んでこの画面を開きます。");
        Line(1, 2, "　　　　 2　A を選んで「再生」を押します。");
        Line(1, 3, "　　　　 3　B で狙った音が抜けたか確認します。");
        Line(1, 4, "　　　　 4　C で原曲に戻ったか聴き比べます。");
        Line(1, 5, "　　　　 5　必要に応じて D で自分の演奏と比べます。");
        if (missing && !specialRange)
            Line(0, 6, "D は未記録です。この区間を手動再演奏すると比較できます。「詳細編集」で「手動再演奏」を最後まで流してください。", span: true, notice: true);
        return guide;
    }

    private static Button Button(string text, Action action)
    {
        var button = new Button { Text = text, AutoSize = true };
        button.Click += (_, _) => action();
        return button;
    }

    private void Choose(int index)
    {
        selected = index;
        stream?.Switch(index);
        if (output.Active && !output.Paused) used.Add((choices[index].Name, normalize.Checked));
        UpdateDisplay();
    }

    private async Task StartAsync(bool paused = false)
    {
        if (position >= project.Range.End) position = project.Range.Start;
        var at = position;
        var target = selected;
        var repeat = loop.Checked;
        var match = normalize.Checked;
        var ticket = ++preparation;
        output.Stop();
        clock.Stop();
        preparing = true;
        feedback.Text = "音声出力を準備しています。";
        UpdateDisplay();
        try
        {
            var next = await Task.Run(() => new ComparePlayback(choices, project.Range, at, target, repeat, match, project.PreviewGain));
            if (ticket != preparation) return;
            stream = next;
            if (!await output.StartComparisonAsync(next, paused) || ticket != preparation) return;
        }
        finally
        {
            if (ticket == preparation) { preparing = false; UpdateDisplay(); }
        }
        if (!paused) used.Add((choices[selected].Name, normalize.Checked));
        clock.Start();
        feedback.Text = "";
    }

    private void Stop() => Guard(() =>
    {
        position = output.Frame ?? position;
        preparation++;
        preparing = false;
        output.Stop();
        stream = null;
        clock.Stop();
        feedback.Text = "";
        UpdateDisplay();
    });

    private void SeekFromControl() => Seek(project.Range.Start + (int)Math.Round((project.Range.Length - 1) * (double)seek.Value / seek.Maximum));

    private async void Seek(int at) => await GuardAsync(async () => await SeekAsync(at));

    private async Task SeekAsync(int at)
    {
        if (preparing) return;
        position = at;
        if (output.Active) await StartAsync(output.Paused);
        UpdateDisplay();
    }

    private Task RestartAtPositionAsync() => GuardAsync(async () =>
    {
        if (!preparing && output.Frame is int frame) { position = frame; await StartAsync(output.Paused); }
        UpdateDisplay();
    });

    private async Task GuardAsync(Func<Task> action)
    {
        try { await action(); }
        catch (Exception error) { Guard(() => throw new InvalidOperationException($"出力デバイスを確認し、「再生」で再試行してください。{error.Message}")); }
    }

    private void Guard(Action action)
    {
        try { action(); }
        catch (Exception error)
        {
            clock.Stop();
            output.Stop();
            stream = null;
            feedback.Text = error.Message;
            UpdateDisplay();
        }
    }

    private void UpdateDisplay()
    {
        if (!dragging) seek.Value = Math.Clamp((int)Math.Round((position - project.Range.Start) * (double)seek.Maximum / Math.Max(1, project.Range.Length - 1)), 0, seek.Maximum);
        var state = preparing ? "音声を準備しています" : output.Paused ? "一時停止" : output.Started ? "再生中" : output.Active ? "再生できます" : "停止中";
        positionLabel.Text = $"{state} · 選択 {DisplayName(choices[selected])} · 現在 {position / (double)project.Rate:F3} 秒"
            + $" ／ 比較範囲 {project.Range.Start / (double)project.Rate:F3}–{project.Range.End / (double)project.Rate:F3} 秒";
        play.Text = output.Paused ? "再開" : output.Active ? "一時停止" : "再生";
        play.Enabled = seek.Enabled = loop.Enabled = normalize.Enabled = !preparing;
        for (var i = 0; i < targets.Count; i++)
        {
            targets[i].Enabled = !preparing;
            targets[i].BackColor = i == selected ? SystemColors.GradientActiveCaption : SystemColors.Control;
        }
    }

    private void Record()
    {
        Stop();
        var frame = Math.Clamp(position, project.Range.Start, project.Range.End - 1);
        using var dialog = new RatingDialog($"{frame / (double)project.Rate:F3} 秒", evaluationNoteId);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var rating = new ListeningRating(dialog.Sound, dialog.Natural, dialog.ClickNoise, dialog.MissingInstruments, dialog.Comment,
            dialog.BackgroundNatural, dialog.ManualNatural, dialog.Contamination, dialog.Noise, dialog.Issues);
        var entry = Evaluation(rating, new EvaluationLocation(frame, dialog.IncludeNote ? evaluationNoteId : null));
        archive?.Invoke(entry);
        feedback.Text = "評価をプロジェクトに記録しました。「設定を保存」で保持できます。";
        if (!dialog.ExportJson && archive is not null) return;
        using var picker = new SaveFileDialog { Filter = "評価 JSON (*.json)|*.json", FileName = $"evaluation-{DateTime.Now:yyyyMMdd-HHmmss}.json" };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            StudyJson.Save(picker.FileName, entry);
            feedback.Text = $"評価を保存しました。{picker.FileName}";
        }
        catch (Exception error) { feedback.Text = error.Message; }
    }

    private (string Name, SignalStats Stats)[] Measurements() => measurements ??= choices
        .Select(choice => (choice.Name, SignalStats.Of(choice.Track, project.Range, choices[0].Track))).ToArray();

    private void ShowMeasurements()
    {
        var lines = Measurements().Select(item => $"{item.Name}　ピーク {item.Stats.Peak:F5} ／ ±1超 {item.Stats.Clipped:N0} 件\n"
            + $"　原曲との差　最大 {item.Stats.MaxDifference:E3} ／ RMS {item.Stats.RmsDifference:E3}");
        MessageBox.Show(this, "選択区間・浮動小数点PCM・試聴ゲイン適用前\n\n" + string.Join("\n\n", lines), "比較の数値");
    }

    internal sealed record ListeningRating(int? Sound, int? Natural, string ClickNoise, string MissingInstruments, string Comment,
        int? BackgroundNatural = null, int? ManualNatural = null, string Contamination = "未確認", string Noise = "未確認", string[]? Issues = null);

    internal void SaveEvaluation(string path, ListeningRating listening)
    {
        var entry = Evaluation(listening);
        StudyJson.Save(path, entry);
        archive?.Invoke(entry);
    }

    private System.Text.Json.JsonElement Evaluation(ListeningRating listening, EvaluationLocation? location = null) => System.Text.Json.JsonSerializer.SerializeToElement(new
    {
        schemaVersion = 2, editorVersion = typeof(EditorForm).Assembly.GetName().Version?.ToString(3), recordedAt = DateTimeOffset.Now, project, originalName, sourceName, variantContext,
        selected = choices[selected].Name, auditioned = used.Select(item => new { item.Name, item.Normalized }).ToArray(), normalizedByRms = normalize.Checked, loop = loop.Checked,
        auditionGains = ComparePlayback.MatchLevels(choices, project.Range, normalize.Checked, project.PreviewGain),
        auditionChoices = choices.Select(choice => choice.Name).ToArray(), previousSettings = previous,
        internalPcm, auditionPcm = Measurements().Select(item => new { item.Name, item.Stats }).ToArray(),
        pcm16WholeSong = export, pcm16Measurement = savedPcm ?? export?.Verification,
        manualTakeRange = takeRange.Length <= 0 ? null : (FrameRange?)takeRange, manualInputs = inputs, location, listening,
    });

    internal async Task ExerciseTransportAsync(bool alsoAuto = false, bool alsoManual = false)
    {
        var start = project.Range.Start;
        var half = project.Range.Length / 2;
        await StartAsync();
        async Task<int> Reach(int frame)
        {
            for (var i = 0; i < 80; i++)
            {
                if (output.Frame is int actual && actual >= frame) return actual;
                await Task.Delay(10);
            }
            throw new InvalidOperationException("比較デバイスの再生位置が進みませんでした。");
        }
        var before = await Reach(start + half / 8);
        var priorStream = stream;
        Choose(1);
        if (stream != priorStream || output.Frame < before) throw new InvalidOperationException("切り替えで比較位置がリセットされました。");
        await SeekAsync(start + half);
        await Reach(start + half + half / 8);
        output.TogglePause();
        if (!output.Paused) throw new InvalidOperationException("比較を一時停止できませんでした。");
        output.TogglePause();
        if (output.Paused) throw new InvalidOperationException("比較を再開できませんでした。");
        if (alsoAuto) { Choose(2); await Task.Delay(60); }
        if (alsoManual) { Choose(3); await Task.Delay(60); }
        Stop();
        await StartAsync();
        Stop();
    }
}

internal sealed class RatingDialog : Form
{
    private readonly ComboBox sound = Choice(["未確認", "1", "2", "3", "4", "5"], 0);
    private readonly ComboBox natural = Choice(["未確認", "1", "2", "3", "4", "5"], 0);
    private readonly ComboBox background = Choice(["未確認", "1", "2", "3", "4", "5"], 0);
    private readonly ComboBox manual = Choice(["未確認", "1", "2", "3", "4", "5"], 0);
    private readonly ComboBox click = Choice(["未確認", "あり", "なし"], 0);
    private readonly ComboBox missing = Choice(["未確認", "あり", "なし"], 0);
    private readonly ComboBox contamination = Choice(["未確認", "あり", "なし"], 0);
    private readonly ComboBox noise = Choice(["未確認", "あり", "なし"], 0);
    private readonly CheckedListBox issues = new() { Dock = DockStyle.Fill, Height = 105, CheckOnClick = true, IntegralHeight = false };
    private readonly TextBox comment = new() { Multiline = true, ScrollBars = ScrollBars.Vertical, Dock = DockStyle.Fill, MaxLength = 8000 };
    private readonly CheckBox exportJson = new() { Text = "個別のJSONにも書き出す", AutoSize = true };
    private readonly CheckBox includeNote = new() { AutoSize = true };
    public int? Sound => sound.SelectedIndex > 0 ? sound.SelectedIndex : null;
    public int? Natural => natural.SelectedIndex > 0 ? natural.SelectedIndex : null;
    public bool ExportJson => exportJson.Checked;
    public bool IncludeNote => includeNote.Checked;
    public string ClickNoise => click.Text;
    public string MissingInstruments => missing.Text;
    public int? BackgroundNatural => background.SelectedIndex > 0 ? background.SelectedIndex : null;
    public int? ManualNatural => manual.SelectedIndex > 0 ? manual.SelectedIndex : null;
    public string Contamination => contamination.Text;
    public string Noise => noise.Text;
    public string Comment => comment.Text;
    public string[] Issues => issues.CheckedItems.Cast<string>().ToArray();

    public RatingDialog(string location, int? noteId)
    {
        Text = "比較区間の聴感評価";
        ClientSize = new(600, 550);
        StartPosition = FormStartPosition.CenterParent;
        var body = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new(10) };
        body.ColumnStyles.Add(new(SizeType.AutoSize));
        body.ColumnStyles.Add(new(SizeType.Percent, 100));
        includeNote.Text = noteId is int id ? $"ノート #{id} に関連付ける" : "関連付けるノートを選択できます";
        includeNote.Checked = noteId is not null;
        includeNote.Visible = noteId is not null;
        issues.Items.AddRange(["他楽器の混入", "音の欠落", "発音の検出漏れ", "過検出", "切り抜き境界のクリック音", "余韻の切断", "手動演奏時の違和感"]);
        var rows = new (string Name, Control Field)[] { ("記録位置", new Label { Text = location, AutoSize = true }), ("音質（5が良い）", sound), ("再構成の自然さ（5が自然）", natural),
            ("背景の自然さ", background), ("手動演奏の自然さ", manual), ("クリックノイズ", click), ("他楽器の欠損", missing),
            ("対象音への他楽器の混入", contamination), ("その他のノイズ", noise), ("確認した問題（複数可）", issues), ("コメント・出力機器", comment) };
        foreach (var (name, field) in rows)
        {
            var i = body.RowCount++;
            body.RowStyles.Add(new(field == comment ? SizeType.Percent : SizeType.AutoSize, field == comment ? 100 : 0));
            body.Controls.Add(new Label { Text = name, AutoSize = true, Margin = new(4, 7, 5, 3) }, 0, i);
            field.AccessibleName = name;
            body.Controls.Add(field, 1, i);
        }
        var ok = new Button { Text = "記録する", DialogResult = DialogResult.OK, AutoSize = true };
        var footer = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        footer.Controls.AddRange([ok, exportJson, includeNote]);
        body.RowStyles.Add(new(SizeType.AutoSize));
        body.Controls.Add(footer, 1, body.RowCount++);
        AcceptButton = ok;
        Controls.Add(body);
    }

    private static ComboBox Choice(string[] values, int selected)
    {
        var input = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
        input.Items.AddRange(values);
        input.SelectedIndex = selected;
        return input;
    }
}
