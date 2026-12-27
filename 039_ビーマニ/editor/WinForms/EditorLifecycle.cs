namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button newProject = ButtonFor("新規プロジェクト");
    private readonly HashSet<Task> previewTasks = [];

    private async Task<T> AwaitPreviewAsync<T>(Task<T> task)
    {
        previewTasks.Add(task);
        try { return await task; }
        finally { previewTasks.Remove(task); }
    }

    private sealed partial class ChartAssistPanel
    {
        internal Task FinishPreviewAsync()
        {
            chartRequest++;
            StopTrial();
            return auditionWork;
        }
    }

    private DialogResult ConfirmNewProject(bool unsaved, Action<Form>? inspect)
    {
        using var dialog = new Form
        {
            Text = "新規プロジェクト", AutoScaleMode = AutoScaleMode.Dpi, StartPosition = FormStartPosition.CenterParent,
            FormBorderStyle = FormBorderStyle.FixedDialog, MinimizeBox = false, MaximizeBox = false,
            AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new(16)
        };
        var create = ButtonFor(unsaved ? "保存せず新規作成" : "新規作成");
        var cancel = ButtonFor("キャンセル");
        create.DialogResult = DialogResult.No;
        cancel.DialogResult = DialogResult.Cancel;
        var body = new FlowLayoutPanel { AutoSize=true, FlowDirection=FlowDirection.TopDown, WrapContents=false };
        if (unsaved)
        {
            var save = ButtonFor("保存して新規作成");
            save.Enabled = original != null;
            save.DialogResult = DialogResult.Yes;
            body.Controls.Add(Heading("編集中の変更を保存しますか？"));
            body.Controls.Add(Info(original is null ? "分離音源が登録されています。保存するには原曲を登録してください。"
                : "「保存して新規作成」では、変更を新しいファイルに保存します。\n保存しない場合、未保存の変更は失われます。",500));
            body.Controls.Add(Buttons(save,create,cancel));
        }
        else
        {
            body.Controls.Add(Heading("現在のプロジェクトを閉じて新規作成しますか？"));
            var summary = Info($"「{Path.GetFileName(projectFile)}」は保存済みです。\n保存したファイルはそのまま残ります。", 440);
            summary.UseMnemonic = false;
            body.Controls.Add(summary);
            body.Controls.Add(Buttons(create,cancel));
        }
        dialog.Controls.Add(body);
        dialog.AcceptButton = dialog.CancelButton = cancel;
        dialog.Shown += (_,_) => { cancel.Focus(); inspect?.Invoke(dialog); };
        return dialog.ShowDialog(this);
    }

    private async Task NewProjectAsync(Action<Form>? inspect = null)
    {
        if (busy || confirming || practice != null || tutorial != null || assistPanel?.Busy == true) return;
        // Stems can be registered before the original, when Unsaved cannot yet compare revisions.
        if (original != null || stems.Length != 0 || notes.Length != 0 || assist.Candidates.Length != 0 ||
            projectFile != null || sectionProject != null)
        {
            var answer = ConfirmNewProject(Unsaved || projectFile == null || original == null, inspect);
            if (answer == DialogResult.Yes)
            {
                if (!await ChooseSaveProjectAsync(asNew:true, newFileOnly:true)) return;
            }
            else if (answer != DialogResult.No) return;
        }

        await WorkAsync("新規プロジェクトを準備しています。",async () =>
        {
            if (previewTasks.Count > 0) await Task.WhenAll(previewTasks);
            if (assistPanel is { } panel)
            {
                await panel.FinishPreviewAsync();
                var view = panel.CaptureWorkspace() with
                {
                    Project=null, SourceId=null, PlaybackStemId=null, SourceOrder=null, First=0, Marker=null
                };
                workspaceSettings = workspaceSettings with { Chart=view };
                restoreWorkspaceOnLoad = view.Open;
                HideAssistPanel();
                SetVerticalWorkspace(false);
                assistPanel = null;
                hover = null;
                // The shared tooltip must not keep disposed panels and their PCM buffers alive.
                void DetachTips(Control control)
                {
                    hints.SetToolTip(control, null);
                    foreach (Control child in control.Controls) DetachTips(child);
                }
                DetachTips(panel);
                panel.Dispose();
            }
            previewMix=null;
            adoptedPreview=null;
            previewSourceId=null;
            mediaReassigned=false;
            ResetPracticeWorkspace(keepMode:true);
            manualFeedback.Text="";
            selectedCount.Text="";
            PaintStage(0);
            SetStatus("新規プロジェクトを開始しました。「原曲WAVを開く」から音源を登録してください。");
        },saveDraft:false);
    }
}
