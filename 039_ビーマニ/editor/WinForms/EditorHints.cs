using System.Drawing.Drawing2D;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private static void SetIcon(ButtonBase button, string name, Color color)
    {
        var size = button.LogicalToDeviceUnits(22);
        var image = new Bitmap(size, size);
        using var g = Graphics.FromImage(image);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.ScaleTransform(size / 24f, size / 24f);
        using var ink = new SolidBrush(color);
        using var pen = new Pen(color, 2) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round };
        void Line(params Point[] points) => g.DrawLines(pen, points);
        switch (name)
        {
            case "play": g.FillPolygon(ink, new Point[] { new(5, 3), new(21, 12), new(5, 21) }); break;
            case "pause": g.FillRectangle(ink, 5, 4, 5, 16); g.FillRectangle(ink, 14, 4, 5, 16); break;
            case "stop": g.FillRectangle(ink, 5, 5, 14, 14); break;
            case "mark": g.DrawEllipse(pen, 5, 2, 14, 14); Line(new(7, 14), new(12, 22), new(17, 14)); g.FillEllipse(ink, 9, 6, 6, 6); break;
            case "audio": for (int i = 0; i < 5; i++) { int h = new[] { 3, 7, 10, 5, 2 }[i]; g.DrawLine(pen, 4 + i * 4, 12 - h, 4 + i * 4, 12 + h); } break;
            case "saveAs":
            case "save":
                g.DrawRectangle(pen,3,3,17,17);
                g.DrawRectangle(pen,7,3,8,6);
                g.DrawRectangle(pen,7,13,8,7);
                if(name=="saveAs"){g.DrawLine(pen,16,17,23,17);g.DrawLine(pen,19,14,19,22);}
                break;
            case "open": Line(new(2, 18), new(2, 5), new(9, 5), new(11, 8), new(20, 8), new(20, 18), new(2, 18)); g.FillRectangle(ink, 3, 10, 17, 8); break;
            case "trash": Line(new(5, 7), new(7, 21), new(17, 21), new(19, 7)); g.DrawLine(pen, 3, 5, 21, 5); g.DrawLine(pen, 10, 2, 14, 2); g.DrawLine(pen, 12, 10, 12, 17); break;
            case "check": Line(new(3, 12), new(9, 18), new(21, 5)); break;
            case "cross": g.DrawLine(pen, 5, 5, 19, 19); g.DrawLine(pen, 19, 5, 5, 19); break;
            case "redo": g.TranslateTransform(24, 0); g.ScaleTransform(-1, 1); goto case "undo";
            case "undo": Line(new(8, 3), new(3, 8), new(8, 13)); g.DrawLine(pen, 3, 8, 14, 8); g.DrawArc(pen, 9, 8, 11, 11, 270, 180); g.DrawLine(pen, 14, 19, 6, 19); break;
            case "search": g.DrawEllipse(pen, 3, 3, 13, 13); g.DrawLine(pen, 15, 15, 21, 21); break;
            case "view": g.DrawEllipse(pen, 2, 6, 20, 12); g.FillEllipse(ink, 9, 9, 6, 6); break;
            case "note": g.FillEllipse(ink, 4, 14, 9, 7); Line(new(12, 17), new(12, 3), new(19, 6)); break;
            case "edit": Line(new(3, 21), new(4, 16), new(16, 4), new(20, 8), new(8, 20), new(3, 21)); break;
            case "idea": g.DrawEllipse(pen, 5, 2, 14, 14); g.DrawLine(pen, 9, 19, 15, 19); g.DrawLine(pen, 11, 22, 13, 22); break;
            case "export": Line(new(3, 13), new(3, 20), new(21, 20), new(21, 13)); Line(new(6, 9), new(12, 3), new(18, 9)); g.DrawLine(pen, 12, 3, 12, 15); break;
            case "keys": g.DrawRectangle(pen, 2, 5, 20, 14); for (int x = 5; x <= 19; x += 4) g.DrawLine(pen, x, 9, x, 10); g.DrawLine(pen, 8, 15, 16, 15); break;
            case "book": g.DrawRectangle(pen, 2, 5, 10, 14); g.DrawRectangle(pen, 12, 5, 10, 14); break;
            default: Line(new(7, 5), new(15, 12), new(7, 19)); break;
        }
        var old = button.Image;
        button.Image = image;
        old?.Dispose();
    }

    private static (string Icon, string Help) Describe(string text) => text switch
    {
        "テストプレイ" => ("play","今の譜面をこの画面で演奏します。縦譜面の表示範囲や指定位置からも始められます。"),
        "譜面の配置を提案" => ("edit","音色・音階や拍に合わせてKEY配置を提案します。採用するまで譜面は変わりません。"),
        "原曲WAVを開く" => ("open", "ゲームにしたい元の曲を読み込みます。最初に行う操作です。"),
        "分離済みWAVを追加" => ("audio", "UVRなどで分離したドラムやボーカルのWAVを登録します。"),
        "指定位置から" => ("mark", "時刻目盛りのオレンジの線から再生します。F10"),
        "Webプレイヤーを開く" => ("export", "ブラウザでプレイヤーを開きます。書き出した曲ZIPか曲フォルダを選んでください。"),
        "前の工程" => ("undo", "ひとつ前の操作に戻ります。編集内容は保持されます。"),
        "次の工程" => ("next", "次の操作に使うボタンを表示します。"),
        "再生位置へ" => ("mark", "再生中または直前に再生した場所へ譜面を移動します。"),
        "秒へ移動" => ("mark", "左の欄に入力した秒数へ移動します。再生中は音も移動します。"),
        "拍グリッドを適用" => ("edit", "音の切り抜き位置を保ったまま、判定位置を拍に合わせます。"),
        "開く" => ("open","編集プロジェクトを開く（Ctrl＋O）。曲名とノート数を確認してから再開します。"),
        "履歴" => ("open","最近使ったプロジェクトから開きます。"),
        "新規プロジェクト" => ("open","新しい編集を始めます。未保存の変更があれば確認します。Ctrl＋N"),
        "プロジェクトを保存" => ("save","編集中の音源、ノート、採用状態、編集設定を保存します。あとから作業を再開できます。\nWAVは参照先を記録します。Ctrl＋S"),
        "名前を付けて保存" => ("saveAs","編集内容を別のJSONに保存します。Ctrl＋Shift＋S"),
        "設定を開く" => ("open", "保存したプロジェクトを開きます。"),
        "範囲から追加" => ("edit", "選んだ波形の区間からノートを作ります。"),
        "ノートを更新" => ("edit", "選択したノートにレーンや切り抜きの設定を反映します。"),
        "削除" => ("trash", "選択したノートを譜面から外します。"),
        "デモを読み込む" => ("note", "練習曲と分離音源をまとめて開きます。"),
        "登録音源を削除" => ("trash", "プロジェクトから登録を外します。元のWAVは残ります。"),
        "発音を解析" => ("search", "選択音源からゲームに使えそうな音の開始位置を探します。"),
        "ノート候補生成" => ("search", "候補を解析して選ぶための譜面を開きます。"),
        "使い方を学ぶ" => ("book", "練習曲で操作を学べます。途中から再開できます。"),
        "キー設定" => ("keys", "各レーンに割り当てるキーを変更します。"),
        "画面配置を初期化" => ("undo", "画面の配置と表示設定を標準に戻します。曲や譜面は残ります。"),
        "元に戻す Ctrl＋Z" => ("undo", "直前の譜面編集を取り消します。Ctrl＋Z"),
        "やり直す Ctrl＋Y" => ("redo", "取り消した譜面編集をやり直します。Ctrl＋Y / Ctrl＋Shift＋Z"),
        "音の長さ・余韻を比較" => ("audio", "選んだ音の終わりを聴き比べます。要確認の一覧から別の音にも移動できます。"),
        "試聴" => ("note", "選んだ音やその前後を、左のリストで指定した音源で確認します。"),
        "全音源の採用ノートを聴く" => ("play", "背景を消し、採用した音だけを曲のタイミングで聴きます。"),
        "この音源の採用ノートだけ聴く" => ("play", "音源別編集で選んだ列の採用ノートだけを、曲のタイミングで聴きます。"),
        "選択音源のWAVを聴く" => ("play", "登録音源で選んだパートだけを聴きます。"),
        "提案を表示" => ("idea", "強さや間隔をもとに候補に印を付けます。自動採用はしません。"),
        "提案をまとめて採用" => ("check", "提案された保留中の音を確認して追加します。"),
        "表示分を全選択" => ("check", "フィルターに合うすべての候補を選択します。"),
        "選択解除" => ("cross", "選択を解除します。採用状態は変わりません。"),
        "折りたたむ" => ("view", "候補パネルを閉じ、横波形に戻ります。"),
        "譜面集中" => ("view", "周辺パネルを隠して譜面を広げます。もう一度押すと戻ります。"),
        "横波形を表示" => ("view", "上段の横波形を表示または非表示にします。"),
        "Webプレイ用に書き出し" => ("export", "ブラウザで遊ぶための曲ZIP、曲フォルダ、または両方を書き出します。\n編集を再開するには「プロジェクトを保存」を使います。"),
        "音の抜き出し・復元を比較" => ("audio", "同じ区間で原曲・背景・オート・手動を切り替え、選んだ音が抜けて戻るか確認します。"),
        "停止" => ("stop", "試聴を停止します。"),
        "一時停止" => ("pause", "一時停止します。再度押すと再開します。"),
        _ when text.Contains("F5") => ("check", "選んだ候補をゲームの譜面に使います。F5"),
        _ when text.Contains("F6") => ("cross", "選んだ候補を今回は使わない音にします。F6"),
        _ when text.Contains("F7") => ("undo", "選んだ候補を未決定に戻します。F7"),
        _ when text.Contains("F8") => ("play", "選んだ音を再生、一時停止、再開します。F8"),
        _ when text.Contains("F9") => ("stop", "開始位置を残して再生を止めます。F9"),
        _ when text.Contains("F11") => ("note", NoteHelp.Audition),
        _ when text.Contains("F10") => ("mark", "譜面の時刻目盛りで指定した位置から再生します。F10"),
        _ when text.Contains("再生") || text.Contains("再構成") || text == "背景音源" => ("play", text + "の音を確認します。"),
        _ when text.Contains("保存") => ("export", text + "の保存先を選びます。"),
        _ => ("next", text + "を実行します。")
    };

    private static Color CommandColor(string text, string icon) => icon switch
    {
        "play" or "check" => Color.Honeydew,
        "trash" or "cross" => Color.MistyRose,
        "pause" => Color.PapayaWhip,
        "undo" when text.Contains("F7") => Color.Cornsilk,
        "open" or "mark" or "audio" or "export" or "book" or "search" => Color.AliceBlue,
        _ => Color.White
    };

    private void StyleTree(Control root)
    {
        foreach (Control c in root.Controls)
        {
            if (c is Button b && b.Text.Length > 0 && !pads.Contains(b))
            {
                var (icon, help) = Describe(b.Text);
                b.FlatStyle = FlatStyle.Flat;
                b.FlatAppearance.BorderColor = Color.FromArgb(193, 206, 224);
                b.FlatAppearance.MouseOverBackColor = Color.FromArgb(219, 238, 255);
                if (!stages.Contains(b))
                {
                    b.BackColor = CommandColor(b.Text, icon);
                    var color = icon switch
                    {
                        "play" or "check" => Color.ForestGreen,
                        "stop" or "cross" or "trash" => Color.Firebrick,
                        "pause" => Color.DarkOrange,
                        "undo" when b.Text.Contains("F7") => Color.DarkGoldenrod,
                        _ => Color.FromArgb(26, 90, 170)
                    };
                    if (b.AutoSize) b.TextImageRelation = TextImageRelation.ImageBeforeText;
                    SetIcon(b, icon, color);
                }
                b.AccessibleDescription ??= help;
            }
            if (c is ButtonBase button) button.Disposed += (_, _) => button.Image?.Dispose();
            if (c is ButtonBase or ComboBox or NumericUpDown or TextBox or VerticalChartView)
            {
                var tip = c.AccessibleDescription ?? c.AccessibleName ?? c.Text;
                if (tip.Length > 0)
                {
                    hints.SetToolTip(c, tip);
                    c.Enter += (_, _) => ShowHelp(c);
                    c.Leave += (_, _) => ShowHelp(null);
                }
            }
            StyleTree(c);
        }
    }

    private string Explanation(Control c)
    {
        if (c.Enabled) return hints.GetToolTip(c) ?? "";
        if (busy) return "処理が終わるまでお待ちください。";
        if (stages.Contains(c)) return "チュートリアルではガイドの「次へ」で進みます。";
        if (c == stepNext) return Directions[Math.Clamp(simpleStep, 0, 4)];
        if (c == stepBack) return "最初の工程です。";
        if (c == redoAssist || c.Text.StartsWith("やり直す")) return "やり直せる編集がありません。";
        if (c.Text.StartsWith("元に戻す")) return "取り消せる編集がありません。";
        if (c == loadStem || original is null) return "最初に原曲を開いてください。";
        if (c == removeStem || c == openAssist) return "分離済みWAVを登録して選んでください。";
        if (c.Text.Contains("F5") || c.Text.Contains("F6") || c.Text.Contains("F7")) return "変更できる候補を選んでください。すでに同じ状態の音は変更できません。";
        if (c == exportPlayer && settingsDirty) return "詳細編集で処理設定を反映してください。";
        if (c == exportPlayer || c.Text == "全音源の採用ノートを聴く") return "先にノート候補を採用してください。";
        return "現在は使用できません。" + hints.GetToolTip(c);
    }

    private void ShowHelp(Control? control)
    {
        var help = control is null ? "" : Explanation(control);
        if (help.Length == 0)
        {
            if (statusBeforeHint is not null) status.Text = statusBeforeHint;
            statusBeforeHint = null;
            status.BackColor = Color.White;
        }
        else
        {
            statusBeforeHint ??= status.Text;
            status.Text = "ヒント　" + help;
            status.BackColor = Color.LemonChiffon;
        }
    }

    private void BindDesign()
    {
        stemPicker.AccessibleDescription = "再生・登録解除の対象になる分離音源を選びます。";
        editMode.AccessibleDescription = "細かい音量や切り抜きを調整するには詳細編集を選びます。";
        song.AccessibleDescription = "Webプレイヤーで表示する曲名を入力します。";
        bpm.AccessibleDescription = "1分間の拍数です。拍の目盛りと書き出しに使います。";
        StyleTree(this);
        keySummary.TextChanged += (_, _) => keyBar.Text = keySummary.Text;
        song.TextChanged += (_, _) => UpdateNavigation();
        hoverClock.Tick += (_, _) =>
        {
            Control c = this;
            while (c.GetChildAtPoint(c.PointToClient(Cursor.Position), GetChildAtPointSkip.Invisible) is { } child) c = child;
            if (c == hover && c.Enabled) return;
            hover = c;
            ShowHelp(!c.Enabled && !string.IsNullOrEmpty(hints.GetToolTip(c)) ? c : null);
        };
        Shown += (_, _) =>
        {
            var screen = Screen.FromControl(this).WorkingArea;
            if (WindowState == FormWindowState.Normal && (Width > screen.Width || Height > screen.Height))
                FitWindow(new(screen.X, screen.Y, screen.Width, screen.Height, DeviceDpi, false), screen);
            hoverClock.Start();
        };
        FormClosed += (_, _) => { hoverClock.Dispose(); hints.Dispose(); };
    }
}
