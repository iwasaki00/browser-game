namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly WaveTimeline wave = new() { Dock = DockStyle.Fill };
    private readonly HScrollBar scroll = new() { Dock = DockStyle.Fill, Height = 19, SmallChange = 100, LargeChange = 1 };
    private readonly Label originalInfo = Info("未読み込み"), sourceInfo = new SourceSummary("未読み込み", 224), alignmentInfo = new SourceSummary("　", 224);
    private readonly NumericUpDown originalGain = Number(0, 200, 100), sourceGain = Number(0, 200, 100), removal = Number(0, 100, 100);
    private readonly CheckBox originalMute = new() { Text = "ミュート", AutoSize = true }, originalSolo = new() { Text = "ソロ", AutoSize = true };
    private readonly CheckBox sourceMute = new() { Text = "ミュート", AutoSize = true }, sourceSolo = new() { Text = "ソロ", AutoSize = true };
    private readonly ComboBox sourceKind = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly TextBox song = new() { MaxLength = 200, Dock = DockStyle.Fill };
    private readonly NumericUpDown bpm = Number(1, 999, 120, 2);
    private readonly NumericUpDown rangeFrom = Number(0, 20000000, 0, 3), rangeTo = Number(0, 20000000, 0, 3);
    private readonly NumericUpDown noteStart = Number(0, 20000000, 0, 3), noteLength = Number(0.001m, 90000, 220, 3);
    private readonly NumericUpDown fadeIn = Number(0, 10000, 3, 3), fadeOut = Number(0, 10000, 10, 3);
    private readonly NumericUpDown noteGain = Number(0, 100, 100), timing = Number(-1000, 1000, 0, 3), previewGain = Number(0, 100, 75);
    private readonly ComboBox lanes = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly EditorListBox noteList = new() { Dock = DockStyle.Fill, Height = 125, IntegralHeight = false, AccessibleName = "ノート一覧" };
    private readonly Label selectionInfo = Info("範囲未選択"), metrics = Info("再構成の比較結果がここに表示されます。"), status = Info("原曲WAVまたはデモを読み込んでください。", 1150);
    private readonly Label manualFeedback = Info("", 1150);
    private readonly Button add = ButtonFor("範囲から追加"), update = ButtonFor("ノートを更新"), delete = ButtonFor("削除");
    private readonly Button applyLevels = ButtonFor("処理設定を反映"), compare = ButtonFor("選択範囲を測定"), export = ButtonFor("WAV・譜面を書き出し");
    private readonly Button previewOriginal = ButtonFor("原曲再生"), previewBed = ButtonFor("背景音源"), previewAuto = ButtonFor("オート再構成"), previewManual = ButtonFor("手動再演奏");
    private readonly Button previewMonitor = ButtonFor("選択範囲を試聴"), pause = ButtonFor("一時停止"), stop = ButtonFor("停止");
    private readonly Button loadOriginal = ButtonFor("原曲WAVを開く"), loadStem = ButtonFor("分離済みWAVを追加"), loadDemo = ButtonFor("デモを読み込む");
    private readonly Button[] pads = Enumerable.Range(1, 6).Select(_ => ButtonFor("")).ToArray();
    private readonly Label keySummary = Info("", 1150);
    private readonly Panel workArea = new() { Dock = DockStyle.Fill };
    private readonly SplitContainer candidateSplit = new() { Dock = DockStyle.Fill, Orientation = Orientation.Horizontal, Panel2Collapsed = true };
    private TableLayoutPanel horizontalWorkspace = null!;
    private Panel trackPane = null!;
    private TableLayoutPanel workspaceShell = null!, workspaceTransport = null!;
    private readonly Button resetWorkspace = ButtonFor("画面配置を初期化");
    private readonly Button selectSongStart = ButtonFor("曲全体を選択"), savePlaybackDiagnostics = ButtonFor("再生診断を保存");
    private readonly Panel tutorialStemField = new() { Dock = DockStyle.Fill, AutoSize = true, Padding = new(3) };
    private readonly TabControl inspectorTabs = new() { Dock = DockStyle.Fill };

    private void BuildLayout()
    {
        Text = $"RHYTHM AUDIO LAB v{typeof(EditorForm).Assembly.GetName().Version} | 音源・譜面編集";
        Icon = LabIcon.Current;
        AccessibleName = "RHYTHM AUDIO LAB 音源・譜面編集";
        MinimumSize = new(1050, 690);
        ClientSize = new(1340, 850);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;

        var root = new TableLayoutPanel { Dock = DockStyle.Fill, RowCount = 3, ColumnCount = 1, Padding = new(5), BackColor = Color.FromArgb(241,245,251) };
        root.RowStyles.Add(new(SizeType.AutoSize));
        root.RowStyles.Add(new(SizeType.Percent, 100));
        root.RowStyles.Add(new(SizeType.AutoSize));
        var title = Heading("RHYTHM AUDIO LAB");
        title.Font = new Font(Font.FontFamily, 14, FontStyle.Bold);
        title.ForeColor = Color.FromArgb(23,48,82);
        title.Padding = new(3);
        title.Margin = new(5, 2, 14, 6);
        void FitTitle() => title.Text = ClientSize.Width < LogicalToDeviceUnits(1480) ? "RAL" : "RHYTHM AUDIO LAB";
        Resize += (_,_)=>FitTitle();
        FitTitle();
        var header = StackHeader(title);
        root.Controls.Add(header, 0, 0);
        root.Controls.Add(BuildNavigation(), 0, 1);
        status.AutoSize = false;
        status.AutoEllipsis = true;
        status.Dock = DockStyle.Fill;
        status.Height = 26;
        status.MaximumSize = Size.Empty;
        pause.AutoSize = false;
        pause.Width = 84;
        root.Controls.Add(BuildStatus(), 0, 2);
        Controls.Add(root);

        var shell = workspaceShell = new TableLayoutPanel { Dock = DockStyle.Fill, RowCount = 2, ColumnCount = 1 };
        shell.RowStyles.Add(new(SizeType.Percent, 100));
        shell.RowStyles.Add(new(SizeType.AutoSize));
        shell.Controls.Add(candidateSplit, 0, 0);
        workArea.Controls.Add(shell);
        var layout = horizontalWorkspace = new TableLayoutPanel { Dock = DockStyle.Fill, RowCount = 1, ColumnCount = 3 };
        layout.ColumnStyles.Add(new(SizeType.Absolute, 225));
        layout.ColumnStyles.Add(new(SizeType.Percent, 100));
        layout.ColumnStyles.Add(new(SizeType.Absolute, 278));
        layout.RowStyles.Add(new(SizeType.Percent, 100));
        candidateSplit.Panel1.Controls.Add(layout);
        trackPane = ScrollPane(BuildTracks());
        layout.Controls.Add(trackPane, 0, 0);
        layout.Controls.Add(BuildTimeline(), 1, 0);
        var right = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2 };
        right.RowStyles.Add(new(SizeType.AutoSize));
        right.RowStyles.Add(new(SizeType.Percent, 100));
        right.Controls.Add(stepGuide, 0, 0);
        right.Controls.Add(BuildInspector(), 0, 1);
        layout.Controls.Add(right, 2, 0);
        var transport = workspaceTransport = Stack();
        transport.Dock = DockStyle.Fill;
        AddRow(transport, Buttons(previewOriginal, previewBed, previewAuto, previewManual, pause, stop, openCompare, Detailed(export),
            openAssist, exportPlayer, openPlayerLink, tutorialTake, stepBack, stepNext));
        AddRow(transport, Buttons([.. pads, Detailed(webReplay), Detailed(qualityLab), Detailed(sectionManager), Detailed(stemWorkflow), Detailed(undoAssist), Detailed(redoAssist)]));
        keySummary.Visible = false;
        tutorialTake.Visible = false;
        AddRow(transport, manualFeedback);
        shell.Controls.Add(transport, 0, 1);
    }

    private TableLayoutPanel BuildTracks()
    {
        var pane = Stack();
        originalGain.Width = sourceGain.Width = bpm.Width = 76;
        loadOriginal.Click += async (_, _) => await ChooseWavAsync(false);
        loadStem.Click += async (_, _) => await ChooseWavAsync(true);
        loadDemo.Click += async (_, _) =>
        {
            if (CurrentLesson?.Id == "demo") await LoadTutorialDemoAsync();
            else if (await ConfirmSwitchAsync("デモに切り替えます")) await UseDemoAsync();
        };
        AddRow(pane, Heading("トラック"));
        AddRow(pane, Buttons(loadDemo, loadOriginal));
        lengthButton.Click+=(_,_)=>OpenLength();
        hints.SetToolTip(lengthButton,"原曲基準でゲームの開始・終了とフェードを設定します。元のWAVや譜面は変更しません。");
        AddRow(pane, lengthButton);
        AddRow(pane, originalInfo);
        AddRow(pane, Detailed(Field("原曲 音量 (%)", originalGain)));
        AddRow(pane, Detailed(Buttons(originalMute, originalSolo)));
        AddRow(pane, loadStem);
        var stemField = Field("登録音源", stemPicker);
        stemField.Dock = DockStyle.Top;
        tutorialStemField.Controls.Add(stemField);
        AddRow(pane, tutorialStemField);
        var stemPlayback = ButtonFor("選択音源のWAVを聴く");
        stemPlayback.Click += async (_, _) =>
        {
            if (FocusedStem is null) { SetStatus("先に登録音源を選んでください。"); return; }
            if (!assistOpen || assistPanel?.VerticalMode != true) ShowAssistPanel(stemId: FocusedStem.Spec.Id, vertical: true);
            if (assistPanel is not null && assistOpen) await assistPanel.PlayChartAsync(1);
        };
        AddRow(pane, Buttons(stemPlayback, removeStem));
        AddRow(pane, sourceInfo);
        AddRow(pane, Detailed(Buttons(editStem, activateStem, compareStems)));
        AddRow(pane, Detailed(Field("対象音 全体 (%)", sourceGain)));
        AddRow(pane, Detailed(Buttons(sourceMute, sourceSolo)));
        AddRow(pane, Detailed(Info("ミュート・ソロは範囲試聴用。音量を再構成にも使うには処理設定を反映します。", 190)));
        AddRow(pane, Field("曲名", song));
        AddRow(pane, Field("BPM（書き出し用）", bpm));
        AddRow(pane, Detailed(history));
        simpleControls[0] = loadDemo.Parent!;
        simpleControls[1] = loadStem;
        simpleControls[2] = openAssist;
        simpleControls[3] = openCompare;
        simpleControls[4] = exportPlayer;
        return pane;
    }

    private TableLayoutPanel BuildTimeline()
    {
        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, Padding = new(6, 0, 6, 0) };
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.RowStyles.Add(new(SizeType.Percent, 100));
        panel.RowStyles.Add(new(SizeType.AutoSize));
        panel.RowStyles.Add(new(SizeType.AutoSize));
        var zoomIn = ButtonFor("拡大 ＋");
        var zoomOut = ButtonFor("縮小 −");
        var zoomFit = ButtonFor("全体表示");
        var applyRange = ButtonFor("範囲を指定");
        zoomIn.Click += (_, _) => wave.Zoom(0.5);
        zoomOut.Click += (_, _) => wave.Zoom(2);
        zoomFit.Click += (_, _) => wave.Fit();
        applyRange.Click += (_, _) => SetRangeFromFields();
        panel.Controls.Add(Buttons(zoomIn, zoomOut, zoomFit, selectSongStart, Detailed(previewMonitor), Detailed(listeningHelp)), 0, 0);
        selectionInfo.MaximumSize = new(335, 0);
        sectionPosition.MaximumSize = new(370, 0);
        panel.Controls.Add(Buttons(selectionInfo, sectionPosition), 0, 1);
        panel.Controls.Add(wave, 0, 2);
        panel.Controls.Add(scroll, 0, 3);
        panel.Controls.Add(Detailed(Buttons(Field("開始 (ms)", rangeFrom), Field("終了 (ms)", rangeTo), applyRange)), 0, 4);
        return panel;
    }

    private Control BuildInspector()
    {
        var pane = Stack();
        sourceKind.Items.AddRange(["ノート割り当て先", "全ノートを原曲から切り抜く"]);
        sourceKind.SelectedIndex = 0;
        RefreshKeyLabels();
        AddRow(pane, Heading("ノート編集"));
        AddRow(pane, noteList);
        AddRow(pane, Field("レーン", lanes));
        AddRow(pane, Detailed(Field("元の音源", noteSource)));
        AddRow(pane, Detailed(Field("ノート開始 (ms)", noteStart)));
        AddRow(pane, Detailed(Field("切り抜き開始 (ms)", cutStart)));
        AddRow(pane, Detailed(Field("切り抜き長 (ms)", noteLength)));
        AddRow(pane, Detailed(Field("フェード入 (ms)", fadeIn)));
        AddRow(pane, Detailed(Field("フェード切 (ms)", fadeOut)));
        AddRow(pane, Detailed(Field("ノート音量 (%)", noteGain)));
        AddRow(pane, Detailed(Field("ノート除去率 (%)", noteRemoval)));
        AddRow(pane, Detailed(Field("再生位置補正 (ms)", timing)));
        AddRow(pane, Buttons(Detailed(add), update, delete));

        var reconstruction = Stack();
        AddRow(reconstruction, Heading("再構成設定"));
        AddRow(reconstruction, Field("取り出し元", sourceKind));
        AddRow(reconstruction, Info("分離音源ごとの位置は左の「音源設定」で調整します。"));
        AddRow(reconstruction, Field("除去率 (%)", removal));
        AddRow(reconstruction, alignmentInfo);
        AddRow(reconstruction, estimateAlignment);
        AddRow(reconstruction, alignmentResult);
        AddRow(reconstruction, applyLevels);
        AddRow(reconstruction, Field("試聴音量 (%)", previewGain));
        AddRow(reconstruction, Heading("再構成誤差"));
        AddRow(reconstruction, compare);
        AddRow(reconstruction, metrics);
        AddRow(reconstruction, showWavReport);

        var performance = Stack();
        AddRow(performance, Heading("手動再演奏"));
        AddRow(performance, Field("再生オフセット (ms)", manualOffset));
        AddRow(performance, Info("負の補正はオフラインのDに反映されます。ライブ試奏はすでに出力キューに入った位置より前へ戻せません。"));
        AddRow(performance, Info("WASAPIループバックと物理キーからスピーカーまでの遅延は未測定です。"));
        AddRow(performance, showTiming);
        AddRow(performance, savePlaybackDiagnostics);

        var noteTab = new TabPage("ノート");
        noteTab.Controls.Add(ScrollPane(pane));
        mixPage = new TabPage("再構成・測定");
        mixPage.Controls.Add(ScrollPane(reconstruction));
        manualPage = new TabPage("試奏");
        manualPage.Controls.Add(ScrollPane(performance));
        inspectorTabs.TabPages.Add(noteTab);
        return inspectorTabs;
    }

    private static Panel ScrollPane(Control contents)
    {
        var container = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Padding = new(4, 0, 7, 0) };
        container.Controls.Add(contents);
        return container;
    }

    private static Button ButtonFor(string text) => new() { Text = text, AutoSize = true, MinimumSize = new(42, 30), UseVisualStyleBackColor = true };
    private static Label Info(string text, int width = 224) => new() { Text = text, AutoSize = true, MaximumSize = new(width, 0), Padding = new(2, 4, 2, 4) };
    private static Label Heading(string text) => new() { Text = text, AutoSize = true, Font = new(SystemFonts.MessageBoxFont!.FontFamily, 11, FontStyle.Bold), Padding = new(2, 8, 0, 3) };
    private static NumericUpDown Number(decimal min, decimal max, decimal value, int decimals = 0) => new()
    {
        Minimum = min, Maximum = max, Value = value, DecimalPlaces = decimals, Width = 110, Dock = DockStyle.Fill,
    };

    private static TableLayoutPanel Stack() => new()
    {
        AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Dock = DockStyle.Top, ColumnCount = 1, RowCount = 0,
    };

    private static void AddRow(TableLayoutPanel stack, Control child)
    {
        var row = stack.RowCount++;
        stack.RowStyles.Add(new(SizeType.AutoSize));
        stack.Controls.Add(child, 0, row);
    }

    private static Control Field(string name, Control control)
    {
        var row = new TableLayoutPanel { ColumnCount = 2, RowCount = 1, AutoSize = true, Dock = DockStyle.Fill };
        row.ColumnStyles.Add(new(SizeType.AutoSize));
        row.ColumnStyles.Add(new(SizeType.Percent, 100));
        var label = new Label { Text = name, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new(2, 4, 4, 4) };
        control.AccessibleName = name;
        row.Controls.Add(label, 0, 0);
        row.Controls.Add(control, 1, 0);
        return row;
    }

    private static FlowLayoutPanel Buttons(params Control[] controls)
    {
        var flow = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Dock = DockStyle.Fill, WrapContents = true, Margin = new(0) };
        flow.Controls.AddRange(controls);
        return flow;
    }
}
