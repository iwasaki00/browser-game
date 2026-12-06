namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private static readonly string[] TutorialNames = ["音楽ゲームの仕組みを体験", "はじめての譜面作成", "自分の曲をゲームにする"];
    private readonly Button learn = ButtonFor("使い方を学ぶ");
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
        AddRow(header, Buttons(heading, editMode, learn, configureKeys));
        AddRow(header, stepSummary);
        learn.Click += (_, _) => ShowTutorialMenu();
        lessonClock.Tick += (_, _) => UpdateTutorial();
        FormClosing += (_, args) =>
        {
            if (tutorial is null || args.Cancel) return;
            if (settingsDirty && MessageBox.Show(this, "処理設定に未反映の変更があります。反映済みの状態から次回再開します。閉じますか？", "練習を終了",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) { args.Cancel = true; return; }
            try { SaveTutorialDraft(); } catch (Exception error) { MessageBox.Show(this, error.Message, "練習を保存できません"); args.Cancel = true; }
        };
        FormClosed += (_, _) => lessonClock.Dispose();
        return header;
    }

    private TutorialStep? CurrentLesson => tutorial is { } state && state.Step < Tutorial.Courses[state.Course].Length ? Tutorial.Courses[state.Course][state.Step] : null;
    private string TutorialFolder => Tutorial.SessionFolder(tutorialRoot!, tutorial!);
    private string TutorialDraft => Path.Combine(TutorialFolder, "draft.json");

    private void ShowTutorialMenu()
    {
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RhythmAudioLab", "Tutorial");
        (int Course, bool Reset)? choice = null;
        using var menu = CreateTutorialMenu(folder, (course, reset) => choice = (course, reset));
        if (menu.ShowDialog(this) == DialogResult.OK && choice is { } selected)
            OpenTutorialWindow(folder, selected.Course, selected.Reset);
    }

    private void OpenTutorialWindow(string folder, int course, bool reset)
    {
        using var window = new EditorForm();
        window.Shown += async (_, _) =>
        {
            try { await window.AttachTutorialAsync(folder, course, reset); }
            catch (Exception error) { window.SetStatus(error.Message, true); }
        };
        window.ShowDialog(this);
    }

    private static Form CreateTutorialMenu(string folder, Action<int, bool> selected)
    {
        var menu = new Form { Text = "使い方を学ぶ | INTERACTIVE TUTORIAL", ClientSize = new(705, 385), StartPosition = FormStartPosition.CenterParent,
            AutoScaleMode = AutoScaleMode.Dpi };
        var rows = Stack(); rows.Padding = new(14);
        AddRow(rows, Heading("使い方を学ぶ"));
        AddRow(rows, Info("説明を見ながら、実際の編集画面で操作します。練習は別ウィンドウで開きます。", 635));
        string[] descriptions = ["原曲・背景・オート・手動を聴き比べます。音源の準備は不要です。",
            "24秒の教材で、候補の試聴から自分の譜面のWeb演奏まで進みます。", "手元の原曲と分離WAVから作成します。外部分離ツールの案内があります。"];
        for (var i = 0; i < TutorialNames.Length; i++)
        {
            var course = i;
            TutorialProgress? progress = null;
            try { progress = Tutorial.Read(folder, course); } catch (System.Text.Json.JsonException) { /* Show a fresh course when its progress JSON is damaged. */ }
            var actions = ButtonFor(progress is null ? "始める" : "続きから");
            actions.Name = $"tutorial-course-{course}";
            var reset = ButtonFor("最初から"); reset.Visible = progress is not null;
            actions.Click += (_, _) => { selected(course, false); menu.DialogResult = DialogResult.OK; };
            reset.Click += (_, _) =>
            {
                if (MessageBox.Show(menu, "新しい練習コピーでやり直します。以前の練習ファイルは保持されます。", "練習を初期化",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                {
                    selected(course, true);
                    menu.DialogResult = DialogResult.OK;
                }
            };
            AddRow(rows, Buttons(Heading($"{i + 1}  {TutorialNames[i]}"), actions, reset));
            AddRow(rows, Info(descriptions[i] + (progress is null ? "" : $"　進行 {progress.Step}/{Tutorial.Courses[i].Length}"), 635));
        }
        menu.Controls.Add(ScrollPane(rows));
        return menu;
    }

    private async Task AttachTutorialAsync(string root, int course, bool reset)
    {
        tutorialRoot = root;
        tutorial = reset ? TutorialProgress.Start(course) : Tutorial.Read(root, course) ?? TutorialProgress.Start(course);
        Directory.CreateDirectory(TutorialFolder);
        Tutorial.Save(root, tutorial);
        learn.Visible = false;
        lessonFeedback = "";
        retryResult = null;
        ShowTutorialGuide();
        lessonClock.Start();
        UpdateTutorial();
        if (File.Exists(TutorialDraft)) await WorkAsync("練習の続きを読み込んでいます。", () => RestoreProjectAsync(TutorialDraft));
    }

    private bool LessonReady(string id) => (!busy && (retryResult?.Invoke() ?? true)) && (tutorial!.Has(id) || id switch
    {
        "demo" or "own" => original is not null,
        "drums" => FocusedStem?.Spec.Id == "drums",
        "stems" => stems.Length > 0,
        "detect" => assist.Candidates.Length > 0,
        "exclude" => assist.Candidates.Any(candidate => candidate.Status == CandidateStatus.Excluded),
        "adopt" => notes.Length > 0 && assist.Candidates.Any(candidate => candidate.Status == CandidateStatus.Adopted),
        "lanes" => notes.Select(note => note.Lane).Distinct().Count() == 6,
        "sections" => sectionProject is not null,
        "export" => tutorial.Package is { } package && File.Exists(Path.Combine(package, "song.json")),
        _ => false,
    });

    private void UpdateTutorial()
    {
        if (tutorial is not { } state) return;
        UpdateSimpleMode();
        var step = CurrentLesson;
        var total = Tutorial.Courses[state.Course].Length;
        var instruction = step?.Instruction ?? $"練習を終了すると、そのまま通常編集を続けられます。スキップ {state.Skipped.Distinct().Count()}件。";
        if (step?.Id == "manual") instruction += $" 現在のキーは {KeyHelp} です。";
        var button = step?.Id switch
        {
            "demo" => loadDemo, "own" => loadOriginal, "stems" => loadStem,
            "original" => previewOriginal, "background" => previewBed, "auto" => previewAuto, "manual" or "miss" => previewManual,
            "detect" or "grid" or "audition" or "exclude" or "adopt" => openAssist, "lanes" => update,
            "compare" or "manual-review" => openCompare, "sections" => sectionManager, "export" => exportPlayer, "web" => openPlayerLink, _ => null,
        };
        if (highlight != button)
        {
            ClearTutorialHighlight();
            highlight = button;
        }
        if (button is not null) StyleTutorialButton(button, Color.OrangeRed, Color.FromArgb(255, 239, 224));
        if (step?.Id == "manual") StyleTutorialButton(configureKeys, Color.DodgerBlue, Color.AliceBlue);
        else if (configureKeys.FlatStyle == FlatStyle.Flat) ResetTutorialButton(configureKeys);
        var ready = step is not null && LessonReady(step.Id);
        if (Simple && ready && stepNext.Visible)
            StyleTutorialButton(stepNext, Color.DodgerBlue, Color.AliceBlue);
        else if (stepNext.FlatStyle == FlatStyle.Flat) ResetTutorialButton(stepNext);
        wave.TutorialConfirmation = step?.Id is "demo" or "own" or "stems" or "detect" or "adopt";
        if (ready && !lessonFeedback.StartsWith("確認済み")) lessonFeedback = TutorialResult(step!.Id);
        else if (!ready && lessonFeedback.StartsWith("確認済み")) lessonFeedback = "";
        if (step is not null && lessonFeedback.Length == 0) lessonFeedback = "操作の結果を確認してから「次へ」を押します。";
        tutorialGuide?.Present(TutorialNames[state.Course], step is null ? $"修了　{total}/{total}" : $"ステップ {state.Step + 1}/{total}　{step.Title}",
            instruction, step?.Detail ?? "学んだ操作を使って、次の行動を選べます。", step?.Hint ?? "コースを修了しました。", lessonFeedback,
            step is null, state.Step > 0 && !busy, step is not null && !busy, ready,
            !busy && step?.Id is ("demo" or "drums" or "original" or "background" or "auto" or "miss"));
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
        "demo" or "own" => "確認済み。波形が表示されました。「次へ」で続けます。",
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
        if (tutorial is null || original is null || settingsDirty) return;
        var snapshot = CaptureProject();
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
        await RestoreProjectAsync(await Task.Run(() => Tutorial.PrepareDemo(folder, reference)));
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
                    if (stems.FirstOrDefault(stem => stem.Spec.Id == "drums") is { } drum) stemPicker.SelectedItem = drum;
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
                    if (openAssist.Enabled) ShowAssistDialog(showGrid: step.Id == "grid"); else TutorialError(step.Hint);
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
        using var window = new EditorForm();
        window.Shown += async (_, _) => await window.WorkAsync("完成見本を読み込みます。", () => window.RestoreProjectAsync(example));
        window.ShowDialog(this);
    }

    private void ShowTutorialGuide()
    {
        tutorialGuide?.Dispose();
        tutorialGuide = new TutorialGuideForm();
        tutorialGuide.Action.Click += async (_, _) => await TutorialActionAsync();
        tutorialGuide.Auto.Click += async (_, _) => await TutorialActionAsync();
        tutorialGuide.Reference.Click += async (_, _) => await ShowTutorialReferenceAsync();
        tutorialGuide.Next.Click += (_, _) => MoveTutorial(1);
        tutorialGuide.Back.Click += (_, _) => MoveTutorial(-1);
        tutorialGuide.Skip.Click += (_, _) => MoveTutorial(1, true);
        tutorialGuide.Hint.Click += (_, _) => { if (CurrentLesson is { } step) MessageBox.Show(tutorialGuide, step.Hint + "\n\n" + step.Detail, step.Title); };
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
        tutorialGuide.ContinueEditing.Click += (_, _) => LeaveTutorial();
        tutorialGuide.PlayWeb.Click += (_, _) => OpenLocalPlayer();
        tutorialGuide.OwnSong.Click += (_, _) =>
        {
            if (tutorial is null) return;
            var root = tutorialRoot!;
            LeaveTutorial();
            if (tutorial is null) BeginInvoke(() => OpenTutorialWindow(root, 2, true));
        };
        tutorialGuide.Restart.Click += (_, _) =>
        {
            if (tutorial is not { } state) return;
            var root = tutorialRoot!;
            var course = state.Course;
            LeaveTutorial();
            if (tutorial is null) BeginInvoke(() => OpenTutorialWindow(root, course, true));
        };
        tutorialGuide.FormClosing += (_, args) =>
        {
            if (tutorial is null || args.CloseReason == CloseReason.FormOwnerClosing) return;
            args.Cancel = true;
            BeginInvoke((Action)LeaveTutorial);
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
        button.FlatStyle = FlatStyle.Standard;
        button.FlatAppearance.BorderSize = 1;
        button.BackColor = SystemColors.Control;
        button.UseVisualStyleBackColor = true;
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

    private void LeaveTutorial()
    {
        if (tutorial is null || busy) return;
        try { SaveTutorialDraft(); } catch (Exception error) { TutorialError(error.Message); return; }
        lessonClock.Stop();
        ClearTutorialHighlight();
        ResetTutorialButton(configureKeys);
        ResetTutorialButton(stepNext);
        retryResult = null;
        tutorial = null;
        if (tutorialGuide is not null)
        {
            var guide = tutorialGuide;
            tutorialGuide = null;
            guide.Close();
            guide.Dispose();
        }
        learn.Visible = true;
        UpdateSimpleMode();
        SetStatus("通常編集に戻りました。詳細編集の「設定を保存」で練習の成果を別ファイルに保存できます。");
    }

    internal async Task RunTutorialSmokeAsync(string directory)
    {
        var root = Path.Combine(directory, "tutorial-state");
        int? selectedCourse = null;
        using (var menu = CreateTutorialMenu(root, (course, _) => selectedCourse = course))
        {
            menu.Shown += (_, _) =>
            {
                CaptureControl(menu, Path.Combine(directory, "tutorial-menu.png"));
                ((Button)menu.Controls.Find("tutorial-course-1", true).Single()).PerformClick();
            };
            if (menu.ShowDialog(this) != DialogResult.OK || selectedCourse != 1)
                throw new InvalidOperationException("コースを選択できません。");
        }
        await UseDemoAsync();
        await ExerciseSimpleModeAsync(directory);
        var normal = original;
        var normalNotes = notes;
        Exception? failure = null;
        string? package = null;
        using (var listening = new EditorForm())
        {
            listening.Shown += async (_, _) =>
            {
                try { await listening.ExerciseTutorialListeningAsync(root); }
                catch (Exception error) { failure = error; }
                finally { listening.Close(); }
            };
            listening.ShowDialog(this);
        }
        if (failure is not null) throw new InvalidOperationException("再構成の体験コースが失敗しました。", failure);
        using (var child = new EditorForm())
        {
            child.Shown += async (_, _) =>
            {
                try
                {
                    await child.AttachTutorialAsync(root, 1, false);
                    if (child.tutorialGuide?.Visible != true || child.highlight != child.loadDemo ||
                        !child.wave.TutorialConfirmation || child.tutorialGuide.Next.Enabled)
                        throw new InvalidOperationException("開始ステップのガイド・強調・進行状態が不正です。");
                    child.MoveTutorial(1);
                    if (child.tutorial?.Step != 0 || child.lessonFeedback.Length == 0) throw new InvalidOperationException("失敗時のガイドが表示されません。");
                    child.MoveTutorial(1, true);
                    child.MoveTutorial(-1);
                    child.loadDemo.PerformClick();
                    for (var attempt = 0; child.busy && attempt < 300; attempt++) await Task.Delay(20);
                    if (child.original?.Frames != 48000 * 24 || child.notes.Length != 0 || child.stems.Length != 4)
                        throw new InvalidOperationException("練習素材が読み込まれていません。");
                    var firstDemo = child.original;
                    child.tutorialGuide!.Retry.PerformClick();
                    for (var attempt = 0; child.busy && attempt < 300; attempt++) await Task.Delay(20);
                    if (child.original == firstDemo || !child.LessonReady("demo"))
                        throw new InvalidOperationException("教材をステップ内で読み直せません。");
                    child.MoveTutorial(1);
                    await child.TutorialActionAsync();
                    child.MoveTutorial(1);
                    child.UpdateTutorial();
                    if (child.tutorialGuide is null) throw new InvalidOperationException("ガイドウィンドウが表示されません。");
                    var previousSize = child.Size;
                    child.Size = child.MinimumSize;
                    child.PerformLayout();
                    if (child.highlight != child.openAssist || !child.wave.TutorialConfirmation)
                        throw new InvalidOperationException("ウィンドウ縮小後に対象が失われました。");
                    child.Size = previousSize;
                    CaptureControl(child.tutorialGuide, Path.Combine(directory, "tutorial-guide.png"));
                    CaptureControl(child, Path.Combine(directory, "tutorial-highlighted-editor.png"));
                    using (var assist = new ChartAssistDialog(child, sourceId: "drums"))
                    {
                        assist.Shown += async (_, _) =>
                        {
                            try { await assist.ExerciseAsync(directory); }
                            catch (Exception error) { failure = error; }
                            finally { assist.Close(); }
                        };
                        assist.ShowDialog(child);
                    }
                    if (failure is not null) throw failure;
                    foreach (var id in new[] { "detect", "audition", "exclude", "adopt", "lanes" })
                    {
                        if (child.CurrentLesson?.Id != id || !child.LessonReady(id)) throw new InvalidOperationException($"{id} の判定が失敗しました。");
                        child.MoveTutorial(1);
                    }
                    child.wave.Fit();
                    child.SelectList(child.notes[0].Id);
                    CaptureControl(child, Path.Combine(directory, "tutorial-notes.png"));
                    child.wave.Select(new(0, child.original!.Rate * 6));
                    var state = child.CaptureProject(false);
                    using (var compare = new CompareDialog(BuildChoices(child.mix!, null, state, [], default), state,
                        child.mix!.Compare(state.Range), null, null, [], default, "ドラム", child.original!.Name))
                    {
                        await compare.ExerciseTransportAsync(alsoAuto: true);
                        if (!compare.TutorialCompared) throw new InvalidOperationException("背景とオートの実試聴を確認できません。");
                        child.RecordTutorial("compare");
                    }
                    child.MoveTutorial(1);
                    var export = await child.ExportAsync(directory, true);
                    package = export.Path;
                    child.MarkTutorialExport(package);
                    child.MoveTutorial(1);
                }
                catch (Exception error) { failure = error; }
                finally { child.Close(); }
            };
            child.ShowDialog(this);
        }
        if (failure is not null) throw new InvalidOperationException("WinFormsチュートリアル試験が失敗しました。", failure);
        if (original != normal || !ReferenceEquals(notes, normalNotes)) throw new InvalidOperationException("通常編集のデモが変化しました。");
        using (var reopened = new EditorForm())
        {
            reopened.Shown += async (_, _) =>
            {
                try
                {
                    await reopened.AttachTutorialAsync(root, 1, false);
                    if (reopened.CurrentLesson?.Id != "web" || reopened.notes.Length < 10 || !reopened.LessonReady("export"))
                        throw new InvalidOperationException("続きからの復元が失敗しました。");
                    reopened.LeaveTutorial();
                    if (reopened.tutorial is not null || reopened.notes.Length < 10) throw new InvalidOperationException("通常編集への移行が失敗しました。");
                }
                catch (Exception error) { failure = error; }
                finally { reopened.Close(); }
            };
            reopened.ShowDialog(this);
        }
        if (failure is not null) throw failure;
        StudyJson.Save(Path.Combine(directory, "tutorial-result.json"), new { Package = package, Notes = PlayerPackage.ReadAndValidate(package!).Notes.Length });
    }

    private async Task ExerciseTutorialListeningAsync(string folder)
    {
        laneKeys = [.. DefaultLaneKeys];
        RefreshKeyLabels();
        await AttachTutorialAsync(folder, 0, false);
        await TutorialActionAsync();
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
