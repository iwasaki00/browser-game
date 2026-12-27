namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed class PagesDialog : Form
    {
        private readonly TextBox folder = new() { Dock = DockStyle.Fill, ReadOnly = true };
        private readonly TextBox id = new() { Dock = DockStyle.Fill, MaxLength = 64, PlaceholderText = "例　demo-ja" };
        private readonly NumericUpDown version = Number(1, int.MaxValue, 1);
        private readonly ComboBox difficulty = new() { Dock = DockStyle.Fill, DropDownStyle = ComboBoxStyle.DropDownList };
        private readonly CheckBox rights = new() { AutoSize = true, Text = "この曲と収録音声の配信権を持っています。" };
        private readonly Button prepare = ButtonFor("公開データを作成");
        private readonly Label message = Info("GitHubへの送信やサイト公開は行いません。", 560);
        private bool busy;

        internal PagesDialog(string zip)
        {
            Text = "GitHub Pages用に準備";
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterParent;
            ClientSize = new(606, 470);
            MinimumSize = new(480, 350);
            MinimizeBox = MaximizeBox = false;
            var scroll = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            var stack = Stack();
            AddRow(stack, Heading("公開用フォルダを選択"));
            AddRow(stack, Info("選んだフォルダの下に songs/catalog.json と songs/曲ID/v番号/song.zip を作ります。player と songs を並べる場所を選んでください。", 560));
            var browse = ButtonFor("参照…");
            var path = new TableLayoutPanel { ColumnCount = 2, RowCount = 1, AutoSize = true, Dock = DockStyle.Fill };
            path.ColumnStyles.Add(new(SizeType.Percent, 100));
            path.ColumnStyles.Add(new(SizeType.AutoSize));
            path.Controls.Add(folder);
            path.Controls.Add(browse);
            AddRow(stack, path);
            AddRow(stack, Field("曲ID", id));
            AddRow(stack, Field("公開バージョン", version));
            difficulty.Items.AddRange(["かんたん", "ふつう", "むずかしい"]);
            difficulty.SelectedIndex = 1;
            AddRow(stack, Field("難易度", difficulty));
            AddRow(stack, Info("新しい曲には別のIDを指定します。同じ曲を更新するときは、同じIDで番号を増やしてください。旧版のZIPは残ります。", 560));
            AddRow(stack, Info("曲ZIPには原曲や比較用音声も含まれる場合があります。配信権のある音源だけを公開してください。", 560));
            AddRow(stack, rights);
            scroll.Controls.Add(stack);
            var cancel = ButtonFor("キャンセル");
            cancel.DialogResult = DialogResult.Cancel;
            CancelButton = cancel;
            var footer = Stack();
            footer.Dock = DockStyle.Bottom;
            message.BackColor = Color.AliceBlue;
            AddRow(footer, message);
            AddRow(footer, Buttons(prepare, cancel));
            Padding = new(14);
            Controls.AddRange([scroll, footer]);
            browse.Click += (_,_) =>
            {
                using var picker = new FolderBrowserDialog { Description = "公開用フォルダ（songs の親）を選択", UseDescriptionForTitle = true };
                if (picker.ShowDialog(this) == DialogResult.OK) folder.Text = picker.SelectedPath;
            };
            void UpdateReady() => prepare.Enabled = rights.Checked && folder.Text.Length > 0 && id.Text.Trim().Length > 0;
            rights.CheckedChanged += (_,_) => UpdateReady();
            folder.TextChanged += (_,_) => UpdateReady();
            id.TextChanged += (_,_) => UpdateReady();
            UpdateReady();
            FormClosing += (_,e) => { if (busy) e.Cancel = true; };
            prepare.Click += async (_,_) =>
            {
                if (busy) return;
                busy = true;
                scroll.Enabled = cancel.Enabled = prepare.Enabled = false;
                var root = folder.Text;
                var songId = id.Text.Trim();
                var revision = (int)version.Value;
                var level = difficulty.Text;
                try
                {
                    message.Text = "曲一覧を確認しています。";
                    var previous = await Task.Run(() => WebCatalog.Current(root, songId));
                    if (previous != null)
                    {
                        if (revision <= previous.Version)
                        {
                            message.Text = $"「{previous.Title}」は v{previous.Version} です。番号を増やすか、新しい曲IDを指定してください。";
                            return;
                        }
                        message.Text = "更新をキャンセルしました。";
                        if (MessageBox.Show(this, $"「{previous.Title}」（{songId}）の公開バージョンを v{previous.Version} から v{revision} に更新しますか？\n前のZIPは残ります。",
                            "曲一覧の更新", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                    }
                    message.Text = "曲ZIPと譜面の内容を確認しています。";
                    var song = await Task.Run(() => WebCatalog.Prepare(root, zip, songId, revision, level, previous?.Version));
                    MessageBox.Show(this, $"「{song.Title}」 {song.NoteCount} ノートを登録しました。\n\n{Path.Combine(root, "songs", "catalog.json")}\n{Path.Combine(root, "songs", song.Url.Replace('/', Path.DirectorySeparatorChar))}\n\n公開サイトへの反映は手動で行ってください。",
                        "公開データを作成しました", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    busy = false;
                    DialogResult = DialogResult.OK;
                }
                catch (Exception error)
                {
                    message.Text = error is System.Text.Json.JsonException ? "曲一覧または曲ZIPのJSONを確認してください。" : error.Message;
                }
                finally
                {
                    busy = false;
                    scroll.Enabled = cancel.Enabled = true;
                    UpdateReady();
                }
            };
        }
    }
}
