namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private Func<bool,string?>? testProjectPicker;

    internal async Task ArrangementTestAsync(string directory,bool restore)
    {
        var path=Path.Combine(directory,"練習 239.json");
        var previous=Path.Combine(directory,"最初の保存.json");
        var expected=Path.Combine(directory,"expected.json");
        Size=new(1366,768);
        if(restore)
        {
            if(Recent().FirstOrDefault()!=path || original!=null) throw new InvalidOperationException("履歴または起動時の状態");
            testProjectPicker=save=>save?null:path;
            await ShortcutAsync(Keys.Control|Keys.O);
            var comparison=StudyJson.ReadProject(expected);
            if(Unsaved || !assist.Grid.OriginConfirmed || !notes.SequenceEqual(comparison.Notes) || !assist.Candidates.SequenceEqual(comparison.ChartAssist!.Candidates)
                || bpm.Value!=comparison.Bpm || assist.Grid!=comparison.ChartAssist.Grid || stems.Length!=4 || projectFile!=path)
                throw new InvalidOperationException("再起動後の譜面が一致しません。"+status.Text);
            if(!assistOpen) ShowAssistPanel(vertical:true);
            await Task.Delay(80);
            CaptureControl(this,Path.Combine(directory,"restored.png"));
            var package=await ExportAsync(directory,true);
            StudyJson.Save(Path.Combine(directory,"restored-result.json"),new { package.Path,package.Notes,Candidates=assist.Candidates.Length,package.Verification });
            var relocated=Directory.CreateDirectory(Path.Combine(directory,"別フォルダ")).FullName;
            var copy=Path.Combine(relocated,"移動.json");
            File.Copy(path,copy);
            var prompts=0;
            testMediaPicker=missing=>{ prompts++; return Path.Combine(directory,Path.GetFileName(missing)); };
            await OpenProjectFileAsync(copy);
            if(projectFile!=copy || !Unsaved || prompts!=5 || !notes.SequenceEqual(comparison.Notes)) throw new InvalidOperationException("WAVの再指定 "+status.Text);
            await ShortcutAsync(Keys.Control|Keys.S);
            await OpenProjectFileAsync(copy);
            if(prompts!=5 || Unsaved) throw new InvalidOperationException("再指定した参照の保存");
            song.Text="確認";
            if(!await ConfirmSwitchAsync("切り替え",()=>DialogResult.No) || !Unsaved ||
               !await ConfirmSwitchAsync("切り替え",()=>DialogResult.Yes) || Unsaved || StudyJson.ReadProject(copy).Title!=song.Text)
                throw new InvalidOperationException("未保存の確認");
            return;
        }
        var files=await Task.Run(()=>WriteVerticalFixture(directory,24000,84,239));
        await LoadWavAsync(files[0],false);
        await RegisterWavsAsync(files[1..]);
        ShowAssistPanel(stemId:stems.Single(x=>x.Spec.Path==files[1]).Spec.Id,vertical:true);
        await assistPanel!.ArrangeTestAsync(directory);
        testProjectPicker=save=>save?previous:null;
        await ShortcutAsync(Keys.Control|Keys.S);
        if(Unsaved || !File.Exists(previous)) throw new InvalidOperationException("Ctrl+S "+status.Text);
        await assistPanel.CheckSavedAsync();
        song.Text="再配置テスト";
        if(!Unsaved || await ConfirmSwitchAsync("切り替え",()=>DialogResult.Cancel)) throw new InvalidOperationException("未保存の確認");
        testProjectPicker=save=>save?path:null;
        await ShortcutAsync(Keys.Control|Keys.Shift|Keys.S);
        if(Unsaved || !File.Exists(path) || StudyJson.ReadProject(previous).Title==song.Text) throw new InvalidOperationException("別名保存");
        song.Text="練習 239";
        await ShortcutAsync(Keys.Control|Keys.S);
        if(Unsaved || StudyJson.ReadProject(path).Title!=song.Text) throw new InvalidOperationException("上書き保存");
        StudyJson.Save(expected,CaptureProject());
        CaptureControl(this,Path.Combine(directory,"project-save.png"));
    }

    private async Task ShortcutAsync(Keys key)
    {
        var msg=Message.Create(Handle,0x100,(IntPtr)key,IntPtr.Zero);
        if(!ProcessCmdKey(ref msg,key)) throw new InvalidOperationException("キーが処理されません。"+key);
        await WaitForWorkAsync();
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task CheckSavedAsync()
        {
            await ArrangeAsync(window => window.DialogResult = DialogResult.Cancel);
            if (editor.Unsaved) throw new InvalidOperationException("プレビューだけで変更扱い");
            vertical.Focus();
            await editor.ShortcutAsync(Keys.Control | Keys.Z);
            if (!editor.Unsaved) throw new InvalidOperationException("取り消した配置が保存済み");
            await editor.ShortcutAsync(Keys.Control | Keys.Y);
            if (editor.Unsaved) throw new InvalidOperationException("保存済み配置への復帰");
        }

        internal async Task ArrangeTestAsync(string directory)
        {
            editor.wave.Select(raw.Extent);
            UseWaveRange();
            await AnalyzeAsync();
            if(marks.Length!=239) throw new InvalidOperationException($"候補 {marks.Length}");
            await AdoptAsync(marks.Take(144).Select(x=>x.CandidateId!.Value).ToHashSet());
            if(editor.notes.Length!=144) throw new InvalidOperationException("採用件数");
            var before=editor.notes;
            foreach(var index in new[]{1,3})
            {
                var mark=marks[index];
                var to=vertical.PointFor(mark with { Lane=mark.Lane%5+1 });
                vertical.BeginGesture(vertical.PointFor(mark),MouseButtons.Left,Keys.None);
                vertical.MoveGesture(to);
                vertical.EndGesture(to);
                await editor.WaitForWorkAsync();
            }
            var manual=editor.notes;
            if(before.Zip(manual).Count(x=>x.First.Lane!=x.Second.Lane)!=2) throw new InvalidOperationException("ドラッグ");
            vertical.Focus();
            await editor.ShortcutAsync(Keys.Control|Keys.Z);
            await editor.ShortcutAsync(Keys.Control|Keys.Z);
            if(!editor.notes.SequenceEqual(before)) throw new InvalidOperationException("ドラッグ取り消し");
            await editor.ShortcutAsync(Keys.Control|Keys.Y);
            await editor.ShortcutAsync(Keys.Control|Keys.Shift|Keys.Z);
            if(!editor.notes.SequenceEqual(manual)) throw new InvalidOperationException("再実行");
            var original=editor.assist;
            await ArrangeAsync(window=>{
                CaptureControl(window,Path.Combine(directory,"arrangement.png"));
                window.DialogResult=DialogResult.Cancel;
            });
            if(editor.assist!=original || !editor.notes.SequenceEqual(manual)) throw new InvalidOperationException("プレビューで変更");
            await ArrangeAsync(window=>{
                var controls=window.Controls[0].Controls.Cast<Control>().SelectMany(x=>x.Controls.Cast<Control>()).ToArray();
                controls.OfType<ComboBox>().First().SelectedIndex=2;
                controls.OfType<NumericUpDown>().First().Value=126;
                var confirm=controls.OfType<CheckBox>().Single(x=>x.Text=="第1拍を確認済み");
                confirm.Checked=true;
                controls.OfType<NumericUpDown>().Last().Value=40;
                if(confirm.Checked) throw new InvalidOperationException("第1拍の変更後は再確認が必要です");
                confirm.Checked=true;
                controls.OfType<Button>().Single(x=>x.Text=="別の提案を見る").PerformClick();
                window.Controls[0].Controls.OfType<Panel>().SelectMany(x => x.Controls.OfType<VScrollBar>()).Single().Value = 0;
                CaptureControl(window,Path.Combine(directory,"comparison.png"));
                var apply=controls.OfType<Button>().Single(x=>x.Text=="この配置を採用");
                if(apply.Enabled) apply.PerformClick(); else window.Close();
            });
            var changed=editor.notes;
            if(changed.SequenceEqual(manual) || changed[1]!=manual[1] || changed[3]!=manual[3] || editor.bpm.Value!=126 || !editor.assist.Grid.OriginConfirmed)
                throw new InvalidOperationException("適用・手動保護 "+feedback.Text);
            vertical.Focus();
            await editor.ShortcutAsync(Keys.Control|Keys.Z);
            if(!editor.notes.SequenceEqual(manual) || !editor.assist.Candidates.SequenceEqual(original.Candidates) || editor.assist.Grid!=original.Grid)
                throw new InvalidOperationException("提案の一括取り消し");
            CaptureControl(editor,Path.Combine(directory,"undo.png"));
            await editor.ShortcutAsync(Keys.Control|Keys.Y);
            if(!editor.notes.SequenceEqual(changed)) throw new InvalidOperationException("再配置のやり直し");
        }
    }
}
