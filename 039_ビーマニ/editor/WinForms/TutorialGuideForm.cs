namespace RhythmAudioLab.Editor;

internal sealed class TutorialGuideForm : Form
{
    private readonly Label course = TextLabel(520, true);
    private readonly Label step = TextLabel(520, true);
    private readonly Label task = TextLabel(520, false);
    private readonly Label reason = TextLabel(520, false);
    private readonly Label check = TextLabel(520, false);
    private readonly Label result = TextLabel(520, false);
    private readonly FlowLayoutPanel normal = Flow();
    private readonly FlowLayoutPanel completed = Flow();

    internal readonly Button Action = MakeButton("操作する"), Next = MakeButton("次へ"), Back = MakeButton("戻る"), Skip = MakeButton("スキップ");
    internal readonly Button Hint = MakeButton("ヒント"), Retry = MakeButton("このステップをやり直す"), Auto = MakeButton("自動実行"), Exit = MakeButton("終了して通常編集へ戻る");
    internal readonly Button ContinueEditing = MakeButton("このまま編集を続ける"), PlayWeb = MakeButton("Webプレイヤーで遊ぶ");
    internal readonly Button OwnSong = MakeButton("自分の曲で始める"), Restart = MakeButton("最初から学び直す");
    internal readonly Button Reference = MakeButton("完成見本を開く");

    internal TutorialGuideForm()
    {
        Text = "チュートリアルガイド";
        ClientSize = new(570, 430);
        MinimumSize = new(480, 360);
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.Dpi;
        ShowInTaskbar = false;
        FormBorderStyle = FormBorderStyle.SizableToolWindow;

        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, AutoSize = false, ColumnCount = 1, Padding = new(14) };
        panel.ColumnStyles.Add(new(SizeType.Percent, 100));
        Add(panel, course); Add(panel, step);
        Add(panel, Section("今回やること")); Add(panel, task);
        Add(panel, Section("なぜ必要か")); Add(panel, reason);
        Add(panel, Section("結果の確認ポイント")); Add(panel, check);
        result.ForeColor = Color.FromArgb(0, 92, 153);
        result.BackColor = Color.FromArgb(222, 242, 255);
        Add(panel, result);
        normal.Controls.AddRange([Action, Next, Back, Skip, Hint, Retry, Auto, Reference, Exit]);
        completed.Controls.AddRange([ContinueEditing, PlayWeb, OwnSong, Restart]);
        Add(panel, normal); Add(panel, completed);
        Controls.Add(panel);
    }

    internal void Present(string courseName, string stepText, string instruction, string why, string confirmation, string feedback,
        bool isComplete, bool canBack, bool canAct, bool canAdvance, bool canAuto)
    {
        course.Text = courseName;
        step.Text = stepText;
        task.Text = instruction;
        reason.Text = why;
        check.Text = confirmation;
        result.Text = feedback;
        normal.Visible = !isComplete;
        completed.Visible = isComplete;
        Back.Enabled = canBack;
        Action.Enabled = Retry.Enabled = Skip.Enabled = canAct;
        Auto.Enabled = canAuto;
        Next.Enabled = canAdvance;
    }

    internal void PlaceBeside(Form owner)
    {
        var area = Screen.FromControl(owner).WorkingArea;
        var x = owner.Right + Width + 8 <= area.Right
            ? owner.Right + 8
            : Math.Max(area.Left, Math.Min(owner.Right - Width - 20, area.Right - Width));
        Location = new(x, Math.Max(area.Top, Math.Min(owner.Top + 50, area.Bottom - Height)));
    }

    private static void Add(TableLayoutPanel panel, Control control)
    {
        var row = panel.RowCount++;
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.Controls.Add(control, 0, row);
    }
    private static Label TextLabel(int width, bool bold) => new() { AutoSize = true, MaximumSize = new(width, 0), Padding = new(3, 3, 3, 5), Font = bold ? new(SystemFonts.MessageBoxFont!.FontFamily, 10, FontStyle.Bold) : SystemFonts.MessageBoxFont };
    private static Label Section(string text) => new() { Text = text, AutoSize = true, Margin = new(3, 7, 3, 0), ForeColor = Color.FromArgb(80, 80, 80) };
    private static Button MakeButton(string text) => new() { Text = text, AutoSize = true, MinimumSize = new(52, 31) };
    private static FlowLayoutPanel Flow() => new() { Dock = DockStyle.Fill, AutoSize = true, WrapContents = true, Margin = new(0, 8, 0, 0) };
}
