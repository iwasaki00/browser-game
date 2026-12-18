namespace RhythmAudioLab.Editor;

internal sealed class ProjectFileDialog : Form
{
    private readonly string[] paths;
    private readonly bool history;
    private readonly Label heading = new() { Dock = DockStyle.Fill, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft, UseMnemonic = false };
    private readonly Label summary = new() { Dock = DockStyle.Fill, AutoEllipsis = true, UseMnemonic = false };
    private readonly Label details = new() { Dock = DockStyle.Fill, AutoEllipsis = true, UseMnemonic = false };
    private readonly ListView list = new() { View = View.Details, Dock = DockStyle.Fill, FullRowSelect = true,
        HideSelection = false, MultiSelect = false, HeaderStyle = ColumnHeaderStyle.Nonclickable, ShowItemToolTips = true };
    private readonly Button proceed = new() { AutoSize = true, Enabled = false, Padding = new(10, 5, 10, 5),
        BackColor = Color.FromArgb(23, 88, 157), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
    private readonly Button choose = new() { Text = "別のJSONを選ぶ", DialogResult = DialogResult.Retry, AutoSize = true, Padding = new(6,5,6,5) };
    internal ProjectFile? Preview { get; private set; }
    internal string? SelectedPath => list.SelectedItems.Count == 1 ? list.SelectedItems[0].Tag as string : null;
    internal Action<ProjectFileDialog>? Loaded;
    internal void Confirm() => proceed.PerformClick();

    internal ProjectFileDialog(string[] paths, bool history)
    {
        this.paths = paths;
        this.history = history;
        Text = history ? "最近使った編集プロジェクト" : "編集プロジェクトを開く";
        StartPosition = FormStartPosition.CenterParent;
        AutoScaleMode = AutoScaleMode.Dpi;
        ShowInTaskbar = false;
        MinimizeBox = false;
        MaximizeBox = false;
        BackColor = Color.White;
        ForeColor = Color.FromArgb(28, 51, 80);
        ClientSize = new(792, history ? 435 : 402);
        MinimumSize = new(660, 390);
        var layout = new TableLayoutPanel { Padding = new(20,14,20,12), Dock = DockStyle.Fill, RowCount = 5, ColumnCount = 1 };
        Controls.Add(layout);
        layout.ColumnStyles.Add(new(SizeType.Percent, 100));
        foreach (var height in new[] { 42, 60, 0, 56, 50 })
            layout.RowStyles.Add(height == 0 ? new(SizeType.Percent,100) : new(SizeType.Absolute,height));
        heading.Font = new Font(Font.FontFamily, 15, FontStyle.Bold);
        heading.Text = "JSONを確認しています…";
        layout.Controls.Add(heading,0,0);
        layout.Controls.Add(summary,0,1);
        layout.Controls.Add(list,0,2);
        details.BackColor = Color.AliceBlue;
        details.Padding = new(9,6,9,4);
        layout.Controls.Add(details,0,3);
        var commands = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.RightToLeft, WrapContents = false };
        var cancel = new Button { Text = "キャンセル", AutoSize = true, Padding = new(6,5,6,5), DialogResult = DialogResult.Cancel };
        proceed.Text = history ? "内容を確認" : "このプロジェクトを開く";
        proceed.Click += (_,_) => DialogResult = DialogResult.OK;
        commands.Controls.AddRange([proceed,cancel,choose]);
        layout.Controls.Add(commands,0,4);
        AcceptButton = proceed;
        CancelButton = cancel;
        list.SelectedIndexChanged += (_,_) =>
        {
            if (!history) return;
            proceed.Enabled = SelectedPath != null;
            details.Text = SelectedPath ?? list.SelectedItems.Cast<ListViewItem>().FirstOrDefault()?.ToolTipText ?? "";
        };
        list.DoubleClick += (_,_) => { if (history) Confirm(); };
        Shown += async (_,_) =>
        {
            if (history) await PopulateHistoryAsync();
            else
            {
                var file = await Task.Run(() => ProjectFile.Inspect(paths[0]));
                if (!IsDisposed) PopulatePreview(file);
            }
            if (!IsDisposed && Visible) Loaded?.Invoke(this);
        };
    }

    private void Column(string text, int width) => list.Columns.Add(text, LogicalToDeviceUnits(width));

    private static string Updated(ProjectFile file) => file.Modified?.ToString("yyyy/MM/dd HH:mm:ss") ?? "—";

    private async Task PopulateHistoryAsync()
    {
        heading.Text = Text;
        summary.Text = paths.Length == 0 ? "履歴はまだありません。「別のJSONを選ぶ」から開けます。"
            : "最後に使った順に最大8件を表示します。\n開きたい行を選んで「内容を確認」を押してください。";
        Column("曲名",145); Column("ファイル名",189); Column("更新日時",146); Column("種類",235);
        foreach (var path in paths)
        {
            var file = await Task.Run(() => ProjectFile.Inspect(path));
            if (IsDisposed || !Visible) return;
            var row = new ListViewItem(new[] { file.Title ?? "—", file.FileName, Updated(file),
                file.Description + (file.BackupName ? "  バックアップ名" : "") });
            if (file.CanOpen) row.Tag = path;
            else row.ForeColor = Color.Firebrick;
            row.ToolTipText = file.CanOpen ? path : $"{file.Message}\n{path}";
            list.Items.Add(row);
            if (list.Items.Count == 1) row.Selected = true;
        }
    }

    private void PopulatePreview(ProjectFile file)
    {
        Preview = file;
        if (!file.CanOpen)
        {
            heading.Text = file.Description;
            heading.ForeColor = Color.Firebrick;
            summary.Text = $"{file.FileName}\n{file.FilePath}";
            var message = new Label { Dock = DockStyle.Fill, Text = file.Message, Padding = new(15), BackColor = Color.Linen,
                TextAlign = ContentAlignment.MiddleLeft, Font = new Font(Font.FontFamily, 11), UseMnemonic = false };
            var layout = (TableLayoutPanel)list.Parent!;
            list.Visible = false;
            layout.Controls.Remove(list);
            list.Dispose();
            layout.Controls.Add(message,0,2);
            details.Text = "編集内容は変わっていません。「別のJSONを選ぶ」で選び直せます。";
            proceed.Visible = false;
            AcceptButton = choose;
            choose.Focus();
            return;
        }

        heading.Text = string.IsNullOrWhiteSpace(file.Title) ? "曲名の記録なし" : file.Title;
        var rows = file.Rows;
        summary.Text = $"{file.FileName}    ／    更新日時  {Updated(file)}\n{file.Description}    ·    {rows.Length}区間    ·    登録音源 {file.Totals.Stems}件（原曲を除く）";
        Column("区間",192); Column("音源",71); Column("候補",85); Column("採用",85);
        Column("保留",85); Column("除外",85); Column("譜面ノート",98);
        static string Count(int? n) => n?.ToString("N0") ?? "—";
        void Add(ProjectCounts s, bool total)
        {
            var row = new ListViewItem(new[] { s.Name, Count(s.Stems), Count(s.Candidates), Count(s.Adopted),
                Count(s.Pending), Count(s.Excluded), Count(s.Notes) });
            if (total) { row.BackColor = Color.AliceBlue; row.ForeColor = Color.FromArgb(21,78,151); }
            list.Items.Add(row);
        }
        if (file.Multiple != null) Add(file.Totals,true);
        foreach (var row in rows) Add(row,false);
        details.Text = (file.BackupName ? "削除前バックアップのファイル名です。元を残すには「名前を付けて保存」を使います。"
            : "「—」は記録なし。採用は候補の状態、譜面ノートは手動配置を含む件数です。")
            + "\n" + file.FilePath;
        proceed.Enabled = true;
        proceed.Focus();
    }
}
