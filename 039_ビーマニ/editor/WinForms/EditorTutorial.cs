namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private static readonly string[] TutorialNames = ["音楽ゲームの仕組みを体験", "はじめての譜面作成", "自分の曲をゲームにする"];
    private readonly Button learn = ButtonFor("使い方を学ぶ");
    private readonly Button tutorialTake = ButtonFor("演奏ログを確認");
    private bool tutorialWebOpened;
    private bool originalSavedForPractice = true;
    private string lessonFeedback = "";
    private readonly System.Windows.Forms.Timer lessonClock = new() { Interval = 400 };
    private TutorialProgress? tutorial;
    private string? tutorialRoot;
    private TutorialGuideForm? tutorialGuide;
    private Button? highlight;
    private Func<bool>? retryResult;

    private Control StackHeader(Control heading)
    {
        var header = Stack();
        header.Dock = DockStyle.Fill;
        AddRow(header, Buttons(heading, editMode, practiceButton, openProject, recentProjects, saveProject, saveAsProject, projectName, learn, configureKeys, resetWorkspace));
        AddRow(header, stepSummary);
        practiceButton.Click += (_,_) => OpenPractice();
        learn.Click += async (_, _) => await ShowTutorialMenuAsync();
        stemPicker.SelectionChangeCommitted += (_, _) =>
        {
            if (CurrentLesson?.Id == "drums" && FocusedStem?.Spec.Id == "drums") RecordTutorial("drums");
        };
        tutorialTake.Click += async (_, _) =>
        {
            try { await VerifyTutorialTakeAsync(); }
            catch (Exception error) { TutorialError(error.Message); }
        };
        lessonClock.Tick += (_, _) => UpdateTutorial();
        FormClosing += (_, args) =>
        {
            if (tutorial is null || args.Cancel) return;
            if (busy) { args.Cancel = true; return; }
            if (restoreWorkspace is not null && !originalSavedForPractice && args.CloseReason == CloseReason.UserClosing)
            {
                args.Cancel = true;
                BeginInvoke(() => LeaveTutorial());
                return;
            }
            try { SaveTutorialDraft(); } catch (Exception error) { MessageBox.Show(this, error.Message, "練習を保存できません"); args.Cancel = true; }
        };
        FormClosed += (_, _) => lessonClock.Dispose();
        return header;
    }

    private TutorialStep? CurrentLesson => tutorial is { } state && state.Step < Tutorial.Courses[state.Course].Length ? Tutorial.Courses[state.Course][state.Step] : null;
    private string TutorialFolder => Tutorial.SessionFolder(tutorialRoot!, tutorial!);
    private string TutorialDraft => Path.Combine(TutorialFolder, "draft.json");

    private async Task ShowTutorialMenuAsync(string? testFolder = null, Action<Form>? observeMenu = null, Func<DialogResult>? confirm = null)
    {
        if (busy || tutorial is not null) return;
        var folder = testFolder ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RhythmAudioLab", "Tutorial");
        (int Course, bool Reset)? choice = null;
        using var menu = CreateTutorialMenu(folder, (course, reset) => choice = (course, reset));
        if (observeMenu is not null) menu.Shown += (_, _) => observeMenu(menu);
        if (menu.ShowDialog(this) != DialogResult.OK || choice is not { } selected) return;
        originalSavedForPractice = original is null;
        if (original is not null)
        {
            var decision = confirm?.Invoke() ?? MessageBox.Show(this,
                "現在の編集内容をファイルに保存しますか？「いいえ」でも編集中の内容は保持され、練習を終了すると戻れます。",
                "練習を始める", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button1);
            if (decision == DialogResult.Cancel || decision == DialogResult.Yes && !await ChooseSaveProjectAsync(includePending: true)) return;
            originalSavedForPractice = decision == DialogResult.Yes;
        }
        await StartTutorialInEditorAsync(folder, selected.Course, selected.Reset);
    }

    private async Task StartTutorialInEditorAsync(string folder, int course, bool reset)
    {
        if (restoreWorkspace is null) beforeTutorialView = assistPanel?.CaptureWorkspace() ?? workspaceSettings.Chart;
        restoreWorkspace ??= SuspendWorkspace();
        try
        {
            if (tutorial is not null) SaveTutorialDraft();
            StopPlayback();
            busy = true;
            try { ResetPracticeWorkspace(); }
            finally { busy = false; }
            await AttachTutorialAsync(folder, course, reset);
        }
        catch (Exception error)
        {
            LeaveTutorial();
            if (restoreWorkspace is { } restore) { restoreWorkspace = null; restore(); }
            SetStatus($"練習を開始できません。{error.Message}", true);
        }
    }

    private static Form CreateTutorialMenu(string folder, Action<int, bool> selected)
    {
        var menu = new Form { Text = "使い方を学ぶ", ClientSize = new(525, 490), StartPosition = FormStartPosition.CenterParent,
            AutoScaleMode = AutoScaleMode.Dpi };
        var rows = Stack(); rows.Padding = new(14);
        AddRow(rows, Heading("使い方を学ぶ"));
        string[] descriptions = ["原曲・背景・オート・手動を聴き比べます。音源の準備は不要です。",
            "24秒の教材で、候補の試聴から自分の譜面のWeb演奏まで進みます。", "手元の原曲と分離WAVから作成します。外部分離ツールの案内があります。"];
        for (var i = 0; i < TutorialNames.Length; i++)
        {
            var course = i;
            TutorialProgress? progress = null;
            try { progress = Tutorial.Read(folder, course); } catch (System.Text.Json.JsonException) { /* Show a fresh course when its progress JSON is damaged. */ }
            var actions = ButtonFor(progress is null ? "はじめる" : "続きから");
            actions.Name = $"tutorial-course-{course}";
            var reset = new LinkLabel { Text = "その他 ▾", AutoSize = true, Visible = progress is not null };
            actions.Click += (_, _) => { selected(course, false); menu.DialogResult = DialogResult.OK; };
            var options = new ContextMenuStrip();
            var restart = options.Items.Add("最初からやり直す");
            reset.LinkClicked += (_, _) => options.Show(reset, new Point(0, reset.Height));
            menu.Disposed += (_, _) => options.Dispose();
            restart.Click += (_, _) =>
            {
                if (MessageBox.Show(menu, "新しい練習コピーでやり直します。以前の練習ファイルは保持されます。", "練習を初期化",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                {
                    selected(course, true);
                    menu.DialogResult = DialogResult.OK;
                }
            };
            var card = Stack();
            card.Padding = new(8, 0, 8, 6);
            card.Margin = new(0, 4, 0, 4);
            card.BackColor = Color.FromArgb(233, 243, 249);
            AddRow(card, Heading(TutorialNames[i] + (i == 0 && progress is null ? "（初めての方におすすめ）" : "")));
            AddRow(card, Info(descriptions[i], 465));
            AddRow(card, Buttons(Info($"進捗 {progress?.Step ?? 0} / {Tutorial.Courses[i].Length}"), actions, reset));
            AddRow(rows, card);
        }
        menu.Controls.Add(ScrollPane(rows));
        return menu;
    }

    private async Task AttachTutorialAsync(string root, int course, bool reset)
    {
        tutorialRoot = root;
        tutorial = reset ? TutorialProgress.Start(course) : Tutorial.Read(root, course) ?? TutorialProgress.Start(course);
        assistPanel?.ApplyWorkspace(new(), restorePosition: false);
        assistPanel?.SetAdoptedFocus(tutorial.Has("show-keys"));
        Directory.CreateDirectory(TutorialFolder);
        Tutorial.Save(root, tutorial);
        learn.Visible = false;
        lessonFeedback = "";
        retryResult = null;
        tutorialWebOpened = false;
        editMode.SelectedIndex = 0;
        SetStatus("ガイドの説明に沿って、編集画面を操作してください。");
        ShowTutorialGuide();
        lessonClock.Start();
        UpdateTutorial();
        if (File.Exists(TutorialDraft)) await WorkAsync("練習の続きを読み込んでいます。", () => RestoreProjectAsync(TutorialDraft));
    }

    private bool LessonReady(string id) => (!busy && (retryResult?.Invoke() ?? true)) && (tutorial!.Has(id) || id switch
    {
        "demo" or "own" => original is not null,
        "stems" => stems.Length > 0,
        "exclude" => assist.Candidates.Any(candidate => candidate.Status == CandidateStatus.Excluded),
        "adopt" => notes.Length > 0 && assist.Candidates.Any(candidate => candidate.Status == CandidateStatus.Adopted),
        "export" => tutorial.Package is { } package && File.Exists(Path.Combine(package, "song.json")),
        _ => false,
    });

    private void UpdateTutorial()
    {
        if (tutorial is not { } state) return;
        UpdateSimpleMode();
        var step = CurrentLesson;
        var total = Tutorial.Courses[state.Course].Length;
        var instruction = step?.Instruction ?? "「終了」で元の編集に戻ります。次に試す操作は「その他」から選べます。";
        if (step?.Id == "manual") instruction += $" 現在のキーは {KeyHelp} です。";
        var ready = step is not null && LessonReady(step.Id);
        var showKeys = step?.Id == "compare" && !ready && !state.Has("show-keys");
        var playKeys = step?.Id == "compare" && !ready && !showKeys && !state.Has("play-keys");
        assistPanel?.SetTutorial(assistOpen ? step?.Id : null, ready);
        if (assistOpen && !ready && step?.Id == "detect")
            instruction = assistPanel!.VerticalMode ? "左の「ノート候補」で「発音を解析」を押してください。"
                : "下の「ノート候補」パネルで「発音を解析」を押してください。";
        if (assistOpen && assistPanel!.VerticalMode && !ready)
            instruction = step?.Id switch
            {
                "audition" => "左の「選択音源を再生」でパートを聞けます。譜面をクリックし、右の「試聴」で候補音を確認してください。",
                "exclude" => "縦型譜面で使わない音を選び、「選択を除外」を押してください。",
                "adopt" => "縦型譜面で使う音を選び、「選択を採用 (F5)」を押してください。F5キーでも採用できます。",
                "lanes" => "採用した音を左右にドラッグして、6つのレーンすべてに音を置いてください。",
                "compare" when showKeys => "左の「表示設定」で「採用ノートのみ表示」にチェックを入れて、使う音だけを確認しましょう。",
                "compare" when playKeys => "「採用ノートのみ再生」を押して、使う音だけを聴きましょう。",
                "compare" => "「A/B/C/D 比較」を開き、「B 背景のみ」と「C オート・現在」を聴き比べてください。",
                _ => instruction,
            };
        if ((showKeys || playKeys) && (!assistOpen || !assistPanel!.VerticalMode))
            instruction = "「ノート候補生成」を開き、「縦型譜面」に切り替えてください。";
        tutorialStemField.BackColor = step?.Id == "drums" && !ready ? Color.OrangeRed : SystemColors.Control;
        if (tutorialStemField.Controls.Count > 0) tutorialStemField.Controls[0].BackColor = SystemColors.Control;
        tutorialTake.Visible = step?.Id == "web";
        tutorialTake.Enabled = !busy && tutorial?.Package is { } package && File.Exists(Path.Combine(package, "song.json"));
        var button = step?.Id switch
        {
            "demo" => loadDemo, "own" => loadOriginal, "stems" => loadStem,
            "original" => previewOriginal, "background" => previewBed, "auto" => previewAuto, "manual" or "miss" => previewManual,
            "detect" => assistOpen ? assistPanel!.AnalyzeTarget : openAssist,
            "grid" => assistOpen ? assistPanel!.GridTarget : openAssist,
            "audition" => assistOpen ? assistPanel!.AuditionTarget : openAssist,
            "exclude" => assistOpen ? assistPanel!.ExcludeTarget : openAssist,
            "adopt" => assistOpen ? assistPanel!.AdoptTarget : openAssist,
            "lanes" when assistOpen && assistPanel!.VerticalMode => null,
            "lanes" => update,
            "compare" when (showKeys || playKeys) && !assistOpen => openAssist,
            "compare" when playKeys && assistOpen && assistPanel!.VerticalMode => assistPanel.PlayAdoptedTarget,
            "compare" when showKeys || playKeys => null,
            "compare" or "manual-review" => openCompare, "sections" => sectionManager, "export" => exportPlayer,
            "web" => tutorialWebOpened && tutorialTake.Enabled ? tutorialTake : openPlayerLink, _ => null,
        };
        if (ready) button = null;
        if (highlight != button)
        {
            ClearTutorialHighlight();
            highlight = button;
        }
        if (button is not null) StyleTutorialButton(button, Color.OrangeRed, Color.FromArgb(255, 239, 224));
        wave.TutorialConfirmation = ready && step?.Id is ("demo" or "own" or "drums" or "stems" or "detect" or "adopt" or "lanes");
        if (ready && !lessonFeedback.StartsWith("確認済み")) lessonFeedback = TutorialResult(step!.Id);
        else if (!ready && lessonFeedback.StartsWith("確認済み")) lessonFeedback = "";
        tutorialGuide?.Present(TutorialNames[state.Course], $"{Math.Min(state.Step + 1, total)} / {total}",
            step is null ? "修了" : $"ステップ{state.Step + 1}：{step.Title}", instruction,
            step is null ? "" : step.Hint + "\n" + step.Detail,
            step is null ? "おつかれさまでした。" : busy ? "処理中…" : lessonFeedback.Length == 0 ? "操作待ち" : lessonFeedback,
            step is null, state.Step > 0 && !busy, step is not null && !busy, ready,
            !busy && step?.Id is ("demo" or "drums" or "original" or "background" or "auto" or "miss"),
            state.Course != 2 && File.Exists(Path.Combine(TutorialFolder, "lesson-reference.json")));
        var reveal = step?.Id switch
        {
            "drums" when !ready => tutorialStemField,
            "compare" when showKeys && assistOpen && assistPanel!.VerticalMode => assistPanel.AdoptedFocusTarget,
            "detect" or "audition" or "exclude" or "adopt" or "lanes" when assistOpen && assistPanel!.VerticalMode => button ?? assistPanel.VerticalTarget,
            "detect" when ready && assistOpen => (Control?)assistPanel,
            "audition" or "exclude" or "adopt" when assistOpen => assistPanel,
            _ => button,
        };
        if (reveal is not null) assistPanel?.RevealWorkspaceControl(reveal);
        tutorialGuide?.RevealTarget(reveal);
    }

    private void MoveTutorial(int direction, bool skip = false)
    {
        if (tutorial is null || busy) return;
        if (direction > 0 && !skip && CurrentLesson is { } step && !LessonReady(step.Id)) { TutorialError(step.Hint); return; }
        try
        {
            SaveTutorialDraft();
            tutorial = tutorial.Move(direction, skip);
            Tutorial.Save(tutorialRoot!, tutorial);
            retryResult = null;
            lessonFeedback = skip ? "このステップをスキップしました。「戻る」で再挑戦できます。" : "";
            if (CurrentLesson?.Id == "compare" && assistOpen && assistPanel!.AdoptedFocusActive)
                RecordTutorial("show-keys");
            UpdateTutorial();
        }
        catch (Exception error) { TutorialError(error.Message); }
    }

    private void TutorialError(string message)
    {
        if (tutorial is not null) lessonFeedback = message;
    }

    private static string TutorialResult(string id) => id switch
    {
        "demo" => "確認済み。デモ曲を読み込みました。次へ進めます。",
        "own" => "確認済み。原曲を読み込みました。次へ進めます。",
        "stems" or "drums" => "確認済み。分離音源が選択されました。",
        "detect" => "確認済み。ノート候補一覧が更新されました。",
        "adopt" or "lanes" => "確認済み。ノート一覧に編集結果が反映されました。",
        "export" => "確認済み。Webプレイ用フォルダーの出力に成功しました。",
        _ => "確認済み。「次へ」で続けます。",
    };

    private void RecordTutorial(string? id)
    {
        if (id is null || tutorial is not { } state || state.Has(id)) return;
        tutorial = state.Record(id);
        try { Tutorial.Save(tutorialRoot!, tutorial); } catch (IOException error) { TutorialError(error.Message); }
        UpdateTutorial();
    }

    private void SaveTutorialDraft()
    {
        if (tutorial is null || original is null) return;
        var snapshot = CaptureProject();
        if (settingsDirty)
        {
            var pending = ReadSettings();
            snapshot = snapshot with { UseFullMix = pending.UseFullMix, Levels = pending.Levels };
        }
        if (sectionProject is { } project) project.Capture(snapshot).Save(TutorialDraft);
        else StudyJson.Save(TutorialDraft, StudyJson.RelativePaths(TutorialDraft, snapshot));
        UpdateTutorial();
    }

    private void MarkTutorialExport(string package)
    {
        tutorial = tutorial! with { Package = package, Evidence = tutorial.Evidence.Where(id => id != "web").ToArray() };
        Tutorial.Save(tutorialRoot!, tutorial);
        lessonFeedback = $"確認済み。曲フォルダ {package}";
    }

    private Task LoadTutorialDemoAsync() => WorkAsync("教材のWAVと練習譜面を準備しています。", async () =>
    {
        var folder = TutorialFolder;
        var reference = tutorial!.Course == 0;
        try { await RestoreProjectAsync(await Task.Run(() => Tutorial.PrepareDemo(folder, reference))); }
        catch (Exception error)
        {
            throw new InvalidOperationException($"デモ曲を読み込めませんでした。「デモを読み込む」で再試行してください。\n{error.Message}", error);
        }
    });

    private async Task TutorialActionAsync()
    {
        if (busy || CurrentLesson is not { } step) return;
        try
        {
            switch (step.Id)
            {
                case "demo":
                    if (!LessonReady("demo")) await LoadTutorialDemoAsync();
                    break;
                case "own": await ChooseWavAsync(false); break;
                case "stems": await ChooseWavAsync(true); break;
                case "drums":
                    if (stems.FirstOrDefault(stem => stem.Spec.Id == "drums") is { } drum)
                    {
                        stemPicker.SelectedItem = drum;
                        RecordTutorial("drums");
                    }
                    else TutorialError("先に教材を開いてください。");
                    break;
                case "original": await PlayAsync(PreviewMode.Original); break;
                case "background": await PlayAsync(PreviewMode.Background); break;
                case "auto": await PlayAsync(PreviewMode.Auto); break;
                case "manual": await PlayAsync(PreviewMode.Manual); break;
                case "miss":
                    if (original is { } track) { wave.Select(new(0, Math.Min(track.Frames, 3 * track.Rate)), true); await PlayAsync(PreviewMode.Manual); }
                    break;
                case "grid": case "detect": case "audition": case "exclude": case "adopt":
                    if (openAssist.Enabled) ShowAssistPanel(showGrid: step.Id == "grid"); else TutorialError(step.Hint);
                    break;
                case "lanes":
                    inspectorTabs.SelectedIndex = 0;
                    if (notes.Length > 0) SelectList(notes[0].Id);
                    TutorialError("右のレーン欄で選び、「ノートを更新」を押してください。");
                    break;
                case "compare": if (openCompare.Enabled) await OpenComparisonAsync(); else TutorialError(step.Hint); break;
                case "manual-review":
                    if (openCompare.Enabled && manualReached > manualRange.Start)
                    {
                        wave.Select(new(manualRange.Start, manualReached), true);
                        await OpenComparisonAsync();
                    }
                    else TutorialError(step.Hint);
                    break;
                case "sections": await ShowSectionsAsync(); break;
                case "export": if (exportPlayer.Enabled) await ChooseExportAsync(true); else TutorialError(step.Hint); break;
                case "web": await VerifyTutorialTakeAsync(); break;
            }
        }
        catch (Exception error) { TutorialError(error.Message); }
        UpdateTutorial();
    }

    private async Task VerifyTutorialTakeAsync()
    {
        var package = tutorial?.Package ?? throw new InvalidOperationException("先にWeb用の曲フォルダを書き出してください。");
        using var picker = new OpenFileDialog { Title = "Webで保存した手動演奏ログ", Filter = "演奏ログ (*.json)|*.json" };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await CheckTutorialTakeAsync(picker.FileName, package);
    }

    private async Task CheckTutorialTakeAsync(string log, string package)
    {
        var review = await Task.Run(() => WebReplay.Inspect(log, package));
        if (review.Limit <= review.Take.StartFrame || !review.Rows.Any(row => row.ScheduledFrame is not null || row.Result == "MISS"))
            throw new InvalidDataException("ノートが判定されるまで演奏し、入力ログを保存してください。");
        RecordTutorial("web");
    }

    internal async Task CompleteTutorialSmokeAsync(string directory, string log)
    {
        await AttachTutorialAsync(Path.Combine(directory, "tutorial-state"), 1, false);
        if (CurrentLesson?.Id != "web") throw new InvalidOperationException("演奏ステップを復元できません。");
        await CheckTutorialTakeAsync(log, tutorial!.Package!);
        MoveTutorial(1);
        if (CurrentLesson is not null || !tutorial.Has("web")) throw new InvalidOperationException("完了が判定されません。");
        LeaveTutorial();
    }

    private async Task ShowTutorialReferenceAsync()
    {
        if (tutorial is null || tutorial.Course == 2) return;
        var example = Path.Combine(TutorialFolder, "lesson-reference.json");
        if (!File.Exists(example)) { TutorialError("先にデモを開いてください。"); return; }
        try
        {
            var material = await Task.Run(() =>
            {
                var settings = StudyJson.Migrate(StudyJson.ReadProject(example));
                var track = WaveFiles.Read(StudyJson.ResolvePath(example, settings.OriginalPath)!);
                var sources = settings.Stems!.Select(item => new LoadedStem(item, WaveFiles.Read(StudyJson.ResolvePath(example, item.Path)!))).ToArray();
                var aligned = StemLibrary.Prepare(track, sources);
                return (track, bands: WaveTimeline.BuildBands(track, aligned), settings.Notes);
            });
            using var window = new Form { Text = "完成見本の波形と譜面", ClientSize = new(850, 500), StartPosition = FormStartPosition.CenterParent };
            var preview = new WaveTimeline { Dock = DockStyle.Fill };
            preview.SetAudio(material.track, material.bands, material.Notes, true);
            window.Controls.Add(preview);
            window.ShowDialog(this);
        }
        catch (Exception error) { TutorialError($"完成見本を開けません。{error.Message}"); }
    }

    private void ShowTutorialGuide()
    {
        tutorialGuide?.Dispose();
        tutorialGuide = new TutorialGuideForm();
        tutorialGuide.Auto.Click += async (_, _) => await TutorialActionAsync();
        tutorialGuide.Reference.Click += async (_, _) => await ShowTutorialReferenceAsync();
        tutorialGuide.Next.Click += (_, _) => MoveTutorial(1);
        tutorialGuide.Back.Click += (_, _) => MoveTutorial(-1);
        tutorialGuide.Skip.Click += (_, _) => MoveTutorial(1, true);
        tutorialGuide.Retry.Click += async (_, _) =>
        {
            if (busy || tutorial is not { } state || CurrentLesson is not { } step) return;
            try
            {
                var previousAudio = original;
                var previousStems = stems;
                var previousCandidates = assist.Candidates;
                var previousNotes = notes;
                var previousSections = sectionProject;
                var retried = state.Retry(step.Id);
                if (step.Id == "export") retried = retried with { Package = null };
                Tutorial.Save(tutorialRoot!, retried);
                tutorial = retried;
                retryResult = step.Id switch
                {
                    "demo" or "own" => () => original != previousAudio,
                    "stems" => () => stems.Length > previousStems.Length,
                    "detect" or "exclude" => () => assist.Candidates != previousCandidates,
                    "adopt" or "lanes" => () => notes != previousNotes,
                    "sections" => () => sectionProject != previousSections,
                    _ => null,
                };
                if (step.Id == "drums" && FocusedStem?.Spec.Id == "drums" &&
                    stems.FirstOrDefault(stem => stem.Spec.Id != "drums") is { } other)
                    stemPicker.SelectedItem = other;
                StopPlayback();
                lessonFeedback = "このステップの操作をもう一度試してください。";
                UpdateTutorial();
                if (step.Id == "demo") await LoadTutorialDemoAsync();
            }
            catch (Exception error) { TutorialError(error.Message); }
        };
        tutorialGuide.Exit.Click += (_, _) => LeaveTutorial();
        tutorialGuide.ContinueEditing.Click += (_, _) =>
        {
            if (originalSavedForPractice) LeaveTutorial(keepPractice: true);
            else MessageBox.Show(this, "「終了」で元の編集に戻り、保存してから練習を再開してください。", "練習データで編集を続ける");
        };
        tutorialGuide.PlayWeb.Click += (_, _) => OpenLocalPlayer();
        tutorialGuide.OwnSong.Click += async (_, _) =>
        {
            if (tutorial is not null && !busy) await StartTutorialInEditorAsync(tutorialRoot!, 2, false);
        };
        tutorialGuide.Restart.Click += async (_, _) =>
        {
            if (tutorial is { } state && !busy && MessageBox.Show(this, "新しい練習用コピーを開きますか？", "最初から学び直す",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                await StartTutorialInEditorAsync(tutorialRoot!, state.Course, true);
        };
        tutorialGuide.FormClosing += (_, args) =>
        {
            if (tutorial is null || args.CloseReason == CloseReason.FormOwnerClosing) return;
            args.Cancel = true;
            BeginInvoke(() => LeaveTutorial());
        };
        tutorialGuide.Show(this);
        tutorialGuide.PlaceBeside(this);
    }

    private static void StyleTutorialButton(Button button, Color border, Color fill)
    {
        button.FlatStyle = FlatStyle.Flat;
        button.UseVisualStyleBackColor = false;
        button.FlatAppearance.BorderColor = border;
        button.FlatAppearance.BorderSize = Math.Max(2, button.LogicalToDeviceUnits(4));
        button.BackColor = fill;
    }

    private static void ResetTutorialButton(Button button)
    {
        button.FlatStyle = FlatStyle.Flat;
        button.FlatAppearance.BorderSize = 1;
        button.FlatAppearance.BorderColor = Color.FromArgb(193,206,224);
        button.BackColor = CommandColor(button.Text, Describe(button.Text).Icon);
    }

    private void ClearTutorialHighlight()
    {
        if (highlight is not null) ResetTutorialButton(highlight);
        highlight = null;
        wave.TutorialConfirmation = false;
    }

    private void OpenLocalPlayer()
    {
        try
        {
            if (CurrentLesson?.Id == "web") { tutorialWebOpened = true; UpdateTutorial(); }
            for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
            {
                var launcher = Path.Combine(directory.FullName, "ゲームを起動.cmd");
                if (!File.Exists(launcher) || !File.Exists(Path.Combine(directory.FullName, "tools", "launch.ps1"))) continue;
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(launcher) { UseShellExecute = true, WorkingDirectory = directory.FullName });
                SetStatus("Webプレイヤーを開いています。");
                return;
            }
            var port = int.TryParse(Environment.GetEnvironmentVariable("LAB_PORT"), out var configured) && configured is > 0 and <= 65535
                ? configured : 8080;
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo($"http://127.0.0.1:{port}/player/") { UseShellExecute = true });
            SetStatus("つながらない場合は、プロジェクトの「ゲームを起動.cmd」を開いてください。");
        }
        catch (Exception error) { SetStatus($"Webプレイヤーを開けません。{error.Message}", true); }
    }

    private void LeaveTutorial(bool keepPractice = false)
    {
        if (tutorial is null || busy) return;
        try { SaveTutorialDraft(); } catch (Exception error) { TutorialError(error.Message); return; }
        lessonClock.Stop();
        ClearTutorialHighlight();
        tutorialStemField.BackColor = SystemColors.Control;
        ResetTutorialButton(configureKeys);
        ResetTutorialButton(stepNext);
        retryResult = null;
        tutorial = null;
        assistPanel?.SetTutorial(null, false);
        assistPanel?.SetAdoptedFocus(normalAdoptedFocus);
        HideAssistPanel();
        tutorialTake.Visible = false;
        if (tutorialGuide is not null)
        {
            var guide = tutorialGuide;
            tutorialGuide = null;
            guide.Close();
            guide.Dispose();
        }
        var restore = restoreWorkspace;
        restoreWorkspace = null;
        var view = beforeTutorialView;
        beforeTutorialView = null;
        if (!keepPractice && restore is not null)
        {
            StopPlayback();
            busy = true;
            try { restore(); }
            finally { busy = false; }
        }
        learn.Visible = true;
        SynchronizeButtons();
        if (view is not null && assistPanel is not null)
        {
            assistPanel.ApplyWorkspace(view, restorePosition: !keepPractice);
            if (view.Open && original is not null && openAssist.Enabled) ShowAssistPanel();
        }
        SetStatus(keepPractice ? "練習の内容で編集を続けます。" : "元の編集画面に戻りました。");
    }

    internal async Task RunTutorialSmokeAsync(string directory)
    {
        var root = Path.Combine(directory, "tutorial-state");
        await UseDemoAsync();
        await ExerciseSimpleModeAsync(directory);
        var normal = original;
        var normalNotes = notes;
        var normalTitle = song.Text = "通常編集中の曲";
        editMode.SelectedIndex = 1;
        originalGain.Value = 83;
        var normalView = wave.View;
        await ExerciseTutorialListeningAsync(root, directory);
        LeaveTutorial();
        VerifyNormal();

        var confirms = 0;
        await ShowTutorialMenuAsync(root, menu => ChooseMenu(menu, 1), () => { confirms++; return DialogResult.Cancel; });
        if (confirms != 1 || tutorial is not null) throw new InvalidOperationException("編集切り替えをキャンセルできません。");
        VerifyNormal();
        await ShowTutorialMenuAsync(root, menu =>
        {
            ChooseMenu(menu, 1);
        }, () => { confirms++; return DialogResult.No; });
        if (confirms != 2 || !Simple || original is not null || notes.Length != 0)
            throw new InvalidOperationException("元の編集を退避して練習を開始できません。");
        var forms = Application.OpenForms.Cast<Form>().Where(form => form.Visible).ToArray();
        if (forms.Length != 2 || forms.Count(form => form is EditorForm) != 1 || !forms.Contains(this)
            || tutorialGuide is null || !forms.Contains(tutorialGuide) || tutorialGuide.Modal)
            throw new InvalidOperationException("編集画面と小型ガイドのウィンドウ数が不正です。");
        if (highlight != loadDemo || wave.TutorialConfirmation || tutorialGuide.Next.Enabled)
            throw new InvalidOperationException("開始ステップのガイド・強調・進行状態が不正です。");
        Control[] Descendants(Control parent) => parent.Controls.Cast<Control>()
            .SelectMany(control => new[] { control }.Concat(Descendants(control))).ToArray();
        if (!Descendants(tutorialGuide).OfType<Button>().Where(button => button.Visible).Select(button => button.Text)
            .SequenceEqual(new[] { "戻る", "次へ", "終了" }))
            throw new InvalidOperationException("ガイドの主操作が3つに整理されていません。");
        MoveTutorial(1);
        if (tutorial?.Step != 0 || lessonFeedback.Length == 0) throw new InvalidOperationException("結果がないのにステップが進みました。");
        tutorialGuide.Skip.PerformClick();
        tutorialGuide.Back.PerformClick();
        CaptureControl(tutorialGuide, Path.Combine(directory, "tutorial-guide.png"));
        loadDemo.PerformClick();
        await WaitForWorkAsync();
        if (original?.Frames != 48000 * 24 || notes.Length != 0 || stems.Length != 4
            || !tutorialGuide.Next.Enabled || !wave.TutorialConfirmation || highlight is not null)
            throw new InvalidOperationException("編集画面で教材を読み込んだ後に青枠と「次へ」が表示されません。");
        var firstDemo = original;
        tutorialGuide.Retry.PerformClick();
        await WaitForWorkAsync();
        if (original == firstDemo || !LessonReady("demo")) throw new InvalidOperationException("教材を再読込できません。");
        tutorialGuide.Next.PerformClick();
        if (tutorialGuide.Next.Enabled) throw new InvalidOperationException("ドラム未選択のまま先へ進めます。");
        tutorialGuide.Auto.PerformClick();
        tutorialGuide.Next.PerformClick();
        var priorSize = Size;
        Size = MinimumSize;
        PerformLayout();
        var target = openAssist.RectangleToScreen(openAssist.ClientRectangle);
        tutorialGuide.Location = target.Location;
        UpdateTutorial();
        if (highlight != openAssist || tutorialGuide.Bounds.IntersectsWith(target) || !Screen.FromControl(this).WorkingArea.Contains(tutorialGuide.Bounds))
            throw new InvalidOperationException("画面を縮小するとガイドが対象を隠すか画面外に出ます。");
        Size = priorSize;
        CaptureControl(this, Path.Combine(directory, "tutorial-highlighted-editor.png"));

        openAssist.PerformClick();
        if (!assistOpen || Application.OpenForms.Cast<Form>().Any(form => form.Modal))
            throw new InvalidOperationException("候補がメイン画面に表示されません。");
        await assistPanel!.ExerciseTutorialAsync(directory);
        if (LessonReady("lanes")) throw new InvalidOperationException("レーン操作前に完了扱いになりました。");
        var assigned = notes.GroupBy(note => note.Lane).First(group => group.Count() > 1).First();
        SelectList(assigned.Id);
        lanes.SelectedIndex = assigned.Lane % 6;
        await StoreNoteAsync(true);
        if (!LessonReady("lanes")) throw new InvalidOperationException("実際のレーン更新を確認できません。");
        MoveTutorial(1);
        if (CurrentLesson?.Id != "compare" || tutorial!.Has("show-keys") || highlight != openAssist || !openAssist.Visible)
            throw new InvalidOperationException("採用ノート確認の案内に進みません。");
        openAssist.PerformClick();
        if (!assistOpen || !assistPanel.VerticalMode) throw new InvalidOperationException("採用ノートの縦型譜面を開けません。");
        var focusToggle = (CheckBox)assistPanel.AdoptedFocusTarget;
        CaptureEditorAndGuide(Path.Combine(directory, "adopted-tutorial.png"));
        focusToggle.Checked = true;
        if (!tutorial.Has("show-keys") || highlight != assistPanel.PlayAdoptedTarget)
            throw new InvalidOperationException("採用ノート表示後に再生ボタンが案内されません。");
        assistPanel.PlayAdoptedTarget.PerformClick();
        for (var i = 0; i < 160 && !tutorial.Has("play-keys"); i++) await Task.Delay(20);
        if (!tutorial.Has("play-keys") || highlight != openCompare)
            throw new InvalidOperationException("採用ノートの再生後に聴き比べの案内に進みません。");
        StopPlayback();
        wave.Select(new(0, original!.Rate * 6));
        var state = CaptureProject(false);
        using (var compare = new CompareDialog(BuildChoices(mix!, null, state, [], default), state,
            mix!.Compare(state.Range), null, null, [], default, "ドラム", original.Name))
        {
            await compare.ExerciseTransportAsync(alsoAuto: true);
            if (!compare.TutorialCompared) throw new InvalidOperationException("背景とオートの実試聴を確認できません。");
            RecordTutorial("compare");
        }
        MoveTutorial(1);
        var export = await ExportAsync(directory, true);
        MarkTutorialExport(export.Path);
        MoveTutorial(1);
        tutorialGuide.Exit.PerformClick();
        VerifyNormal();

        await ShowTutorialMenuAsync(root, menu => ChooseMenu(menu, 1), () => DialogResult.No);
        if (CurrentLesson?.Id != "web" || notes.Length < 10 || !LessonReady("export"))
            throw new InvalidOperationException("続きからの復元が失敗しました。");
        LeaveTutorial();
        VerifyNormal();
        StudyJson.Save(Path.Combine(directory, "tutorial-result.json"),
            new { Package = export.Path, Notes = PlayerPackage.ReadAndValidate(export.Path).Notes.Length, EditorWindows = 1, GuideWindows = 1 });

        void VerifyNormal()
        {
            if (original != normal || !ReferenceEquals(notes, normalNotes) || song.Text != normalTitle || originalGain.Value != 83
                || !settingsDirty || Simple || wave.View != normalView || tutorial is not null || tutorialGuide is not null)
                throw new InvalidOperationException("練習から戻ると元の編集状態が変化しました。");
        }

        static void ChooseMenu(Form menu, int course) =>
            ((Button)menu.Controls.Find($"tutorial-course-{course}", true).Single()).PerformClick();
    }

    private async Task WaitForWorkAsync()
    {
        for (var attempt = 0; busy && attempt < 300; attempt++) await Task.Delay(20);
        if (busy) throw new TimeoutException("教材の読み込みが終了しません。");
    }

    private void CaptureEditorAndGuide(string path)
    {
        var guide = tutorialGuide!;
        var area = Rectangle.Union(Bounds, guide.Bounds);
        using var image = new Bitmap(area.Width, area.Height);
        using var graphics = Graphics.FromImage(image);
        graphics.Clear(SystemColors.Control);
        foreach (var window in new Form[] { this, guide })
        {
            using var rendered = new Bitmap(window.Width, window.Height);
            window.DrawToBitmap(rendered, new Rectangle(Point.Empty, rendered.Size));
            graphics.DrawImageUnscaled(rendered, window.Left - area.Left, window.Top - area.Top);
        }
        image.Save(path, System.Drawing.Imaging.ImageFormat.Png);
    }

    private async Task ExerciseTutorialListeningAsync(string folder, string directory)
    {
        laneKeys = [.. DefaultLaneKeys];
        RefreshKeyLabels();
        await ShowTutorialMenuAsync(folder, menu =>
        {
            CaptureControl(menu, Path.Combine(directory, "tutorial-menu.png"));
            ((Button)menu.Controls.Find("tutorial-course-0", true).Single()).PerformClick();
        }, () => DialogResult.No);
        if (Application.OpenForms.OfType<EditorForm>().Count() != 1 || tutorialGuide?.Visible != true)
            throw new InvalidOperationException("体験コースで編集画面が二重に開きました。");
        CaptureEditorAndGuide(Path.Combine(directory, "editor-and-guide.png"));
        loadDemo.PerformClick();
        await WaitForWorkAsync();
        MoveTutorial(1);
        wave.Select(new(0, original!.Rate * 3));
        foreach (var id in new[] { "original", "background", "auto" })
        {
            await TutorialActionAsync();
            await AwaitEvidence(id);
            StopPlayback();
            MoveTutorial(1);
        }
        await TutorialActionAsync();
        var note = notes[0];
        for (var i = 0; i < 120 && (output.Frame ?? 0) < note.Start; i++) await Task.Delay(10);
        var key = laneKeys[note.Lane - 1];
        var down = Message.Create(Handle, 0x0100, (nint)key, 0);
        song.Focus();
        ProcessCmdKey(ref down, key);
        if (manualInputs.Count != 0) throw new InvalidOperationException("文字入力欄で演奏キーが反応しました。");
        previewManual.Focus();
        if (!ProcessCmdKey(ref down, key)) throw new InvalidOperationException("既定の演奏キーが認識されません。");
        var held = Message.Create(Handle, 0x0100, (nint)key, (nint)(1 << 30));
        ProcessCmdKey(ref held, key);
        if (manualInputs.Count != 1) throw new InvalidOperationException("キー長押しが複数入力になりました。");
        await AwaitEvidence("manual");
        StopPlayback();
        MoveTutorial(1);
        await TutorialActionAsync();
        await AwaitEvidence("miss");
        MoveTutorial(1);
        var settings = CaptureProject(false);
        var take = new FrameRange(manualRange.Start, manualReached);
        using var dialog = new CompareDialog(BuildChoices(mix!, null, settings, manualInputs.ToArray(), take), settings, mix!.Compare(settings.Range),
            null, null, [], default, "教材", original.Name);
        await dialog.ExerciseTransportAsync(alsoAuto: true, alsoManual: true);
        if (!dialog.TutorialManualHeard) throw new InvalidOperationException("Dの手動比較を開始できませんでした。");
        RecordTutorial("manual-review");
        MoveTutorial(1);
        if (CurrentLesson is not null) throw new InvalidOperationException("体験コースが完了しませんでした。");

        async Task AwaitEvidence(string eventId)
        {
            for (var i = 0; i < 100 && !tutorial!.Has(eventId); i++) await Task.Delay(50);
            if (!tutorial!.Has(eventId)) throw new InvalidOperationException($"再生結果が記録されませんでした。{eventId}");
        }
    }
}
