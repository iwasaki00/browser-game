using System.Diagnostics;
using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel { internal void EndSourcesTest()=>sourceView.SelectedIndex=0; }

    internal async Task SafeTestAsync(string folder)
    {
        var checks=new List<string>();
        string FileAt(string name)=>Path.Combine(folder,name);
        void Check(bool ok,string name)
        {
            if(!ok)throw new InvalidOperationException(name+" / "+status.Text);
            checks.Add(name);
            StudyJson.Save(FileAt("checks.json"),checks);
        }
        Size=new(1366,768);
        testProjectPicker=_=>null;
        var results=new List<object>();
        int warnings=0;
        inspectImport=f=>{
            warnings++;
            f.Refresh();
            if(!File.Exists(FileAt("warning.png")) || f.Controls.OfType<TextBox>().Any(t=>t.Text.StartsWith("300.wav"))) CaptureControl(f,FileAt("warning.png"));
            f.DialogResult=DialogResult.OK;
        };
        foreach(var (seconds,rate,ch) in new[]{(179,44100,1),(181,48000,2),(240,44100,2),(300,48000,2),(100,96000,2)})
        {
            string path=FileAt(seconds+".wav");
            await Task.Run(()=>{
                using var writer=new WaveFileWriter(path,new WaveFormat(rate,16,ch));
                var data=new byte[rate*2*ch];
                for(int i=0;i<data.Length;i+=2)
                    BitConverter.TryWriteBytes(data.AsSpan(i),(short)(4800*Math.Sin(2*Math.PI*220*(i/2/ch)/rate)*Math.Exp(-4d*(i/2/ch)/rate)));
                for(int i=0;i<seconds;i++)writer.Write(data,0,data.Length);
            });
            var old=warnings;
            GC.Collect();
            var sw=Stopwatch.StartNew();
            await LoadWavAsync(path,false,false);
            var ms=sw.ElapsedMilliseconds;
            Check(original?.Frames==seconds*rate && warnings-old==(seconds==179?0:1),"import "+seconds);
            var range=new FrameRange((seconds-1)*rate,seconds*rate);
            wave.Select(range,true);
            if(seconds==300)
            {
                await Task.Delay(150);
                CaptureControl(this,FileAt("wave.png"));
                await StartPlaybackAsync(PreviewMode.Original,explicitRange:range);
                await Task.Delay(480);
                Check(output.Active,"preview 299s");
                StopPlayback();
            }
            string save=FileAt(seconds+".ralproj.json");
            Check(await SaveProjectFileAsync(save),"save "+seconds);
            sw.Restart();
            await RestoreProjectAsync(save);
            var proc=Process.GetCurrentProcess();
            results.Add(new{seconds,rate,ch,ms,reloadMs=sw.ElapsedMilliseconds,workingMiB=proc.WorkingSet64/1048576,peakMiB=proc.PeakWorkingSet64/1048576});
            StudyJson.Save(FileAt("timing.json"),results);
            Check(original!.Frames==rate*seconds && original.Samples[^1]!=0 && original.Rate==rate && original.Channels==ch,"restore "+seconds);
        }
        await LoadWavAsync(FileAt("300.wav"),false,false);
        await RegisterWavsAsync([FileAt("240.wav")]);
        var aligned=stems.Single().Aligned!;
        var tail=await Task.Run(()=>ChartAssist.Detect(aligned,stems[0].Spec.Id,new(new(225*48000,240*48000)),new(),120));
        Check(tail.Length>0 && tail.All(c=>c.Onset>=225*48000),"late analysis and resampling "+tail.Length);
        var at=tail.Last().Onset;
        await ApplyAssistAsync(assist,chart:[new(1,2,at,2400,16,160,1,SourceId:stems[0].Spec.Id)]);
        var longProject=SectionProject.FromLegacy(CaptureProject());
        longProject.Save(FileAt("long-v3.json"));
        var restored=SectionProject.Read(FileAt("long-v3.json"));
        var full=await Task.Run(()=>FullSong.Write(folder,restored,new(),true));
        var songData=PlayerPackage.ReadAndValidate(full.Path);
        Check(songData.DurationSamples==300*48000 && full.Chunks==10 && full.Maximum<.0001,"300s v3 Web "+full.Chunks+" chunks "+full.Maximum);
        var prior=original;
        inspectImport=f=>f.DialogResult=DialogResult.Cancel;
        try{await LoadWavAsync(FileAt("300.wav"),false);throw new Exception("cancel");}
        catch(OperationCanceledException){Check(original==prior,"warning cancel");}
        using(var cancel=new CancellationTokenSource())
        {
            cancel.Cancel();
            try{WaveFiles.Read(FileAt("300.wav"),cancel.Token);throw new Exception("decode cancel");}
            catch(OperationCanceledException){Check(original==prior,"decoder cancel");}
        }
        inspectImport=null;
        var copy=FileAt("input.ralproj.json");
        File.Copy(FileAt("../v952c/saved.ralproj.json"),copy);
        await RestoreProjectAsync(copy);
        RememberProject(copy);
        var oldNotes=notes;
        var oldState=assist;
        var ids=stems.Select(s=>s.Spec.Id).ToArray();
        Check(assist.Candidates.Length==904 && ids.Length==4,"4 sources 904");
        var raw=original!;
        var blank=AssistState.Empty;
        for(int d=0;d<3;d++)
        for(int policy=0;policy<3;policy++)
        {
            var draft=await Task.Run(()=>ChartBuilder.Build(raw,stems,blank,[],1,new(ids,d,policy,bpm.Value){Scratch=2}));
            blank=draft.State;
            var selected=draft.Report.Rows.Where(r=>r.Choice==Proposal.Take).ToArray();
            Check(selected.Length>0 && selected.All(r=>r.Lane is >=1 and <=5),$"level {d} policy {policy} notes {selected.Length} new SCR 0");
        }
        var manual=oldNotes.Select((n,i)=>i==0?n with{Lane=6}:n).ToArray();
        var keep=await Task.Run(()=>ChartBuilder.Build(raw,stems,assist,manual,nextNoteId,new(ids,1,0,bpm.Value)));
        Check(manual.All(ChartBuilder.Materialize(keep,raw,stems).Notes.Contains),"protected "+manual.Count(n=>n.Lane==6)+" SCR");
        var blockedAt=blank.Candidates[0].Judge;
        ChartNote[] blockers=Enumerable.Range(1,5).Select(i=>new ChartNote(i,i,blockedAt,80,0,0,1)).ToArray();
        var conflict=await Task.Run(()=>ChartBuilder.Build(raw,stems,blank,blockers,6,new(ids,2,2,bpm.Value){Scratch=2}));
        Check(conflict.Report.Rows.All(r=>r.Choice!=Proposal.Take || r.Lane!=6),"all KEY occupied");
        var target=stems.First(s=>s.Spec.Name.Contains("Drum",StringComparison.OrdinalIgnoreCase));
        var id=target.Spec.Id;
        var sections=SectionProject.FromLegacy(CaptureProject());
        sections=sections.Copy(sections.Active);
        var reduced=StemRemoval.Remove(sections,id,true);
        reduced.Save(FileAt("two.json"));
        Check(SectionProject.Read(FileAt("two.json")).Sections.All(s=>s.State.Stems!.Length==3 && s.State.Notes.All(n=>n.SourceId!=id) &&
            s.State.ChartAssist!.Candidates.All(c=>c.SourceId!=id)),"v3 two sections removal");
        stemPicker.SelectedItem=target;
        ShowAssistPanel(stemId:id,vertical:true);
        assistPanel!.StartSourcesTest();
        await RemoveFocusedStemAsync(inspectDialog:f=>{f.Refresh();CaptureControl(f,FileAt("remove.png"));f.DialogResult=DialogResult.Cancel;});
        Check(assist==oldState && notes==oldNotes && !Unsaved,"cancel");
        var twin=FileAt("same.wav");
        File.Copy(target.Spec.Path!,twin);
        await RemoveFocusedStemAsync(twin,f=>f.DialogResult=DialogResult.Retry);
        Check(stems.Single(s=>s.Spec.Id==id).Spec.Path==twin && notes==oldNotes,"replace PCM");
        await TravelAssistAsync(true);
        Check(stems.Contains(target),"undo replace");
        await TravelAssistAsync(false);
        var changed=FileAt("changed.ralproj.json");
        Check(await SaveProjectFileAsync(changed) && StudyJson.ReadProject(changed).Stems!.Any(s=>s.Id==id && Path.GetFileName(s.Path)=="same.wav"),"redo replace and save");
        await TravelAssistAsync(true);
        await RemoveFocusedStemAsync(FileAt("179.wav"),f=>f.DialogResult=DialogResult.Retry);
        Check(stems.Contains(target)&&status.Text.Contains("異なり"),"reject different");
        stemPicker.SelectedItem=target;
        await RemoveFocusedStemAsync(inspectDialog:f=>f.DialogResult=DialogResult.Yes);
        var remaining=oldNotes.Where(n=>n.SourceId!=id).ToArray();
        Check(assistPanel!.SourceCount==3,"three columns");
        Check(remaining.Length<oldNotes.Length && notes.SequenceEqual(remaining) && stems.Length==3 && Unsaved && File.Exists(target.Spec.Path!),$"removed {oldNotes.Length-remaining.Length} notes, left {notes.Length}");
        Check(!assist.Candidates.Any(c=>c.SourceId==id)&&assist.Builder==null,"purge candidates "+assist.Candidates.Length);
        await Task.Delay(220);
        CaptureControl(this,FileAt("columns.png"));
        assistPanel.EndSourcesTest();
        CaptureControl(this,FileAt("after.png"));
        await assistPanel!.TravelShortcutAsync(true);
        Check(notes.SequenceEqual(oldNotes)&&assist==oldState && stems.Length==4,"undo delete");
        await assistPanel.TravelShortcutAsync(false);
        Check(notes.SequenceEqual(remaining)&&stems.Length==3,"redo delete");
        var saved=FileAt("saved.ralproj.json");
        Check(await SaveProjectFileAsync(saved),"saved");
        await RestoreProjectAsync(saved);
        Check(stems.Length==3 && notes.SequenceEqual(remaining) && !assist.Candidates.Any(c=>c.SourceId==id),"restored");
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        await assistPanel.InspectBuilder(w=>{w.Refresh();CaptureControl(w,FileAt("scratch.png"));w.DialogResult=DialogResult.Cancel;});
        var web=await ExportAsync(folder,true);
        Check(PlayerPackage.ReadAndValidate(web.Path).Notes.Length==notes.Length,"web "+notes.Length);
        OpenPractice();
        await Task.Delay(300);
        await practice!.StartAsync();
        await Task.Delay(500);
        Check(practice.Running,"practice "+practice.Status);
        practice.back.PerformClick();
        for(int i=0;i<3;i++)
            await RemoveFocusedStemAsync(inspectDialog:f=>f.DialogResult=DialogResult.Yes);
        Check(notes.Length==0 && assist.Candidates.Length==0,"last source removed");
        await TravelAssistAsync(true);
        Check(stems.Length==1 && notes.Length>0,"last source restored");
    }
}
