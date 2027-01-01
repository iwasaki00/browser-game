namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task ClipTestAsync(string folder,bool splitting=false)
    {
        Size=new(1366,810);
        var log=new List<string>();
        string PathOf(string name)=>Path.Combine(folder,name);
        void Check(bool result,string text)
        {
            if(!result)throw new Exception(text+" / "+status.Text);
            log.Add(text);
            File.WriteAllLines(PathOf("check.txt"),log);
        }
        const int hz=48000;
        var samples=new float[hz*4];
        foreach(int onset in new[]{9600,16800,43200,72000,105600,141600})
            for(int i=0;i<3600;i++)samples[onset+i]=(float)(.35*Math.Sin(2*Math.PI*(onset==16800?880:440)*i/hz));
        var paths=new[]{PathOf("source.wav"),PathOf("Drums.wav")};
        foreach(var p in paths)WaveFiles.WritePcm16(p,new("signals",hz,1,samples),1);
        var hashes=paths.Select(WebReplay.Fingerprint).ToArray();
        await LoadWavAsync(paths[0],false);
        await RegisterWavsAsync([paths[1]]);
        song.Text="切り出し試験";
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        if(splitting)await assistPanel!.EmptySourceTest(Check);
        await assistPanel!.DetectForAssignment();
        Check(Simple && assist.Candidates.Length==6,"6 signal onsets in simple mode");
        var arr=assist.Candidates.ToArray();
        arr[0]=arr[0] with {Cut=new(9120,24000)};
        arr[2]=arr[2] with {Status=CandidateStatus.Excluded};
        if(splitting)arr=arr.Where((_,i)=>i!=1&&i!=2).ToArray();
        var adopted=ChartAssist.Adopt(assist with {Candidates=arr},notes,splitting?new HashSet<int>{arr[0].Id}:new HashSet<int>{arr[0].Id,arr[3].Id},nextNoteId,AssistSources(),original!);
        await ApplyAssistAsync(adopted.State,chart:adopted.Notes,newId:adopted.NextId);
        if(splitting){await SplitChecks(folder,Check);Check(paths.Select(WebReplay.Fingerprint).SequenceEqual(hashes),"both WAV hashes unchanged");return;}
        var prior=assist;var old=notes;
        AudioTrack pcm;
        try{pcm=await assistPanel.ExerciseCuts(folder,Check);}
        finally{if(assistPanel.Cutting)await assistPanel.AbortClipTest();}
        Check(notes.Select(n=>(n.Start,n.Lane)).SequenceEqual(old.Select(n=>(n.Start,n.Lane))) && notes[1]==old[1],"judge, lanes, unrelated note unchanged");
        Check(assist.Candidates.Take(3).All(n=>n.Edited) && assist.Candidates.Select(n=>n.Status).SequenceEqual(prior.Candidates.Select(n=>n.Status)),"edited flags and statuses");
        var updated=notes;var final=assist.Candidates;
        Check(mix!.Clips.First(c=>c.Note.Id==notes[0].Id).Audio.Samples.SequenceEqual(pcm.Samples) && mix.Compare(original!.Extent).MaxAbsoluteError<1e-6,"preview = final key PCM, auto error below 1e-6");
        Activate();await Task.Delay(120);
        if(EditingInput())throw new Exception("Edit still focused "+ActiveControl+" "+assistPanel.ActiveControl);
        Check(TryEditingCommand(Keys.Control|Keys.Z,false),"Ctrl+Z routed");await WaitForWorkAsync();
        Check(notes.SequenceEqual(old) && assist.Candidates.SequenceEqual(prior.Candidates),"single Undo");
        Check(TryEditingCommand(Keys.Control|Keys.Y,false),"Ctrl+Y routed");await WaitForWorkAsync();
        Check(notes.SequenceEqual(updated) && assist.Candidates.SequenceEqual(final),"single Redo");
        var save=PathOf("fixture.ralproj.json");
        StudyJson.Save(save,StudyJson.RelativePaths(save,CaptureProject()));
        await RestoreProjectAsync(save);
        Check(notes.SequenceEqual(updated) && assist.Candidates.SequenceEqual(final),"project reload");
        var generate=PrepareExport(true);
        var output=WebOutput.Write(folder,WebFormat.Zip,dir=>generate(dir,default),r=>r.Path);
        var key=WebOutput.WithFolder(output.Files.Zip!,dir=>{
            var data=PlayerPackage.ReadAndValidate(dir);
            var file=data.KeySounds.Single(k=>k.Id==data.Notes[0].KeySoundId);
            return WaveFiles.Read(Path.Combine(dir,file.File));
        });
        Check(key.Frames==pcm.Frames && key.Samples.Zip(pcm.Samples,(a,b)=>Math.Abs(a-b)).Max()<.00007,"ZIP readback matches PCM16, frames="+key.Frames);
        Check(paths.Select(WebReplay.Fingerprint).SequenceEqual(hashes),"both WAV hashes unchanged");
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task AbortClipTest(){drafts.Clear();await EndCutsAsync();}
        internal async Task<AudioTrack> ExerciseCuts(string folder,Action<bool,string> check)
        {
            void Shot(string name){editor.Refresh();CaptureControl(editor,Path.Combine(folder,name+".png"));}
            Reload();SelectCandidate(editor.assist.Candidates[0].Id);
            await Task.Delay(180);
            Shot("normal");
            var prior=editor.assist;
            BeginCuts();
            await Task.Delay(200);
            check(Cutting && cutHost!.Parent==editor && clipWave.Visible && clipWave.Height>100 && clipWave.Width>250 && vertical.Visible,"inline size "+clipWave.Size+" notes "+vertical.Size);
            Shot("overlap");
            var savedSize=editor.Size;
            var minimum=editor.MinimumSize;
            editor.MinimumSize=new Size(720,540);
            editor.Size=new Size(800,650);
            await Task.Delay(100);
            check(cutHost!.Orientation==Orientation.Horizontal && vertical.Height>100 && clipWave.Width>300,"compact stacked layout");
            Shot("compact");
            editor.MinimumSize=minimum;editor.Size=savedSize;
            await Task.Delay(100);
            cutHost!.SplitterDistance=(int)(cutHost.Width*.40);
            clipWave.Zoom(.86);
            Shot("expanded");
            check(trim.Enabled && cutWarn.Text.Contains("可能性"),"overlap warning");
            var before=CutAudio(false);
            WaveFiles.WritePcm16(Path.Combine(folder,"before.wav"),before,1);
            await HearCutAsync(false);await Task.Delay(300);
            check(trial.Diagnostics?.Saw("first-nonzero-pcm")==true,"before audible PCM supplied");
            clipWave.DragForTest(clipWave.X(9120),clipWave.X(8800));
            check(Draft.Cut.Start<9120,"left drag");
            hearOnRelease.Checked=true;
            clipWave.DragForTest(clipWave.X(24000),clipWave.X(20000));
            await Task.Delay(350);
            check(Draft.Cut.End<24000 && trial.Diagnostics?.Saw("first-nonzero-pcm")==true,"right drag and release audition");
            fromCut.Value=.190m;
            trim.PerformClick();
            fadeChoice.SelectedIndex=2;
            var first=Draft;
            var after=CutAudio(true);
            WaveFiles.WritePcm16(Path.Combine(folder,"after.wav"),after,1);
            var b=before.Samples.Skip(16800-9120).Max(x=>Math.Abs(x));
            check(b>.3 && after.Frames==NextOnset-480-9120 && after.Frames<7680 && after.Samples.Max(x=>Math.Abs(x))>.3 && first.FadeOut==192 && !first.Overlap,"B peak "+b+"; "+first.Cut+" detected B "+NextOnset+" fade "+first.FadeOut+"; 0.190 to ~0.340, A retained, B outside clip, fade 4ms");
            await HearCutAsync(true);
            await Task.Delay(300);
            check(trial.Diagnostics?.Saw("first-nonzero-pcm")==true,"after PCM supplied");
            Shot("trimmed");
            vertical.BeginGesture(vertical.PointFor(marks.Single(m=>m.CandidateId==order[1].Id)),MouseButtons.Left,Keys.None);
            check(current==order[1],"chart click switched waveform");fromCut.Value+=.001m;
            Shot("second");
            StepCut(1);toCut.Value+=.001m;
            Shot("third");
            StepCut(-1);StepCut(-1);
            check(Draft==first && drafts.Count==3 && editor.assist==prior,"drafts survive switch, no project changes");
            Shot("multiple");
            using var answer=new System.Windows.Forms.Timer{Interval=200};
            var decision=DialogResult.OK;
            answer.Tick+=(_,_)=>{
                var form=Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Modal && f.Text.StartsWith("切り出し編集"));
                if(form==null)return;
                answer.Stop();
                CaptureControl(form,Path.Combine(folder,decision==DialogResult.OK?"confirm.png":"exit.png"));
                form.DialogResult=decision;
            };
            answer.Start();
            check(await EndCutsAsync(true),"committed 3");
            Shot("applied");
            BeginCuts();toCut.Value+=.001m;
            decision=DialogResult.Cancel;answer.Start();
            check(!await EndCutsAsync() && drafts.Count==1,"continue editing preserves draft");
            decision=DialogResult.No;answer.Start();
            check(await EndCutsAsync() && drafts.Count==0,"discard and exit");
            return after;
        }
    }
}
