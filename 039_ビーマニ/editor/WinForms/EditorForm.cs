namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm : Form
{
    private readonly AudioOutput output = new();
    private readonly System.Windows.Forms.Timer clock = new() { Interval = 30 };
    private AudioTrack? original;
    private LoadedStem[] stems = [];
    private Reconstruction? mix;
    private ChartNote[] notes = [];
    private AppliedSettings applied = new(false, new());
    private bool busy, refreshingList, selectingNote, settingsDirty;
    private int nextNoteId = 1;
    private ChartNote? selectedNote;
    private FrameRange? auditionRange;
    private string? pendingPlaybackLabel;
    private readonly Button exportPlayer = ButtonFor("Webプレイ用に書き出し");

    private sealed record AppliedSettings(bool UseFullMix, TrackLevels Levels);

    private readonly bool useLocalViewPreferences;

    public EditorForm(bool useLocalViewPreferences = true, string? workspaceSettingsPath = null)
    {
        this.useLocalViewPreferences = useLocalViewPreferences;
        this.workspaceSettingsPath = workspaceSettingsPath;
        if (workspaceSettingsPath is null) LoadAdoptedFocus();
        BuildLayout();
        BindActions();
        BindStudyActions();
        BindProjects();
        BindStemActions();
        BindAssistActions();
        BindWorkflowActions();
        configureKeys.Click += (_, _) => OpenKeys();
        sectionManager.Click += async (_, _) => await ShowSectionsAsync();
        RefreshStemControls(null);
        BindSimpleMode();
        BindWorkspace(); BindDesign();
        SynchronizeButtons();
    }

    private void BindActions()
    {
        wave.RangeChanged += OnRangeChanged;
        wave.RangeChanged += ShowAbsoluteSelection;
        wave.ViewChanged += () =>
        {
            scroll.Maximum = Math.Max(0, wave.ScrollLimit);
            scroll.Value = wave.ViewStart;
            scroll.Enabled = wave.ScrollLimit > 0;
        };
        scroll.Scroll += (_, args) => wave.Pan(args.NewValue);
        wave.NotePicked += id => SelectList(id);
        noteList.SelectedIndexChanged += (_, _) => { if (!refreshingList) SelectNote(noteList.SelectedItem as NoteRow); };
        add.Click += async (_, _) => await StoreNoteAsync(false);
        update.Click += async (_, _) => await StoreNoteAsync(true);
        delete.Click += async (_, _) => await DeleteNoteAsync();
        applyLevels.Click += async (_, _) => await ApplySettingsAsync();
        compare.Click += async (_, _) => await WorkAsync("選択範囲を測定しています。", async () =>
        {
            var range = wave.Selection;
            var result = await Task.Run(() => mix!.Compare(range));
            lastComparison = result;
            measurementRange = range;
            ShowComparison(result);
            SetStatus("選択範囲の比較が完了しました。測定はPCMサンプルに基づきます。");
        });
        export.Click += async (_, _) => await ChooseExportAsync();
        exportPlayer.Click += async (_, _) => await ChooseExportAsync(true);
        savePlaybackDiagnostics.Click += (_, _) => SavePlaybackDiagnostics(output.Diagnostics);
        selectSongStart.Click += (_, _) => { if (original is { } track) wave.Select(track.Extent, true); };
        webReplay.Click += async (_, _) => await OpenWebReplayAsync();
        qualityLab.Click += async (_, _) => await OpenQualityLabAsync();
        previewOriginal.Click += async (_, _) => await PlayAsync(PreviewMode.Original);
        previewBed.Click += async (_, _) => await PlayAsync(PreviewMode.Background);
        previewAuto.Click += async (_, _) => await PlayAsync(PreviewMode.Auto);
        previewManual.Click += async (_, _) =>
        {
            if (CurrentLesson?.Id == "miss") await TutorialActionAsync();
            else await PlayAsync(PreviewMode.Manual);
        };
        previewMonitor.Click += async (_, _) => await PlayAsync(PreviewMode.Monitor);
        pause.Click += (_, _) => TogglePlaybackPause();
        stop.Click += (_, _) =>
        {
            var clipped = StopPlayback();
            SetStatus($"停止しました。{ClipWarning(clipped)}");
        };
        for (var i = 0; i < pads.Length; i++)
        {
            var lane = i + 1;
            pads[i].MouseDown += (_, args) => { if (args.Button == MouseButtons.Left) Hit(lane); };
        }

        clock.Tick += (_, _) =>
        {
            try
            {
                var frame = output.Frame;
                if (output.Started && pendingPlaybackLabel is { } label)
                {
                    pendingPlaybackLabel = null;
                    SetStatus($"{label} を再生中。{MissingWarning()}");
                    if (timelinePreview is not null) assistPanel?.ShowChartPlaying($"再生中　{label}");
                    SynchronizeButtons();
                }
                if (tutorial is not null && output.Started)
                {
                    RecordTutorial(output.Mode switch { PreviewMode.Original => "original", PreviewMode.Background => "background", PreviewMode.Auto => "auto", _ => null });
                    if (CurrentLesson?.Id == "compare" && output.Mode == PreviewMode.Adopted && timelinePreview?.AdoptedSourceId is null && output.Diagnostics?.Saw("first-nonzero-pcm") == true)
                        RecordTutorial("play-keys");
                }
                if (output.Mode == PreviewMode.Manual && frame is int current) manualReached = Math.Max(manualReached, current);
                var mapped = frame is int sample && timelinePreview is { } active && original is { } track
                    ? active.ProjectFrame(sample, track.Rate) : frame;
                var projectFrame = mapped is int position && original is { } displayed ? Math.Clamp(position, 0, displayed.Frames) : mapped;
                if (wave.Visible) wave.SetPlayhead(projectFrame);
                assistPanel?.SetVerticalPlayhead(projectFrame, output.Started && !output.Paused);
                if (candidatePlayback is { } flash && output.Started && !output.Paused && mapped is int at)
                    assistPanel?.SetCandidatePulses(flash.At(at));
            }
            catch (Exception error) { StopPlayback(); SetStatus(error.Message, true); }
        };
        output.Ended += async (error, clipped) =>
        {
            if (IsDisposed) return;
            if (error is null && output.Mode == PreviewMode.Manual) manualReached = manualRange.End;
            if (error is null && output.Mode == PreviewMode.Manual && notes.Any(note => note.Start >= manualRange.Start && note.Start < manualRange.End
                && manualInputs.All(input => input.NoteId != note.Id))) RecordTutorial("miss");
            clock.Stop();
            pendingPlaybackLabel = null;
            wave.SetPlayhead(null);
            assistPanel?.SetVerticalPlayhead(null);
            assistPanel?.SetCandidatePulses([]);
            candidatePlayback = null;
            SynchronizeButtons();
            if (error is null && timelinePreview is { Loop: true } selected && assistOpen)
            {
                await StartTimelinePreviewAsync(selected);
                return;
            }
            if (error is null && verticalLoop is { } loop && assistOpen)
            {
                await StartVerticalPreviewAsync(loop.Mode, loop.Range, true);
                return;
            }
            verticalLoop = null;
            timelinePreview = null;
            verticalListening = false;
            assistPanel?.ShowChartPlaying("停止中");
            SetStatus(error is null ? $"試聴終了。{ClipWarning(clipped)}" : $"再生エラー　{error.Message}", error is not null);
        };
        FormClosing += (_, args) => { if (busy) args.Cancel = true; };
        FormClosed += (_, _) => { clock.Dispose(); output.Dispose(); };

        foreach (var input in new[] { originalGain, sourceGain, removal }) input.ValueChanged += (_, _) => MarkSettingsDirty();
        sourceKind.SelectedIndexChanged += (_, _) => MarkSettingsDirty();
    }

    protected override bool ProcessCmdKey(ref Message message, Keys keyData)
    {
        if(assistPanel?.Cutting==true)
        {
            if(keyData==Keys.F11)
            {
                if(Enabled && !EditingInput() && (message.LParam.ToInt64() & (1L<<30))==0) assistPanel.ListenDraft();
                return true;
            }
            if(keyData==Keys.Escape || keyData==(Keys.Control|Keys.N) || keyData==(Keys.Control|Keys.O))
            { BeginInvoke(async()=>await FinishCutsAsync(keyData));return true; }
            return base.ProcessCmdKey(ref message,keyData);
        }
        const int keyDown = 0x0100;
        const long previouslyDown = 1L << 30;
        if (practice is { } panel)
        {
            if (message.Msg==keyDown && Enabled && ContainsFocus)
            {
                int lane=Array.IndexOf(laneKeys,keyData);
                if (lane>=0 && panel.Running)
                {
                    if ((message.LParam.ToInt64() & previouslyDown)==0) panel.Step(lane+1);
                    return true;
                }
                if (keyData==Keys.Escape) { panel.back.PerformClick(); return true; }
            }
            return base.ProcessCmdKey(ref message,keyData);
        }
        if (message.Msg == keyDown && Enabled && ContainsFocus && TryEditingCommand(keyData, (message.LParam.ToInt64() & previouslyDown) != 0)) return true;
        if ((message.Msg == keyDown || message.Msg == 0x0104 && keyData == Keys.F10) && Enabled && ContainsFocus && !EditingInput())
        {
            var repeat = (message.LParam.ToInt64() & previouslyDown) != 0;
            if (!assistOpen && keyData == Keys.F11 && !busy)
            {
                SetStatus("「ノート候補生成」で譜面を開き、試聴する音を選んでください。");
                return true;
            }
            if (assistOpen && !busy && assistPanel?.TryTransportShortcut(keyData, repeat) == true) return true;
            if (assistOpen && !busy && assistPanel?.TryCandidateShortcut(keyData, repeat) == true) return true;
            if (output.Active && output.Mode == PreviewMode.Manual)
            {
                var index = Array.IndexOf(laneKeys, keyData);
                if (index >= 0)
                {
                    if (!repeat) Hit(index + 1);
                    return true;
                }
            }
        }
        return base.ProcessCmdKey(ref message, keyData);
    }

    private bool EditingInput()
    {
        Control? focused = ActiveControl;
        while (focused is ContainerControl { ActiveControl: { } child }) focused = child;
        return focused is TextBoxBase or UpDownBase or ComboBox or DataGridView { IsCurrentCellInEditMode: true };
    }

    private void MarkSettingsDirty()
    {
        if (busy) return;
        settingsDirty = true;
        SynchronizeButtons();
        SetStatus("処理設定を反映すると、再構成に変更が適用されます。トラック試聴では現在の音量を使用します。");
    }

    private AppliedSettings ReadSettings() => new(sourceKind.SelectedIndex == 1,
        new(Gain(originalGain), Gain(sourceGain), Gain(removal)));

    private static float Gain(NumericUpDown control) => (float)(control.Value / 100);

    private async Task WorkAsync(string working, Func<Task> action, bool saveDraft=true)
    {
        if (busy) return;
        busy = true;
        assistPanel?.StopTrial();
        StopPlayback();
        workArea.Enabled = false;
        SetStatus(working);
        UpdateTutorial();
        try { await action(); if(saveDraft) SaveTutorialDraft(); }
        catch (OperationCanceledException) { SetStatus("操作をキャンセルしました。"); }
        catch (Exception error) { SetStatus(error.Message, true); TutorialError(error.Message); }
        finally
        {
            busy = false;
            workArea.Enabled = true;
            SynchronizeButtons();
            UpdateTutorial();
        }
    }

    private async Task ChooseWavAsync(bool isSource)
    {
        if (sectionProject is not null)
        {
            if (isSource) await AddSharedStemsAsync();
            else SetStatus("原曲を変更するときは、区間一覧から新しいプロジェクトを作成してください。", true);
            return;
        }
        using var picker = new OpenFileDialog { Title = isSource ? "分離済み音源を選択" : "原曲を選択", Filter = "WAV ファイル (*.wav)|*.wav", CheckFileExists = true, Multiselect = isSource };
        if (picker.ShowDialog(this) == DialogResult.OK && (isSource || await ConfirmSwitchAsync("曲を切り替えます")))
            await WorkAsync("WAVを読み込んでいます。", () => isSource ? RegisterWavsAsync(picker.FileNames) : LoadWavAsync(picker.FileName, false));
    }

    private async Task LoadWavAsync(string path, bool isSource, bool retainExistingStems = true)
    {
        if (isSource)
        {
            await RegisterWavsAsync([path]);
            return;
        }
        await ImportAudioAsync([path], async (token, progress) =>
        {
            var track = await Task.Run(() => WaveFiles.Read(path, token, progress), token);
            var available = retainExistingStems ? EnsureActive(stems.Where(stem => !stem.Spec.Demo).ToArray()) : [];
            await InstallProjectAsync(track, available, [], ReadSettings(), true, token:token, progress:progress);
            projectFile = null;
            originalPath = path;
            originalDemo = false;
            evaluations.Clear();
            song.Text = Path.GetFileNameWithoutExtension(path);
            SetStatus($"{track.Name} を読み込みました。{MissingWarning()}");
        });
    }

    private Task UseDemoAsync() => WorkAsync("デモを準備しています。", async () =>
    {
        if (sectionProject is not null) throw new InvalidOperationException("区間編集中です。既存の編集を保存してから、別のウィンドウでデモを開いてください。");
        var demo = await Task.Run(DemoAudio.Create);
        await InstallProjectAsync(demo.Original, [new(new("demo", "対象音", "デモ分離音", "人工音源", null, Demo: true), demo.Target)],
            demo.Notes.Select(note => note with { SourceId = "demo" }).ToArray(), new(false, new()), true);
        originalPath = null;
        projectFile = null;
        originalDemo = true;
        evaluations.Clear();
        song.Text = "RHYTHM AUDIO LAB デモ";
        SetAssistTempo(120);
        sourceKind.SelectedIndex = 0;
        originalGain.Value = sourceGain.Value = removal.Value = 100;
        settingsDirty = false;
        SetStatus("デモを読み込みました。2.5秒付近でノートの重なりを確認できます。");
    });

    private async Task InstallProjectAsync(AudioTrack nextOriginal, LoadedStem[] nextStems, ChartNote[] nextNotes,
        AppliedSettings settings, bool reset, int? selectId = null, string? focusId = null, bool recordAssistUndo = true,
        bool prealigned = false, CancellationToken token = default, IProgress<string>? progress = null, bool libraryEdit=false)
    {
        var sameGrid = original == nextOriginal;
        var result = await Task.Run(() =>
        {
            token.ThrowIfCancellationRequested();
            var prepared = StemLibrary.Prepare(nextOriginal, prealigned || sameGrid ? nextStems : nextStems.Select(stem => stem with { Aligned = null }).ToArray(), token);
            progress?.Report("波形の表示データを作っています。");
            var start = System.Diagnostics.Stopwatch.GetTimestamp();
            var bands = WaveTimeline.BuildBands(nextOriginal, prepared);
            var waveMs = System.Diagnostics.Stopwatch.GetElapsedTime(start).TotalMilliseconds;
            token.ThrowIfCancellationRequested();
            progress?.Report("背景音とオートを再構成しています。");
            start = System.Diagnostics.Stopwatch.GetTimestamp();
            if (switchProbe is { } probe) probe.Mixes++;
            var reconstruction = Reconstructor.BuildStems(nextOriginal, prepared, settings.UseFullMix, nextNotes, settings.Levels);
            return (Stems: prepared, Bands: bands, Mix: reconstruction, WaveMs: waveMs,
                MixMs: System.Diagnostics.Stopwatch.GetElapsedTime(start).TotalMilliseconds);
        }, token);
        token.ThrowIfCancellationRequested();
        if (prealigned) sectionCompute = (result.WaveMs, result.MixMs);
        beforeEdit = !libraryEdit && !reset && mix is not null && sameGrid ? new(mix.Background, mix.Auto, CaptureProject(false)) : null;
        if (reset)
        {
            gameLength = null;
            assist = AssistState.Empty;
            workflow = StemWorkflowState.Empty.Advance(WorkflowStep.Original);
            assistUndo.Clear();
            assistRedo.Clear();
        }
        else if (!libraryEdit && (!nextStems.Select(stem => stem.Spec).SequenceEqual(stems.Select(stem => stem.Spec)) || applied != settings))
        {
            assistUndo.Clear();
            assistRedo.Clear();
        }
        else if (recordAssistUndo && !nextNotes.SequenceEqual(notes)) RememberAssist();
        manualInputs.Clear();
        manualRange = default;
        manualReached = 0;
        lastExport = null;
        lastPcm16 = null;
        lastComparison = null;
        measurementRange = null;
        var unchangedRows = libraryEdit && ReferenceEquals(notes, nextNotes) && stems.All(old =>
            nextStems.Any(s => s.Spec.Id == old.Spec.Id && s.Spec.Name == old.Spec.Name));
        (original, stems, notes, applied, mix) = (nextOriginal, result.Stems, nextNotes, settings, result.Mix);
        previewMix = null;
        adoptedPreview = null;
        previewSourceId = null;
        workflow = StemWorkflow.RecordConversions(workflow, original, stems);
        if (reset) nextNoteId = notes.Length == 0 ? 1 : notes.Max(note => note.Id) + 1;
        settingsDirty = ReadSettings() != applied;
        originalInfo.Text = TrackInfo(original);
        wave.SetAudio(original, result.Bands, notes, reset);
        RefreshStemControls(focusId ?? FocusedStem?.Spec.Id);
        if (!unchangedRows) RefillNotes(selectId);
        metrics.Text = "選択範囲を測定できます。";
        if(!libraryEdit) RefreshAssist();
    }

    private string AlignmentText()
    {
        if (FocusedStem is not { Aligned: { } target, Raw: { } source }) return "音源一覧から対象音を選ぶと位置補正を確認できます。";
        var mapping = source.Channels == original!.Channels ? "" : source.Channels == 1 ? " / モノラルを左右へ複製" : " / 左右平均でモノラル化";
        var onset = target.Track.FirstSignal() is int frame ? $"{original.MsFromFrames(frame):F2} ms" : "検出なし";
        return $"補正後 {target.Track.Rate:N0} Hz / {target.Track.Channels} ch{mapping}\n位置補正 {original.MsFromFrames(target.OffsetFrames):F3} ms\n原曲と重なる長さ {original.MsFromFrames(target.Coverage.Length) / 1000:F3} 秒\n補正後の最初の信号 {onset}";
    }

    private static string TrackInfo(AudioTrack track)
    {
        var first = track.FirstSignal() is int frame ? $"{track.MsFromFrames(frame):F2} ms" : "検出なし";
        return $"{track.Name}\n{track.Format}\n最初の信号 {first}";
    }

    private Task ApplySettingsAsync() => WorkAsync("再構成しています。", async () =>
    {
        if (original is null) return;
        await InstallProjectAsync(original, stems, notes, ReadSettings(), false, selectedNote?.Id);
        SetStatus($"処理設定を反映しました。{MissingWarning()}");
    });

    private string MissingWarning()
    {
        if (mix is null || original is null) return "";
        var missing = mix.MissingTargetFrames > 0 ? $" 対象WAVの範囲外 {original.MsFromFrames(mix.MissingTargetFrames):F1} ms。" : "";
        var overlap = mix.CrossStemOverlapFrames > 0 ? $" 別音源の重なり {original.MsFromFrames(mix.CrossStemOverlapFrames):F1} ms。背景を試聴してください。" : "";
        return missing + overlap;
    }

    private void SetRangeFromFields()
    {
        if (original is null) return;
        try { wave.Select(new(original.FramesFromMs((double)rangeFrom.Value), original.FramesFromMs((double)rangeTo.Value)), true); }
        catch (ArgumentException error) { SetStatus(error.Message, true); }
    }

    private void OnRangeChanged()
    {
        if (original is null) return;
        var range = wave.Selection;
        SetNumber(rangeFrom, original.MsFromFrames(range.Start));
        SetNumber(rangeTo, original.MsFromFrames(range.End));
        selectionInfo.Text = $"選択  {original.MsFromFrames(range.Start) / 1000:F3} ～ {original.MsFromFrames(range.End) / 1000:F3} 秒  ·  {range.Length:N0} フレーム";
        metrics.Text = "選択範囲を測定できます。";
        if (!selectingNote)
        {
            auditionRange = range;
            noteList.ClearSelected();
            SetNumber(noteStart, original.MsFromFrames(range.Start));
            SetNumber(cutStart, original.MsFromFrames(range.Start));
            SetNumber(noteLength, original.MsFromFrames(range.Length));
            SelectNoteSource(FocusedStem?.Spec.Id);
        }
        SynchronizeButtons();
    }

    private static void SetNumber(NumericUpDown control, double value) =>
        control.Value = Math.Clamp((decimal)value, control.Minimum, control.Maximum);

    private sealed record NoteRow(ChartNote Note, string Text)
    {
        public override string ToString() => Text;
    }

    private void RefillNotes(int? id)
    {
        var byId = stems.ToDictionary(item => item.Spec.Id, item => item.Spec.Name);
        var rows = notes.OrderBy(note => note.Start).ThenBy(note => note.Id).Select(note =>
        {
            var name = note.SourceId == StemLibrary.OriginalId ? "原曲" : note.SourceId is { } sourceId ? byId.GetValueOrDefault(sourceId, "既定") : "既定";
            var lane = note.Lane == 6 ? "SCR" : $"KEY{note.Lane}";
            return new NoteRow(note, $"#{note.Id:D3} · {lane} · {original!.MsFromFrames(note.Start) / 1000:F3}s · {name}");
        }).ToArray();
        refreshingList = true;
        noteList.BeginUpdate();
        try
        {
            noteList.ClearSelected();
            noteList.Items.Clear();
            noteList.Items.AddRange(rows);
        }
        finally { noteList.EndUpdate(); refreshingList = false; }
        if (id is int value) SelectList(value);
        else SelectNote(null);
    }

    private void SelectList(int id)
    {
        for (var i = 0; i < noteList.Items.Count; i++)
            if (noteList.Items[i] is NoteRow row && row.Note.Id == id) { noteList.SelectedIndex = i; break; }
    }

    private void SelectNote(NoteRow? row)
    {
        selectedNote = row?.Note;
        wave.FocusNote(selectedNote?.Id);
        if (selectedNote is { } note && original is not null)
        {
            selectingNote = true;
            wave.Select(note.Cut, true);
            selectingNote = false;
            lanes.SelectedIndex = note.Lane - 1;
            SetNumber(noteStart, original.MsFromFrames(note.Start));
            SetNumber(cutStart, original.MsFromFrames(note.Cut.Start));
            SetNumber(noteLength, original.MsFromFrames(note.Length));
            SetNumber(fadeIn, original.MsFromFrames(note.FadeIn));
            SetNumber(fadeOut, original.MsFromFrames(note.FadeOut));
            SetNumber(noteGain, note.Gain * 100);
            SetNumber(noteRemoval, note.Removal * 100);
            SelectNoteSource(note.SourceId);
            SetNumber(timing, original.MsFromFrames(note.TimingOffset));
        }
        SynchronizeButtons();
    }

    private async Task StoreNoteAsync(bool replace)
    {
        await WorkAsync("ノートを反映しています。", async () =>
        {
            var id = replace ? selectedNote!.Id : nextNoteId;
            await CommitNoteAsync(id, replace);
            if (replace && CurrentLesson?.Id == "lanes" && notes.Select(note => note.Lane).Distinct().Count() == 6)
                RecordTutorial("lanes");
            SetStatus($"ノート #{id} を{(replace ? "更新" : "追加")}しました。{MissingWarning()}");
        });
    }

    private async Task CommitNoteAsync(int id, bool replace)
    {
        int Frames(NumericUpDown field) => original!.FramesFromMs((double)field.Value);
        var note = Simple && replace ? selectedNote! with { Lane = lanes.SelectedIndex + 1 } :
            new ChartNote(id, lanes.SelectedIndex + 1, Frames(noteStart), Math.Max(1, Frames(noteLength)),
            Frames(fadeIn), Frames(fadeOut), Gain(noteGain), Frames(timing), Frames(cutStart), Gain(noteRemoval),
            (noteSource.SelectedItem as StemChoice)?.Id ?? (applied.UseFullMix ? StemLibrary.OriginalId : stems.FirstOrDefault(item => item.Spec.Active)?.Spec.Id ?? StemLibrary.OriginalId));
        note.Cut.Validate(original!.Frames);
        var next = replace ? notes.Select(item => item.Id == id ? note : item).ToArray() : [.. notes, note];
        await InstallProjectAsync(original, stems, next, applied, false, id);
        if (!replace) nextNoteId++;
        else if (assist.Candidates.Any(c=>c.ChartNoteId==id))
        {
            assist=assist with { Candidates=assist.Candidates.Select(c=>c.ChartNoteId==id ? c with { Lane = note.Lane, Judge = Math.Abs((long)c.Cut.Start - note.Start) <= original.Rate ? note.Start : c.Judge, Edited = true } : c).ToArray() };
            RefreshAssist();
        }
    }

    private Task DeleteNoteAsync() => WorkAsync("ノートを削除しています。", async () =>
    {
        var id = selectedNote!.Id;
        var next = notes.Where(note => note.Id != id).ToArray();
        var candidates = assist.Candidates.Select(c => c.ChartNoteId == id
            ? c with { Status = CandidateStatus.Pending, ChartNoteId = null } : c).ToArray();
        await ApplyAssistAsync(assist with { Candidates = candidates }, chart: next);
        SetStatus("選択したノートを削除しました。");
    });

    private void ShowComparison(Comparison result)
    {
        metrics.Text = $"内部・浮動小数点PCM\n最大絶対誤差　{result.MaxAbsoluteError:E3}\nRMS誤差　{result.RmsError:E3}\n"
            + $"ピーク　原曲 {result.OriginalPeak:F4} ／ 背景 {result.BackgroundPeak:F4} ／ オート {result.AutoPeak:F4}\n"
            + $"オートの±1超　{result.AutoOver:N0} / {result.Samples:N0} サンプル\n切り抜き端点ピーク（全ノート） {mix!.ClipEdgePeak:E3}";
        metrics.Text += $"\n別音源の重なり（曲全体）{mix.CrossStemOverlapFrames:N0}フレーム\n同一PCMの統合 {mix.IdenticalStemsMerged}音源";
    }

    private async Task ChooseExportAsync(bool forPlayer = false)
    {
        if (forPlayer && sectionProject is null && original is {} raw &&
            WaveFiles.RecommendedLimitExceeded(new(raw.Rate, raw.Channels, gameLength?.Frames ?? raw.Frames)))
        {
            using var full = new FullSongDialog(this, SectionProject.FromLegacy(CaptureProject()));
            full.ShowDialog(this);
            return;
        }
        if (sectionProject is { } sections && notes.Any(note => note.PlaybackStart < 0 || (long)note.PlaybackStart + note.Length > original!.Frames)
            && MessageBox.Show(this, $"「{sections.Find(sections.Active).Name}」の境界を越える発音があります。区間外の音は書き出し時に切れます。続けますか？",
                "区間境界と余韻", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        if(forPlayer)
        {
            using var options=new WebExportDialog(song.Text);
            if(options.ShowDialog(this)==DialogResult.OK) await DeliverSongAsync(options.Destination,options.Format);
            return;
        }
        using var picker = new FolderBrowserDialog { Description = "出力サブフォルダを作成する場所を選択", UseDescriptionForTitle = true };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await WorkAsync("WAVと譜面データを書き出しています。", async () =>
        {
            var package = await ExportAsync(picker.SelectedPath);
            lastExport = package;
            lastPcm16 = package.Verification;
            SetStatus($"出力先　{package.Path}\n共通ゲイン {package.Gain:P1} ／ ノート {package.Notes} 件 ／ 曲外で省略 {package.OmittedNotes} 件");
        });
    }

    private Task<ExportResult> ExportAsync(string path, bool forPlayer = false)
    {
        var generate=PrepareExport(forPlayer);
        return Task.Run(()=>generate(path,default));
    }

    private Func<string,CancellationToken,ExportResult> PrepareExport(bool forPlayer)
    {
        var title = song.Text.Trim();
        var tempo = bpm.Value;
        var section = sectionProject is { } sections ? sections.Metadata(sections.Find(sections.Active)) : null;
        if (section is not null) title = $"{title} / {section.Name}";
        title = title[..Math.Min(200, title.Length)];
        var length=forPlayer?gameLength:null;
        var offset=SectionOffset;
        var snapshot=mix!;
        var sources=stems.Select(stem=>stem.Spec).ToArray();
        return (path,token) => ChartExport.Write(path, forPlayer || title.Length != 0 ? title : "無題", tempo,
            length?.Render(snapshot,offset)??snapshot, sources, forPlayer,
            length!=null && section!=null ? length.Trim(section) : section, token);
    }

    private async Task PlayAsync(PreviewMode mode)
    {
        if (mode == PreviewMode.Manual && CurrentLesson?.Id == "miss" && original is { } track)
            wave.Select(new(0, Math.Min(track.Frames, 3 * track.Rate)), true);
        try { await StartPlaybackAsync(mode); }
        catch (Exception error) { StopPlayback(); SetStatus($"再生できません。出力デバイスを確認し、再生ボタンで再試行してください。{error.Message}", true); }
    }

    private async Task StartPlaybackAsync(PreviewMode mode, FrameRange? explicitRange = null, bool loop = false, bool verticalPreview = false,
        TimelinePreview? selectedTrack = null, bool paused = false)
    {
        if (mix is null || busy || output.Preparing) return;
        assistPanel?.StopTrial();
        var track = selectedTrack?.Track ?? (mode switch
        {
            PreviewMode.Original => mix.Original,
            PreviewMode.Auto => mix.Auto,
            PreviewMode.Monitor => MonitorTrack(),
            _ => mix.Background,
        });
        var selection = explicitRange ?? (mode == PreviewMode.Monitor ? wave.Selection : AuditionRange);
        StopPlayback();
        verticalListening = verticalPreview;
        timelinePreview = selectedTrack;
        if (selectedTrack is { StemId: { } stemId } && original is { } project)
            candidatePlayback = new(assist.Candidates, stemId, selectedTrack.StemOffset, project.Rate,
                selectedTrack.ProjectFrame(selection.Start, project.Rate));
        else if (selectedTrack is { Mode: PreviewMode.Adopted, ChartTransport: true })
            candidatePlayback = CandidatePlayback.ForAdopted(AdoptedForSource(mix, selectedTrack.AdoptedSourceId), selection.Start);
        if (loop) verticalLoop = (mode, selection);
        SetStatus("音声出力を準備しています。");
        if (selectedTrack is not null) assistPanel?.ShowChartPlaying($"準備中　{selectedTrack.Label}");
        var gain = selectedTrack is not null && assistPanel is not null ? assistPanel.ResolveTimelineGain(selectedTrack) : Gain(previewGain);
        var preparation = selectedTrack is {ChartTransport:true} chart
            ? output.StartEditingAsync(mode, track, selection, gain, chart.Speed, chart.Preserve, chart.Loop, paused, chart.Seek)
            : output.StartAsync(mode, track, selection, gain, mode == PreviewMode.Manual ? mix.Clips : null, paused: paused);
        SynchronizeButtons();
        if (!await AwaitPreviewAsync(preparation) || IsDisposed) return;
        if (mode == PreviewMode.Manual)
        {
            manualInputs.Clear();
            manualRange = selection;
            manualReached = selection.Start;
            manualClock.Restart();
        }
        clock.Start();
        SynchronizeButtons();
        pendingPlaybackLabel = selectedTrack?.Label ?? (mode switch
        {
            PreviewMode.Original => "原曲", PreviewMode.Auto => "オート再構成", PreviewMode.Monitor => "トラック試聴",
            PreviewMode.Manual => "手動再演奏", _ => "背景音源",
        });
        if (paused && selectedTrack is not null) assistPanel?.ShowChartPlaying($"一時停止　{selectedTrack.Label}");
        SetStatus($"{(paused ? "一時停止中" : "再生できます")}。開始位置 {track.MsFromFrames(selection.Start) / 1000:F3} 秒。");
        if (mode == PreviewMode.Manual) manualFeedback.Text = $"再生線がノートに近づいたら {KeyHelp} を押します。";
    }

    private AudioTrack MonitorTrack()
    {
        var monitorStems = stems.Where(stem => stem.Aligned is not null && !stem.Spec.Mute && (stem.Spec.Active || stem.Spec.Solo)).ToArray();
        var hasSolo = originalSolo.Checked || sourceSolo.Checked || monitorStems.Any(stem => stem.Spec.Solo);
        var a = originalMute.Checked || hasSolo && !originalSolo.Checked ? 0 : Gain(originalGain);
        var audio = original!;
        var data = new float[audio.Samples.Length];
        var selection = wave.Selection;
        var first = selection.Start * audio.Channels;
        var end = selection.End * audio.Channels;
        var sourceLevel = Gain(sourceGain);
        for (var i = first; i < end; i++) data[i] = audio.Samples[i] * a;
        if (!sourceMute.Checked)
        {
            if (applied.UseFullMix)
            {
                if (!hasSolo || sourceSolo.Checked)
                    for (var i = first; i < end; i++) data[i] += audio.Samples[i] * sourceLevel;
            }
            else foreach (var stem in monitorStems.Where(stem => !hasSolo || sourceSolo.Checked || stem.Spec.Solo))
            {
                var gain = sourceLevel * stem.Spec.Gain * (stem.Spec.Invert ? -1 : 1);
                for (var i = first; i < end; i++) data[i] += stem.Aligned!.Track.Samples[i] * gain;
            }
        }
        return audio with { Samples = data };
    }

    private void Hit(int lane)
    {
        var eventTime = manualClock.Elapsed.TotalMilliseconds;
        if (!output.Active || output.Mode != PreviewMode.Manual || output.Paused) return;
        assistPanel?.FlashVerticalLane(lane);
        try
        {
            var hit = output.Hit(lane, original!.FramesFromMs((double)manualOffset.Value), eventTime);
            if (hit is not null) manualInputs.Add(hit);
            if (hit?.NoteId is not null && hit.LiveFrame is not null) RecordTutorial("manual");
            manualFeedback.Text = hit is { NoteId: int id, ReferenceFrame: int reference, LiveFrame: int live }
                ? $"ノート #{id} · 入力差 {original.MsFromFrames(hit.DeviceFrame - reference):+0.0;-0.0;0.0} ms · デバイス位置から発音予約まで {original.MsFromFrames(live - hit.DeviceFrame):F1} ms"
                : $"レーン {lane} · ±180 msに未演奏ノートがありません。";
        }
        catch (Exception error) { StopPlayback(); SetStatus(error.Message, true); }
    }

    private long StopPlayback()
    {
        verticalListening = false;
        timelinePreview = null;
        candidatePlayback = null;
        assistPanel?.SetCandidatePulses([]);
        assistPanel?.ShowChartPlaying("停止中");
        verticalLoop = null;
        clock.Stop();
        pendingPlaybackLabel = null;
        if (output.Active && output.Mode == PreviewMode.Manual)
        {
            try { if (output.Frame is int current) manualReached = Math.Max(manualReached, current); }
            catch (NAudio.MmException) { /* Retain the last position reported by the playback timer. */ }
        }
        var clipped = output.Stop();
        wave.SetPlayhead(null);
        assistPanel?.SetVerticalPlayhead(null);
        SynchronizeButtons();
        return clipped;
    }

    private static string ClipWarning(long samples) => samples == 0 ? "" : $" 出力用に {samples:N0} サンプルを ±1 に制限しました。試聴音量を下げてください。";

    private void TogglePlaybackPause()
    {
        if (!output.Active) return;
        try
        {
            output.TogglePause();
            if (output.Paused)
            {
                if (candidatePlayback is { } flash && output.Started && output.Frame is int frame &&
                    timelinePreview is { } active && original is { } track)
                    flash.ResumeFrom(active.ProjectFrame(frame, track.Rate));
                assistPanel?.SetCandidatePulses([]);
            }
            var message = output.Paused ? "一時停止" : output.Started ? "再生中" : "出力の開始を確認しています";
            if (timelinePreview is { } playing) assistPanel?.ShowChartPlaying($"{message}　{playing.Label}");
            SetStatus(message);
            SynchronizeButtons();
        }
        catch (Exception error) { StopPlayback(); SetStatus(error.Message, true); }
    }

    private void SynchronizeButtons()
    {
        var ready = !busy && mix is not null;
        var reconstruct = ready && !settingsDirty && (applied.UseFullMix || stems.Length > 0 || notes.Any(note => note.SourceId == StemLibrary.OriginalId));
        previewOriginal.Enabled = previewMonitor.Enabled = ready && !output.Preparing;
        previewBed.Enabled = previewAuto.Enabled = previewManual.Enabled = reconstruct && !output.Preparing;
        compare.Enabled = export.Enabled = reconstruct;
        exportPlayer.Enabled = reconstruct;
        lengthButton.Enabled = ready;
        add.Enabled = reconstruct && notes.Length < Reconstructor.MaxNotes && wave.Selection.Length > 0;
        update.Enabled = reconstruct && selectedNote is not null;
        delete.Enabled = ready && selectedNote is not null;
        applyLevels.Enabled = ready && settingsDirty;
        pause.Enabled = !busy && output.Active;
        stop.Enabled = !busy && (output.Active || output.Preparing);
        pause.Text = output.Paused ? "再開" : "一時停止";
        foreach (var pad in pads) pad.Enabled = output.Started && output.Mode == PreviewMode.Manual && !output.Paused;
        savePlaybackDiagnostics.Enabled = output.Diagnostics is not null;
        selectSongStart.Enabled = ready;
        UpdateStudyButtons(ready, reconstruct);
        UpdateAssistButtons();
        stemWorkflow.Enabled = !busy && sectionProject is null;
        sectionManager.Enabled = !busy;
        UpdateSimpleMode(); assistPanel?.RefreshTransport();
    }

    private void SetStatus(string message, bool error = false)
    {
        ShowHelp(null);
        status.Text = message;
        status.ForeColor = error ? Color.Firebrick : SystemColors.ControlText;
    }

    private FrameRange AuditionRange => auditionRange is { } range && range.Start >= 0 && range.End <= original!.Frames && range.Length > 0
        ? range : original!.Extent;

    private void SavePlaybackDiagnostics(PlaybackDiagnostics? diagnostics)
    {
        if (diagnostics is null) return;
        try { diagnostics.Save(this); }
        catch (Exception error) { SetStatus($"診断を保存できません。{error.Message}", true); }
    }
}
