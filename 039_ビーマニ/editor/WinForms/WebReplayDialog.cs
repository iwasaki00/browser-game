namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button webReplay = ButtonFor("Web演奏ログを開く");

    private async Task OpenWebReplayAsync()
    {
        using var log = new OpenFileDialog { Title = "Webプレイヤーの演奏ログを選ぶ", Filter = "JSON (*.json)|*.json" };
        if (log.ShowDialog(this) != DialogResult.OK) return;
        using var folder = new FolderBrowserDialog { Description = "演奏に使用した、song.json または chart.json を含む曲フォルダ" };
        if (folder.ShowDialog(this) != DialogResult.OK) return;
        WebReplay.Result? result = null;
        await WorkAsync("譜面・WAVを照合し、Web演奏を再構成しています。",
            async () => result = await Task.Run(() => WebReplay.Read(log.FileName, folder.SelectedPath)));
        if (result is null) return;
        using var dialog = new WebReplayDialog(result);
        RememberWindow(dialog);
        dialog.ShowDialog(this);
        SetStatus("Web演奏ログの比較を終了しました。");
    }
}

internal sealed class WebReplayDialog : Form
{
    private readonly AudioOutput output = new();
    private readonly System.Windows.Forms.Timer clock = new() { Interval = 40 };
    private readonly Audition[] choices;
    private readonly ComboBox selected = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 170 };
    private readonly TrackBar seek = new() { Dock = DockStyle.Top, Minimum = 0, Maximum = 10000, TickStyle = TickStyle.None, AccessibleName = "試聴位置" };
    private readonly Label positionLabel = new() { AutoSize = true };
    private readonly CheckBox normalize = new() { AutoSize = true, Text = "RMSで音量をそろえる" };
    private readonly Label feedback = new() { AutoSize = true, MaximumSize = new(850, 0) };
    private ComparePlayback? stream;
    private int position;
    private bool updating;

    public WebReplayDialog(WebReplay.Result result)
    {
        Text = $"Web演奏の再現と比較 | {result.Title}";
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new(965, 565);
        MinimumSize = new(760, 470);
        AutoScaleMode = AutoScaleMode.Dpi;
        choices = [new("A 記録どおり", result.Recorded), new("B 入力補正後", result.Corrected),
            new("C オート再構成", result.Auto), new("原曲", result.Original)];
        selected.Items.AddRange(choices.Select(choice => (object)choice.Name).ToArray());
        selected.SelectedIndex = 0;
        var grid = new DataGridView { Dock = DockStyle.Fill, ReadOnly = true, AutoGenerateColumns = false, AllowUserToAddRows = false,
            AllowUserToDeleteRows = false, RowHeadersVisible = false, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
            AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, AccessibleName = "ノート別入力誤差" };
        foreach (var (key, label) in new (string, string)[] { ("Id", "ID"), ("Lane", "レーン"), ("Result", "判定"), ("JudgeFrame", "基準"),
            ("InputFrame", "入力"), ("ScheduledFrame", "発音予約"), ("CorrectedFrame", "補正後入力"),
            ("RawDeltaMs", "補正前 (ms)"), ("CorrectedDeltaMs", "補正後 (ms)") })
            grid.Columns.Add(new DataGridViewTextBoxColumn { DataPropertyName = key, HeaderText = label,
                DefaultCellStyle = new() { NullValue = "—", Format = key.EndsWith("Ms") ? "+0.000;-0.000;0.000" : "" } });
        grid.DataSource = result.Rows;
        grid.CellDoubleClick += (_, args) =>
        {
            if (args.RowIndex >= 0 && grid.Rows[args.RowIndex].DataBoundItem is WebReplay.Row row)
                Guard(() => SeekTo(Math.Max(0, row.JudgeFrame - result.Original.FramesFromMs(500))));
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, Padding = new(10) };
        layout.Controls.Add(new Label { Text = result.Validation, AutoSize = true, MaximumSize = new(900, 0) });
        layout.Controls.Add(new Label { AutoSize = true, Text = $"記録区間 0〜{result.CapturedThroughFrame / (double)result.Original.Rate:F3} 秒   ノート位置はサンプル番号   行をダブルクリックして移動" });
        var stats = result.AutoVsReference;
        layout.Controls.Add(new Label { AutoSize = true, Text = $"Cと基準WAVの差   最大 {stats.MaxDifference:E3}   RMS {stats.RmsDifference:E3}   クリッピング {stats.Clipped:N0}" });
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true };
        buttons.Controls.AddRange([selected, MakeButton("再生／一時停止", () => { if (output.Active) output.TogglePause(); else Start(); }),
            MakeButton("停止", () => { output.Stop(); stream = null; position = 0; UpdatePosition(); }), normalize,
            MakeButton("選択中の音声をWAV保存", Export), positionLabel]);
        layout.Controls.Add(buttons);
        layout.Controls.Add(seek);
        layout.Controls.Add(feedback);
        for (var i = 0; i < 6; i++) layout.RowStyles.Add(new(SizeType.AutoSize));
        layout.RowStyles.Add(new(SizeType.Percent, 100));
        layout.Controls.Add(grid, 0, 6);
        Controls.Add(layout);
        selected.SelectedIndexChanged += (_, _) => stream?.Switch(selected.SelectedIndex);
        normalize.CheckedChanged += (_, _) => Guard(() => { if (output.Frame is int frame) { position = frame; Start(output.Paused); } });
        seek.Scroll += (_, _) => { if (!updating) Guard(() => SeekTo((int)((long)seek.Value * (choices[0].Track.Frames - 1) / seek.Maximum))); };
        clock.Tick += (_, _) => Guard(() => { if (output.Frame is int frame) position = frame; UpdatePosition(); });
        output.Ended += (error, _) =>
        {
            stream = null;
            if (error is not null) feedback.Text = error.Message;
            else position = choices[0].Track.Frames;
            UpdatePosition();
        };
        FormClosed += (_, _) => { clock.Dispose(); output.Dispose(); };
        UpdatePosition();
        clock.Start();
    }

    private void Start(bool paused = false)
    {
        var track = choices[0].Track;
        if (position >= track.Frames) position = 0;
        stream = new(choices, track.Extent, position, selected.SelectedIndex, false, normalize.Checked, 0.75f);
        output.StartComparison(stream, paused);
    }

    private void SeekTo(int frame)
    {
        position = frame;
        if (output.Active) Start(output.Paused);
        UpdatePosition();
    }

    private void UpdatePosition()
    {
        var track = choices[0].Track;
        updating = true;
        seek.Value = (int)Math.Clamp((long)position * seek.Maximum / track.Frames, 0, seek.Maximum);
        updating = false;
        positionLabel.Text = $"{position / (double)track.Rate:F2} / {track.Frames / (double)track.Rate:F2} 秒";
    }

    private Button MakeButton(string text, Action action)
    {
        var button = new Button { Text = text, AutoSize = true };
        button.Click += (_, _) => Guard(action);
        return button;
    }

    private void Export()
    {
        using var dialog = new SaveFileDialog { Filter = "PCM16 WAV (*.wav)|*.wav", DefaultExt = "wav", FileName = "web-replay.wav" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var gain = WriteSelected(dialog.FileName);
        feedback.Text = $"PCM16 WAVを保存しました。書き出しゲイン {gain:P2}";
    }

    private double WriteSelected(string path)
    {
        var track = choices[selected.SelectedIndex].Track;
        var peak = Reconstructor.Peak(track);
        var gain = peak > 1 ? 0.999 / peak : 1;
        WaveFiles.WritePcm16(path, track, gain);
        return gain;
    }

    internal async Task RunSmokeAsync(string directory)
    {
        Start();
        await Task.Delay(180);
        if (output.Frame is not int frame || frame == 0) throw new InvalidOperationException("Web演奏を試聴できません。");
        selected.SelectedIndex = 1;
        if (!output.Active) throw new InvalidOperationException("音源の切り替えで再生が止まりました。");
        output.TogglePause();
        if (!output.Paused) throw new InvalidOperationException("比較試聴を一時停止できません。");
        output.TogglePause();
        selected.SelectedIndex = 2;
        selected.SelectedIndex = 3;
        output.Stop();
        stream = null;
        selected.SelectedIndex = 0;
        position = 0;
        UpdatePosition();
        var file = Path.Combine(directory, "winforms-recreated.wav");
        var gain = WriteSelected(file);
        var written = WaveFiles.Read(file);
        var expected = choices[0].Track;
        var pcm = SignalStats.Of(written, written.Extent, expected with { Samples = expected.Samples.Select(sample => (float)(sample * gain)).ToArray() });
        if (pcm.MaxDifference > 1d / 32768) throw new InvalidOperationException("再現WAVのPCM16再読込誤差が上限を超えました。");
        using var capture = new Bitmap(Width, Height);
        DrawToBitmap(capture, new Rectangle(Point.Empty, capture.Size));
        capture.Save(Path.Combine(directory, "winforms-replay.png"), System.Drawing.Imaging.ImageFormat.Png);
        File.WriteAllText(Path.Combine(directory, "winforms-pcm.json"),
            System.Text.Json.JsonSerializer.Serialize(new { Max = pcm.MaxDifference, Rms = pcm.RmsDifference,
                pcm.Clipped, Gain = gain, written.Rate, written.Frames }) + "\n");
    }

    private void Guard(Action action)
    {
        try { action(); }
        catch (Exception error) { output.Stop(); stream = null; feedback.Text = error.Message; }
    }
}
