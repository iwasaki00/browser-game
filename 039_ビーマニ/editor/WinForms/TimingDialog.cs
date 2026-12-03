namespace RhythmAudioLab.Editor;

internal sealed class TimingDialog : Form
{
    public TimingDialog(AudioTrack track, ManualInput[] inputs, double offsetMs)
    {
        Text = "手動入力の時刻と分布";
        ClientSize = new(950, 620);
        MinimumSize = new(740, 440);
        StartPosition = FormStartPosition.CenterParent;
        var matched = inputs.Where(input => input.ReferenceFrame.HasValue).ToArray();
        var offset = track.FramesFromMs(offsetMs);
        double Ms(int frames) => track.MsFromFrames(frames);
        var bins = new[] { "< −100", "−100～−50", "−50～−20", "−20～20", "20～50", "50～100", "≥ 100" };
        var observed = ManualReview.Distribution(matched.Select(input => Ms(input.DeviceFrame - input.ReferenceFrame!.Value)));
        var baseline = ManualReview.Distribution(matched.Select(input => Ms(input.WriteFrame + input.NoteTimingOffset - input.ReferenceFrame!.Value)));
        var adjusted = ManualReview.Distribution(matched.Select(input => Ms(input.WriteFrame + input.NoteTimingOffset + offset - input.ReferenceFrame!.Value)));
        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, Padding = new(10) };
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.RowStyles.Add(new(SizeType.Absolute, 196));
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.RowStyles.Add(new(SizeType.Percent, 100));
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.Controls.Add(new Label { Text = $"ノート基準との差 (ms) · 対応 {matched.Length}/{inputs.Length} · オフライン補正 {Ms(offset):+0.000;-0.000;0.000} ms", AutoSize = true });
        var histogram = Table("誤差範囲 (ms)", "入力時のデバイス位置", "予約・補正前", "予約・補正後");
        for (var i = 0; i < bins.Length; i++) histogram.Rows.Add(bins[i], observed[i], baseline[i], adjusted[i]);
        panel.Controls.Add(histogram);
        panel.Controls.Add(new Label { AutoSize = true, Text = "OSイベント時刻はアプリが受け取った時点。デバイス位置はWindows APIの値です。\n物理キーやスピーカーまでの実測遅延は含みません。" });
        var events = Table("イベント経過 ms", "レーン", "ノート", "デバイス位置 ms", "次に生成する位置 ms", "実際のライブ予約 ms", "オフライン補正後 ms", "補正前入力差 ms");
        foreach (var input in inputs)
            events.Rows.Add(input.EventElapsedMs.ToString("F2"), input.Lane, input.NoteId?.ToString() ?? "—", Ms(input.DeviceFrame).ToString("F2"),
                Ms(input.WriteFrame).ToString("F2"), input.LiveFrame is int live ? Ms(live).ToString("F2") : "—",
                input.NoteId.HasValue ? Ms(input.WriteFrame + input.NoteTimingOffset + offset).ToString("F2") : "—",
                input.ReferenceFrame is int reference ? Ms(input.DeviceFrame - reference).ToString("F2") : "—");
        panel.Controls.Add(events);
        var save = new Button { Text = "入力ログをJSONに保存", AutoSize = true };
        save.Click += (_, _) =>
        {
            using var picker = new SaveFileDialog { Filter = "JSON (*.json)|*.json", FileName = "manual-input.json" };
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            try { StudyJson.Save(picker.FileName, new { sampleRate = track.Rate, offsetMs, bins, observed, baseline, adjusted, inputs }); }
            catch (Exception error) { MessageBox.Show(this, error.Message, "保存エラー"); }
        };
        panel.Controls.Add(save);
        Controls.Add(panel);
    }

    private static DataGridView Table(params string[] columns)
    {
        var grid = new DataGridView
        {
            Dock = DockStyle.Fill, ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
            RowHeadersVisible = false, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
        };
        foreach (var header in columns) grid.Columns.Add(header, header);
        return grid;
    }
}
