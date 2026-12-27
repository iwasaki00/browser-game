using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button saveAsProject = ButtonFor("名前を付けて保存");
    private readonly Button recentProjects = ButtonFor("履歴");
    private readonly Label projectName = new() { Width=155, Height=30, AutoEllipsis=true, TextAlign=ContentAlignment.MiddleLeft };
    private string? projectFile;
    private bool mediaReassigned;
    private Func<string,string>? testMediaPicker;
    private bool closeConfirmed, confirming;
    private bool Interactive => useLocalViewPreferences && workspaceSettingsPath is null;
    private string HistoryPath => Path.Combine(Path.GetDirectoryName(UiSettingsFile)!, "recent-projects.json");
    private bool Unsaved => original is not null && savedVersion != CurrentVersion;

    private void BindProjects()
    {
        newProject.Click += async (_,_) => await NewProjectAsync();
        saveAsProject.Click += async (_,_) => await ChooseSaveProjectAsync(asNew:true);
        recentProjects.Click += async (_,_) => await ShowRecentProjectsAsync();
        foreach(var field in new[]{manualOffset,previewGain}) field.ValueChanged += (_,_)=>UpdateNavigation();
        foreach(var field in new[]{originalMute,originalSolo,sourceMute,sourceSolo}) field.CheckedChanged += (_,_)=>UpdateNavigation();
    }

    private string[] Recent()
    {
        try { return (JsonSerializer.Deserialize<string[]>(File.ReadAllText(HistoryPath)) ?? [])
            .Where(p=>!string.IsNullOrWhiteSpace(p)).Take(8).ToArray(); }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException) { return []; }
    }

    private void RememberProject(string path)
    {
        projectFile=path;
        savedVersion=CurrentVersion;
        if(!useLocalViewPreferences) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(HistoryPath)!);
            StudyJson.Save(HistoryPath,Recent().Prepend(path).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToArray());
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException)
        { SetStatus("プロジェクトの処理は完了しましたが、履歴を保存できません。"+e.Message,true); }
    }

    private SaveFileDialog CreateSavePicker() => new()
    {
        Title = "編集プロジェクトを保存", Filter = ProjectFilter, DefaultExt = "ralproj.json",
        SupportMultiDottedExtensions = true, OverwritePrompt = true, RestoreDirectory = true,
        FileName = ProjectFile.SuggestedName(sectionProject?.Title ?? song.Text),
        InitialDirectory = projectFile == null ? "" : Path.GetDirectoryName(projectFile) ?? ""
    };

    private async Task<bool> ChooseSaveProjectAsync(bool includePending=false,bool asNew=false,bool newFileOnly=false)
    {
        if(original is null || busy || tutorial is not null) return false;
        var path=projectFile;
        if ((asNew || path is null) && testProjectPicker is not null) path=testProjectPicker(true);
        else if(asNew || path is null)
        {
            using var picker = CreateSavePicker();
            if (newFileOnly)
            {
                picker.Title = "編集中のプロジェクトを別名で保存";
                picker.OverwritePrompt = false;
            }
            if(picker.ShowDialog(this)!=DialogResult.OK) return false;
            path=picker.FileName;
        }
        return path is not null && await SaveProjectFileAsync(path,includePending || settingsDirty,newFileOnly);
    }

    private async Task<bool> SaveProjectFileAsync(string path,bool includePending=false,bool newFileOnly=false)
    {
        if(!string.Equals(Path.GetExtension(path),".json",StringComparison.OrdinalIgnoreCase))
        { SetStatus("保存先には .json を指定してください。",true); return false; }
        bool success=false;
        await WorkAsync("プロジェクトを保存しています。",async ()=>
        {
            if (File.Exists(path))
            {
                if (newFileOnly) throw new IOException("既存ファイルを保護するため、別のファイル名で保存してください。");
                var destination = await Task.Run(() => ProjectFile.Inspect(path));
                if (!destination.CanOpen)
                    throw new InvalidOperationException($"「{destination.FileName}」は上書きできません（{destination.Description}）。「名前を付けて保存」で別の名前を指定してください。");
            }
            var state=CaptureProject();
            if(includePending && settingsDirty)
            {
                var pending=ReadSettings();
                state=state with { UseFullMix=pending.UseFullMix,Levels=pending.Levels };
            }
            if(sectionProject is { } active)
            {
                var saved=active.Capture(state);
                await Task.Run(()=>saved.Save(path,overwrite:!newFileOnly));
                if(!settingsDirty) sectionProject=saved;
            }
            else await Task.Run(()=>StudyJson.Save(path,StudyJson.RelativePaths(path,state),overwrite:!newFileOnly));
            SetStatus($"保存しました。{path}");
            RememberProject(path);
            success=true;
        });
        return success;
    }

    private async Task<bool> ConfirmSwitchAsync(string action, Func<DialogResult>? choose=null)
    {
        if(!Unsaved || tutorial is not null) return true;
        var result=choose?.Invoke() ?? MessageBox.Show(ActiveForm ?? this,
            $"「{projectName.Text.TrimEnd(' ', '*')}」の変更を保存しますか？\n「いいえ」で保存せずに{action}。\n「キャンセル」で編集に戻ります。",
            "未保存の変更があります",MessageBoxButtons.YesNoCancel,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button1);
        return result==DialogResult.No || result==DialogResult.Yes && await ChooseSaveProjectAsync();
    }

    private async Task ConfirmCloseAsync()
    {
        try
        {
            if(await ConfirmSwitchAsync("終了します"))
            {
                closeConfirmed=true;
                Close();
            }
        }
        finally { confirming=false; }
    }

    private const string ProjectFilter = "RHYTHM AUDIO LAB編集プロジェクト (*.ralproj.json)|*.ralproj.json|旧形式の編集プロジェクトJSON (*.json)|*.json|すべてのJSON (*.json)|*.json";
    private Action<ProjectFileDialog>? observeProjectDialog;

    private async Task ShowRecentProjectsAsync()
    {
        using var history = new ProjectFileDialog(Recent(), true) { Loaded = observeProjectDialog };
        var result = history.ShowDialog(this);
        if (result == DialogResult.Retry) await ChooseOpenProjectAsync();
        else if (result == DialogResult.OK && history.SelectedPath is string path) await OpenProjectFileAsync(path);
    }

    private async Task ChooseOpenProjectAsync()
    {
        if(testProjectPicker is not null) { if(testProjectPicker(false) is string file) await OpenProjectFileAsync(file); return; }
        using var picker = new OpenFileDialog { Title = "編集プロジェクトを開く", Filter = ProjectFilter, CheckFileExists = true,
            SupportMultiDottedExtensions = true, RestoreDirectory = true };
        while (picker.ShowDialog(this) == DialogResult.OK)
        {
            if (!await OpenProjectFileAsync(picker.FileName)) return;
            picker.FileName = "";
        }
    }

    // true requests another file. Validation and preview happen before the unsaved-work prompt.
    private async Task<bool> OpenProjectFileAsync(string path)
    {
        if (busy || tutorial != null) return false;
        ProjectFile file;
        if (testProjectPicker != null && observeProjectDialog == null)
            file = ProjectFile.Inspect(path);
        else
        {
            using var preview = new ProjectFileDialog([path], false) { Loaded = observeProjectDialog };
            var result = preview.ShowDialog(this);
            if (result != DialogResult.OK || preview.Preview == null) return result == DialogResult.Retry;
            file = preview.Preview;
        }
        if (!file.CanOpen) { SetStatus(file.Message,true); return false; }
        if (!await ConfirmSwitchAsync("切り替えます")) return false;
        await WorkAsync("編集プロジェクトを読み込んでいます。",async () =>
        {
            if (!file.Unchanged())
                throw new InvalidOperationException("確認後にファイルが更新されました。「開く」から内容をもう一度確認してください。");
            mediaReassigned = false;
            await RestoreProjectAsync(path,file);
            RememberProject(path);
            if(mediaReassigned) { savedVersion=null; SetStatus("音源を再指定しました。保存すると新しい参照先を記録します。"); }
        });
        return false;
    }

    private bool TryEditingCommand(Keys key,bool repeat)
    {
        Button? command=key switch
        {
            Keys.Control|Keys.N=>newProject,
            Keys.Control|Keys.O=>openProject,
            Keys.Control|Keys.S=>saveProject,
            Keys.Control|Keys.Shift|Keys.S=>saveAsProject,
            _=>null
        };
        if(command is not null)
        {
            if(!busy && !repeat && command.Enabled) command.PerformClick();
            return true;
        }
        if(EditingInput() || key is not ((Keys.Control|Keys.Z) or (Keys.Control|Keys.Y) or (Keys.Control|Keys.Shift|Keys.Z))) return false;
        if(!busy && !repeat)
        {
            bool back=key==(Keys.Control|Keys.Z);
            if((back?assistUndo:assistRedo).Count==0) return true;
            if(assistOpen) _=assistPanel!.TravelShortcutAsync(back);
            else _=WorkAsync("編集履歴を反映しています。",()=>TravelAssistAsync(back));
        }
        return true;
    }
}
