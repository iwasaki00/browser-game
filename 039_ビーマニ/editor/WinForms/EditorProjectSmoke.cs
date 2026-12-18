namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task ProjectFilesTestAsync(string folder, bool restart)
    {
        Size = new(1366, 768);
        string Here(string name) => Path.Combine(folder, name);
        var prior = Path.GetFullPath(Here("../v940"));
        var current = Here("LazySong.ralproj.json");
        var multi = Here("rhythm-project.json");
        var legacy = Here("real.json");
        var checks = new List<string>();
        void Check(bool ok, string name)
        {
            if (!ok) throw new InvalidOperationException(name + " / " + status.Text);
            checks.Add(name);
            StudyJson.Save(Here(restart ? "restart-checks.json" : "file-checks.json"), checks);
        }
        string? picture = null;
        bool accept = true;
        ProjectFile? seen = null;
        Exception? failure = null;
        observeProjectDialog = dialog =>
        {
            try
            {
                if (picture != null) CaptureControl(dialog, Here(picture + ".png"));
                seen = dialog.Preview;
                if (accept && seen?.CanOpen == true) dialog.Confirm();
                else dialog.DialogResult = DialogResult.Cancel;
            }
            catch (Exception error) { failure = error; dialog.DialogResult = DialogResult.Cancel; }
        };
        async Task Open(string path, string? image, bool confirm = true)
        {
            seen = null;
            picture = image;
            accept = confirm;
            testProjectPicker = save => save ? null : path;
            await ShortcutAsync(Keys.Control | Keys.O);
            if (failure != null) throw failure;
            Check(seen?.FilePath == path, "確認画面 " + Path.GetFileName(path));
        }
        if (restart)
        {
            Check(Recent().FirstOrDefault() == current && original == null, "再起動と履歴順");
            await Open(current, null);
            Check(!Unsaved && notes.Length == 144 && assist.Candidates.Length == 239 && stems.Length == 1
                && File.Exists(originalPath) && File.Exists(stems[0].Spec.Path), "再起動後の音源参照と譜面");
            var package = await ExportAsync(folder,true);
            Check(package.Notes == 144 && package.Verification is { Clipped: 0, MaxVsAuto: < 0.0001 }, "Web出力");
            StudyJson.Save(Here("export.json"), new { package.Path, package.Notes, package.Verification });
            return;
        }

        var web = Directory.GetDirectories(prior,"rhythm-lab-*").Single();
        foreach (var name in new[] { "song.json", "chart.json" })
            File.Copy(Path.Combine(web,name),Here(name));
        File.Copy(Path.Combine(prior,"real.json"), legacy);
        File.Copy(Path.Combine(prior,"chrome-replay.json"), Here("input.json"));
        StudyJson.Save(Here("diagnostics.json"), new PlaybackDiagnostics("試聴",44100,2,0,44100).Snapshot());
        File.Copy(Path.Combine(prior,"ui-settings.json"), Here("display.json"));
        File.WriteAllText(Here("broken.json"),"{\"SchemaVersion\":2,");
        StudyJson.Save(Here("sections.json"),new[] {new { Section=new SectionMetadata(Guid.NewGuid(),"A",0,44100,44100,"LazySong.wav"),Folder="A" }});
        var initial = File.ReadAllBytes(legacy);
        await Open(legacy, "preview-v2",false);
        Check(original == null && projectFile == null && seen!.Totals is { Candidates:239,Adopted:144,Pending:95,Excluded:0 }, "キャンセル時の非干渉と件数");
        await Open(legacy,null);
        Check(!Unsaved && projectFile==legacy && notes.Length==144 && initial.SequenceEqual(File.ReadAllBytes(legacy)), "旧v2読込で変更なし");
        using (var save = CreateSavePicker())
            Check(save.FileName == "LazySong.ralproj.json" && save.SupportMultiDottedExtensions, "推奨ファイル名");
        var before = Directory.GetFiles(folder,"*.json").Length;
        song.Text = "LazySong test";
        await ShortcutAsync(Keys.Control | Keys.S);
        Check(projectFile == legacy && StudyJson.ReadProject(legacy).Title == song.Text && Directory.GetFiles(folder,"*.json").Length==before,"旧名Ctrl+S");
        song.Text = "LazySong";
        testProjectPicker = save => save ? current : null;
        await ShortcutAsync(Keys.Control | Keys.Shift | Keys.S);
        Check(projectFile == current && StudyJson.ReadProject(current).Title == "LazySong" && StudyJson.ReadProject(legacy).Title=="LazySong test","Ctrl+Shift+S");
        before = Directory.GetFiles(folder,"*.json").Length;
        await ShortcutAsync(Keys.Control | Keys.S);
        Check(!Unsaved && Directory.GetFiles(folder,"*.json").Length==before,"同一パスに上書き");
        var priorNotes = notes;
        var priorAssist = assist;
        var priorMix = mix;
        song.Text="保存していないテスト変更";
        foreach (var (name,kind) in new[] {
            ("song.json",ProjectKind.Song), ("chart.json",ProjectKind.Chart), ("sections.json",ProjectKind.Sections),
            ("input.json",ProjectKind.Input), ("diagnostics.json",ProjectKind.Diagnostics), ("display.json",ProjectKind.Settings),
            ("recent-projects.json",ProjectKind.History), ("broken.json",ProjectKind.Invalid), ("missing.json",ProjectKind.Missing) })
        {
            await Open(Here(name),name=="song.json"?"web-warning":null);
            Check(seen!.Kind==kind && notes==priorNotes && assist==priorAssist && mix==priorMix && projectFile==current && Unsaved, "判定と未保存状態 " + name);
        }
        var bytes = File.ReadAllBytes(Here("song.json"));
        Check(!await SaveProjectFileAsync(Here("song.json")) && bytes.SequenceEqual(File.ReadAllBytes(Here("song.json"))) && projectFile==current, "Web JSONの上書き防止");
        song.Text = "LazySong";
        Check(!Unsaved, "変更を戻した状態");
        var sections = SectionProject.FromLegacy(CaptureProject());
        sections = sections.Add("確認用区間",0,original!.Rate*12);
        sections.Save(multi);
        var stamp = File.GetLastWriteTimeUtc(multi);
        await Open(multi,"preview-v3");
        Check(sectionProject?.Sections.Length == 2 && seen!.Totals is { Stems:1,Notes:144, Candidates:null }
            && seen.Rows[0].Adopted==144 && seen.Rows[1].Candidates==null && File.GetLastWriteTimeUtc(multi)==stamp, "旧v3集計と復元");
        await Open(current,null);
        Check(!Unsaved && sectionProject == null && notes.SequenceEqual(priorNotes), "v3からv2へ");
        StudyJson.Save(HistoryPath,Recent().Append(Here("missing.json")).ToArray());
        picture = "history";
        accept = false;
        await ShowRecentProjectsAsync();
        if (failure != null) throw failure;
        Check(Recent().First()==current && File.Exists(Here("history.png")), "履歴の表示");
        CaptureControl(this, Here("editor.png"));
    }
}
