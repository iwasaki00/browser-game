namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task AdoptionTestAsync(string folder)
    {
        Size=new(1366,810);
        void Check(bool ok,string text)
        {
            if(!ok)throw new Exception(text+" / "+status.Text);
            File.AppendAllText(Path.Combine(folder,"check.txt"),text+Environment.NewLine);
        }
        const int rate=44100;
        var signal=new float[rate*90*2];
        for(int i=0;i<signal.Length/2;i++)signal[i*2]=signal[i*2+1]=(float)(.18*Math.Sin(2*Math.PI*180*i/rate));
        string[] paths=[Path.Combine(folder,"original.wav"),Path.Combine(folder,"Bass.wav")];
        foreach(var path in paths)WaveFiles.WritePcm16(path,new("tone",rate,2,signal),1);
        var hashes=paths.Select(WebReplay.Fingerprint).ToArray();
        await LoadWavAsync(paths[0],false);
        await RegisterWavsAsync([paths[1]]);
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        song.Text="Bass 860";
        var stem=stems[0];var offset=stem.Aligned!.OffsetFrames;
        var run=new AnalysisRun(1,stem.Spec.Id,offset,new(original!.Extent),DateTimeOffset.Now,860);
        AssistState Fixture(int ms)=>AssistState.Empty with {Runs=[run],Candidates=Enumerable.Range(0,860).Select(i=>{
            int at=(i+1)*4410;
            return new NoteCandidate(i+1,stem.Spec.Id,offset,1,at,new(at,at+rate*ms/1000),1,i%5+1,at,44,441,false,false);
        }).ToArray()};
        assist=Fixture(800);RefreshAssist();
        await assistPanel!.CheckBass(folder,Check,true);
        assist=Fixture(200);RefreshAssist();
        var plan=PrepareAdoption(assist.Candidates.Take(100).Select(c=>c.Id).ToHashSet());
        Check(plan.Notes.Length==100 && notes.Length==0,"100 clips / 20s within old limit, preflight isolated");
        Check(new ClipCapacity(2001,rate,rate,2).Limit?.Contains("ノート数")==true,"2001 notes blocked independently");
        await assistPanel.CheckBass(folder,Check,false);
        var appliedNotes=notes;var candidates=assist.Candidates;
        var cap=ClipCapacity.Measure(notes,original);
        Check(cap.Frames>90L*rate && cap.Limit==null,cap.Summary+" (old check: count OK, total >90s)");
        Check(mix!.Clips.Count==731 && mix.Clips.All(c=>c.HasAssignedAudio && c.Audio.Frames==8820 && c.Audio.Samples.Any(x=>Math.Abs(x)>.01)),"731 audible PCM clips");
        Check(mix.Compare(original.Extent).MaxAbsoluteError<1e-6,"reconstruction error <1e-6");
        await TravelAssistAsync(true);
        Check(notes.Length==0 && assist.Candidates.All(c=>c.Status==CandidateStatus.Pending),"undo 0/860");
        await TravelAssistAsync(false);
        Check(notes.SequenceEqual(appliedNotes)&&assist.Candidates.SequenceEqual(candidates),"redo 731/129");
        var save=Path.Combine(folder,"bass.ralproj.json");
        StudyJson.Save(save,StudyJson.RelativePaths(save,CaptureProject()));
        await RestoreProjectAsync(save);
        Check(notes.SequenceEqual(appliedNotes)&&assist.Candidates.SequenceEqual(candidates)&&mix!.Clips.Count==731,"reload 731/129 with clips");
        var generate=PrepareExport(true);
        var output=WebOutput.Write(folder,WebFormat.Zip,dir=>generate(dir,default),r=>r.Path);
        WebOutput.WithFolder(output.Files.Zip!,dir=>{
            var data=PlayerPackage.ReadAndValidate(dir);
            Check(data.Notes.Length==731 && data.KeySounds.Length==731 && data.Notes.All(n=>n.SliceLengthSamples==8820),"ZIP 731 notes and 731 complete key sounds");
            return true;
        });
        // Recreate a v0.9.5.13 split with an unassigned B on a fresh test copy.
        var fixture=Fixture(200);
        var a=fixture.Candidates[0];
        var b=a with{Id=861,Onset=rate*15/100,Judge=rate*15/100,Cut=new(rate*15/100,rate*19/100),
            Lane=0,ManualCreated=true,SplitFromId=a.Id,Edited=true};
        fixture=fixture with{Candidates=[a with{Cut=new(a.Onset,rate*14/100),Edited=true},b,..fixture.Candidates.Skip(1)]};
        var first=ChartAssist.Adopt(fixture,[],new HashSet<int>{a.Id},1,AssistSources(),original);
        await ApplyAssistAsync(first.State,chart:first.Notes,newId:first.NextId);
        var pendingPath=Path.Combine(folder,"pending.ralproj.json");
        StudyJson.Save(pendingPath,StudyJson.RelativePaths(pendingPath,CaptureProject()));
        await RestoreProjectAsync(pendingPath);
        Check(notes.Length==1 && assist.Candidates.Count(n=>n.Status==CandidateStatus.Pending)==860,"reload legacy-style 1/860");
        try{await assistPanel!.RecoverB(folder,Check);}
        finally{if(assistPanel!.Cutting)await assistPanel.AbortClipTest();}
        Check(notes.Length==2 && notes[0]==first.Notes[0] && notes[1].Lane==2 && assist.Candidates.Count(n=>n.Status==CandidateStatus.Pending)==859,"B repaired: 2/859, A unchanged");
        Check(paths.Select(WebReplay.Fingerprint).SequenceEqual(hashes),"WAV hashes unchanged");
    }
    private sealed partial class ChartAssistPanel
    {
        internal async Task RecoverB(string folder,Action<bool,string> check)
        {
            Reload();SelectCandidate(861);BeginCuts();
            check(current?.Id==861 && keyBox.Enabled && Draft.Lane==0,"saved B editable");
            takeClip.PerformClick();
            check(takeClips.Count==0 && cutStatus.Text.Contains("KEY未指定"),"missing KEY guidance");
            keyBox.DroppedDown=false;keyBox.SelectedIndex=2;
            takeClip.PerformClick();
            check(takeClips.Contains(861),"explicit B adoption");
            editor.Refresh();CaptureControl(editor,Path.Combine(folder,"recovered.png"));
            using var timer=new System.Windows.Forms.Timer{Interval=200};
            timer.Tick+=(_,_)=>{
                var f=Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Modal && f.Text.StartsWith("切り出し編集"));
                if(f==null)return;
                timer.Stop();f.DialogResult=DialogResult.OK;
            };
            timer.Start();check(await EndCutsAsync(true),"confirm saved B "+cutStatus.Text);
            check(counts.Text.Contains("採用 2 / 保留 859"),counts.Text);
        }
        internal async Task CheckBass(string folder,Action<bool,string> check,bool over)
        {
            Reload();density.SelectedIndex=2;ShowSuggestions();
            check(suggestions.Count==731 && visibleCandidates.Count==860,"860 candidates / 731 real suggestions");
            bool confirmed=false;
            await AdoptSuggestionsAsync(count=>{confirmed=true;return count==731;});
            if(over)
            {
                check(!confirmed && editor.notes.Length==0 && editor.assist.Candidates.All(n=>n.Status==CandidateStatus.Pending)
                    && feedback.Text.Contains("メモリ") && feedback.Text.Contains("731"),feedback.Text);
                return;
            }
            check(confirmed && editor.notes.Length==731 && counts.Text.Contains("採用 731 / 保留 129"),counts.Text);
            editor.Refresh();CaptureControl(editor,Path.Combine(folder,"adopted.png"));
        }
    }
}
