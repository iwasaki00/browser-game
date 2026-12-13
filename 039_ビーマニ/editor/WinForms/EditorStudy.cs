using System.Diagnostics;
using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button openCompare = ButtonFor("A/B/C/D 比較"), saveProject = ButtonFor("設定を保存"), openProject = ButtonFor("設定を開く");
    private readonly Button estimateAlignment = ButtonFor("位置ずれを推定"), showTiming = ButtonFor("入力ログ・分布"), showWavReport = ButtonFor("直近のWAV検証");
    private readonly Label alignmentResult = Info("選択範囲から補正の候補を求めます。");
    private readonly NumericUpDown cutStart = Number(0, 180000, 0, 3), noteRemoval = Number(0, 100, 100), manualOffset = Number(-300, 300, 0, 3);
    private readonly Stopwatch manualClock = new();
    private readonly List<ManualInput> manualInputs = [];
    private FrameRange manualRange;
    private int manualReached;
    private string? originalPath;
    private bool originalDemo;
    private EditSnapshot? beforeEdit;
    private ExportResult? lastExport;
    private PcmVerification? lastPcm16;
    private Comparison? lastComparison;
    private FrameRange? measurementRange;
    private readonly List<JsonElement> evaluations = [];
    private sealed record EditSnapshot(AudioTrack Background, AudioTrack Track, StudyProject Settings);
    private sealed record VariantCondition(StemSpec Source, AlignmentEstimate? Estimate);

    private void BindStudyActions()
    {
        openCompare.Click += async (_, _) => await OpenComparisonAsync();
        estimateAlignment.Click += async (_, _) => await EstimateAlignmentAsync();
        saveProject.Click += async (_, _) => await ChooseSaveProjectAsync();
        openProject.Click += async (_, _) => await ChooseOpenProjectAsync();
        showTiming.Click += (_, _) => ShowTiming();
        showWavReport.Click += (_, _) =>
        {
            if (lastPcm16 is not { } r) return;
            MessageBox.Show(this, $"{lastExport?.Path ?? "プロジェクトに保存した測定"}\n\n曲全体・PCM16 WAVを再読込して背景と各ノートを加算\n"
                + $"原曲WAVとの差　最大 {r.MaxVsOriginal:E6} / RMS {r.RmsVsOriginal:E6}\n"
                + $"オートWAVとの差　最大 {r.MaxVsAuto:E6} / RMS {r.RmsVsAuto:E6}\n"
                + $"合成ピーク {r.Peak:F6} / ±1超 {r.Clipped:N0} 件 / {r.Samples:N0} サンプル\n"
                + (lastExport is { } package ? $"書き出し共通ゲイン {package.Gain:P2}" : ""), "PCM16 WAV 検証");
        };
    }

    private void UpdateStudyButtons(bool ready, bool reconstruct)
    {
        openCompare.Enabled = reconstruct;
        saveProject.Enabled = ready && !settingsDirty;
        openProject.Enabled = !busy;
        estimateAlignment.Enabled = ready && FocusedStem is not null;
        showWavReport.Enabled = ready && lastPcm16 is not null;
        showTiming.Enabled = ready && manualInputs.Count != 0;
        editStem.Enabled = removeStem.Enabled = !busy && FocusedStem is not null;
        activateStem.Enabled = !busy && FocusedStem is { Spec.Active: false };
        compareStems.Enabled = reconstruct && !applied.UseFullMix && FocusedStem is { } selected
            && stems.Count(stem => string.Equals(stem.Spec.Group, selected.Spec.Group, StringComparison.OrdinalIgnoreCase)) > 1;
        history.Enabled = !busy && (evaluations.Count > 0 || lastComparison is not null || lastPcm16 is not null);
    }

    private StudyProject CaptureProject(bool includeResults = true) => new(2, song.Text, bpm.Value, originalPath, null,
        originalDemo, false, original!.Rate, original.Channels, original.Frames,
        applied.UseFullMix, 0, applied.Levels, AuditionRange, notes, (double)manualOffset.Value,
        Gain(previewGain), "", originalMute.Checked, originalSolo.Checked, sourceMute.Checked, sourceSolo.Checked,
        stems.Select(stem => stem.Spec).ToArray(), FocusedStem?.Spec.Id, includeResults ? evaluations.ToArray() : null,
        includeResults ? lastComparison : null, includeResults ? measurementRange : null, includeResults ? lastPcm16 : null, assist, workflow);

    private async Task<bool> ChooseSaveProjectAsync(bool includePending = false)
    {
        if (original is null) return false;
        using var picker = new SaveFileDialog { Filter = "編集設定 JSON (*.json)|*.json", FileName = sectionProject is null ? "rhythm-project.json" : "section-project.json" };
        var succeeded = false;
        if (picker.ShowDialog(this) == DialogResult.OK) await WorkAsync("設定を保存しています。", async () =>
        {
            var state = CaptureProject();
            if (includePending && settingsDirty)
            {
                var pending = ReadSettings();
                state = state with { UseFullMix = pending.UseFullMix, Levels = pending.Levels };
            }
            if (sectionProject is { } active)
            {
                var saved = active.Capture(state);
                await Task.Run(() => saved.Save(picker.FileName));
                if (!includePending || !settingsDirty) sectionProject = saved;
            }
            else await Task.Run(() => StudyJson.Save(picker.FileName, StudyJson.RelativePaths(picker.FileName, state)));
            SetStatus($"設定を保存しました。{picker.FileName}");
            savedVersion = CurrentVersion; succeeded = true;
        });
        return succeeded;
    }

    private async Task ChooseOpenProjectAsync()
    {
        using var picker = new OpenFileDialog { Filter = "編集設定 JSON (*.json)|*.json" };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        if (sectionProject is not null && MessageBox.Show(this, "現在の区間編集から開くプロジェクトに切り替わります。続けますか？", "プロジェクトを開く",
            MessageBoxButtons.OKCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
        await WorkAsync("設定を読み込んでいます。", async () => { await RestoreProjectAsync(picker.FileName); savedVersion = CurrentVersion; });
    }

    private async Task RestoreProjectAsync(string path)
    {
        if (await Task.Run(() => SectionProject.IsSectionFile(path)))
        {
            var sections = await Task.Run(() => SectionProject.Read(path));
            var source = sections.DemoOriginal ? null : ResolveMedia(path, sections.OriginalPath, "原曲");
            var mediaList = sections.Media.Select(stem => stem.Demo ? stem : stem with { Path = ResolveMedia(path, stem.Path, $"分離音源 {Path.GetFileName(stem.Path)}") }).ToArray();
            await WithSectionProgressAsync("区間プロジェクトを読み込む", (progress, token) =>
                OpenSectionAsync(sections with { OriginalPath = source, Media = mediaList }, progress, token));
            return;
        }
        var data = await Task.Run(() => StudyJson.Migrate(StudyJson.ReadProject(path)));
        string? media = data.DemoOriginal ? null : ResolveMedia(path, data.OriginalPath, "原曲");
        var specs = data.Stems!.Select(spec => spec.Demo ? spec : spec with { Path = ResolveMedia(path, spec.Path, spec.Name) }).ToArray();
        var (raw, loaded) = await Task.Run(() =>
        {
            var demo = data.DemoOriginal || specs.Any(spec => spec.Demo) ? DemoAudio.Create() : default;
            var raw = data.DemoOriginal ? demo.Original : WaveFiles.Read(media!);
            if (raw.Rate != data.Rate || raw.Frames != data.Frames || raw.Channels != data.Channels)
                throw new InvalidDataException("保存時と原曲のサンプルグリッドが異なります。");
            var list = new List<LoadedStem>();
            long count = 0;
            foreach (var spec in specs)
            {
                var track = spec.Demo ? demo.Target : WaveFiles.Read(spec.Path!);
                count += track.Samples.LongLength;
                if (count > 128_000_000) throw new InvalidDataException("音源がメモリ上限を超えます。");
                list.Add(new(spec, track));
            }
            return (raw, list.ToArray());
        });
        await RestoreSectionStateAsync(data with { OriginalPath = media }, raw, loaded, false);
        sectionProject = null;
        sectionCache.Clear();
        ShowActiveSection();
    }

    private async Task RestoreSectionStateAsync(StudyProject data, AudioTrack raw, LoadedStem[] loaded, bool partial,
        CancellationToken token = default, IProgress<string>? progress = null)
    {
        await InstallProjectAsync(raw, loaded, data.Notes, new(data.UseFullMix, data.Levels), true, focusId: data.FocusStemId,
            prealigned: partial, token: token, progress: progress);
        originalPath = data.OriginalPath;
        originalDemo = data.DemoOriginal;
        song.Text = data.Title;
        SetAssistTempo(data.Bpm);
        assist = data.ChartAssist ?? AssistState.Empty;
        workflow = data.Workflow ?? StemWorkflow.RecordConversions(StemWorkflowState.Empty.Advance(WorkflowStep.Original), raw, stems);
        RefreshAssist();
        assistPanel?.ReloadSavedOptions();
        sourceKind.SelectedIndex = data.UseFullMix ? 1 : 0;
        SetNumber(originalGain, data.Levels.Original * 100);
        SetNumber(sourceGain, data.Levels.Target * 100);
        SetNumber(removal, data.Levels.Removal * 100);
        SetNumber(previewGain, data.PreviewGain * 100);
        SetNumber(manualOffset, data.ManualOffsetMs);
        originalMute.Checked = data.OriginalMute;
        originalSolo.Checked = data.OriginalSolo;
        sourceMute.Checked = data.SourceMute;
        sourceSolo.Checked = data.SourceSolo;
        settingsDirty = false;
        wave.Select(data.Range, true);
        evaluations.Clear();
        evaluations.AddRange(data.Evaluations ?? []);
        lastComparison = data.LastComparison;
        measurementRange = data.MeasurementRange;
        lastPcm16 = data.LastPcm16;
        if (lastComparison is { } measurement && measurementRange == data.Range) ShowComparison(measurement);
        SynchronizeButtons();
        SetStatus("設定を復元しました。");
    }

    private string ResolveMedia(string project, string? reference, string label)
    {
        var path = StudyJson.ResolvePath(project, reference);
        if (path is not null && File.Exists(path)) return path;
        using var picker = new OpenFileDialog { Title = $"見つからない「{label}」のWAVを再指定", Filter = "WAV ファイル (*.wav)|*.wav", CheckFileExists = true };
        if (picker.ShowDialog(this) == DialogResult.OK) return picker.FileName;
        throw new OperationCanceledException($"{label} の再指定をキャンセルしました。");
    }

    private Task EstimateAlignmentAsync() => WorkAsync("時間位置の候補を推定しています。", async () =>
    {
        var raw = original!;
        var focused = FocusedStem!;
        var partial = sectionProject is not null;
        var stem = partial ? focused.Aligned!.Track : focused.Raw;
        var range = wave.Selection;
        var center = raw.FramesFromMs(focused.Spec.OffsetMs);
        var estimate = await Task.Run(() => AlignmentAnalysis.Estimate(raw, stem, range, partial ? 0 : center, raw.FramesFromMs(250)));
        if (partial) estimate = estimate with { FrameOffset = estimate.FrameOffset + center };
        var offset = raw.MsFromFrames(estimate.FrameOffset);
        var reliable = estimate.Correlation > 0.25 && estimate.Correlation - estimate.RivalCorrelation > 0.035;
        alignmentResult.Text = $"位置候補 {offset:+0.000;-0.000;0.000} ms ({estimate.FrameOffset}フレーム)\n相関 {estimate.Correlation:F3} / 別候補 {estimate.RivalCorrelation:F3}\n"
            + (reliable ? "波形と試聴で候補を確認してください。" : "相関が弱い、逆相、または複数の候補があります。");
        if (reliable && MessageBox.Show(this, alignmentResult.Text + "\n選択音源の設定に適用しますか？", "位置合わせ候補", MessageBoxButtons.YesNo) == DialogResult.Yes)
        {
            await SetStemLibraryAsync(stems.Select(item => item.Spec.Id == focused.Spec.Id ? item with { Spec = item.Spec with { OffsetMs = offset } } : item).ToArray(), focused.Spec.Id);
            alignmentResult.Text = $"推定補正 {offset:+0.000;-0.000;0.000} ms を適用しました。";
        }
        SetStatus("位置ずれの推定が完了しました。波形と試聴で確認してください。");
    });

    private async Task OpenComparisonAsync()
    {
        if (CurrentLesson?.Id == "manual-review" && manualReached > manualRange.Start)
            wave.Select(new(manualRange.Start, manualReached), true);
        CompareDialog? dialog = null;
        await WorkAsync("比較する音源を準備しています。", async () =>
        {
            var project = CaptureProject(false);
            var baseline = Simple ? null : beforeEdit;
            var reconstruction = mix!;
            var inputs = manualInputs.ToArray();
            var takeRange = new FrameRange(manualRange.Start, manualReached);
            var choices = await Task.Run(() => BuildChoices(reconstruction, baseline, project, inputs, takeRange));
            var reference = await Task.Run(() => reconstruction.Compare(project.Range));
            lastComparison = reference;
            measurementRange = project.Range;
            dialog = new(choices, project, reference, lastExport, baseline?.Settings, inputs, takeRange, FocusedStem?.Spec.Name ?? "未登録", original!.Name,
                ArchiveEvaluation, savedPcm: lastPcm16, evaluationNoteId: selectedNote?.Id, simple: Simple);
        });
        if (dialog is null) return;
        using (dialog)
        {
            dialog.ShowDialog(this);
            if (dialog.TutorialCompared) RecordTutorial("compare");
            if (dialog.TutorialManualHeard) RecordTutorial("manual-review");
        }
        workflow = workflow.Advance(WorkflowStep.Compared);
        SetStatus("比較試聴を終了しました。");
    }

    private static List<Audition> BuildChoices(Reconstruction reconstruction, EditSnapshot? baseline, StudyProject project, ManualInput[] inputs, FrameRange takeRange)
    {
        var choices = new List<Audition>
        {
            new("A 原曲", reconstruction.Original), new("B 背景のみ", reconstruction.Background), new("C オート・現在", reconstruction.Auto),
        };
        if (takeRange.Length > 0 && project.Range.Start >= takeRange.Start && project.Range.End <= takeRange.End)
        {
            var offset = reconstruction.Original.FramesFromMs(project.ManualOffsetMs);
            choices.Add(new("D 手動・補正前", ManualReview.Render(reconstruction, takeRange, inputs, 0)));
            if (offset != 0) choices.Add(new("D 手動・補正後", ManualReview.Render(reconstruction, takeRange, inputs, offset)));
        }
        if (baseline is not null)
        {
            choices.Add(new("B 背景・変更前", baseline.Background));
            choices.Add(new("C オート・変更前", baseline.Track));
        }
        return choices;
    }

    private async Task CompareStemVariantsAsync()
    {
        if (original is not { } raw || FocusedStem is not { } focused || mix is not { } current) return;
        var group = stems.Where(stem => string.Equals(stem.Spec.Group, focused.Spec.Group, StringComparison.OrdinalIgnoreCase)).ToArray();
        var active = group.Single(stem => stem.Spec.Active);
        var other = focused.Spec.Active ? group.FirstOrDefault(stem => !stem.Spec.Active) : focused;
        if (other is null) return;
        CompareDialog? dialog = null;
        await WorkAsync("同じノートで分離方式を再構成しています。", async () =>
            dialog = await CreateVariantDialogAsync(raw, current, active, other));
        if (dialog is null) return;
        using (dialog) dialog.ShowDialog(this);
        SynchronizeButtons();
        SetStatus("方式比較を終了しました。採用する場合は音源を選び「採用」を押してください。");
    }

    private async Task<CompareDialog> CreateVariantDialogAsync(AudioTrack raw, Reconstruction current, LoadedStem active, LoadedStem other)
    {
        var project = CaptureProject(false);
        var alternative = StemLibrary.Activate(stems, other.Spec.Id);
        var inputs = manualInputs.ToArray();
        var take = new FrameRange(manualRange.Start, manualReached);
        var result = await Task.Run(() =>
        {
            var next = Reconstructor.BuildStems(raw, alternative, false, notes, applied.Levels);
            AudioTrack Isolated(LoadedStem item) => item.Aligned!.Track with
            { Samples = Reconstructor.Scale(item.Aligned.Track.Samples, item.Spec.Gain * (item.Spec.Invert ? -1 : 1)) };
            AlignmentEstimate? Estimate(LoadedStem item)
            {
                try { return AlignmentAnalysis.Estimate(raw, item.Raw, project.Range, item.Aligned!.OffsetFrames, raw.FramesFromMs(250)); }
                catch (InvalidOperationException) { return null; }
            }
            List<Audition> entries = [new("A 原曲", current.Original, "reference"), new("S1 対象音", Isolated(active), "stem"), new("S2 対象音", Isolated(other), "stem"),
                new("B1 背景", current.Background, "background"), new("B2 背景", next.Background, "background"),
                new("C1 オート", current.Auto, "auto"), new("C2 オート", next.Auto, "auto")];
            if (take.Length > 0 && project.Range.Start >= take.Start && project.Range.End <= take.End)
            {
                var offset = raw.FramesFromMs(project.ManualOffsetMs);
                entries.Add(new("D1 手動", ManualReview.Render(current, take, inputs, offset), "manual"));
                entries.Add(new("D2 手動", ManualReview.Render(next, take, inputs, offset), "manual"));
            }
            return (Entries: entries, Current: current.Compare(project.Range), Alternative: next.Compare(project.Range), First: Estimate(active), Second: Estimate(other));
        });
        string Offset(LoadedStem item, AlignmentEstimate? measure) => measure is null ? $"{item.Spec.OffsetMs:F2} ms適用 / 位置候補なし"
            : $"{item.Spec.OffsetMs:F2} ms適用 / 候補 {raw.MsFromFrames(measure.FrameOffset):F2} ms・相関 {measure.Correlation:F2}";
        var caption = $"1  {active.Spec.Name} / {active.Spec.Method}   {Offset(active, result.First)}\n2  {other.Spec.Name} / {other.Spec.Method}   {Offset(other, result.Second)}";
        var context = new { Current = new VariantCondition(active.Spec, result.First), Alternative = new VariantCondition(other.Spec, result.Second),
            currentPcm = result.Current, alternativePcm = result.Alternative };
        return new(result.Entries, project, result.Current, lastExport, project with { Stems = alternative.Select(item => item.Spec).ToArray() },
            inputs, take, active.Spec.Group, raw.Name, ArchiveEvaluation, caption, context, lastPcm16);
    }

    private void ArchiveEvaluation(JsonElement evaluation)
    {
        evaluations.Add(evaluation);
        SynchronizeButtons();
    }

    private void ShowStudyHistory()
    {
        using var dialog = new Form { Text = "評価・測定履歴", Width = 850, Height = 620, StartPosition = FormStartPosition.CenterParent };
        var picker = new ComboBox { Dock = DockStyle.Top, DropDownStyle = ComboBoxStyle.DropDownList };
        var details = new TextBox { Dock = DockStyle.Fill, Multiline = true, ScrollBars = ScrollBars.Both, WordWrap = false, ReadOnly = true };
        var revisit = ButtonFor("評価位置へ戻って比較");
        var commands = Buttons(revisit);
        commands.Dock = DockStyle.Bottom;
        (FrameRange Range, int? NoteId)? target = null;
        picker.Items.Add("直近のPCM測定");
        for (var i = 0; i < evaluations.Count; i++)
        {
            var item = evaluations[i];
            picker.Items.Add($"評価 {i + 1} · {(item.ValueKind == JsonValueKind.Object && item.TryGetProperty("selected", out var label) ? label.GetString() : "比較")}");
        }
        picker.SelectedIndexChanged += (_, _) =>
        {
            var index = picker.SelectedIndex - 1;
            target = index >= 0 && original is { } audio ? ReadSectionEvaluation(evaluations[index], audio) : null;
            revisit.Enabled = target is not null && openCompare.Enabled;
            details.Text = index < 0
                ? JsonSerializer.Serialize(new { measurementRange, lastComparison, lastPcm16 }, new JsonSerializerOptions { WriteIndented = true })
                : JsonSerializer.Serialize(evaluations[index], new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        };
        revisit.Click += (_, _) => dialog.DialogResult = DialogResult.OK;
        dialog.Controls.Add(details);
        dialog.Controls.Add(commands);
        dialog.Controls.Add(picker);
        picker.SelectedIndex = 0;
        if (dialog.ShowDialog(this) != DialogResult.OK || target is not { } hit) return;
        if (hit.NoteId is int id && notes.Any(note => note.Id == id)) SelectList(id);
        wave.Select(hit.Range, true);
        openCompare.PerformClick();
    }

    private void ShowTiming()
    {
        if (original is not { } audio || manualInputs.Count == 0) return;
        using var dialog = new TimingDialog(audio, manualInputs.ToArray(), (double)manualOffset.Value);
        dialog.ShowDialog(this);
    }
}
