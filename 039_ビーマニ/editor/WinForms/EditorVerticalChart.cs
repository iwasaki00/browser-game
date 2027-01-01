namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private (PreviewMode Mode, FrameRange Range)? verticalLoop;
    private bool verticalListening;
    internal sealed record TimelinePreview(PreviewMode Mode, AudioTrack Track, FrameRange Range, float Gain, int Offset, string Label, bool Loop,
        string? StemId = null, int StemOffset = 0, bool ChartTransport = false, string? AdoptedSourceId = null,
        double Speed = 1, bool Preserve = true, int? Seek = null)
    {
        internal int ProjectFrame(int frame, int rate) => PreviewAudio.MapFrame(frame, Track.Rate, rate) + Offset;
    }
    private TimelinePreview? timelinePreview;
    private CandidatePlayback? candidatePlayback;
    private Reconstruction? previewMix;
    private AudioTrack? adoptedPreview;
    private string? previewSourceId;

    // A group substitution or a full-mix extraction can point at a different WAV.
    // Never include that audio in a solo audition of this source.
    private static bool BelongsToStem(NoteClip clip, string id) =>
        clip.HasAssignedAudio && clip.ResolvedSourceId == id && (clip.Note.SourceId is null || clip.Note.SourceId == id);

    private static Reconstruction AdoptedForSource(Reconstruction mix, string? sourceId) =>
        sourceId is null ? mix : mix with
        {
            Clips = mix.Clips.Where(c => BelongsToStem(c, sourceId)).ToArray()
        };

    private bool normalAdoptedFocus;
    private static string AdoptedFocusFile => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "RhythmAudioLab", "adopted-focus.json");

    private void LoadAdoptedFocus()
    {
            if (!useLocalViewPreferences || workspaceSettingsPath is not null) return;
        try { normalAdoptedFocus = System.Text.Json.JsonSerializer.Deserialize<bool>(File.ReadAllText(AdoptedFocusFile)); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Text.Json.JsonException) { }
    }

    private void RememberAdoptedFocus(bool value)
    {
        normalAdoptedFocus = value;
        if (!useLocalViewPreferences) return;
        try
        {
            var path = AdoptedFocusFile;
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            StudyJson.Save(path, value);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            SetStatus("採用ノートの表示設定を次回起動用に保存できませんでした。", true);
        }
    }

    private async Task StartTimelinePreviewAsync(TimelinePreview request, bool paused = false)
    {
        try { await StartPlaybackAsync(request.Mode, request.Range, verticalPreview: true, selectedTrack: request, paused: paused); }
        catch (Exception error) { StopPlayback(); SetStatus($"再生できません。{error.Message}", true); }
    }

    private async Task StartVerticalPreviewAsync(PreviewMode mode, FrameRange range, bool loop)
    {
        if (busy) return;
        try
        {
            StopPlayback();
            await StartPlaybackAsync(mode, range, loop, verticalPreview: true);
        }
        catch (Exception error) { StopPlayback(); SetStatus($"試聴できません。{error.Message}", true); }
    }

    private sealed partial class ChartAssistPanel
    {
        private readonly VerticalChartView vertical = new();
        private readonly TableLayoutPanel verticalPane = new() { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2, BackColor = SystemColors.Control };
        private readonly ComboBox viewMode = Choice(), tool = Choice(), measures = Choice(), previewMode = Choice(), density = Choice(), chartMode = Choice();
        private readonly NumericUpDown jump = Number(0, 180, 0, 2);
        private readonly NumericUpDown secondsView = Number(1, 30, 8), chartVolume = Number(0, 100, 50);
        private readonly ComboBox speedBox = Choice();
        private readonly CheckBox preservePitch = new() { Text = "音程維持", Checked=true, AutoSize=true };
        private readonly CheckBox waveLoop = new() { Text = "横波形の選択範囲", AutoSize=true };
        private double Speed => EditingStream.Rates[speedBox.SelectedIndex];
        private readonly CheckBox chartLoop = new() { Text = "ループ", AutoSize = true },
            fromView = new() { Text = "表示先頭から", AutoSize = true }, byBars = new() { Text = "小節表示", AutoSize = true },
            alignedStem = new() { Text = "音源補正を適用", AutoSize = true };
        private readonly CheckBox adoptedFocus = new() { Text = "採用ノートのみ表示", AutoSize = true };
        private readonly Button playAdopted = ButtonFor("全音源の採用ノートを聴く"), playStemAdopted = ButtonFor("この音源の採用ノートだけ聴く");
        private readonly Label stemSummary = new() { Width = 164, Height = 26, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true };
        private string? playbackSourceId;
        private LoadedStem? PlaybackStem => BySource ? source.SelectedItem as LoadedStem : editor.FocusedStem;

        internal void RefreshStemTarget()
        {
            var stem = PlaybackStem;
            if (playbackSourceId != stem?.Spec.Id && chartMode.SelectedIndex is 1 or 4)
            {
                if (editor.timelinePreview is { AdoptedSourceId: not null } or { Mode: PreviewMode.Stem }) StopChartPlayback();
                else
                {
                    chartRequest++; // invalidate an in-flight mix before its audio output starts
                    if (editor.timelinePreview is null) ShowChartPlaying("停止中");
                }
            }
            playbackSourceId = stem?.Spec.Id;
            var count = stem is null ? 0 : editor.mix?.Clips.Count(c => (c.Note.SourceId ?? c.ResolvedSourceId) == stem.Spec.Id) ?? 0;
            var playable = stem is null ? 0 : editor.mix?.Clips.Count(c => BelongsToStem(c, stem.Spec.Id)) ?? 0;
            var label = columns.FirstOrDefault(c => c.Id == stem?.Spec.Id)?.Label ?? stem?.Spec.Name;
            var counts = playable == count ? $"採用{count}件" : $"採用{count}件・試聴{playable}件";
            stemSummary.Text = stem is null ? "音源未選択" : $"{counts}　{label}";
            editor.hints.SetToolTip(stemSummary, stem is null ? stemSummary.Text : $"{stem.Spec.Name}　{counts}");
        }

        private readonly Button playChart = ButtonFor("再生／一時停止 F8"), stopChart = ButtonFor("停止 F9"),
            playMarked = ButtonFor("指定位置から再生 F10"), listenKeys = ButtonFor("選択ノートを試聴 F11");
        private readonly Label markerText = new() { Width = 155, Height = 22, AutoEllipsis = true };
        private readonly ComboBox followMode = Choice();
        private int? markedFrame;
        private bool applyingAdoptedFocus;
        private bool AdoptedFocus => VerticalMode && adoptedFocus.Checked;
        internal bool AdoptedFocusActive => AdoptedFocus;
        internal Control AdoptedFocusTarget => adoptedFocus;
        internal Button PlayAdoptedTarget => playAdopted;

        internal void SetAdoptedFocus(bool value)
        {
            applyingAdoptedFocus = true;
            try { adoptedFocus.Checked = value; }
            finally { applyingAdoptedFocus = false; }
        }
        private readonly Label chartPlaying = new() { Width = 282, Height = 22, AutoEllipsis = true, Text = "停止中",
            AccessibleDescription = "選択音源の発音候補を水色の枠で表示します。" };
        private int chartRequest;

        internal void ShowChartPlaying(string message)
        {
            if (editor.timelinePreview?.StemId is not null && message.StartsWith("再生中"))
                message += " · 候補発光";
            else if (editor.timelinePreview?.Mode == PreviewMode.Adopted && message.StartsWith("再生中"))
                message += " · 発音ノートが光ります";
            RefreshTransport();
            if (chartPlaying.Text != message) chartPlaying.Text = message;
        }

        private float TimelineGain(TimelinePreview request) => Gain(chartVolume) * request.Gain;

        internal async Task PlayChartAsync(int? selectedMode = null, int? seekFrame = null, bool paused = false)
        {
            if (raw is null || editor.mix is not { } current || editor.busy) return;
            StopTrial();
            if (selectedMode is int choice) chartMode.SelectedIndex = choice;
            var revision = ++chartRequest;
            var selected = seekFrame ?? markedFrame;
            var projectRange = TimelineViewport.Playback(selected, verticalStart, verticalSpan, raw.Frames, chartLoop.Checked, fromView.Checked);
            bool useSelection = chartLoop.Checked && waveLoop.Checked;
            if (useSelection) projectRange = editor.wave.Selection;
            var (start, end) = (projectRange.Start, projectRange.End);
            var offset = 0;
            var sourceGain = 1f;
            var track = current.Original;
            var mode = PreviewMode.Original;
            var label = "原曲";
            string? stemId = null, adoptedSourceId = null;
            var stemOffset = 0;
            if (chartMode.SelectedIndex == 1)
            {
                if (PlaybackStem is not { } stem) { Report("左の「登録音源」から再生するWAVを選んでください。"); return; }
                mode = PreviewMode.Stem;
                var corrected = alignedStem.Checked && stem.Aligned is not null;
                track = corrected ? stem.Aligned!.Track : stem.Raw;
                offset = corrected ? 0 : stem.RawTimelineOffset;
                if (stem.Aligned is { Coverage.Length: > 0 } aligned)
                {
                    stemId = stem.Spec.Id;
                    stemOffset = aligned.OffsetFrames;
                }
                var sourceIndex = Array.FindIndex(loadedStems, item => item.Spec.Id == stem.Spec.Id);
                if (sourceIndex >= 0) source.SelectedIndex = sourceIndex;
                if (corrected) sourceGain = stem.Spec.Gain * (stem.Spec.Invert ? -1 : 1);
                if (corrected || selected.HasValue || fromView.Checked || chartLoop.Checked)
                {
                    var nativeStart = PreviewAudio.MapFrame(start - offset, raw.Rate, track.Rate);
                    if (!corrected && selected.HasValue && (nativeStart < 0 || nativeStart >= track.Frames))
                    {
                        Report("指定位置が元WAVの範囲外です。「音源補正を適用」するか、開始位置を変更してください。");
                        return;
                    }
                    start = Math.Clamp(nativeStart, 0, track.Frames);
                }
                if (chartLoop.Checked)
                    end = Math.Clamp(PreviewAudio.MapFrame(end - offset, raw.Rate, track.Rate), 0, track.Frames);
                else end = track.Frames;
                label = $"選択音源：{stem.Spec.Name}（{(corrected ? "補正後" : "元WAV")}）";
            }
            else if (chartMode.SelectedIndex is 2 or 4)
            {
                var stem = chartMode.SelectedIndex == 4 ? PlaybackStem : null;
                if (chartMode.SelectedIndex == 4 && stem is null)
                {
                    editor.StopPlayback();
                    Report("「登録音源」から聴きたい分離WAVを選んでください。");
                    return;
                }
                adoptedSourceId = stem?.Spec.Id;
                var audition = AdoptedForSource(current, adoptedSourceId);
                if (audition.Clips.Count == 0)
                {
                    editor.StopPlayback();
                    var hasOtherAssignment = stem != null && current.Clips.Any(c => c.Note.SourceId == adoptedSourceId);
                    var message = stem is null ? "採用ノートがありません"
                        : hasOtherAssignment
                        ? $"{stem.Spec.Name} のキー音が別音源または未割当です。音源の採用・背景設定を確認してください。"
                        : $"{stem.Spec.Name} に採用ノートがありません。候補を選び、F5で採用してください。";
                    Report(message);
                    editor.SetStatus(message);
                    ShowChartPlaying(hasOtherAssignment ? "試聴できるキー音がありません" : "採用ノートがありません");
                    return;
                }
                mode = PreviewMode.Adopted;
                label = $"採用{audition.Clips.Count}件 · {columns.FirstOrDefault(c => c.Id == adoptedSourceId)?.Label ?? stem?.Spec.Name ?? "全音源"}";
                if (editor.previewMix != current || editor.previewSourceId != adoptedSourceId)
                {
                    editor.StopPlayback();
                    ShowChartPlaying("採用ノートを合成しています…");
                    var signal = await editor.AwaitPreviewAsync(Task.Run(() => PreviewAudio.AdoptedOnly(audition)));
                    if (editor.IsDisposed || editor.mix != current || revision != chartRequest || !editor.assistOpen ||
                        (stem is not null && PlaybackStem?.Spec.Id != adoptedSourceId)) return;
                    editor.previewMix = current;
                    editor.previewSourceId = adoptedSourceId;
                    editor.adoptedPreview = signal;
                }
                track = editor.adoptedPreview!;
            }
            else if (chartMode.SelectedIndex == 3) { mode = PreviewMode.Auto; track = current.Auto; label = "オート再構成"; }
            if (end <= start) { Report("この範囲には選択音源がありません。表示位置を変えてください。"); return; }
            if (feedback.Text == "採用ノートがありません") feedback.Text = "";
            editor.StopPlayback();
            await editor.StartTimelinePreviewAsync(new(mode, track, new(start, end), sourceGain, offset, label, chartLoop.Checked, stemId, stemOffset,
                ChartTransport: true, AdoptedSourceId: adoptedSourceId,
                Speed: Speed, Preserve: preservePitch.Checked, Seek: useSelection && selected is int at && at>=projectRange.Start && at<projectRange.End
                    ? PreviewAudio.MapFrame(at-offset,raw.Rate,track.Rate) : null), paused);
        }
        private readonly VScrollBar chartScroll = new() { Dock = DockStyle.Right };
        private readonly Panel trackSlot = new() { Dock = DockStyle.Fill, Height = 310 };
        private readonly SplitContainer chartWorkspace = new() { Dock = DockStyle.Fill, FixedPanel = FixedPanel.Panel1, SplitterWidth = 6 };
        private readonly Button toggleFocus = ButtonFor("譜面集中");
        private TableLayoutPanel leftStack = null!, editStack = null!, workflowStack = null!;
        private Panel leftScroll = null!;
        private Panel chartHost = null!, chartSurface = null!;
        private FlowLayoutPanel transportKeys = null!, compactKeys = null!;
        private readonly List<(CheckBox Switch, Control Body)> workspaceGroups = [];
        private int leftWidth = 402;
        private bool settingSplit;
        private bool ChartFocused => chartWorkspace.Panel1Collapsed;
        private readonly Button toggleWave = ButtonFor("横波形を表示");
        internal readonly Button BuilderTarget=ButtonFor("自動譜面作成");
        internal Control TrackSlot => trackSlot;
        internal TableLayoutPanel WorkflowSlot => workflowStack;
        internal Control VerticalTarget => vertical;
        internal bool ShowHorizontalWave { get; private set; }
        private int? lastPlayhead;
        private readonly CheckBox loop = new() { Text = "ループ", AutoSize = true },
            useBeat = new() { Text = "確認済みの拍を優先", AutoSize = true };
        private readonly Label verticalInfo = new SourceSummary("候補を選ぶと発音位置を確認できます。", 250);
        private readonly Label denseTitle = Heading("重なった音");
        private readonly EditorListBox denseList = new() { Dock = DockStyle.Fill, Height = 91, IntegralHeight = false, AccessibleName = "重なった音から選ぶ" };
        private sealed record DenseChoice(VerticalChartView.Item Item, string Text)
        {
            public override string ToString() => Text;
        }
        private Keys denseModifiers;
        private bool fillingDense, denseAwaitingChoice;
        private VerticalChartView.Item[] marks = [];
        private HashSet<int> suggestions = [];
        private int verticalStart, verticalSpan;
        private bool syncingVertical;
        internal bool VerticalMode => viewMode.SelectedIndex == 0;

        private void BuildVertical()
        {
            SetVerticalKeys();
            viewMode.Items.AddRange(["縦型譜面", "横波形＋表"]);
            tool.Items.AddRange(["選択ツール", "採用ツール", "除外ツール"]);
            tool.SelectedIndex = 0;
            measures.Items.AddRange(["半小節", "1小節", "2小節", "4小節", "8小節", "16小節"]);
            measures.SelectedIndex = 3;
            previewMode.Items.AddRange(["原曲", "背景音源", "オート再構成", "候補音のみ", "候補音＋周辺の原曲", "分離WAVの周辺"]);
            previewMode.SelectedIndex = 0;
            density.Items.AddRange(["少なめ", "ふつう", "多め"]);
            density.SelectedIndex = 1;
            viewMode.AccessibleName = "譜面の表示方式";
            tool.AccessibleName = "候補をクリックしたときの操作";
            measures.AccessibleName = "表示倍率";
            jump.AccessibleName = "ジャンプ先（秒）";
            previewMode.AccessibleName = "聴き比べる音源";
            density.AccessibleName = "提案の件数";
            foreach (var pair in new[] { (viewMode, 112), (tool, 104), (measures, 68), (previewMode, 94), (density, 70) }) pair.Item1.Width = pair.Item2;
            jump.Width = 72;
            var go = ButtonFor("秒へ移動");
            go.Click += async (_, _) => await JumpToAsync();
            var toPlayhead = ButtonFor("再生位置へ");
            toPlayhead.Click += (_, _) => { if (lastPlayhead is int frame) SetVerticalWindow(frame - verticalSpan / 3); };
            chartMode.Width = 175;
            chartMode.DropDownWidth = 220;
            chartMode.AccessibleName = "再生する音";
            chartMode.Items.AddRange(["原曲を聴く", "選択音源のWAVを聴く", "全音源の採用ノートを聴く", "オート再構成を聴く", "この音源の採用ノートだけ聴く"]);
            chartMode.SelectedIndex = 0;
            chartMode.SelectedIndexChanged += (_, _) => { chartRequest++; if (editor.timelinePreview is not null) editor.StopPlayback(); };
            secondsView.Width = 48;
            secondsView.AccessibleName = "表示する秒数";
            chartVolume.Width = 51;
            chartVolume.AccessibleName = "再生音量パーセント";
            playChart.Click += async (_, _) => await ToggleChartPlaybackAsync();
            listenKeys.Click += async (_, _) => await ListenToSelectionAsync();
            vertical.MenuRequested += OpenNoteMenu;
            Disposed += (_, _) => noteMenu.Dispose();
            playMarked.Click += async (_, _) => await PlayMarkedAsync();
            followMode.Items.AddRange(["滑らかにスクロール", "ページ送り", "追従なし"]);
            followMode.SelectedIndex = 0;
            followMode.Width = 145;
            followMode.AccessibleName = "再生中の譜面スクロール方式";
            MarkStart(null);
            playAdopted.Click += async (_, _) => await PlayChartAsync(2);
            playStemAdopted.Click += async (_, _) => await PlayChartAsync(4);
            adoptedFocus.Checked = editor.tutorial?.Has("show-keys") ?? editor.normalAdoptedFocus;
            adoptedFocus.CheckedChanged += (_, _) =>
            {
                Reload();
                if (applyingAdoptedFocus) return;
                if (editor.tutorial is null) editor.RememberAdoptedFocus(adoptedFocus.Checked);
                else if (AdoptedFocus && editor.CurrentLesson?.Id == "compare")
                    editor.RecordTutorial("show-keys");
                editor.UpdateTutorial();
            };
            stopChart.Click += (_, _) => StopChartPlayback();
            toggleWave.Click += (_, _) =>
            {
                ShowHorizontalWave = !ShowHorizontalWave;
                toggleWave.Text = ShowHorizontalWave ? "横波形を閉じる" : "横波形を表示";
                editor.assistPanelHeight = 0;
                editor.FitAssistSplit();
            };
            verticalPane.RowStyles.Add(new(SizeType.AutoSize));
            verticalPane.RowStyles.Add(new(SizeType.Percent, 100));
            leftStack = Stack();
            leftScroll = ScrollPane(leftStack); leftScroll.BackColor = Color.White;
            chartWorkspace.Panel1.Controls.Add(leftScroll);
            transportKeys = Buttons(playChart, stopChart, playMarked, listenKeys);
            compactKeys = Buttons();
            var transport = Stack();
            AddRow(transport, transportKeys);
            AddRow(transport, Buttons(chartMode, stemSummary));
            AddRow(transport, Buttons(playStemAdopted, playAdopted));
            chartVolume.Dock = DockStyle.None;
            EditingStream.Populate(speedBox,1);
            speedBox.Width=86;
            var half=ButtonFor("半速");
            var speedLabel=Info("速度 1.00×");
            speedBox.SelectedIndexChanged+=(_,_)=>speedLabel.Text=$"速度 {Speed:F2}×";
            half.Click+=(_,_)=>speedBox.SelectedIndex=Array.IndexOf(EditingStream.Rates,.5);
            void RestartRequired(object? sender,EventArgs e)
            {
                if(editor.timelinePreview is { ChartTransport:true } || editor.output.Preparing) StopChartPlayback();
                else chartRequest++;
            }
            speedBox.SelectedIndexChanged+=RestartRequired;
            preservePitch.CheckedChanged+=RestartRequired;
            chartLoop.CheckedChanged+=RestartRequired;
            waveLoop.CheckedChanged+=(_,_)=>{
                RestartRequired(null,EventArgs.Empty);
                if(!waveLoop.Checked) return;
                chartLoop.Checked=true;
                if(!ShowHorizontalWave) toggleWave.PerformClick();
            };
            editor.hints.SetToolTip(waveLoop,"横波形をドラッグして範囲を選び、F8で繰り返し再生。範囲変更は次の再生から反映します。");
            editor.hints.SetToolTip(speedBox,"譜面の再生操作専用。設定を変えると停止します。F8で再生してください。");
            AddRow(transport, Buttons(speedLabel,speedBox,half,preservePitch));
            AddRow(transport, Buttons(chartLoop,waveLoop));
            var live=ButtonFor("リアルタイム譜面割当");
            live.BackColor=Color.LightCyan;
            live.Click+=(_,_)=>OpenAssignment();
            AddRow(transport,Buttons(live));
            AddRow(transport, Buttons(fromView, alignedStem));
            chartPlaying.Width = 174;
            AddRow(transport, Buttons(Info("音量 %"), chartVolume, chartPlaying));
            AddWorkspaceGroup("再生操作", transport);
            editStack = Stack();
            arrange.Click += async (_,_) => await ArrangeAsync();
            AddRow(editStack, Buttons(tool, arrange));
            editStack.RowCount = 3;
            editStack.RowStyles.Add(new(SizeType.AutoSize));
            editStack.RowStyles.Add(new(SizeType.AutoSize));
            var audio = Stack();
            var builder=BuilderTarget;
            builder.BackColor=Color.LightCyan;
            editor.hints.SetToolTip(builder,"登録した音源をまとめて解析し、ノートの採用とKEY配置を提案します");
            builder.Click+=async (_,_)=>await BuildChartAsync();
            AddRow(audio, Buttons(builder));
            AddRow(audio, trackSlot);
            AddRow(audio, analysisStack);
            AddWorkspaceGroup("音源管理・発音解析", audio);
            AddWorkspaceGroup("ノート編集・譜面配置提案", editStack);
            // Keep existing workspace bits: editing = 1, audio = 2.
            (workspaceGroups[1],workspaceGroups[2])=(workspaceGroups[2],workspaceGroups[1]);
            var display = Stack();
            AddRow(display, Buttons(adoptedFocus, toggleWave));
            AddRow(display, Buttons(byBars, measures, toPlayhead));
            AddRow(display, Buttons(markerText, jump, go));
            displayToggle = Group(leftStack, "表示設定", display, "view", 0xDCEEFF);
            measures.Enabled = false;
            byBars.CheckedChanged += (_, _) => { measures.Enabled = byBars.Checked; secondsView.Enabled = !byBars.Checked; ZoomVertical(); };
            secondsView.ValueChanged += (_, _) => { if (!byBars.Checked) ZoomVertical(); };
            chartVolume.ValueChanged += (_, _) => { if (editor.timelinePreview is { } request) editor.output.SetGain(TimelineGain(request)); };
            var content = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, Margin = Padding.Empty };
            content.RowStyles.Add(new(SizeType.AutoSize));
            content.RowStyles.Add(new(SizeType.Percent, 100));
            content.RowStyles.Add(new(SizeType.AutoSize));
            var toolbar = Stack();
            AddRow(toolbar, Buttons(toggleFocus, hideInspector, positionLabel, Info("表示秒"), secondsView, followMode));
            BuildSourceToolbar(toolbar);
            AddRow(toolbar, compactKeys);
            content.Controls.Add(toolbar, 0, 0);
            toggleFocus.Click += (_, _) => SetChartFocus(!ChartFocused);
            chartHost = new Panel { Dock = DockStyle.Fill, Margin = Padding.Empty };
            chartSurface = new Panel { BackColor = Color.FromArgb(16, 25, 35) };
            chartSurface.Controls.Add(vertical);
            chartSurface.Controls.Add(chartScroll);
            chartHost.Controls.Add(chartSurface);
            chartHost.Resize += (_, _) => SizeChartSurface();
            content.Controls.Add(chartHost, 0, 1);
            chartWorkspace.Panel2.Controls.Add(content);
            chartWorkspace.Panel2.Controls.Add(inspector);
            hideInspector.AutoCheck = false;
            hideInspector.Click += (_, _) =>
            {
                if (inspector.Visible) { compactInspectorOpen = false; hideInspector.Checked = true; }
                else RevealInspector();
            };
            hideInspector.CheckedChanged += (_, _) => { SetWorkspaceWidth(); FitInspector(); };
            chartWorkspace.Panel2.Resize += (_, _) => FitInspector();
            chartWorkspace.SizeChanged += (_, _) => SetWorkspaceWidth();
            chartWorkspace.SplitterMoved += (_, _) =>
            {
                if (!settingSplit && !ChartFocused && chartWorkspace.Width > 560)
                    leftWidth = (int)Math.Round(chartWorkspace.SplitterDistance * 96d / DeviceDpi);
            };
            var sidebar = Stack();
            AddRow(sidebar, denseTitle);
            AddRow(sidebar, denseList);
            ClearDenseChoices();
            denseList.SelectedIndexChanged += (_, _) =>
            {
                if (!fillingDense && denseList.SelectedItem is DenseChoice choice)
                {
                    denseAwaitingChoice = false;
                    SelectVertical(choice.Item, denseModifiers);
                }
            };
            verticalInfo.MaximumSize = new(250, 0);
            AddRow(sidebar, verticalInfo);
            BuildNoteAudition(sidebar);
            AddWorkspaceGroup("選択した候補", sidebar);
            sidebar = Stack();
            AddRow(sidebar, Buttons(density, ActionButton("提案を表示", () => { ShowSuggestions(); return Task.CompletedTask; })));
            AddRow(sidebar, useBeat);
            AddRow(sidebar, ActionButton("提案をまとめて採用", () => AdoptSuggestionsAsync()));
            AddRow(sidebar, Info("■ 採用　□ 保留　╍ 除外　• 提案\nドラッグで範囲選択。採用ノートは横に移動、Alt＋ドラッグで判定位置を変更。", 260));
            suggestionToggle = Group(rightStack, "採用提案", sidebar, "idea", 0xFFF1CB);
            inspector.Controls.Add(rightStack);
            workflowStack = Stack();
            workflowStack.RowCount = 1;
            AddWorkspaceGroup("比較・Web書き出し", workflowStack);
            StyleCommands();
            verticalPane.RowStyles[0].SizeType = SizeType.Percent;
            verticalPane.RowStyles[0].Height = 100;
            verticalPane.RowStyles[1].SizeType = SizeType.Absolute;
            verticalPane.RowStyles[1].Height = 0;
            verticalPane.Controls.Add(chartWorkspace, 0, 0);
            gridFrame.Controls.Add(verticalPane);
            viewMode.SelectedIndexChanged += (_, _) =>
            {
                SetMode();
                Reload();
                editor.assistPanelHeight = 0;
                editor.FitAssistSplit();
                editor.UpdateTutorial();
            };
            measures.SelectedIndexChanged += (_, _) => ZoomVertical();
            previewMode.SelectedIndexChanged += async (_, _) =>
            {
                if (editor.verticalListening || !auditionWork.IsCompleted) await PlayVerticalRangeAsync();
            };
            chartScroll.ValueChanged += (_, _) => { if (!syncingVertical) SetVerticalWindow(chartScroll.Value); };
            vertical.ScrollRequested += SetVerticalWindow;
            vertical.StartRequested += frame => { if (!editor.busy) MarkStart(frame); };
            vertical.Picked += async (item, keys) => { ClearDenseChoices(); await PickVerticalAsync(item, keys); };
            vertical.DensePicked += ShowDenseChoices;
            vertical.EmptyPicked += () => SelectBox([], false);
            vertical.BoxSelected += SelectBox;
            vertical.LaneMoved += async (item, lane) => await MoveVerticalAsync(item, lane, item.Frame);
            vertical.JudgeMoved += async (item, frame) => await MoveVerticalAsync(item, item.Lane, frame);
        }

        private void SizeChartSurface()
        {
            var width = BySource ? chartHost.ClientSize.Width : Math.Min(chartHost.ClientSize.Width, LogicalToDeviceUnits(ChartFocused ? 1100 : 940));
            chartSurface.Bounds = new((chartHost.ClientSize.Width - width) / 2, 0, width, chartHost.ClientSize.Height);
        }

        private void SetWorkspaceWidth()
        {
            if (ChartFocused || chartWorkspace.Width <= 560) return;
            settingSplit = true;
            try
            {
                var available = chartWorkspace.Width - chartWorkspace.SplitterWidth;
                var minimum = Math.Min(LogicalToDeviceUnits(280), available / 2);
                var maximum = Math.Max(minimum, available - LogicalToDeviceUnits(hideInspector.Checked ? 340 : 570));
                var width = Math.Clamp(LogicalToDeviceUnits(leftWidth), minimum, maximum);
                if (chartWorkspace.SplitterDistance != width) chartWorkspace.SplitterDistance = width;
            }
            finally { settingSplit = false; }
        }

        private void SetChartFocus(bool value)
        {
            if (ChartFocused == value) return;
            chartWorkspace.SuspendLayout();
            try
            {
                chartWorkspace.Panel1Collapsed = value;
                var target = value ? compactKeys : transportKeys;
                target.Controls.AddRange([playChart, stopChart, playMarked, listenKeys]);
                toggleFocus.Text = value ? "操作パネルを表示" : "譜面集中";
                SetWorkspaceWidth(); FitInspector(); editor.UpdateNavigation();
                SizeChartSurface();
            }
            finally { chartWorkspace.ResumeLayout(true); }
        }

        internal void RevealWorkspaceControl(Control target)
        {
            if (!VerticalMode || !editor.assistOpen || target == vertical) return;
            if (target == adoptedFocus || target == toggleWave)
            {
                SetChartFocus(false);
                displayToggle.Checked = true;
                leftScroll.ScrollControlIntoView(target);
                return;
            }
            foreach (var (toggle, body) in workspaceGroups)
                for (Control? element = target; element is not null; element = element.Parent)
                    if (element == body)
                    {
                        SetChartFocus(false);
                        toggle.Checked = true;
                        if (inspector.Contains(body)) { RevealInspector(); inspector.ScrollControlIntoView(target); }
                        else leftScroll.ScrollControlIntoView(target);
                        if (editor.trackPane.Contains(target)) { editor.trackPane.ScrollControlIntoView(target); leftScroll.ScrollControlIntoView(target); }
                        return;
                    }
        }

        private void MarkStart(int? frame)
        {
            markedFrame = frame;
            vertical.SetStartMarker(frame);
            markerText.Text = frame is int at && raw is not null ? $"開始位置：{at / (double)raw.Rate:F3} 秒" : "開始位置：未指定";
        }

        private Task PlayMarkedAsync()
        {
            if (markedFrame is int frame) return PlayChartAsync(seekFrame: frame);
            Report("譜面の左の時刻目盛りをクリックして、再生開始位置を指定してください。");
            return Task.CompletedTask;
        }

        private Task ToggleChartPlaybackAsync()
        {
            if (editor.output.Active)
            {
                editor.TogglePlaybackPause();
                return Task.CompletedTask;
            }
            return editor.output.Preparing ? Task.CompletedTask : PlayChartAsync();
        }

        internal bool TryTransportShortcut(Keys key, bool repeat)
        {
            if (key == Keys.F9 && !auditionWork.IsCompleted)
            {
                if (!repeat) StopChartPlayback();
                return true;
            }
            if (key == Keys.F11)
            {
                if (!repeat) _ = ListenToSelectionAsync();
                return true;
            }
            if (!VerticalMode || key is not (Keys.F8 or Keys.F9 or Keys.F10)) return false;
            if (repeat) return true;
            if (key == Keys.F9) StopChartPlayback();
            else _ = key == Keys.F8 ? ToggleChartPlaybackAsync() : PlayMarkedAsync();
            return true;
        }

        private async Task JumpToAsync()
        {
            if (raw is null) return;
            var frame = Math.Min(raw.Frames - 1, raw.FramesFromMs((double)jump.Value * 1000));
            SetVerticalWindow(frame);
            if (editor.timelinePreview is { ChartTransport: true } && editor.output.Active)
                await PlayChartAsync(seekFrame: frame, paused: editor.output.Paused);
        }

        internal void ResetViewMode() { viewMode.SelectedIndex = editor.Simple ? 0 : 1; SetMode(); }
        internal void ShowVertical() => viewMode.SelectedIndex = 0;
        internal float ResolveTimelineGain(TimelinePreview request) => TimelineGain(request);

        private void StopChartPlayback()
        {
            chartRequest++;
            StopTrial();
            var clipped = editor.StopPlayback();
            editor.SetStatus($"停止しました。{ClipWarning(clipped)}");
        }

        private void ResetVerticalProject()
        {
            verticalStart = 0;
            MarkStart(null);
            lastPlayhead = null;
            standaloneNote = null;
            suggestions = [];
        }

        private void RefreshVerticalChart(bool reuseColumns = false, bool refreshSelection = true)
        {
            if (raw is null || !VerticalMode) { TintSelectors(null); return; }
            ClearDenseChoices();
            // All sources are already in the split view. A focus change only alters the active column.
            if (!reuseColumns)
            {
                var noteById = editor.notes.ToDictionary(note => note.Id);
                var linkedNotes = new HashSet<int>();
                var allLinked = editor.assist.Candidates.Where(item => item.ChartNoteId.HasValue).Select(item => item.ChartNoteId!.Value).ToHashSet();
                var placed = new List<VerticalChartView.Item>(visibleCandidates.Count + editor.notes.Length);
                foreach (var item in DisplayCandidates())
                {
                    var note = item.ChartNoteId is int id ? noteById.GetValueOrDefault(id) : null;
                    if (note is not null) linkedNotes.Add(note.Id);
                    placed.Add(new(note?.Start ?? item.Judge, note?.Lane ?? item.Lane, item.Id, note?.Id, item.Status, item.SourceId));
                }
                foreach (var note in editor.notes.Where(note => !linkedNotes.Contains(note.Id)
                    && (AdoptedFocus || !allLinked.Contains(note.Id) || currentFilter is null or CandidateStatus.Adopted)))
                    placed.Add(new(note.Start, note.Lane, null, note.Id, CandidateStatus.Adopted, note.SourceId));
                marks = placed.OrderBy(item => item.Frame).ThenBy(item => item.CandidateId).ToArray();
                columns = BySource ? SourceColumn.Build(loadedStems.Select(s => s.Spec), editor.assist, editor.notes, sourceOrder) : [];
            }
            else if (editor.switchProbe is { } probe) probe.Hits++;
            editor.switchProbe?.Mark("chartBuilt");
            var activeColumn = columns.FirstOrDefault(c => c.Id == (source.SelectedItem as LoadedStem)?.Spec.Id);
            RefreshStemTarget();
            TintSelectors(activeColumn);
            vertical.ActiveCounts = activeColumn == null ? "" : Counts(SelectedSourceCandidates());
            vertical.SetSources(columns, (source.SelectedItem as LoadedStem)?.Spec.Id, animateSources.Checked);
            vertical.GameWindow=editor.gameLength is {} window
                ? new FrameRange(window.Start-editor.SectionOffset,window.End-editor.SectionOffset) : null;
            editor.switchProbe?.Mark("waveStart");
            var envelope = waveform.PeaksFor((source.SelectedItem as LoadedStem)?.Spec.Id);
            editor.switchProbe?.Mark("waveEnd");
            if (reuseColumns) vertical.SetSourcePeaks(envelope);
            else vertical.SetChart(marks, envelope, raw.Rate, raw.Frames,
                editor.assist.Grid, editor.bpm.Value);
            editor.switchProbe?.Mark("chartSet");
            SetVerticalWindow(verticalStart);
            editor.switchProbe?.Mark("window");
            if (refreshSelection) RefreshVerticalSelection();
        }

        private void SetVerticalWindow(int start)
        {
            if (raw is null || raw.Frames == 0) return;
            var seconds = byBars.Checked ? 60d / (double)editor.bpm.Value * editor.assist.Grid.Meter.Quarters() * (1 << measures.SelectedIndex) / 2 : (double)secondsView.Value;
            verticalSpan = Math.Clamp((int)Math.Round(raw.Rate * seconds), 1, raw.Frames);
            verticalStart = Math.Clamp(start, 0, raw.Frames - verticalSpan);
            vertical.SetWindow(verticalStart, verticalSpan);
            syncingVertical = true;
            if (chartScroll.Maximum != raw.Frames - 1) chartScroll.Maximum = raw.Frames - 1;
            if (chartScroll.LargeChange != verticalSpan) chartScroll.LargeChange = verticalSpan;
            if (chartScroll.SmallChange != Math.Max(1, verticalSpan / 8)) chartScroll.SmallChange = Math.Max(1, verticalSpan / 8);
            if (chartScroll.Value != verticalStart) chartScroll.Value = verticalStart;
            var maximum = (decimal)Math.Floor(raw.Frames * 100d / raw.Rate) / 100;
            if (jump.Maximum != maximum) jump.Maximum = maximum;
            syncingVertical = false;
        }

        private void ZoomVertical()
        {
            var center = marks.FirstOrDefault(mark => mark.CandidateId is int id && id == focusedId && mark.Frame >= verticalStart
                && mark.Frame < verticalStart + verticalSpan)?.Frame ?? verticalStart + verticalSpan / 2;
            SetVerticalWindow(verticalStart);
            SetVerticalWindow(center - verticalSpan / 2);
        }

        internal void SetVerticalPlayhead(int? frame, bool moving = true)
        {
            if (frame is null) { positionLabel.Text = "編集中"; vertical.SetPlayhead(null); return; }
            if (!VerticalMode || !editor.assistOpen) return;
            lastPlayhead = frame;
            if (raw is not null) positionLabel.Text = $"{(frame ?? verticalStart) / (double)raw.Rate:F2} / {raw.Frames / (double)raw.Rate:F1} 秒";
            if (moving && frame is int position && raw is not null && followMode.SelectedIndex >= 0 && !vertical.Capture && !noteMenu.Visible)
            {
                var first = TimelineViewport.Follow(position, verticalStart, verticalSpan, raw.Frames, (TimelineFollow)followMode.SelectedIndex);
                if (first != verticalStart) SetVerticalWindow(first);
            }
            vertical.SetPlayhead(frame);
        }

        internal void SetCandidatePulses(IEnumerable<CandidatePlayback.Pulse> pulses) => vertical.SetCandidatePulses(pulses);

        internal void SetVerticalKeys() => vertical.SetKeys(editor.laneKeys.Select(KeyLabel).ToArray());
        internal void FlashVerticalLane(int lane) => vertical.FlashLane(lane);

        private void RefreshVerticalSelection()
        {
            if (!VerticalMode || raw is null) return;
            var item = focusedId is int id ? visibleCandidates.GetValueOrDefault(id) : null;
            var next = item is null ? null : editor.assist.Candidates.Where(other => other.SourceId == item.SourceId && other.Onset > item.Onset)
                .Select(other => (int?)other.Onset).Min();
            vertical.SetSelection(selection, suggestions, item, next);
            var mark = item is null ? null : marks.FirstOrDefault(mark => mark.CandidateId == item.Id);
            editor.switchProbe?.Mark("infoStart");
            verticalInfo.Text = item is null || mark is null ? (BySource && source.SelectedItem is LoadedStem currentStem
                ? $"編集中　{currentStem.Spec.Name}\n候補{SelectedSourceCandidates().Length}件\n{vertical.ActiveCounts}\nクリックで選択・F11で試聴\nF5 採用 ／ F6 除外 ／ F7 保留"
                : "譜面から聴きたい音を選んでください。") : editor.Simple
                ? $"{mark.Frame / (double)raw.Rate:F3} 秒・{LaneLabel(mark.Lane)}  /  {Ms(item.Cut.Length)} ms\n{CandidateStatusText(item.Status)}\n"
                    + (item.Overlap ? "次の音と重なっています" : "「試聴」で音を確認できます。")
                : $"候補 #{item.Id} · {LaneLabel(mark.Lane)}\n発音 {Ms(item.Onset)} ms\n判定 {Ms(mark.Frame)} ms\n切り抜き {Ms(item.Cut.Start)}〜{Ms(item.Cut.End)} ms\n"
                    + (next is int onset ? $"次の発音 {Ms(onset)} ms\n" : "") + CandidateHint(item);
            if (standaloneNote is int noteId && editor.notes.FirstOrDefault(note => note.Id == noteId) is { } note)
                verticalInfo.Text = $"譜面 #{note.Id} · {LaneLabel(note.Lane)} · {raw.MsFromFrames(note.Start) / 1000:F3} 秒";
            editor.switchProbe?.Mark("infoEnd");
            RefreshNoteAudition(item);
        }

        private static string CandidateHint(NoteCandidate item) => item.Overlap ? "次の音と重なっています"
            : item.QuietTail ? "音の終わりを検出" : "切り抜き長の上限に到達";

        private static string CandidateStatusText(CandidateStatus status) => status switch
        {
            CandidateStatus.Adopted => "使う音（採用）", CandidateStatus.Excluded => "使わない音（除外）", _ => "まだ決めていない音（保留）",
        };

        private void ClearDenseChoices()
        {
            denseAwaitingChoice = false;
            denseList.ClearSelected();
            denseList.Items.Clear();
            denseTitle.Visible = denseList.Visible = false;
        }

        private void ShowDenseChoices(VerticalChartView.Item[] hits, Keys keys)
        {
            if (occupied || editor.busy) return;
            denseModifiers = keys;
            denseAwaitingChoice = true;
            fillingDense = true;
            denseList.ClearSelected();
            denseList.Items.Clear();
            foreach (var hit in hits)
            {
                var status = hit.State == CandidateStatus.Adopted ? "採用" : hit.State == CandidateStatus.Excluded ? "除外" : "保留";
                var id = hit.CandidateId is int candidate ? $"#{candidate}" : $"譜面#{hit.NoteId}";
                denseList.Items.Add(new DenseChoice(hit, $"{hit.Frame / (double)raw.Rate:F3}s {status} {id}"));
            }
            fillingDense = false;
            denseTitle.Text = $"重なった音（{hits.Length}件）";
            denseTitle.Visible = denseList.Visible = true;
            RevealWorkspaceControl(denseList);
            UpdateAdoption();
            Report("右の一覧で音を選び、左の「ノート編集」で採用・除外を決めてください。");
        }

        private void FocusVertical(int id)
        {
            if (BySource)
            {
                columnFocus = id;
                ShowSelection();
                return;
            }
            filling = true;
            rows.CurrentCell = rows.Rows.Cast<DataGridViewRow>().FirstOrDefault(row => row.Tag is int value && value == id)?.Cells[1];
            filling = false;
            ShowSelection();
        }

        private async Task PickVerticalAsync(VerticalChartView.Item item, Keys keys)
        {
            if (!SelectVertical(item, keys) || keys != Keys.None) return;
            if (tool.SelectedIndex == 1) await AdoptAsync();
            else if (tool.SelectedIndex == 2) await SetStateAsync(CandidateStatus.Excluded);
        }

        private bool SelectVertical(VerticalChartView.Item item, Keys keys)
        {
            if (occupied || editor.busy || !InActiveColumn(item)) return false;
            if (item.CandidateId is not int id)
            {
                if (standaloneNote != item.NoteId) { StopTrial(); if (editor.verticalListening && editor.timelinePreview?.ChartTransport != true) editor.StopPlayback(); }
                standaloneNote = item.NoteId;
                selection.Clear();
                FocusVertical(0);
                if (item.NoteId is int noteId) editor.SelectList(noteId);
                return false;
            }
            if (!visibleCandidates.ContainsKey(id)) return false;
            if (standaloneNote is not null) { StopTrial(); if (editor.verticalListening && editor.timelinePreview?.ChartTransport != true) editor.StopPlayback(); }
            standaloneNote = null;
            if (keys.HasFlag(Keys.Shift) && anchor is int start && marks.FirstOrDefault(mark => mark.CandidateId == start) is { } first)
            {
                if (!keys.HasFlag(Keys.Control)) selection.Clear();
                selection.UnionWith(marks.Where(mark => InActiveColumn(mark) && mark.CandidateId.HasValue && mark.Frame >= Math.Min(first.Frame, item.Frame)
                    && mark.Frame <= Math.Max(first.Frame, item.Frame)).Select(mark => mark.CandidateId!.Value));
            }
            else
            {
                if (!keys.HasFlag(Keys.Control)) selection.Clear();
                if (!selection.Add(id)) selection.Remove(id);
                anchor = id;
            }
            FocusVertical(selection.Contains(id) ? id : Selection().FirstOrDefault());
            return true;
        }

        private Task MoveVerticalAsync(VerticalChartView.Item item, int lane, int judge) => GuardAsync(async () =>
        {
            if (!InActiveColumn(item)) return;
            var originalNote = editor.notes.FirstOrDefault(note => note.Id == item.NoteId);
            if (originalNote is null || (originalNote.Lane == lane && originalNote.Start == judge)) return;
            if (editor.notes.Any(note => note.Id != originalNote.Id && note.Start == judge && note.Lane == lane))
                throw new InvalidOperationException("移動先に同じ判定時刻のノートがあります。別のレーンを選んでください。");
            var offset = originalNote.TimingOffset + originalNote.Start - judge;
            var laneOnly = judge == originalNote.Start;
            if (!laneOnly && (Math.Abs(offset) > raw.Rate || Math.Abs(originalNote.Cut.Start - judge) > raw.Rate))
                throw new InvalidOperationException("元の音声から1秒以内の判定位置を選んでください。");
            var moved = laneOnly ? originalNote with { Lane = lane }
                : originalNote with { Start = judge, CutStart = originalNote.Cut.Start, TimingOffset = offset };
            var next = editor.notes.Select(note => note.Id == originalNote.Id
                ? moved : note).ToArray();
            var candidates = editor.assist.Candidates.Select(candidate => candidate.ChartNoteId == originalNote.Id
                ? candidate with { Lane = lane, Judge = judge, Edited = true } : candidate).ToArray();
            await editor.ApplyAssistAsync(ChartAssist.Record(editor.assist with { Candidates = candidates }, laneOnly ? "レーン移動" : "判定時刻の変更",
                item.CandidateId is int id ? [id] : []), chart: next);
            if (laneOnly && editor.CurrentLesson?.Id == "lanes" && editor.notes.Select(note => note.Lane).Distinct().Count() == 6)
                editor.RecordTutorial("lanes");
            Reload(item.CandidateId);
            var name = editor.stems.FirstOrDefault(s=>s.Spec.Id==originalNote.SourceId)?.Spec.Name ?? "統合譜面";
            var message = $"{name}：1件の" + (laneOnly ? $"配置を{LaneLabel(lane)}へ移動しました。" : $"判定位置を{Ms(judge)} msに変更しました。") + " Ctrl＋Zで戻せます。";
            Report(message);
            editor.SetStatus(message);
        });

        private void ShowSuggestions()
        {
            if (raw is null || source.SelectedItem is not LoadedStem stem) return;
            var gapMs = editor.assist.Runs.LastOrDefault(run => run.SourceId == stem.Spec.Id)?.Options.MinGapMs ?? 85;
            suggestions = CandidateSuggestions.Find(SelectedSourceCandidates().Where(item => !item.Edited).ToArray(), editor.notes, raw.Rate,
                density.SelectedIndex, gapMs, editor.assist.Grid, editor.bpm.Value, useBeat.Checked).ToHashSet();
            RefreshVerticalSelection();
            Report($"採用提案 {suggestions.Count}件。内容を確認してから「提案をまとめて採用」を押してください。");
        }

        private Task AdoptSuggestionsAsync(Func<int, bool>? confirm = null)
        {
            if (occupied || editor.busy) return Task.CompletedTask;
            var ids = suggestions.Where(id => visibleCandidates.GetValueOrDefault(id) is { Edited: false, Status: CandidateStatus.Pending }).ToHashSet();
            if (ids.Count == 0) { Report("表示中に採用できる提案がありません。「提案を表示」を押してください。"); return Task.CompletedTask; }
            var capacity = new ClipCapacity(editor.notes.Length + ids.Count,
                editor.notes.Sum(n=>(long)n.Length) + ids.Sum(id=>(long)visibleCandidates[id].Cut.Length),raw.Rate,raw.Channels);
            var summary = $"採用予定 {ids.Count} 件　{capacity.Summary}";
            try
            {
                // Build the immutable note plan only. Audio is allocated after confirmation.
                capacity.Ensure();
                editor.PrepareAdoption(ids);
            }
            catch(InvalidOperationException ex)
            {
                string reason=$"一括採用できません。{ids.Count}件は未採用です。\n{ex.Message}";
                Report(reason);
                editor.SetStatus(reason,true);
                if(confirm==null)MessageBox.Show(editor,summary+"\n\n"+reason+"\n対象を選び直してF5で採用できます。","提案の採用",MessageBoxButtons.OK,MessageBoxIcon.Warning);
                return Task.CompletedTask;
            }
            if (!(confirm?.Invoke(ids.Count) ?? (MessageBox.Show(editor,
                summary+"\n\n制限内です。表示中の提案をまとめて採用しますか？\n手動編集済みの音は保持します。",
                "提案の採用", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)))
                return Task.CompletedTask;
            return AdoptAsync(ids);
        }

        private FrameRange VerticalPreviewRange()
        {
            var item = focusedId is int id ? visibleCandidates.GetValueOrDefault(id) : null;
            if (preparedNote is { } audio)
            {
                var start = Math.Min(audio.PlayAt, audio.Cut.Start);
                var end = Math.Max(audio.PlayAt + audio.Clip.Frames, audio.Cut.End);
                return new(Math.Max(0, start - raw.Rate / 2), Math.Min(raw.Frames, end + raw.Rate / 2));
            }
            if (item is null) return new(verticalStart, verticalStart + verticalSpan);
            var judge = item.ChartNoteId is int noteId ? editor.notes.FirstOrDefault(note => note.Id == noteId)?.Start ?? item.Judge : item.Judge;
            return new(Math.Max(0, Math.Min(item.Onset, judge) - raw.Rate / 2), Math.Min(raw.Frames, Math.Max(judge, item.Cut.End) + raw.Rate / 2));
        }

        private Task PlayVerticalRangeAsync()
        {
            if (raw is null || editor.busy || denseAwaitingChoice) return Task.CompletedTask;
            if (previewMode.SelectedIndex == 5)
            {
                if (preparedNote is not { } note) { Report("試聴する音を譜面から1件選んでください。"); return Task.CompletedTask; }
                var context = NativeContext(note);
                if (context.Range.Length <= 0) { Report("元WAVの範囲外です。"); return Task.CompletedTask; }
                editor.StopPlayback();
                return editor.StartTimelinePreviewAsync(new(PreviewMode.Stem, context.Track, context.Range, 1, context.Offset,
                    $"元WAVの周辺：{context.Track.Name}", loop.Checked));
            }
            if (previewMode.SelectedIndex >= 3)
            {
                if (preparedNote is null) { Report("試聴できる音を譜面から1件選んでください。"); return Task.CompletedTask; }
                return PlaySelectionAsync(focusedId, loop.Checked, preparedNote, previewMode.SelectedIndex == 4 ? VerticalPreviewRange() : null);
            }
            StopTrial();
            return editor.StartVerticalPreviewAsync(previewMode.SelectedIndex switch
            {
                1 => PreviewMode.Background, 2 => PreviewMode.Auto, _ => PreviewMode.Original,
            }, VerticalPreviewRange(), loop.Checked);
        }
    }
}
