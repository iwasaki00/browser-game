using System.Drawing.Drawing2D;
using System.ComponentModel;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button qualityLab = ButtonFor("演奏品質を比較");

    private async Task OpenQualityLabAsync()
    {
        using var logs = new OpenFileDialog { Title = "同じ譜面の演奏ログを2〜8件選択", Filter = "JSON (*.json)|*.json", Multiselect = true };
        if (logs.ShowDialog(this) != DialogResult.OK) return;
        using var folder = new FolderBrowserDialog { Description = "演奏に使用した曲パッケージの展開先" };
        if (folder.ShowDialog(this) != DialogResult.OK) return;
        TakeQuality.Session? session = null;
        await WorkAsync("演奏ログと譜面を照合しています。", async () =>
            session = await Task.Run(() => TakeQuality.Read(folder.SelectedPath, logs.FileNames)));
        if (session is null) return;
        using var dialog = new QualityLabDialog(session);
        RememberWindow(dialog);
        dialog.ShowDialog(this);
    }
}

internal sealed class QualityLabDialog : Form
{
    private readonly TakeQuality.Session session;
    private readonly AudioOutput output = new();
    private readonly DataGridView metrics = Grid("テイク別の集計"), notes = Grid("ノート別の重ね合わせ");
    private readonly ComboBox take = new() { Width = 115, DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly CheckBox corrected = new() { AutoSize = true, Text = "補正後を表示", Checked = true };
    private readonly Label feedback = new() { AutoSize = true };
    private readonly Label conditions = new() { AutoSize = true, MaximumSize = new(1050, 0) };
    private readonly QualityPlot plot;
    private readonly FlowLayoutPanel actions = new() { Dock = DockStyle.Fill, AutoSize = true };
    private readonly Dictionary<int, int> rowIndices = [];
    private WebReplay.Result? replay;
    private ComparePlayback? stream;
    private int loadedTake = -1, selectedRow;
    private bool loading;

    public QualityLabDialog(TakeQuality.Session session)
    {
        this.session = session;
        Text = $"PLAY QUALITY LAB | {session.Takes[0].Review.Take.Title}";
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new(1130, 720);
        MinimumSize = new(850, 560);
        AutoScaleMode = AutoScaleMode.Dpi;
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 7, Padding = new(10) };
        foreach (var row in new (SizeType Type, float Size)[] { (SizeType.AutoSize, 0), (SizeType.Absolute, 160), (SizeType.Percent, 55),
            (SizeType.Percent, 45), (SizeType.AutoSize, 0), (SizeType.AutoSize, 0), (SizeType.AutoSize, 0) })
            layout.RowStyles.Add(new(row.Type, row.Size));
        layout.Controls.Add(new Label { AutoSize = true, Text = session.Conditions + "  誤差30件未満は参考値。早押し < −5 ms、遅押し > +5 ms。" }, 0, 0);
        var table = new TabControl { Dock = DockStyle.Fill };
        var total = new TabPage("テイク集計");
        total.Controls.Add(metrics);
        var laneGrid = Grid("レーン別の集計");
        var laneTab = new TabPage("レーン別傾向");
        laneTab.Controls.Add(laneGrid);
        table.TabPages.AddRange([total, laneTab]);
        layout.Controls.Add(table, 0, 1);
        plot = new(session) { Dock = DockStyle.Fill };
        layout.Controls.Add(plot, 0, 2);
        layout.Controls.Add(notes, 0, 3);
        take.Items.AddRange(session.Takes.Select(entry => (object)entry.Label).ToArray());
        take.SelectedIndex = 0;
        actions.Controls.AddRange([take, corrected, Button("A 記録", async () => await AuditionAsync(0)),
            Button("B 補正", async () => await AuditionAsync(1)), Button("C オート", async () => await AuditionAsync(2)),
            Button("停止", () => { Stop(); return Task.CompletedTask; })]);
        layout.Controls.Add(actions, 0, 4);
        layout.Controls.Add(conditions, 0, 5);
        layout.Controls.Add(feedback, 0, 6);
        Controls.Add(layout);
        string[] aggregateHeaders = ["テイク", "スコア", "最大コンボ", "判定精度", "誤差件数", "中央値 ms", "MAE ms", "P90 ms", "早／中／遅"];
        AddColumns(metrics, aggregateHeaders);
        AddColumns(laneGrid, ["テイク／レーン", .. aggregateHeaders.Skip(1)]);
        AddColumns(notes, ["ノートID", "時刻 (秒)", "レーン", .. session.Takes.Select(entry => entry.Label)]);
        var rows = session.Takes[0].Review.Rows;
        for (var i = 0; i < rows.Length; i++)
        {
            rowIndices.Add(rows[i].Id, i);
            notes.Rows.Add(rows[i].Id, (rows[i].JudgeFrame / (double)session.Waveform.Rate).ToString("F3"), rows[i].Lane);
        }
        void UpdateTables()
        {
            metrics.Rows.Clear();
            laneGrid.Rows.Clear();
            for (var i = 0; i < session.Takes.Length; i++)
            {
                var entry = session.Takes[i];
                var review = entry.Review;
                var stats = TakeQuality.Measure(review.Rows, corrected.Checked);
                metrics.Rows.Add(Cells(entry.Label, stats, review.Take.Summary?.Score, review.Take.Summary?.MaxCombo));
                foreach (var lane in TakeQuality.Lanes)
                    laneGrid.Rows.Add(Cells($"{entry.Label} · {lane}", TakeQuality.Measure(review.Rows.Where(row => row.Lane == lane), corrected.Checked)));
                foreach (var row in review.Rows)
                {
                    var cell = notes.Rows[rowIndices[row.Id]].Cells[3 + i];
                    var error = corrected.Checked ? row.CorrectedDeltaMs : row.RawDeltaMs;
                    cell.Value = row.Result == "MISS" ? "× MISS" : error is double value ? $"{value:+0.0;-0.0;0.0} ms" : row.Result;
                    cell.Style.ForeColor = QualityPlot.ErrorColor(error, row.Result);
                }
            }
            plot.Corrected = corrected.Checked;
            plot.Invalidate();
        }
        corrected.CheckedChanged += (_, _) => UpdateTables();
        notes.SelectionChanged += (_, _) =>
        {
            if (notes.CurrentCell is not { } cell) return;
            selectedRow = cell.RowIndex;
            if (cell.ColumnIndex >= 3) take.SelectedIndex = cell.ColumnIndex - 3;
            plot.SelectedId = rows[selectedRow].Id;
            plot.Invalidate();
            Stop();
        };
        plot.Picked += id =>
        {
            if (rowIndices.TryGetValue(id, out var i)) notes.CurrentCell = notes.Rows[i].Cells[0];
        };
        take.SelectedIndexChanged += (_, _) => { Stop(); UpdateConditions(); };
        output.Ended += (error, _) => { stream = null; if (error is not null) feedback.Text = error.Message; };
        FormClosed += (_, _) => output.Dispose();
        UpdateTables();
        UpdateConditions();
    }

    private static DataGridView Grid(string label) => new() { Dock = DockStyle.Fill, ReadOnly = true, AllowUserToAddRows = false,
        AllowUserToDeleteRows = false, RowHeadersVisible = false, AccessibleName = label, SelectionMode = DataGridViewSelectionMode.CellSelect,
        AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, MultiSelect = false };

    private static void AddColumns(DataGridView grid, IEnumerable<string> headers)
    {
        foreach (var header in headers) grid.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = header, SortMode = DataGridViewColumnSortMode.NotSortable });
    }

    private static object[] Cells(string label, TakeQuality.Metrics stats, int? score = null, int? combo = null) =>
        [label, score ?? stats.Score, combo?.ToString() ?? "—", Percent(stats.Accuracy),
            stats.SampleCount < 30 ? $"{stats.SampleCount} 参考" : stats.SampleCount,
            Number(stats.Median), Number(stats.MeanAbsolute), Number(stats.P90Absolute),
            $"{Percent(stats.Early)} / {Percent(stats.Neutral)} / {Percent(stats.Late)}"];

    private static string Number(double? value) => value?.ToString("F1") ?? "—";
    private static string Percent(double? value) => value?.ToString("P0") ?? "—";

    private static Button Button(string label, Func<Task> action)
    {
        var button = new Button { Text = label, AutoSize = true };
        button.Click += async (_, _) => await action();
        return button;
    }

    private void UpdateConditions()
    {
        var entry = session.Takes[take.SelectedIndex];
        var info = entry.Review.Take;
        var settings = TakeQuality.Settings(info);
        var timing = settings.Length == 0 ? "補正設定不明" : string.Join(" ／ ", settings.Take(2));
        if (settings.Length > 2) timing += $" ほか{settings.Length - 2}条件";
        conditions.Text = $"{entry.Label}  {info.StartedAt?.ToLocalTime():g}   {TakeQuality.Devices(info)}   {timing}";
    }

    private async Task AuditionAsync(int mode)
    {
        if (loading) return;
        try
        {
            if (stream is not null && output.Active) { stream.Switch(mode); return; }
            var index = take.SelectedIndex;
            var target = session.Takes[0].Review.Rows[selectedRow];
            if (loadedTake != index || replay is null)
            {
                loading = true;
                actions.Enabled = notes.Enabled = plot.Enabled = false;
                replay = await Task.Run(() => WebReplay.Read(session.Takes[index].Path, session.Directory));
                loadedTake = index;
            }
            if (IsDisposed) return;
            var audio = replay.Original;
            var range = new FrameRange(Math.Max(0, target.JudgeFrame - audio.FramesFromMs(350)), Math.Min(audio.Frames, target.JudgeFrame + audio.FramesFromMs(650)));
            Audition[] sources = [new("A 記録", replay.Recorded), new("B 補正", replay.Corrected), new("C オート", replay.Auto)];
            stream = new(sources, range, range.Start, mode, true, false, 0.72f);
            output.StartComparison(stream);
            feedback.Text = $"ノート #{target.Id} · 同じ区間・共通ゲインでループ試聴" + (target.JudgeFrame >= replay.CapturedThroughFrame ? " · このテイクでは記録範囲外" : "");
        }
        catch (Exception error) { Stop(); feedback.Text = error.Message; }
        finally
        {
            loading = false;
            if (!IsDisposed) actions.Enabled = notes.Enabled = plot.Enabled = true;
        }
    }

    private void Stop() { output.Stop(); stream = null; feedback.Text = ""; }

    internal async Task CaptureTestAsync(string path)
    {
        await AuditionAsync(0);
        await Task.Delay(180);
        if (!output.Active || output.Frame is not int frame || frame <= 0) throw new InvalidOperationException(feedback.Text);
        await AuditionAsync(1);
        await AuditionAsync(2);
        Stop();
        using var image = new Bitmap(Width, Height);
        DrawToBitmap(image, new Rectangle(Point.Empty, image.Size));
        image.Save(path, System.Drawing.Imaging.ImageFormat.Png);
    }
}

internal sealed class QualityPlot : Control
{
    private readonly TakeQuality.Session session;
    private readonly float[] envelope;
    private readonly double rawLimit, correctedLimit;
    private readonly Color[] series = [Color.DarkCyan, Color.DarkOrchid, Color.OrangeRed, Color.DarkGoldenrod, Color.DarkGreen, Color.RoyalBlue, Color.DarkSlateBlue, Color.Maroon];
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    internal bool Corrected { get; set; } = true;
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    internal int? SelectedId { get; set; }
    public event Action<int>? Picked;

    public QualityPlot(TakeQuality.Session session)
    {
        this.session = session;
        DoubleBuffered = true;
        AccessibleName = "テイクごとの入力誤差と背景波形";
        var rows = session.Takes.SelectMany(entry => entry.Review.Rows).ToArray();
        static double Range(IEnumerable<double?> values) =>
            Math.Max(50, 50 * Math.Ceiling(values.OfType<double>().Select(Math.Abs).DefaultIfEmpty().Max() / 50));
        rawLimit = Range(rows.Select(row => row.RawDeltaMs));
        correctedLimit = Range(rows.Select(row => row.CorrectedDeltaMs));
        var track = session.Waveform;
        envelope = new float[1200];
        for (var i = 0; i < track.Samples.Length; i++)
        {
            var bucket = (int)((long)i * envelope.Length / track.Samples.Length);
            envelope[bucket] = Math.Max(envelope[bucket], Math.Abs(track.Samples[i]));
        }
    }

    public static Color ErrorColor(double? error, string grade) => grade == "MISS" ? Color.DarkSlateGray
        : error < -5 ? Color.RoyalBlue : error > 5 ? Color.Firebrick : Color.Gray;

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.Clear(Color.White);
        if (Width < 100 || Height < 100) return;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        var plot = new Rectangle(63, 27, Width - 88, Height - 88);
        var baseline = plot.Top + plot.Height / 2;
        var waveCenter = Height - 24;
        var limit = Corrected ? correctedLimit : rawLimit;
        int X(int frame) => plot.Left + (int)((long)frame * plot.Width / session.Waveform.Frames);
        int Y(double error) => baseline - (int)(error * (plot.Height - 13) / (2 * limit));
        g.DrawString("入力誤差 (ms)   青 早押し   赤 遅押し   灰 ±5 ms   × MISS", Font, Brushes.DimGray, 8, 4);
        var legend = plot.Right - 40 * session.Takes.Length;
        for (var i = 0; i < session.Takes.Length; i++)
        {
            using var ink = new SolidBrush(series[i]);
            g.DrawString(session.Takes[i].Label, Font, ink, legend + i * 40, 4);
        }
        foreach (var tick in new[] { -limit, -limit / 2, 0, limit / 2, limit })
        {
            g.DrawLine(tick == 0 ? Pens.Silver : Pens.Gainsboro, plot.Left, Y(tick), plot.Right, Y(tick));
            g.DrawString(tick.ToString(), Font, Brushes.DimGray, 10, Y(tick) - 7);
        }
        g.DrawString("背景波形", Font, Brushes.DimGray, 8, waveCenter - 8);
        for (var i = 0; i < envelope.Length; i++)
        {
            var x = plot.Left + i * plot.Width / envelope.Length;
            var h = Math.Min(17, (int)(22 * envelope[i]));
            g.DrawLine(Pens.DarkGray, x, waveCenter - h, x, waveCenter + h);
        }
        for (var i = 0; i < session.Takes.Length; i++)
        {
            using var line = new Pen(Color.FromArgb(150, series[i]));
            Point? previous = null;
            foreach (var row in session.Takes[i].Review.Rows)
            {
                var error = Corrected ? row.CorrectedDeltaMs : row.RawDeltaMs;
                var x = X(row.JudgeFrame);
                if (row.Result == "MISS")
                {
                    var y = plot.Bottom + i * 2;
                    g.DrawLine(line, x - 3, y - 3, x + 3, y + 3);
                    g.DrawLine(line, x - 3, y + 3, x + 3, y - 3);
                    previous = null;
                }
                else if (error is double value)
                {
                    var point = new Point(x, Y(value));
                    if (previous is { } at) g.DrawLine(line, at, point);
                    previous = point;
                    var ink = value < -5 ? Brushes.RoyalBlue : value > 5 ? Brushes.Firebrick : Brushes.Gray;
                    g.FillEllipse(ink, x - 3, point.Y - 3, 6, 6);
                }
            }
        }
        if (session.Takes[0].Review.Rows.FirstOrDefault(row => row.Id == SelectedId) is { } selected)
            g.DrawLine(Pens.DarkSlateGray, X(selected.JudgeFrame), plot.Top, X(selected.JudgeFrame), Height - 4);
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        var frame = (e.X - 63) * (double)session.Waveform.Frames / Math.Max(1, Width - 88);
        var closest = session.Takes[0].Review.Rows.MinBy(row => Math.Abs(frame - row.JudgeFrame));
        if (closest is not null) Picked?.Invoke(closest.Id);
    }
}
