namespace RhythmAudioLab.Editor;
internal sealed partial class EditorForm
{
    internal async Task LifecycleTestAsync(string folder)
    {
        string At(string name)=>Path.Combine(folder,name);
        var checks=new List<string>();
        void Check(bool ok,string label)
        {
            if(!ok)throw new InvalidOperationException(label+" / "+status.Text);
            checks.Add(label);
        }
        var errors=new List<string>();
        Application.ThreadException+=(_,e)=>{errors.Add(e.Exception.ToString());File.AppendAllText(At("events.txt"),e.Exception+"\n");};
        Size=new(1366,768);
        string? promptIssue=null;
        Action<Form> Pick(DialogResult answer,bool savedProject=false,string? screenshot=null)=>dialog=>dialog.BeginInvoke(()=>
        {
            var buttons=dialog.Controls[0].Controls.OfType<FlowLayoutPanel>().Single().Controls.OfType<Button>().ToArray();
            var expected=savedProject ? new[]{"新規作成","キャンセル"} : new[]{"保存して新規作成","保存せず新規作成","キャンセル"};
            if(!buttons.Select(button=>button.Text).SequenceEqual(expected)
               || dialog.AcceptButton!=buttons[^1] || dialog.CancelButton!=buttons[^1])
                promptIssue=string.Join(" / ",buttons.Select(button=>button.Text));
            if(screenshot!=null) CaptureControl(dialog,At(screenshot));
            buttons.Single(button=>button.DialogResult==answer).PerformClick();
        });
        bool shown=false;
        await NewProjectAsync(dialog=>{shown=true; dialog.DialogResult=DialogResult.Cancel;});
        Check(!shown && currentStage==0,"empty project needs no confirmation");
        string input=At("../v952c/saved.ralproj.json");
        var copy=At("input.ralproj.json");
        File.Copy(input,copy);
        testProjectPicker=_=>null;
        var fingerprint=WebReplay.Fingerprint(input);
        var sample=Path.GetFullPath(At("../../../_sample_wav"));
        var files=Directory.GetFiles(sample,"1_*.wav").Order().ToArray();
        var hashes=files.Append(Path.Combine(sample,"LazySong.wav")).ToDictionary(f=>f,WebReplay.Fingerprint);
        await WorkAsync("原曲",()=>LoadWavAsync(Path.Combine(sample,"LazySong.wav"),false));
        await WorkAsync("音源",()=>RegisterWavsAsync(files));
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        assistPanel!.StartSourcesTest();
        var options=new BuilderOptions(stems.Select(s=>s.Spec.Id).ToArray(),1,0,bpm.Value);
        var built=await Task.Run(()=>ChartBuilder.Materialize(ChartBuilder.Build(original!,stems,assist,notes,nextNoteId,options),original!,stems));
        await WorkAsync("採用",()=>ApplyAssistAsync(built.State,chart:built.Notes,newId:built.NextId));
        Check(assist.Candidates.Length>0,"candidates "+assist.Candidates.Length);
        Check(stems.Length==4 && notes.Length>0 && original!=null,"4 parts + adopted "+notes.Length);
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        assistPanel!.StartSourcesTest();
        await Task.Delay(300);
        var saved=At("work.ralproj.json");
        Check(await SaveProjectFileAsync(saved),"save before export");
        var snapshot=CurrentVersion;
        var savedUndo=assistUndo.Count;
        await NewProjectAsync(Pick(DialogResult.Cancel,true,"confirm-saved.png"));
        Check(!Unsaved && CurrentVersion==snapshot && projectFile==saved && savedUndo==assistUndo.Count && File.Exists(At("confirm-saved.png")),"cancel saved project");
        var generate=PrepareExport(true);
        var exported=await Task.Run(()=>WebOutput.Write(folder,WebFormat.Zip,dir=>generate(dir,default),r=>r.Path));
        using(var done=ExportComplete(exported.Files))
        {
            done.Shown+=(_,_)=>done.BeginInvoke(()=>
            {
                CaptureControl(done,At("export.png"));
                var prepare=done.Controls.OfType<FlowLayoutPanel>().SelectMany(row=>row.Controls.OfType<Button>())
                    .Single(b=>b.Text=="GitHub Pages用に準備…");
                using var inspect=new System.Windows.Forms.Timer{Interval=150};
                inspect.Tick+=(_,_)=>{
                    if(Application.OpenForms.OfType<PagesDialog>().FirstOrDefault() is not {} dialog) return;
                    inspect.Stop();
                    CaptureControl(dialog,At("pages.png"));
                    dialog.Close();
                };
                inspect.Start();
                prepare.PerformClick();
                done.Close();
            });
            done.ShowDialog(this);
        }
        Check(File.Exists(exported.Files.Zip) && File.Exists(At("pages.png")),"ZIP / Pages dialog");
        var onDisk=WebReplay.Fingerprint(saved);
        CaptureControl(this,At("new-button.png"));
        song.Text="未保存の曲名";
        await StartPlaybackAsync(PreviewMode.Original,new FrameRange(0,original!.Rate));
        Check(output.Active,"original started");
        StopPlayback();
        Check(!output.Active,"stopped before add");
        var old=CurrentVersion;
        var undo=assistUndo.Count;
        await WorkAsync("追加失敗",()=>RegisterWavsAsync([copy]));
        Check(CurrentVersion==old && assistUndo.Count==undo && Unsaved,"invalid WAV leaves chart and undo intact");
        await WorkAsync("キャンセル",()=>CommitAddedStemsAsync(stems,null,new CancellationToken(true),null));
        Check(CurrentVersion==old && assistUndo.Count==undo && Unsaved,"cancelled import leaves chart intact");
        foreach(var group in new[]{"Other","Drums"})
        {
            var stem=stems.First(s=>s.Spec.Name.Contains(group,StringComparison.OrdinalIgnoreCase));
            assistPanel.ChooseColumn(stem.Spec.Id);
            SelectList(notes[^1].Id);
            var path=At(group+"-extra.wav");
            File.Copy(stem.Spec.Path!,path);
            int count=stems.Length;
            var states=assist;
            var chart=notes;
            await WorkAsync("追加",()=>RegisterWavsAsync([path]));
            await Task.Delay(300);
            Check(errors.Count==0 && stems.Length==count+1 && assistPanel.SourceCount==stems.Length && chart.SequenceEqual(notes)&&states==assist,group+" add");
            CaptureControl(this,At("after-"+group+".png"));
            Check(FocusedStem?.Spec.Id==stem.Spec.Id,group+" focus / "+FocusedStem?.Spec.Name);
            Check(assistUndo.Count==undo+1 && Unsaved && song.Text=="未保存の曲名",group+" preserves undo + unsaved");
            await WorkAsync("Undo",()=>TravelAssistAsync(true));
            Check(stems.Length==count && chart.SequenceEqual(notes) && assist==states && assistPanel.SourceCount==count,"undo "+group);
            await WorkAsync("Redo",()=>TravelAssistAsync(false));
            Check(stems.Length==count+1 && chart.SequenceEqual(notes) && assist==states && assistPanel.SourceCount==count+1,"redo "+group);
            undo=assistUndo.Count;
        }
        var before=CurrentVersion;
        await NewProjectAsync(Pick(DialogResult.Cancel,screenshot:"confirm.png"));
        Check(CurrentVersion==before && Unsaved,"cancel new");
        await NewProjectAsync(Pick(DialogResult.Yes));
        Check(CurrentVersion==before && Unsaved && projectFile==saved,"save picker cancel keeps changes");
        testProjectPicker=_=>At("bad.wav");
        await NewProjectAsync(Pick(DialogResult.Yes));
        Check(CurrentVersion==before && Unsaved,"save failure keeps changes");
        testProjectPicker=_=>saved;
        await NewProjectAsync(Pick(DialogResult.Yes));
        Check(CurrentVersion==before && Unsaved && WebReplay.Fingerprint(saved)==onDisk,"existing file protected");
        var next=At("added.ralproj.json");
        testProjectPicker=_=>next;
        var expected=notes;
        var expectedAssist=System.Text.Json.JsonSerializer.Serialize(assist);
        await NewProjectAsync(Pick(DialogResult.Yes));
        void Blank(string label)=>Check(original==null && stems.Length==0 && notes.Length==0 && assistPanel==null &&
            assist.Candidates.Length==0 && projectFile==null && !Unsaved && assistUndo.Count==0 && currentStage==0 &&
            previewMix==null && mix==null && stemPicker.Items.Count==0 && noteList.Items.Count==0 && !output.Active,label);
        Blank("save separately and create");
        CaptureControl(this,At("empty.png"));
        await OpenProjectFileAsync(next);
        Check(notes.SequenceEqual(expected) && stems.Length==6 && System.Text.Json.JsonSerializer.Serialize(assist)==expectedAssist && !Unsaved,"restored 6 stems + chart, reasons and classification");
        var starting=StartPlaybackAsync(PreviewMode.Original);
        using(var answer=new System.Windows.Forms.Timer { Interval=50 })
        {
            var confirmed=false;
            answer.Tick+=(_,_)=>{
                if(Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Owner==this && f.Text=="新規プロジェクト") is not {} dialog) return;
                answer.Stop();
                confirmed=true;
                Pick(DialogResult.No,true)(dialog);
            };
            answer.Start();
            Check(TryEditingCommand(Keys.Control|Keys.N,false) && confirmed,"Ctrl+N asks before closing saved project");
        }
        await starting;
        for(int i=0;i<100 && busy;i++)await Task.Delay(40);
        Blank("saved to new while preparing audio");
        await WorkAsync("分離音源だけ",()=>RegisterWavsAsync(files[..1]));
        await NewProjectAsync(Pick(DialogResult.Cancel));
        Check(stems.Length==1 && original==null,"cancel when only a stem exists");
        await NewProjectAsync(Pick(DialogResult.No));
        Blank("discard stem without original");
        await WorkAsync("open",()=>LoadWavAsync(Path.Combine(sample,"LazySong.wav"),false));
        await WorkAsync("add",()=>RegisterWavsAsync(files));
        ShowAssistPanel(vertical:true);
        var rebuild=await Task.Run(()=>ChartBuilder.Materialize(ChartBuilder.Build(original!,stems,assist,notes,nextNoteId,new(stems.Select(s=>s.Spec.Id).ToArray(),1,0,120)),original!,stems));
        await WorkAsync("build",()=>ApplyAssistAsync(rebuild.State,chart:rebuild.Notes,newId:rebuild.NextId));
        Check(notes.Length==expected.Length && assistPanel!=null,"new project WAV and automatic chart");
        await NewProjectAsync(Pick(DialogResult.No));
        Blank("discard unsaved");
        await OpenProjectFileAsync(saved);
        Check(stems.Length==4 && notes.Length==expected.Length && !Unsaved,"reopen original project");
        Check(WebReplay.Fingerprint(saved)==onDisk && WebReplay.Fingerprint(input)==fingerprint && hashes.All(p=>WebReplay.Fingerprint(p.Key)==p.Value),"unchanged WAV + project");
        // Exercise registration against a shared v3 library without mutating its audio sources.
        var shared=SectionProject.Create(hashes.Keys.Last(),files[..2]).Add("A",0,44100).Add("B",88200,132300);
        var progress=new Progress<string>();
        await WorkAsync("v3",()=>OpenSectionAsync(shared,progress,default));
        await WorkAsync("v3 add",()=>RegisterSharedStemsAsync(files[2..],progress,default));
        Check(sectionProject?.Media.Length==4 && stems.Length==4 && sectionProject.Sections.All(s=>s.State.Stems!.Length==4),"v3 shared add");
        await WorkAsync("Undo",()=>TravelAssistAsync(true));
        Check(sectionProject?.Media.Length==2 && stems.Length==2,"v3 undo");
        await WorkAsync("Redo",()=>TravelAssistAsync(false));
        Check(sectionProject?.Media.Length==4 && stems.Length==4 && await SaveProjectFileAsync(At("v3.json")),"v3 redo + save");
        await OpenProjectFileAsync(At("v3.json"));
        Check(sectionProject?.Sections.Length==2 && stems.Length==4 && !Unsaved,"v3 reload");
        await NewProjectAsync(Pick(DialogResult.Cancel,true));
        Check(sectionProject?.Sections.Length==2 && !Unsaved && promptIssue==null,"v2/v3 button choices and Cancel default "+promptIssue);
        await OpenProjectFileAsync(saved);
        await WorkAsync("再追加",()=>RegisterWavsAsync([At("Other-extra.wav")]));
        Check(Unsaved && stems.Length==5,"stem library change marks saved project dirty");
        await WorkAsync("Undo",()=>TravelAssistAsync(true));
        Check(!Unsaved,"Undo to saved stem library restores clean state");
        Check(errors.Count==0,"no UI thread exceptions");
        StudyJson.Save(At("checks.json"),checks);
    }
}
