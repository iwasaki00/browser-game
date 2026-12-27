namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private Action? restoreWorkspace;

    private NumericUpDown[] WorkspaceNumbers =>
        [originalGain, sourceGain, removal, bpm, manualOffset, previewGain, rangeFrom, rangeTo,
            noteStart, cutStart, noteLength, fadeIn, fadeOut, noteGain, noteRemoval, timing];

    private Action SuspendWorkspace()
    {
        var document = (projectFile, savedVersion, exportedVersion, gameLength);
        var audio = (original, stems, mix, notes, applied, originalPath, originalDemo, sectionProject, sectionCache, sectionCompute, sectionReadMs);
        var editing = (assist, workflow, beforeEdit, lastExport, lastComparison, lastPcm16, measurementRange, manualRange, manualReached, nextNoteId,
            settingsDirty, simpleStep, title: song.Text, focus: FocusedStem?.Spec.Id, note: selectedNote?.Id, source: (noteSource.SelectedItem as StemChoice)?.Id,
            lane: lanes.SelectedIndex, kind: sourceKind.SelectedIndex, mode: editMode.SelectedIndex, tab: inspectorTabs.SelectedIndex, view: wave.View, auditionRange);
        var values = WorkspaceNumbers.Select(field => field.Value).ToArray();
        bool[] flags = [originalMute.Checked, originalSolo.Checked, sourceMute.Checked, sourceSolo.Checked];
        var undo = assistUndo.ToArray();
        var redo = assistRedo.ToArray();
        var takes = manualInputs.ToArray();
        var ratings = evaluations.ToArray();
        var labels = (metrics.Text, alignmentResult.Text, manualFeedback.Text);
        return () =>
        {
            (projectFile, savedVersion, exportedVersion, gameLength) = document;
            (original, stems, mix, notes, applied, originalPath, originalDemo, sectionProject, sectionCache, sectionCompute, sectionReadMs) = audio;
            (assist, workflow, beforeEdit, lastExport, lastComparison, lastPcm16, measurementRange, manualRange, manualReached, nextNoteId) =
                (editing.assist, editing.workflow, editing.beforeEdit, editing.lastExport, editing.lastComparison, editing.lastPcm16,
                    editing.measurementRange, editing.manualRange, editing.manualReached, editing.nextNoteId);
            song.Text = editing.title;
            sourceKind.SelectedIndex = editing.kind;
            originalMute.Checked = flags[0]; originalSolo.Checked = flags[1];
            sourceMute.Checked = flags[2]; sourceSolo.Checked = flags[3];
            editMode.SelectedIndex = editing.mode;
            inspectorTabs.SelectedIndex = editing.tab;
            simpleStep = editing.simpleStep;
            if (original is null) wave.ClearAudio();
            else wave.SetAudio(original, WaveTimeline.BuildBands(original, stems), notes, false);
            originalInfo.Text = original is null ? "未読み込み" : TrackInfo(original);
            RefreshStemControls(editing.focus);
            RefillNotes(editing.note);
            wave.RestoreView(editing.view);
            auditionRange = editing.auditionRange;
            SelectNoteSource(editing.source);
            lanes.SelectedIndex = editing.lane;
            var fields = WorkspaceNumbers;
            for (var index = 0; index < fields.Length; index++) fields[index].Value = values[index];
            assistUndo.Clear(); assistUndo.AddRange(undo);
            assistRedo.Clear(); assistRedo.AddRange(redo);
            manualInputs.Clear(); manualInputs.AddRange(takes);
            evaluations.Clear(); evaluations.AddRange(ratings);
            settingsDirty = editing.settingsDirty;
            (metrics.Text, alignmentResult.Text, manualFeedback.Text) = labels;
            RefreshAssist();
            ShowActiveSection();
        };
    }

    private void ResetPracticeWorkspace(bool keepMode = false)
    {
        HideAssistPanel();
        projectFile = null; savedVersion = exportedVersion = null;
        original = null; originalPath = null; originalDemo = false;
        stems = []; notes = []; mix = null;
        gameLength = null; sectionProject = null; sectionCache = new();
        sectionCompute = default; sectionReadMs = 0;
        applied = new(false, new());
        assist = AssistState.Empty; workflow = StemWorkflowState.Empty;
        beforeEdit = null; lastExport = null; lastPcm16 = null; lastComparison = null; measurementRange = null;
        evaluations.Clear(); manualInputs.Clear(); manualRange = default; manualReached = 0;
        assistUndo.Clear(); assistRedo.Clear(); nextNoteId = 1;
        sourceKind.SelectedIndex = 0;
        originalGain.Value = sourceGain.Value = removal.Value = noteGain.Value = noteRemoval.Value = 100;
        previewGain.Value = 75; manualOffset.Value = 0;
        originalMute.Checked = originalSolo.Checked = sourceMute.Checked = sourceSolo.Checked = false;
        SetAssistTempo(120);
        rangeFrom.Value = rangeTo.Value = noteStart.Value = cutStart.Value = timing.Value = 0;
        noteLength.Value = 220; fadeIn.Value = 3; fadeOut.Value = 10;
        lanes.SelectedIndex = 0;
        song.Clear();
        wave.ClearAudio();
        auditionRange = null;
        originalInfo.Text = "未読み込み";
        sourceInfo.Text = "未登録";
        alignmentInfo.Text = "";
        metrics.Text = "再構成の比較結果がここに表示されます。";
        alignmentResult.Text = "選択範囲から補正の候補を求めます。";
        selectionInfo.Text = "範囲未選択";
        RefreshStemControls(null);
        RefillNotes(null);
        RefreshAssist();
        settingsDirty = false;
        simpleStep = 0;
        if (!keepMode) editMode.SelectedIndex = 0;
        ShowActiveSection();
    }
}
