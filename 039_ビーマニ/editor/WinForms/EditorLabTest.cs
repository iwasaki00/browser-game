namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        Action<AudioTrack>? inspectAudition;
        internal async Task CheckLabF11(AudioTrack expected,string file,Action<bool,string> check,int candidateId=4)
        {
            Reload();SelectCandidate(candidateId);vertical.Focus();
            auditionBoost.Checked=true;threeRepeats.Checked=false;
            AudioTrack? sent=null;
            inspectAudition=pcm=>sent=pcm;
            try
            {
                await editor.ShortcutAsync(Keys.F11);
                await auditionWork;
                check(sent!=null && sent.Samples.SequenceEqual(expected.Samples) && trial.Diagnostics?.Saw("first-nonzero-pcm")==true,
                    "shortcut F11 exact buffer + device PCM "+expected.Frames);
                PreviewAudio.WriteDevicePcm(file,sent!);
            }
            finally{inspectAudition=null;}
        }
    }

    internal async Task LabTestAsync(string dir)
    {
        string At(string name)=>Path.Combine(dir,name);
        void Log(string line)=>File.AppendAllText(At("events.txt"),line+Environment.NewLine);
        void Check(bool ok,string msg){if(!ok)throw new Exception(msg);Log("PASS "+msg);}
        string path=Environment.GetEnvironmentVariable("RAL_ONSET_PROJECT")!;
        var project=StudyJson.ReadProject(path);
        var files=project.Stems!.Select(s=>StudyJson.ResolvePath(path,s.Path)!).Append(StudyJson.ResolvePath(path,project.OriginalPath)!).Append(path).ToArray();
        var hashes=files.Select(WebReplay.Fingerprint).ToArray();
        File.WriteAllLines(At("hashes-before.txt"),hashes);
        inspectImport=f=>f.DialogResult=DialogResult.OK;
        await RestoreProjectAsync(path);
        var stem=stems.Single(s=>OnsetReview.CategoryFor(s.Spec)=="ベース");
        var src=stem.Aligned!;
        var t=src.Track;
        var plan=OnsetPlan.Create(assist,src,stem.Spec,new(t.Extent),assist.Grid,120);
        var pairs=AutoSplit.Find(assist,src,plan);
        var bank=new TailBank(original!,stem,mix!,applied.Levels,[]);
        var crosses=pairs.Where(p=>!p.New && p.Original.Status==CandidateStatus.Adopted && p.Original.Cut.End>p.B.Onset).ToArray();
        Log($"crosses {crosses.Length} protected {crosses.Count(p=>p.Protected)}");
        foreach(var p in crosses.Take(7))
        {
            var a=p.Original;
            var actual=ResolveNote(a,a.ChartNoteId)!;
            var regenerated=bank.Key(a,[]);
            Check(regenerated.Samples.SequenceEqual(actual.Clip.Samples),$"fresh = F11 #{a.Id}");
            var study=new BassLab(bank,a,p.B,p,actual,null);
            var reference=p.B.Onset;
            File.WriteAllText(At($"note-{a.Id}.json"),System.Text.Json.JsonSerializer.Serialize(study.Report(reference,null,null,true,null),new System.Text.Json.JsonSerializerOptions{WriteIndented=true}));
            var adjusted=p.Parts().A;
            var clipped=bank.Key(adjusted,[adjusted]);
            SignalLevel Attack(AudioTrack pcm)
            {
                int from=(p.B.Onset-a.Cut.Start)*t.Channels;
                return SignalLevel.Measure(pcm.Samples.Skip(from).Take(t.FramesFromMs(20)*t.Channels).ToArray());
            }
            Log($"#{a.Id} chart={a.ChartNoteId} onset={a.Onset} cut={actual.Cut.Start}..{actual.Cut.End} next=#{p.B.Id} {p.B.Onset} cut={p.B.Cut.Start}..{p.B.Cut.End} seam={p.Boundary} attackRMS {Attack(actual.Clip).Rms:F7} -> {Attack(clipped).Rms:F7} gain={actual.Gain(true)}");
        }
        var pair=crosses.Single(p=>p.Original.Id==4);
        var n=pair.Original;
        var baseline=ResolveNote(n,n.ChartNoteId)!;
        var lab=new BassLab(bank,n,pair.B,pair,baseline,null);
        var c=lab.Render(pair.Boundary,pair.B.Onset)!;
        var d=lab.Render(lab.LowPoint(pair.B.Onset),pair.B.Onset)!;
        WaveFiles.WritePcm16(At("A-stem.wav"),lab.Raw,1);
        WaveFiles.WritePcm16(At("B-current.wav"),baseline.Clip,1);
        WaveFiles.WritePcm16(At("C-v16.wav"),c.First,1);
        WaveFiles.WritePcm16(At("D-low.wav"),d.First,1);
        WaveFiles.WritePcm16(At("C-second.wav"),c.Second!,1);
        ShowAssistPanel(stemId:stem.Spec.Id,vertical:true);
        await assistPanel!.CheckLabF11(PreviewAudio.PadClip(baseline.Clip,baseline.Gain(true),1),At("F11-before.wav"),Check);
        float common=Math.Min(baseline.Gain(true),Math.Min(NoteAudition.PreviewGain(SignalLevel.Measure(c.First.Samples),true),NoteAudition.PreviewGain(SignalLevel.Measure(d.First.Samples),true)));
        var sequence=new[]{baseline.Clip,c.First,d.First}.SelectMany(sound=>PreviewAudio.PadClip(sound,common,1).Samples).ToArray();
        WaveFiles.WritePcm16(At("B-C-D.wav"),baseline.Clip with{Samples=sequence},1);
        void Zip(string label,NoteAudition item)
        {
            var reduced=new GameLength(t.FramesFromMs(2300),t.FramesFromMs(3650)).Render(mix!);
            var result=WebOutput.Write(dir,WebFormat.Zip,root=>ChartExport.Write(root,label,project.Bpm,reduced,forPlayer:true),r=>r.Path);
            WebOutput.WithFolder(result.Files.Zip!,root=>{
                var pkg=PlayerPackage.ReadAndValidate(root);
                var note=pkg.Notes.Single(z=>z.Id==n.ChartNoteId);
                var pcm=WaveFiles.Read(Path.Combine(root,pkg.KeySounds.Single(k=>k.Id==note.KeySoundId).File));
                double err=pcm.Samples.Zip(item.Clip.Samples,(x,y)=>Math.Abs(x-y*result.Result.Gain)).Max();
                Check(err<=.5001/32768 && pcm.Frames==item.Clip.Frames,$"{label} ZIP frames={pcm.Frames} maxError={err:G5}");
                return true;
            });
        }
        Zip("before",baseline);
        var snapshot=assist;
        using(var ui=new LabDialog(this,stem,plan,pairs,4,true,At("test-records")))
        {
            Exception? error=null;
            ui.Shown+=async(_,_)=>{try{await ui.Exercise(dir,Check);}catch(Exception ex){error=ex;}finally{ui.Close();}};
            ui.ShowDialog(this);
            if(error!=null)throw error;
        }
        Check(snapshot==assist,"no edit from preview");
        await ApplyLabAsync(c.A,src);
        NoteAudition Resolve()=>ResolveNote(assist.Candidates.Single(x=>x.Id==4),n.ChartNoteId)!;
        void Verify()
        {
            var a=assist.Candidates.Single(x=>x.Id==4);
            Check(a.Lane==n.Lane && n.Judge==a.Judge && a.ChartNoteId==n.ChartNoteId && a.Status==n.Status &&
                a.Cut.End==pair.Boundary && assist.Candidates.Single(x=>x.Id==pair.B.Id)==pair.B,"identity and #5 unchanged");
            Check(Resolve().Clip.Samples.SequenceEqual(c.First.Samples),"normal F11 matches C");
            Check(ResolveNote(pair.B,pair.B.ChartNoteId)!.Clip.Samples.SequenceEqual(c.Second!.Samples),"#5 share regenerated");
        }
        Verify();
        await TravelAssistAsync(true);
        Check(Resolve().Clip.Samples.SequenceEqual(baseline.Clip.Samples),"undo PCM");
        await TravelAssistAsync(false);Verify();
        var save=At("copy.ralproj.json");
        StudyJson.Save(save,StudyJson.RelativePaths(save,CaptureProject()));
        await RestoreProjectAsync(save);
        Verify();
        var current=Resolve();
        ShowAssistPanel(stemId:stem.Spec.Id,vertical:true);
        await assistPanel!.CheckLabF11(PreviewAudio.PadClip(current.Clip,current.Gain(true),1),At("F11-after.wav"),Check);
        Log($"after gain={current.Gain(true)} reconstruction={mix!.Compare(new(n.Cut.Start,pair.B.Cut.End)).MaxAbsoluteError:G6}");
        Zip("after",current);
        File.WriteAllLines(At("hashes-after.txt"),files.Select(WebReplay.Fingerprint));
        Check(hashes.SequenceEqual(files.Select(WebReplay.Fingerprint)),"source hashes");
    }
}
