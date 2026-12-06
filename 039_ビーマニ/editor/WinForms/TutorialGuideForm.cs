namespace RhythmAudioLab.Editor;

internal sealed class TutorialGuideForm : Form
{
    private readonly Label course = TextLabel(520, true);
    private readonly Label step = TextLabel(520, true);
    private readonly Label task = TextLabel(520, false);
    private readonly Label check = TextLabel(520, false);
    private readonly Label result = TextLabel(520, false);
    private readonly Label progress = TextLabel(520, false);
    private readonly LinkLabel hint = new() { Text = "ヒント", AutoSize = true };
    private readonly LinkLabel more = new() { Text = "その他 ▾", AutoSize = true };
    private readonly ContextMenuStrip options = new();
    private readonly TableLayoutPanel panel = new() { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 1, Padding = new(10) };
    private bool expanded;

    internal readonly Button Next = MakeButton("次へ"), Back = MakeButton("戻る"), Exit = MakeButton("終了");
    internal readonly ToolStripMenuItem Skip = new("スキップ"), Retry = new("このステップをやり直す"), Auto = new("自動実行");
    internal readonly ToolStripMenuItem ContinueEditing = new("練習データで編集を続ける"), PlayWeb = new("Webプレイヤーで遊ぶ");
    internal readonly ToolStripMenuItem OwnSong = new("自分の曲で始める"), Restart = new("最初から学び直す"), Reference = new("完成見本を開く");

    internal TutorialGuideForm()
    {
        Text = "チュートリアルガイド";
        ClientSize = new(400, 225);
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.Dpi;
        ShowInTaskbar = false;
        FormBorderStyle = FormBorderStyle.FixedToolWindow;

        var viewport = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        panel.ColumnStyles.Add(new(SizeType.Percent, 100));
        Add(panel, course); Add(panel, progress); Add(panel, step); Add(panel, task);
        result.ForeColor = Color.FromArgb(0, 92, 153);
        result.BackColor = Color.FromArgb(222, 242, 255);
        Add(panel, result);
        var links = Flow();
        links.Controls.AddRange([hint, more]);
        Add(panel, links); Add(panel, check);
        var primary = Flow();
        primary.AccessibleName = "チュートリアルの主操作";
        primary.Controls.AddRange([Back, Next, Exit]);
        Add(panel, primary);
        options.Items.AddRange([Skip, Retry, Auto, Reference, ContinueEditing, PlayWeb, OwnSong, Restart]);
        hint.LinkClicked += (_, _) => { expanded = !expanded; ShowHint(); FitContent(); };
        more.LinkClicked += (_, _) => options.Show(more, new Point(0, more.Height));
        viewport.Controls.Add(panel);
        Controls.Add(viewport);
        Shown += (_, _) => FitContent();
        DpiChanged += (_, _) => BeginInvoke(FitContent);
        Disposed += (_, _) => options.Dispose();
    }

    internal void Present(string courseName, string number, string stepText, string instruction, string tip, string feedback,
        bool isComplete, bool canBack, bool canAct, bool canAdvance, bool canAuto, bool canReference)
    {
        course.Text = courseName;
        progress.Text = number;
        if (step.Text != stepText) expanded = false;
        step.Text = stepText;
        task.Text = instruction;
        check.Text = tip;
        result.Text = feedback;
        hint.Visible = !isComplete;
        ShowHint();
        Back.Enabled = canBack;
        Skip.Visible = Retry.Visible = !isComplete;
        Retry.Enabled = Skip.Enabled = canAct;
        Auto.Visible = canAuto;
        Reference.Visible = canReference;
        ContinueEditing.Visible = PlayWeb.Visible = OwnSong.Visible = isComplete;
        Restart.Enabled = isComplete || canAct;
        Next.Enabled = canAdvance;
        FitContent();
    }

    private void ShowHint()
    {
        hint.Text = expanded ? "ヒントを閉じる" : "ヒント";
        check.Visible = expanded && hint.Visible;
    }

    private void FitContent()
    {
        var area = Screen.FromControl(Owner ?? this).WorkingArea;
        var width = Math.Min(LogicalToDeviceUnits(400), Math.Max(1, area.Width - (Width - ClientSize.Width)));
        foreach (var label in new[] { course, progress, step, task, check, result })
            label.MaximumSize = new(Math.Max(1, width - panel.Padding.Horizontal - SystemInformation.VerticalScrollBarWidth - 6), 0);
        var height = Math.Min(panel.GetPreferredSize(new(width, 0)).Height, Math.Max(1, area.Height - (Height - ClientSize.Height)));
        var needed = new Size(width, height);
        if (ClientSize != needed) ClientSize = needed;
        Location = new(Math.Clamp(Left, area.Left, Math.Max(area.Left, area.Right - Width)),
            Math.Clamp(Top, area.Top, Math.Max(area.Top, area.Bottom - Height)));
    }

    internal void PlaceBeside(Form owner)
    {
        var area = Screen.FromControl(owner).WorkingArea;
        var x = owner.Right + Width + 8 <= area.Right
            ? owner.Right + 8
            : Math.Max(area.Left, Math.Min(owner.Right - Width - 20, area.Right - Width));
        Location = new(x, Math.Max(area.Top, Math.Min(owner.Top + 50, area.Bottom - Height)));
    }

    internal void RevealTarget(Control? target)
    {
        if (target is null || !target.Visible) return;
        var button = target.RectangleToScreen(target.ClientRectangle);
        if (!Bounds.IntersectsWith(button)) return;
        var area = Screen.FromControl(target).WorkingArea;
        var gap = LogicalToDeviceUnits(12);
        Point Fit(int x, int y) => new(
            Math.Clamp(x, area.Left, Math.Max(area.Left, area.Right - Width)),
            Math.Clamp(y, area.Top, Math.Max(area.Top, area.Bottom - Height)));
        Point[] alternatives = [Fit(Left, button.Bottom + gap), Fit(Left, button.Top - Height - gap),
            Fit(button.Right + gap, Top), Fit(button.Left - Width - gap, Top)];
        foreach (var location in alternatives.OrderBy(point => Math.Abs(point.X - Left) + Math.Abs(point.Y - Top)))
        {
            if (new Rectangle(location, Size).IntersectsWith(button)) continue;
            Location = location;
            return;
        }
    }

    private static void Add(TableLayoutPanel panel, Control control)
    {
        var row = panel.RowCount++;
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.Controls.Add(control, 0, row);
    }
    private static Label TextLabel(int width, bool bold) => new() { AutoSize = true, MaximumSize = new(width, 0), Padding = new(3, 3, 3, 5), Font = bold ? new(SystemFonts.MessageBoxFont!.FontFamily, 10, FontStyle.Bold) : SystemFonts.MessageBoxFont };
    private static Button MakeButton(string text) => new() { Text = text, AutoSize = true, MinimumSize = new(52, 31) };
    private static FlowLayoutPanel Flow() => new() { Dock = DockStyle.Fill, AutoSize = true, WrapContents = true, Margin = new(0, 8, 0, 0) };
}
