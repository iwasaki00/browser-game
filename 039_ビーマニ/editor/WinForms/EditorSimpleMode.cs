namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly ComboBox editMode = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 144, AccessibleName = "編集モード" };
    private readonly List<Control> detailedControls = [];
    private readonly Label stepSummary = Info("", 1200);
    private readonly Label stepGuide = Info("", 234);
    private readonly Control[] simpleControls = new Control[5];
    private readonly Button stepBack = ButtonFor("前の工程"), stepNext = ButtonFor("次の工程");
    private readonly Button openPlayerLink = ButtonFor("Webプレイヤーを開く");
    private TabPage? mixPage, manualPage;
    private int simpleStep;
    private bool Simple => editMode.SelectedIndex == 0;
    private static readonly string[] StepTitles = ["曲を開く", "分離音源を追加", "譜面を作る", "聴き比べる", "Webへ書き出す"];

    private T Detailed<T>(T control) where T : Control
    {
        detailedControls.Add(control);
        return control;
    }

    private void BindSimpleMode()
    {
        editMode.Items.AddRange(["かんたん編集", "詳細編集"]);
        editMode.SelectedIndexChanged += (_, _) =>
        {
            SuspendLayout();
            foreach (var control in detailedControls)
            {
                control.Enabled = !Simple;
                control.Visible = !Simple;
            }
            if (Simple)
            {
                inspectorTabs.TabPages.Remove(mixPage!);
                inspectorTabs.TabPages.Remove(manualPage!);
            }
            else inspectorTabs.TabPages.AddRange([mixPage!, manualPage!]);
            SynchronizeButtons();
            ResumeLayout();
        };
        stepBack.Click += (_, _) => { simpleStep--; UpdateSimpleMode(); };
        stepNext.Click += (_, _) =>
        {
            if (tutorial is not null) MoveTutorial(1);
            else { simpleStep++; UpdateSimpleMode(); }
        };
        openPlayerLink.Click += (_, _) => OpenLocalPlayer();
        editMode.SelectedIndex = 0;
    }

    private void UpdateSimpleMode()
    {
        var compact = Simple && assistOpen && assistPanel!.VerticalMode && CurrentLesson?.Id is not ("original" or "background" or "auto" or "manual" or "miss");
        stepSummary.Visible = Simple && !compact && tutorial is not null;
        stepGuide.Visible = Simple;
        stepBack.Visible = Simple && tutorial is null && !compact;
        stepNext.Visible = Simple && tutorial is null && !compact;
        var maximum = original is null ? 0 : notes.Length > 0 ? 4 : stems.Any(stem => stem.Aligned is not null) ? 2 : 1;
        simpleStep = Math.Min(simpleStep, maximum);
        var stage = CurrentLesson?.Id switch
        {
            "demo" or "own" => 0, "drums" or "stems" => 1,
            "detect" or "grid" or "audition" or "exclude" or "adopt" or "lanes" => 2,
            "export" or "web" => 4,
            null => simpleStep,
            _ => 3,
        };
        var reopenAdoptedReview = !assistOpen && CurrentLesson?.Id == "compare" && tutorial is { } state
            && !state.Has("compare") && (!state.Has("show-keys") || !state.Has("play-keys"));
        for (var i = 0; i < simpleControls.Length; i++)
            simpleControls[i].Visible = !Simple || i == stage || tutorial is null && (i < 2 || i == 3 && notes.Length > 0) || i == 1 && compact || i == 4 && compact && notes.Length > 0 || i == 2 && reopenAdoptedReview;
        if (compact && tutorial is null) openAssist.Visible = false;
        openPlayerLink.Visible = !Simple || stage == 4 || compact && tutorial is null && notes.Length > 0;
        previewOriginal.Visible = !Simple || !compact && original is not null;
        previewBed.Visible = previewAuto.Visible = !Simple || !compact && stage >= 3;
        var showManual = !Simple || tutorial is not null && stage == 3;
        previewManual.Visible = manualFeedback.Visible = showManual;
        foreach (var pad in pads) pad.Visible = showManual;
        sectionManager.Visible = !Simple || CurrentLesson?.Id is "own" or "sections";
        if (Simple) sectionManager.Enabled = !busy && (CurrentLesson?.Id == "own" || CurrentLesson?.Id == "sections" && original is not null);
        pause.Visible = stop.Visible = !Simple || !compact && original is not null;
        UpdateNavigation();
        if (!Simple) return;
        stepSummary.Text = $"{(tutorial is null ? "" : "編集工程 ")}{stage + 1} / 5　{StepTitles[stage]}";
        if (tutorial is not null)
        {
            stepGuide.Text = "チュートリアルガイドの説明に沿って、色枠の箇所を操作・確認します。";
            stepNext.Enabled = !busy && CurrentLesson is { } lesson && LessonReady(lesson.Id);
            return;
        }
        var text = stage switch
        {
            0 => original is null ? "「デモを読み込む」で練習するか、原曲WAVを開きます。" : "曲を読み込みました。「次の工程」で分離音源を確認します。",
            1 => maximum < 2 ? "「分離済みWAVを追加」でドラムなどの分離音源を登録します。" : "分離音源を登録しました。「次の工程」で音を選びます。",
            2 => "分離音源を選んで「ノート候補生成」を開きます。発音を解析し、試聴して使う音を採用します。採用後は一覧でノートを選び、レーンを変更できます。",
            3 => "下の原曲・背景・オートを再生し、抜いた音が戻るか確認します。",
            _ => "「Webプレイ用に書き出し」で保存し、Webプレイヤーの「曲フォルダを選ぶ」で開きます。",
        };
        stepGuide.Text = text + (settingsDirty ? "\n未反映の処理設定は詳細編集で反映できます。" : "\n音量・フェードなどは詳細編集で変更できます。");
        stepBack.Enabled = !busy && simpleStep > 0;
        stepNext.Enabled = !busy && simpleStep < maximum;
    }

    private async Task ExerciseSimpleModeAsync(string directory)
    {
        if (!Simple || originalGain.Enabled || openAssist.Visible || stepSummary.Text != "1 / 5　曲を開く")
            throw new InvalidOperationException("初回のかんたん編集に詳細設定が表示されています。");
        var originalChart = notes;
        editMode.SelectedIndex = 1;
        if (!originalGain.Enabled || !openAssist.Visible || inspectorTabs.TabPages.Count != 3)
            throw new InvalidOperationException("詳細編集に戻れません。");
        CaptureControl(this, Path.Combine(directory, "detailed-editor.png"));
        var gain = originalGain.Value;
        originalGain.Value = gain - 1;
        editMode.SelectedIndex = 0;
        if (originalGain.Enabled || originalGain.Value != gain - 1 || !ReferenceEquals(originalChart, notes))
            throw new InvalidOperationException("モード切り替えで設定や譜面が変化しました。");
        stepNext.PerformClick();
        stepNext.PerformClick();
        if (!openAssist.Visible || !openAssist.Enabled) throw new InvalidOperationException("候補生成の工程に進めません。");
        editMode.SelectedIndex = 1;
        originalGain.Value = gain;
        await ApplySettingsAsync();
        editMode.SelectedIndex = 0;
        SetStatus("左で分離音源を選び、下の「ノート候補生成」を開きます。");
        CaptureControl(this, Path.Combine(directory, "simple-editor.png"));
        var first = notes[0];
        SelectList(first.Id);
        var lane = first.Lane % 6 + 1;
        lanes.SelectedIndex = lane - 1;
        await StoreNoteAsync(true);
        if (notes.Single(note => note.Id == first.Id) != first with { Lane = lane })
            throw new InvalidOperationException("簡易レーン編集で詳細なノート設定が変化しました。");
        lanes.SelectedIndex = first.Lane - 1;
        await StoreNoteAsync(true);

        var path = Path.Combine(directory, "keys-qa.json");
        using var dialog = new KeyDialog(DefaultLaneKeys, path);
        Exception? failure = null;
        dialog.Shown += (_, _) =>
        {
            try { dialog.Exercise(directory); }
            catch (Exception error) { failure = error; dialog.Close(); }
        };
        if (dialog.ShowDialog(this) != DialogResult.OK || failure is not null || ReadKeys(path)[3] != Keys.H)
            throw new InvalidOperationException("キーの変更、重複防止、保存または復元が失敗しました。", failure);

        using var gate = new ManualResetEventSlim();
        var attempts = 0;
        using var player = new AudioOutput((device, pcm) =>
        {
            if (Interlocked.Increment(ref attempts) == 1)
            {
                if (!gate.Wait(TimeSpan.FromSeconds(2))) throw new TimeoutException();
                throw new IOException("試験用デバイス初期化エラー");
            }
            device.Init(pcm);
        });
        var preparation = player.StartAsync(PreviewMode.Original, original!, original!.Extent, .75f);
        if (!player.Preparing || player.Active || player.Frame is not null)
            throw new InvalidOperationException("デバイス準備前に再生が開始されました。");
        gate.Set();
        try { await preparation; throw new InvalidOperationException("準備失敗が報告されませんでした。"); }
        catch (IOException) { }
        if (player.Preparing || player.Active || !await player.StartAsync(PreviewMode.Original, original, original.Extent, .75f))
            throw new InvalidOperationException("デバイス準備の失敗から復帰できません。");
        player.Stop();
    }
}
