using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private static readonly Keys[] DefaultLaneKeys = [Keys.A, Keys.S, Keys.D, Keys.F, Keys.G, Keys.Space];
    private static string KeyFile => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RhythmAudioLab", "keys.json");
    private Keys[] laneKeys = ReadKeys(KeyFile);
    private readonly Button configureKeys = ButtonFor("キー設定");
    private string KeyHelp => string.Join(" / ", laneKeys.Select(KeyLabel));

    private static bool PlayableKey(Keys key) => key is >= Keys.A and <= Keys.Z or >= Keys.D0 and <= Keys.D9
        or >= Keys.NumPad0 and <= Keys.NumPad9 or >= Keys.Left and <= Keys.Down or Keys.Space
        or Keys.Oem1 or Keys.Oemplus or Keys.Oemcomma or Keys.OemMinus or Keys.OemPeriod or Keys.OemQuestion
        or Keys.Oemtilde or Keys.OemOpenBrackets or Keys.OemPipe or Keys.OemCloseBrackets or Keys.OemQuotes or Keys.OemBackslash;

    private static bool ValidKeys(Keys[] keys) => keys.Length == 6 && keys.All(PlayableKey) && keys.Distinct().Count() == 6;

    private static Keys[] ReadKeys(string path)
    {
        try
        {
            if (File.Exists(path) && JsonSerializer.Deserialize<Keys[]>(File.ReadAllText(path)) is { } saved && ValidKeys(saved)) return saved;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException or InvalidDataException) { }
        return [.. DefaultLaneKeys];
    }

    private static string KeyLabel(Keys key) => key is >= Keys.D0 and <= Keys.D9 ? ((int)key - (int)Keys.D0).ToString() : key.ToString();
    private static string LaneName(int index) => index == 5 ? "SCRATCH" : $"KEY{index + 1}";

    private void RefreshKeyLabels()
    {
        var selected = Math.Max(0, lanes.SelectedIndex);
        lanes.BeginUpdate();
        lanes.Items.Clear();
        for (var i = 0; i < laneKeys.Length; i++)
        {
            var label = KeyLabel(laneKeys[i]);
            lanes.Items.Add($"{LaneName(i)} / {label}");
            pads[i].Text = $"{(i == 5 ? "SCR" : (i + 1).ToString())} / {label}";
        }
        lanes.SelectedIndex = selected;
        lanes.EndUpdate();
        manualFeedback.Text = $"手動再演奏の入力 {KeyHelp}";
        keySummary.Text = $"現在のキー設定　KEY: {string.Join(" / ", laneKeys.Take(5).Select(KeyLabel))}　　SCR: {KeyLabel(laneKeys[5])}";
        assistPanel?.SetVerticalKeys();
        UpdateTutorial();
    }

    private void OpenKeys()
    {
        StopPlayback();
        using var dialog = new KeyDialog(laneKeys, KeyFile);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        laneKeys = dialog.Bindings;
        RefreshKeyLabels();
        SetStatus($"キーを保存しました。{KeyHelp}");
    }

    private sealed class KeyDialog : Form
    {
        private readonly Button[] choices = new Button[6];
        private readonly Label message = Info("変更するレーンを押してください。", 470);
        private readonly Label current = Info("", 470);
        private readonly Button save = ButtonFor("保存");
        private int capture = -1;
        internal Keys[] Bindings { get; private set; }

        internal KeyDialog(Keys[] source, string path)
        {
            Bindings = [.. source];
            Text = "キー設定";
            ClientSize = new(510, 365);
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterParent;
            var panel = Stack();
            panel.Padding = new(12);
            AddRow(panel, Heading("キー設定"));
            AddRow(panel, Heading("現在のキー設定"));
            AddRow(panel, current);
            for (var i = 0; i < choices.Length; i++)
            {
                var lane = i;
                choices[i] = ButtonFor("");
                choices[i].Click += (_, _) =>
                {
                    capture = lane;
                    message.Text = $"{LaneName(lane)} に割り当てるキーを押してください。Escで入力を取り消せます。";
                    RefreshChoices();
                };
            }
            AddRow(panel, Buttons(choices));
            AddRow(panel, message);
            var reset = ButtonFor("初期配置に戻す");
            var close = ButtonFor("閉じる");
            reset.Click += (_, _) => { capture = -1; Bindings = [.. DefaultLaneKeys]; RefreshChoices(); message.Text = "初期配置を選びました。「保存」で反映します。"; };
            save.Click += (_, _) =>
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                    StudyJson.Save(path, Bindings);
                    DialogResult = DialogResult.OK;
                }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException) { message.Text = $"キーを保存できません。{error.Message}"; }
            };
            close.Click += (_, _) => DialogResult = DialogResult.Cancel;
            CancelButton = close;
            AddRow(panel, Buttons(reset, save, close));
            Controls.Add(ScrollPane(panel));
            RefreshChoices();
        }

        private void RefreshChoices()
        {
            for (var i = 0; i < choices.Length; i++)
            {
                choices[i].Text = $"{LaneName(i)}  {KeyLabel(Bindings[i])}";
                choices[i].BackColor = i == capture ? SystemColors.GradientActiveCaption : SystemColors.Control;
            }
            current.Text = string.Join(Environment.NewLine, Bindings.Select((key, index) => $"• {LaneName(index)}：{KeyLabel(key)}"));
        }

        internal string CaptureKey(Keys key)
        {
            if (key == Keys.Escape) { capture = -1; RefreshChoices(); return "入力を取り消しました。"; }
            if (!PlayableKey(key)) return "英数字、記号、矢印、Spaceのいずれかを単独で押してください。";
            if (Bindings.Contains(key) && Bindings[capture] != key) return "そのキーは別のレーンで使用中です。";
            Bindings[capture] = key;
            var changed = capture;
            capture = -1;
            RefreshChoices();
            return $"{LaneName(changed)} = {KeyLabel(key)} に設定しました。変更を反映するには「保存」を押してください。";
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (capture < 0) return base.ProcessCmdKey(ref msg, keyData);
            if ((msg.LParam.ToInt64() & (1L << 30)) == 0) message.Text = CaptureKey(keyData);
            return true;
        }

        internal void Exercise(string directory)
        {
            choices[3].PerformClick();
            message.Text = CaptureKey(Keys.A);
            if (Bindings[3] != Keys.F || !message.Text.Contains("使用中")) throw new InvalidOperationException("重複キーが登録されました。");
            message.Text = CaptureKey(Keys.H);
            CaptureControl(this, Path.Combine(directory, "key-settings.png"));
            save.PerformClick();
        }
    }
}
