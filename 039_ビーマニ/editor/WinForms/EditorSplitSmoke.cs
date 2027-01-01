namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    async Task SplitChecks(string folder,Action<bool,string> check)
    {
        var old=notes;var prior=assist.Candidates;
        AudioTrack[] pcm;
        try{pcm=await assistPanel!.ExerciseSplit(folder,check);}
        finally{if(assistPanel!.Cutting)await assistPanel.AbortClipTest();}
        var updated=notes;var final=assist.Candidates;
        check(notes.Length==3 && notes[0].Id==old[0].Id && notes[0].Start==old[0].Start && notes[0].Lane==old[0].Lane &&
            final.Single(c=>c.SplitFromId==prior[0].Id).Lane==3 && final.Count(c=>c.ManualCreated && c.Edited)==2,"A preserved, B and manual adopted");
        check(mix!.Compare(original!.Extent).MaxAbsoluteError<1e-6,"auto reconstruction error <1e-6");
        foreach(var sound in pcm)check(mix.Clips.Any(c=>c.Audio.Samples.SequenceEqual(sound.Samples)),"preview matches key "+sound.Frames);
        Activate();await Task.Delay(150);
        check(TryEditingCommand(Keys.Control|Keys.Z,false),"Undo routed");await WaitForWorkAsync();
        check(notes.SequenceEqual(old)&&assist.Candidates.SequenceEqual(prior),"Undo restores one note");
        check(TryEditingCommand(Keys.Control|Keys.Y,false),"Redo routed");await WaitForWorkAsync();
        check(notes.SequenceEqual(updated)&&assist.Candidates.SequenceEqual(final),"Redo IDs and cuts");
        var path=Path.Combine(folder,"split.ralproj.json");
        StudyJson.Save(path,StudyJson.RelativePaths(path,CaptureProject()));
        await RestoreProjectAsync(path);
        check(notes.SequenceEqual(updated)&&assist.Candidates.SequenceEqual(final),"save reload");
        var generate=PrepareExport(true);
        var output=WebOutput.Write(folder,WebFormat.Zip,dir=>generate(dir,default),r=>r.Path);
        WebOutput.WithFolder(output.Files.Zip!,dir=>{
            var data=PlayerPackage.ReadAndValidate(dir);
            check(data.Notes.Length==3,"ZIP note count");
            foreach(var sound in pcm)
                check(data.Notes.Any(n=>{
                    var k=data.KeySounds.Single(k=>k.Id==n.KeySoundId);
                    var wave=WaveFiles.Read(Path.Combine(dir,k.File));
                    return wave.Frames==sound.Frames && wave.Samples.Zip(sound.Samples,(a,b)=>Math.Abs(a-b)).Max()<.00007;
                }),"ZIP PCM "+sound.Frames);
            return true;
        });
        await assistPanel.DetectForAssignment();
        check(final.Where(n=>n.ManualCreated).All(n=>assist.Candidates.Contains(n)) && assist.Candidates.Length==6,"reanalysis protects manual without duplicates");
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task EmptySourceTest(Action<bool,string> check)
        {
            BeginCuts();
            try
            {
                check(Cutting && StageNote(false,9600,null) && PrepareCuts().State.Candidates.Single().Lane==0,"manual before analysis, pending");
                DiscardCuts();
            }
            finally{if(Cutting)await AbortClipTest();}
        }

        internal async Task<AudioTrack[]> ExerciseSplit(string folder,Action<bool,string> check)
        {
            void Shot(string name){editor.Refresh();CaptureControl(editor,Path.Combine(folder,name+".png"));}
            Reload();SelectCandidate(editor.assist.Candidates[0].Id);
            await Task.Delay(120);
            vertical.Focus();
            await editor.ShortcutAsync(Keys.F11);await Task.Delay(600);
            check(trial.Diagnostics?.Saw("first-nonzero-pcm")==true,"normal F11");
            BeginCuts();await Task.Delay(160);
            cutHost!.SplitterDistance=(int)(cutHost.Width*.44);
            var initial=editor.assist;
            async Task<AudioTrack> Hear(string name)
            {
                clipWave.Focus();
                var sound=CutAudio(true);
                await editor.ShortcutAsync(Keys.F11);await Task.Delay(280);
                check(trial.Diagnostics?.Saw("first-nonzero-pcm")==true && cutStatus.Text.Contains(Ms(sound.Frames)),name+" F11 "+sound.Frames);
                WaveFiles.WritePcm16(Path.Combine(folder,name+".wav"),sound,1);
                return sound;
            }
            Shot("original");var full=await Hear("full");
            check(!StageNote(true,23999,null) && drafts.Count==0,"reject too short");
            toCut.Value=.49m;check((await Hear("draft")).Frames==14400,"temporary end");CancelCurrent();
            clipWave.DragForTest(clipWave.X(clipWave.Marker),clipWave.X(16800),10);
            check(Math.Abs(clipWave.Marker-16800)<60,"marker drag");
            marker.Value=.35m;MoveMarker(16800);Shot("marker");
            split.PerformClick();Shot("ranges");
            check(added.Count==1 && Draft.Lane==0 && Nearby(16800,false).Length==1,"unassigned, duplicate detected");
            CancelCurrent();check(drafts.Count==0 && Draft.Cut.Length==14880,"cancel split");
            MoveMarker(16800);split.PerformClick();
            check(partInfo.Text.Contains("KEY未指定") && PrepareCuts().Notes.Length==1,"unassigned remains pending with reason");
            for(int lane=1;lane<=6;lane++)
            {
                keyBox.SelectedIndex=lane;
                holdClip.PerformClick();
                var held=PrepareCuts();
                check(held.Notes.Length==1 && held.State.Candidates.Single(c=>c.Id==Draft.Id) is {Status:CandidateStatus.Pending} pending && pending.Lane==lane,"hold lane "+lane);
                takeClip.PerformClick();
                var test=PrepareCuts();
                check(test.Notes.Length==2 && test.Notes[1].Lane==lane && test.State.Candidates.Single(c=>c.Id==Draft.Id).Status==CandidateStatus.Adopted,"adopt lane "+lane);
            }
            keyBox.SelectedIndex=3;takeClip.PerformClick();
            Shot("key");partA.PerformClick();var a=await Hear("A");Shot("partA");
            partB.PerformClick();var b=await Hear("B");Shot("partB");
            check(a.Frames==7200 && b.Frames==7200 && full.Samples.Skip(7680).Max()>.3 && a.Samples.Skip(5000).All(x=>x==0) && b.Samples.Max()>.3,"A excludes B, B retained");
            var two=PrepareCuts();
            check(two.Notes.Length==2,"two independent notes");
            fromCut.Value=.245m;
            riseBox.Value=2;
            judgeBox.Value=.355m;
            var overlap=PrepareCuts();
            var refMix=Reconstructor.BuildStems(raw,editor.stems,false,overlap.Notes,editor.applied.Levels);
            check(refMix.Clips.Single(c=>c.Note.Start==17040).Audio.Samples.SequenceEqual(CutAudio(true).Samples) && Draft.Onset==16800 && Draft.FadeIn==96,"overlap PCM, preroll and independent judge");
            fromCut.Value=.350m;riseBox.Value=1;judgeBox.Value=.350m;
            check(StageNote(false,43200,null),"manual stage");CancelCurrent();
            check(added.Count==1,"cancel manual");
            var reuse=Nearby(72000,false).Single();
            check(StageNote(false,72000,reuse)&&current==reuse&&added.Count==1,"reuse existing instead of duplicate");
            ChooseCut(originals[splits.Single().B]);
            MoveMarker(43200);RequestNew(false);keyBox.SelectedIndex=6;
            var manual=await Hear("manual");Shot("multiple");
            check(editor.assist==initial && editor.notes.Length==1 && drafts.Count==3,"drafts isolated");
            using var timer=new System.Windows.Forms.Timer{Interval=210};
            var result=DialogResult.Cancel;
            timer.Tick+=(_,_)=>{
                var f=Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Modal && f.Text.StartsWith("切り出し編集"));
                if(f==null)return;
                timer.Stop();CaptureControl(f,Path.Combine(folder,"confirm.png"));f.DialogResult=result;
            };
            timer.Start();check(!await EndCutsAsync(true)&&editor.assist==initial,"cancel confirmation");
            result=DialogResult.OK;timer.Start();
            check(await EndCutsAsync(true),"apply all "+cutStatus.Text);Shot("applied");
            return [a,b,manual];
        }
    }
}
