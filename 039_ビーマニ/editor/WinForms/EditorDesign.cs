namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly TableLayoutPanel desk = new() { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, Margin = Padding.Empty };
    private readonly Button[] stages = Enumerable.Range(0, 5).Select(_ => ButtonFor("")).ToArray();
    private readonly Label guidance = Info("", 155), savedLabel = Info(""), keyBar = Info("", 500);
    private readonly ToolTip hints = new() { InitialDelay = 350, ReshowDelay = 120, AutoPopDelay = 6000, ShowAlways = true };
    private string? statusBeforeHint;
    private readonly System.Windows.Forms.Timer hoverClock = new() { Interval = 160 };
    private Control? hover;
    private int currentStage = -1;
    private record Revision(object? Track, object Notes, object Candidates, StemSpec[] Sources, string Title, decimal Tempo, BeatGrid Grid, object Runs, object? Sections, int Ratings, AppliedSettings Levels, decimal Offset, decimal Volume, bool Mute, bool Solo, bool MuteStem, bool SoloStem, GameLength? Length);
    private Revision? savedVersion, exportedVersion;
    private Revision CurrentVersion => new(original, notes, assist.Candidates, StemVersion(), song.Text, bpm.Value,
        assist.Grid, assist.Runs, sectionProject, evaluations.Count, ReadSettings(), manualOffset.Value, previewGain.Value,
        originalMute.Checked,originalSolo.Checked,sourceMute.Checked,sourceSolo.Checked,gameLength);
    private StemSpec[] currentSources = [];
    private StemSpec[] StemVersion()
    {
        // Rebuilding the mix creates new PCM buffers even when only a lane changed.
        if (currentSources.Length != stems.Length || !currentSources.SequenceEqual(stems.Select(x => x.Spec)))
        {
            // Undo may restore an equal source list in a new array. Revision compares array identity.
            var specs = stems.Select(x => x.Spec).ToArray();
            currentSources = savedVersion is { } saved && specs.SequenceEqual(saved.Sources) ? saved.Sources
                : exportedVersion is { } exported && specs.SequenceEqual(exported.Sources) ? exported.Sources : specs;
        }
        return currentSources;
    }

    private static readonly string[] Steps = ["音源登録", "分離音源を追加", "自動譜面作成", "譜面調整", "試奏・出力"];
    private static readonly string[] Directions = [
        "まず「原曲WAVを開く」を押します。デモでも練習できます。",
        "「分離済みWAVを追加」でドラムなどを登録します。",
        "「自動譜面作成」で音を選び、譜面を提案できます。",
        "譜面の音を選び、試聴してから F5 で採用、F6 で除外します。",
        "採用ノートを聴き、Webプレイ用に書き出しましょう。"];

    private Control BuildNavigation()
    {
        desk.ColumnStyles.Add(new(SizeType.Absolute, 160));
        desk.ColumnStyles.Add(new(SizeType.Percent, 100));
        var rail = Stack();
        var title = Heading("作業の流れ");
        title.BackColor = Color.FromArgb(33, 55, 87);
        title.ForeColor = Color.White;
        title.Dock = DockStyle.Fill;
        title.Padding = new(6);
        AddRow(rail, title);
        for (int i = 0; i < 5; i++)
        {
            if(i==1)continue; // Original and stems share the registration step.
            var index = i;
            var b = stages[i];
            b.Font = new Font(Font, FontStyle.Bold);
            b.AutoSize = false;
            b.Height = 56;
            b.Dock = DockStyle.Fill;
            b.Margin = new(3, 7, 3, 4);
            b.Click += (_, _) => NavigateStage(index);
            b.AccessibleDescription = Directions[i];
            AddRow(rail, b);
        }
        guidance.BackColor = Color.FromArgb(225, 239, 255);
        guidance.Dock = DockStyle.Fill;
        guidance.Padding = new(7);
        AddRow(rail, guidance);
        var panel = ScrollPane(rail);
        panel.Padding = Padding.Empty;
        desk.Controls.Add(panel, 0, 0);
        desk.Controls.Add(workArea, 1, 0);
        desk.Resize += (_, _) => FitRail();
        return desk;
    }

    private readonly Label selectedCount = new() { Width = 115, Height = 24, TextAlign = ContentAlignment.MiddleCenter, ForeColor = Color.FromArgb(26,90,170) };

    private Control BuildStatus()
    {
        var bar = new TableLayoutPanel { ColumnCount = 4, RowCount = 1, Dock = DockStyle.Fill, Height = 30, BackColor = Color.White };
        bar.ColumnStyles.Add(new(SizeType.Percent, 100));
        bar.ColumnStyles.Add(new(SizeType.AutoSize));
        bar.ColumnStyles.Add(new(SizeType.AutoSize));
        bar.Controls.Add(status, 0, 0);
        bar.Controls.Add(keyBar, 1, 0);
        bar.ColumnStyles.Add(new(SizeType.AutoSize));
        bar.Controls.Add(selectedCount, 2, 0);
        bar.Controls.Add(savedLabel, 3, 0);
        return bar;
    }

    private void FitRail()
    {
        var compact = desk.Width < LogicalToDeviceUnits(1490);
        var width = !Simple || assistPanel?.InFocus == true && assistOpen ? 0 : LogicalToDeviceUnits(compact ? 124 : 180);
        if (desk.ColumnStyles[0].Width == width && stages[0].Text.Length > 0) return;
        desk.ColumnStyles[0].Width = width;
        desk.GetControlFromPosition(0, 0)!.Visible = width > 0;
        guidance.MaximumSize=new(width>0?width-LogicalToDeviceUnits(14):1,0);
        for (int i = 0; i < 5; i++)
        {
            var b = stages[i];
            b.TextImageRelation = compact ? TextImageRelation.ImageAboveText : TextImageRelation.ImageBeforeText;
            b.Text = $"{Math.Max(1,i)}. {Steps[i]}";
        }
    }

    private void NavigateStage(int index)
    {
        if (busy || tutorial is not null) return;
        if(index==0 && original!=null && stems.Length==0)index=1;
        var maximum = original is null ? 0 : notes.Length > 0 && index == 4 ? 4
            : stems.Any(s => s.Aligned is not null) ? assist.Candidates.Length > 0 ? 3 : 2 : 1;
        if (index > maximum) { SetStatus(Directions[maximum]); index = maximum; }
        simpleStep = Math.Min(index, notes.Length > 0 ? 4 : 2);
        UpdateSimpleMode();
        if (index is 2 or 3 && !assistOpen) ShowAssistPanel(vertical: true);
        Control target = index switch
        {
            0 => loadOriginal,
            1 => loadStem,
            2 => assistPanel?.BuilderTarget ?? openAssist,
            3 => assistPanel?.EditTarget ?? openAssist,
            _ => exportPlayer
        };
        if (index is 2 or 3) assistPanel?.ShowVertical();
        if (index == 3) assistPanel?.RevealEditing();
        assistPanel?.RevealWorkspaceControl(target);
        target.Focus();
        SetStatus(Directions[index]);
        PaintStage(index);
    }

    private string Recommendation => original==null?"原曲WAVを開いてください。":
        !stems.Any(s=>s.Aligned!=null)?"分離済みWAVを追加してください。":
        settingsDirty?"詳細編集で処理設定を反映してください。":
        notes.Length>0?"保存してテストプレイできます。調整後はWebへ書き出しましょう。":
        assist.Candidates.Length>0?"譜面で音を選び、F5で採用できます。":
        "「2. 自動譜面作成」で音源管理欄へ移動し、「自動譜面作成」を押します。";

    private void UpdateNavigation()
    {
        if (desk.Controls.Count == 0) return;
        FitRail();
        var version = CurrentVersion;
        if (!ReferenceEquals(savedVersion?.Track, original)) savedVersion = null;
        if (!ReferenceEquals(exportedVersion?.Track, original)) exportedVersion = null;
        savedLabel.Text = original is null ? "曲未選択" : savedVersion != version ? "未保存" : "保存済み";
        projectName.Text = (projectFile is null ? original is null ? "新規プロジェクト" : song.Text : Path.GetFileName(projectFile)) + (Unsaved ? " *" : "");
        keyBar.Text = keySummary.Text;
        var ready = new[] { original is not null, stems.Any(s => s.Aligned is not null), assist.Candidates.Length > 0, notes.Length > 0, exportedVersion == version && !settingsDirty };
        var next = Math.Clamp(Array.IndexOf(ready, false), 0, 4);
        if (ready.All(x => x)) next = 4;
        if (ready[3] && ready[0]) next = 4;

        for (int i = 0; i < 5; i++)
        {
            var b = stages[i];
            b.Enabled = tutorial is null && !busy && (i==0 || i==2 && ready[1] || i==3 && (ready[2] || ready[3]) || i==4 && ready[3]);
            var icon = ready[i==0?1:i] ? "check" : new[] { "open", "audio", "search", "edit", "export" }[i];
            if (!Equals(b.Tag, icon))
            {
                b.Tag = icon;
                SetIcon(b, icon, ready[i==0?1:i] ? Color.SeaGreen : Color.RoyalBlue);
            }
        }
        if(currentStage!=next) PaintStage(next);
        guidance.Text="次のおすすめ\n\n"+Recommendation;
        if (tutorial is not null) guidance.Text = "小さなガイドの案内に沿って操作します。";
        else if (ready[4]) guidance.Text = "書き出し完了。Webプレイヤーで曲を開きましょう。";
    }

    private void PaintStage(int index)
    {
        currentStage = index;
        if(index==1)index=0;
        guidance.Text = "次のおすすめ\n\n"+Recommendation;
        for (int i = 0; i < 5; i++)
        {
            stages[i].BackColor = i == index ? Color.FromArgb(206, 231, 255) : Color.White;
            stages[i].FlatAppearance.BorderColor = i == index ? Color.DodgerBlue : Color.LightSteelBlue;
        }
    }

    private sealed partial class ChartAssistPanel
    {
        private readonly TableLayoutPanel rightStack = Stack(), analysisStack = Stack();
        private readonly Panel inspector = new() { Dock = DockStyle.Right, AutoScroll = true, BackColor = Color.White, Padding = new(4) };
        private readonly CheckBox hideInspector = new() { Appearance = Appearance.Button, AutoSize = true, Text = "右欄を隠す", Height = 30 };
        private readonly Label positionLabel = new() { Width = 113, Height = 28, TextAlign = ContentAlignment.MiddleCenter, Text = "編集中", BackColor = Color.AliceBlue };
        private CheckBox displayToggle = null!, suggestionToggle = null!;
        internal Control EditTarget => tool;
        internal void RevealEditing() => RevealWorkspaceControl(adopt);
        internal bool InFocus => VerticalMode && ChartFocused;


        private bool compactInspectorOpen;
        private bool Tight => chartWorkspace.Panel2.ClientSize.Width < LogicalToDeviceUnits(600);
        private void RevealInspector()
        {
            compactInspectorOpen = Tight;
            hideInspector.Checked = false;
            FitInspector();
        }

        private void FitInspector()
        {
            var width = chartWorkspace.Panel2.ClientSize.Width;
            var available = width - LogicalToDeviceUnits(573);
            inspector.Width = Math.Clamp(available, LogicalToDeviceUnits(218), LogicalToDeviceUnits(300));
            if (!Tight) compactInspectorOpen = false;
            var hidden = hideInspector.Checked || Tight && !compactInspectorOpen;
            inspector.Visible = !ChartFocused && !hidden;
            positionLabel.Visible = width - (hidden ? 0 : inspector.Width) >= LogicalToDeviceUnits(530);
            followMode.Width = LogicalToDeviceUnits(Tight ? 115 : 145);
            hideInspector.Text = hidden ? "右欄を表示" : "右欄を隠す";
            hideInspector.Visible = !ChartFocused;
            rightStack.MaximumSize = new(Math.Max(100, inspector.ClientSize.Width - LogicalToDeviceUnits(12)), 0);
            foreach (Control child in rightStack.Controls)
                if (child is TableLayoutPanel group)
                {
                    var limit = Math.Max(100, rightStack.MaximumSize.Width - LogicalToDeviceUnits(12));
                    group.MaximumSize = new(limit, 0);
                    foreach (Control row in group.Controls)
                        if (row is FlowLayoutPanel or Label) row.MaximumSize = new(limit - LogicalToDeviceUnits(8), 0);
                }
        }

        private CheckBox Group(TableLayoutPanel stack, string title, Control body, string icon, int color)
        {
            var b = new CheckBox
            {
                Appearance = Appearance.Button,
                Checked = true,
                Dock = DockStyle.Fill,
                Height = 31,
                TextAlign = ContentAlignment.MiddleLeft,
                ImageAlign = ContentAlignment.MiddleLeft,
                TextImageRelation = TextImageRelation.ImageBeforeText,
                FlatStyle = FlatStyle.Flat,
                Font = new Font(Font, FontStyle.Bold),
                BackColor = Color.FromArgb(color | unchecked((int)0xff000000)),
                AccessibleDescription = title + "の操作欄を開閉します。"
            };
            b.FlatAppearance.BorderSize = 0;
            b.FlatAppearance.CheckedBackColor = b.BackColor;
            SetIcon(b, icon, Color.FromArgb(35, 68, 124));
            AddRow(stack, b);
            AddRow(stack, body);
            b.CheckedChanged += (_, _) => { body.Visible = b.Checked; b.Text = "  " + title + (b.Checked ? "    −" : "    ＋"); };
            b.Text = "  " + title + "    −";
            return b;
        }

        private void AddWorkspaceGroup(string title, Control body)
        {
            var (icon, color) = title switch
            {
                "再生操作" => ("play", 0xDBF1DA),
                "ノート編集・譜面配置提案" => ("edit", 0xEFE3FF),
                "音源管理・発音解析" => ("audio", 0xDEE5FD),
                "選択した候補" => ("note", 0xE0EBFF),
                _ => ("export", 0xDEEEF4)
            };
            workspaceGroups.Add((Group(title == "選択した候補" ? rightStack : leftStack, title, body, icon, color), body));
        }

        private void FitCommandButtons()
        {
            var space = leftScroll.ClientSize.Width - LogicalToDeviceUnits(32);
            var transportWidth = Math.Clamp(space / 4, LogicalToDeviceUnits(55), LogicalToDeviceUnits(96));
            foreach (var b in new[] { playChart, stopChart, playMarked, listenKeys })
                if (b.Width != transportWidth) b.Width = transportWidth;
            var width = Math.Clamp((leftScroll.ClientSize.Width - LogicalToDeviceUnits(52)) / 3,
                LogicalToDeviceUnits(72), LogicalToDeviceUnits(101));
            foreach (var button in new[] { adopt, exclude, resetState })
                if (button.Width != width) button.Width = width;
            var label = transportWidth < LogicalToDeviceUnits(72) ? "試聴\nF11" : "選択を試聴\nF11";
            if (listenKeys.Text != label) listenKeys.Text = label;
            if (editor.CurrentLesson?.Id == "detect" && editor.LessonReady("detect") && Visible && adopt.Visible)
                leftScroll.ScrollControlIntoView(adopt);
        }

        private void StyleCommands()
        {
            foreach (var b in new[] { playChart, stopChart, playMarked, listenKeys, adopt, exclude, resetState })
            {
                b.AutoSize = false;
                b.Size = new(101, 68);
                b.Font = new Font(Font, FontStyle.Bold);
                b.TextImageRelation = TextImageRelation.ImageAboveText;
                b.Text = b.Text.Replace(" (F", "\n(F").Replace(" F", "\nF");
            }
            stopChart.Text = "停止\nF9";
            playMarked.Text = "指定位置\nF10";
            listenKeys.Text = "選択を試聴\nF11";
            listenKeys.AccessibleName = "選択ノートを試聴（F11）";
            foreach (var button in new[] { playChart, stopChart, playMarked, listenKeys })
                button.Margin = new Padding(1, 3, 1, 3);
            playChart.Text = "再生\nF8";
            chartVolume.AccessibleDescription = "再生音量をパーセントで指定します。書き出し音量には影響しません。";
            fromView.AccessibleDescription = "開始位置の指定がなければ、画面の先頭から再生します。";
            alignedStem.AccessibleDescription = "選択音源に位置や音量の補正を反映して聴きます。";
            hideInspector.AccessibleDescription = "選択した候補の情報と試聴欄を表示・非表示にします。";
            viewMode.AccessibleDescription = "縦型譜面と、横波形・候補一覧を切り替えます。";
            byBars.AccessibleDescription = "表示する時間を秒数から小節数に切り替えます。";
            filter.AccessibleDescription = "候補を保留・採用・除外で絞り込みます。";
            previewMode.AccessibleDescription = "試聴する音を選びます。候補だけを聴くには「候補音のみ」を選びます。";
            density.AccessibleDescription = "提案する音の数を調整します。";
            jump.AccessibleDescription = "移動先を秒で入力して「秒へ移動」を押します。";
            auditionBoost.AccessibleDescription = "小さい音を試聴時だけ聞きやすくします。";

            leftScroll.ClientSizeChanged += (_, _) => FitCommandButtons();
            positionLabel.AccessibleDescription = "現在位置と曲全体の長さを秒で表示します。";
            vertical.AccessibleDescription = "右クリックで編集・試聴。Ctrl＋クリックで追加・解除。空白からドラッグして範囲選択、Escで中止。左目盛りで再生位置を指定します。";
            chartMode.AccessibleDescription = "F8で聴く音を選びます。採用ノートの試聴では、選択中の音源と全音源を切り替えられます。伴奏は鳴りません。";
            chartLoop.AccessibleDescription = "譜面の表示範囲を繰り返します。";
            followMode.AccessibleDescription = "再生に合わせて譜面を動かす方法を選びます。";
            secondsView.AccessibleDescription = "縦に表示する時間を1〜30秒で調整します。";
            adoptedFocus.AccessibleDescription = "採用したノートだけを表示します。ほかの候補は削除されません。";
            source.AccessibleDescription = "発音を探したい分離音源を選びます。";
            tool.AccessibleDescription = "クリックで選択するか、その場で採用・除外するかを選べます。";
        }

        internal void RefreshTransport()
        {
            var playing = editor.output.Active && !editor.output.Paused;
            var label = playing ? "一時停止" : editor.output.Paused ? "再開" : "再生";
            if (playChart.Text != label + "\nF8")
            {
                playChart.Text = label + "\nF8";
                playChart.BackColor = playing ? Color.PapayaWhip : Color.Honeydew;
                SetIcon(playChart, playing ? "pause" : "play", playing ? Color.DarkOrange : Color.ForestGreen);
            }
        }
    }
}
