using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task PracticeTestAsync(string folder,bool longRun)
    {
        Size=new(1366,768);
        string Here(string file)=>Path.Combine(folder,file);
        var log=new List<string>();
        void Check(bool pass,string name)
        {
            if(!pass)throw new InvalidOperationException(name+" "+status.Text+" "+practice?.Status);
            log.Add(name);
            StudyJson.Save(Here(longRun?"full-checks.json":"practice-checks.json"),log);
        }
        var copy=Here("practice-copy.json");
        if(!File.Exists(copy))File.Copy(Here("../v941b/LazySong.ralproj.json"),copy);
        testProjectPicker=save=>null;
        await OpenProjectFileAsync(copy);
        Check(notes.Length==144 && assist.Candidates.Length==239,"239/144");
        ShowAssistPanel(vertical:true);
        assistPanel!.PracticeView();
        var chart=notes;
        var before=assist;
        var sw=Stopwatch.StartNew();
        if(!longRun)
        {
            CaptureControl(this,Here("switch.png"));
            var rows=await Task.Run(()=>
            {
                var list=new List<object>();
                foreach(string kind in new[]{"Other","Bass","Drums","Vocals"})
                {
                    var track=kind=="Other"?stems[0].Aligned!.Track:WaveFiles.Read(Path.GetFullPath($"../../_sample_wav/1_LazySong_({kind}).wav"));
                    var id=kind=="Other"?stems[0].Spec.Id:kind;
                    var state=kind=="Other"?assist:AssistState.Empty with {Candidates=ChartAssist.Detect(new(track,track.Extent,0),id,new(track.Extent),new(),174.97m)
                        .Select((c,i)=>c with{Id=i+1}).ToArray()};
                    var watch=Stopwatch.StartNew();
                    var features=MusicalArrangement.Analyze(state,new Dictionary<string,AudioTrack>{{id,track}},kind=="Other"?notes:[]);
                    var ms=watch.ElapsedMilliseconds;
                    var baseline=BeatArrangement.Preview(state,kind=="Other"?notes:[],track.Rate,new(174.97m,441,8,ArrangementScope.Both,ArrangementStyle.Hybrid));
                    var metrics=Enum.GetValues<MusicalMode>().Select(mode=>{
                        var plan=mode==MusicalMode.Classic?baseline:MusicalArrangement.Suggest(baseline,track.Rate,new(mode,2,[],[]),features);
                        var repeated=plan.Rows.Where(r=>r.Eligible && r.CandidateId.HasValue).GroupBy(r=>features[r.CandidateId!.Value].Group).Where(g=>g.Count()>1);
                        return new {mode=mode.ToString(),plan.Moved,plan.Conflicts,plan.Adopted.Counts,
                            repeated=repeated.Sum(g=>g.Count()),same=repeated.Sum(g=>g.GroupBy(r=>r.After).Max(x=>x.Count()))};
                    }).ToArray();
                    list.Add(new{kind,ms,features.Count,pitched=features.Values.Count(f=>f.Hz!=null),unknown=features.Values.Count(f=>f.Hz==null),
                        reasons=features.Values.GroupBy(x=>x.Detail).ToDictionary(g=>g.Key,g=>g.Count()),groups=features.Values.Select(x=>x.Group).Distinct().Count(),
                        example=features.GetValueOrDefault(8),metrics});
                }
                return list;
            });
            StudyJson.Save(Here("measurements.json"),rows);
            await assistPanel.PracticeArrangeAsync(folder);
            Check(!notes.SequenceEqual(chart) && notes.Zip(chart).All(p=>p.First with{Lane=p.Second.Lane}==p.Second) && Unsaved,"apply only lanes");
            var edited=notes;
            await TravelAssistAsync(true);
            Check(notes.SequenceEqual(chart) && assist with {History=before.History}==before,"undo");
            await TravelAssistAsync(false);
            Check(notes.SequenceEqual(edited),"redo");
            assistPanel.PracticeView();
        }
        var version=CurrentVersion;
        var dirty=Unsaved;
        int undo=assistUndo.Count;
        practiceButton.PerformClick();
        var p=practice!;
        Check(p.area.SelectedIndex==0 && p.game.Range==original!.Extent && p.game.Notes.Length==144,"whole song by default");
        Check(p.area.Text.StartsWith("曲全体") && p.area.Text.Contains($"{original!.Frames/(double)original.Rate:F3}"),"duration label");
        Check(p.freeKeys.Checked && p.game.FreeKeys && Icon!=null,"default free keys and form icon");
        CaptureControl(this,Here("whole.png"));
        if(longRun)
        {
            p.automatic.Checked=true;
            sw.Restart();
            await p.StartAsync();
            int pauses=0;
            using(var trace=new StreamWriter(Here("full-progress.txt")){AutoFlush=true})
            {
                while(!p.Finished && sw.Elapsed.TotalSeconds<100)
                {
                    trace.WriteLine($"{sw.Elapsed.TotalSeconds:F2} frame={p.board.Frame} notes={p.game.Results.Count} running={p.Running} pauses={pauses}");
                    if(!p.Running && p.pause.Enabled){p.pause.PerformClick();pauses++;}
                    if(!p.Running)break;
                    await Task.Delay(500);
                }
            }
            Check(p.Finished && p.game.Counts["PERFECT"]==144,"auto 144");
            Check(pauses==0 && sw.Elapsed.TotalSeconds is >84 and <92,"real-time playback");
            StudyJson.Save(Here("full.json"),new{sw.ElapsedMilliseconds,p.game.Score,p.game.MaxCombo,p.game.Results});
            CaptureControl(this,Here("full-result.png"));
        }
        else
        {
            p.area.SelectedIndex=1;
            Check(p.game.Range.Length==original!.Rate*8,"visible 8 seconds");
            CaptureControl(this,Here("view.png"));
            Check(p!.game.Notes.All(c=>notes.Contains(c.Note)),"fresh snapshot");
            await p.StartAsync();
            sw.Restart();
            int first=p.game.Notes.First().Note.Start;
            while(p.board.Frame<first && sw.Elapsed.TotalSeconds<8) await Task.Delay(5);
            int lane=p.game.Notes.First().Note.Lane;
            var key=laneKeys[lane-1];
            var msg=Message.Create(Handle,0x100,(IntPtr)key,IntPtr.Zero);
            Check(ProcessCmdKey(ref msg,key) && p.game.Score>0,"keyboard hit");
            p.pause.PerformClick();
            int at=p.board.Frame;
            await Task.Delay(110);
            Check(!p.Running && at==p.board.Frame,"pause");
            p.pause.PerformClick();
            await Task.Delay(350);
            Check(p.Running && p.board.Frame>at,"resume");
            CaptureControl(this,Here("playing.png"));
            using(var bitmap=new Bitmap(p.board.Width,p.board.Height))
            {
                var watch=Stopwatch.StartNew();
                for(int i=0;i<30;i++) {p.board.DrawToBitmap(bitmap,p.board.ClientRectangle);await Task.Yield();}
                log.Add($"30 DrawToBitmap + yield {watch.ElapsedMilliseconds} ms");
            }
            while(!p.Finished && sw.Elapsed.TotalSeconds<16)await Task.Delay(50);
            Check(p.Finished && p.game.Counts["MISS"]>0,"manual finish");
            StudyJson.Save(Here("manual.json"),p.game.Results);
            using(var logFile=File.Create(Here("practice-input.json")))p.WriteTake(logFile);
            CaptureControl(this,Here("results.png"));
            p.retry.PerformClick();await Task.Delay(600);
            Check(p.Running && p.game.Results.Count==0,"retry");
            p.stop.PerformClick();
            p.area.SelectedIndex=2;
            await p.StartAsync();
            sw.Restart();
            while(p.board.Frame<=original!.Rate*10 && sw.ElapsedMilliseconds<6000) await Task.Delay(20);
            Check(p.game.Range.Start==original!.Rate*10 && p.board.Frame>p.game.Range.Start,"marker 10s / "+p.game.Range.Start+" / "+p.board.Frame+" / "+p.Running);
            p.stop.PerformClick();
        }
        p.back.PerformClick();
        Check(practice==null && CurrentVersion==version && dirty==Unsaved && undo==assistUndo.Count,"return without edits");
        if(longRun)return;
        await TravelAssistAsync(true);
        Check(notes.SequenceEqual(chart),"undo after test play");
        practiceButton.PerformClick();
        Check(practice!.area.SelectedIndex==0 && practice.game.Range==original!.Extent,"reopen resets marker to whole");
        Check(practice!.game.Notes.All(c=>chart.Contains(c.Note)),"new lanes after undo");
        practice.back.PerformClick();
        await TravelAssistAsync(false);
        var savePath=Here("proposal.ralproj.json");
        Check(!File.Exists(savePath) && await SaveProjectFileAsync(savePath),"save");
        var saved=StudyJson.ReadProject(savePath);
        Check(notes.SequenceEqual(saved.Notes) && saved.ChartAssist?.Musical?.Mode==MusicalMode.Adaptive,"settings restored");
        var package=await ExportAsync(folder,true);
        var web=PlayerPackage.ReadAndValidate(package.Path);
        var logCheck=WebReplay.Inspect(Here("practice-input.json"),package.Path);
        Check(logCheck.Rows.Any(r=>r.ScheduledFrame!=null),"take verified in WebReplay");
        Check(web.Notes.All(w=>notes.Any(n=>n.Id==w.Id && n.Lane==w.Lane && n.Start==w.JudgeSample && n.PlaybackStart==w.PlaybackSample)),"Web note time");
        StudyJson.Save(Here("export.json"),new{package.Path,package.Notes,package.Verification});
        var v3copy=Here("sections-copy.json");
        File.Copy(Here("../v941b/rhythm-project.json"),v3copy);
        await OpenProjectFileAsync(v3copy);
        Check(sectionProject!=null,"v3 restored");
        practiceButton.PerformClick();
        var multi=practice!;
        Check(multi.area.SelectedIndex==multi.area.Items.Count-1,"v3 defaults to all sections");
        for(int i=0;i<300 && !multi.area.Enabled;i++)await Task.Delay(50);
        Check(multi.area.Text.Contains("全区間") && multi.game.Notes.Length==144,"whole v3");
        Check(multi.game.Range.Start==0 && multi.game.Range.End==sectionProject!.Original.Frames,"v3 duration");
        CaptureControl(this,Here("whole-v3.png"));
        multi.automatic.Checked=true;
        await multi.StartAsync();
        for(int i=0;i<120 && multi.game.Score==0;i++)await Task.Delay(60);
        Check(multi.game.Score>0,"v3 playback");
        multi.stop.PerformClick();
        multi.back.PerformClick();
    }

    private sealed partial class ChartAssistPanel
    {
        internal void PracticeView(){byBars.Checked=false;secondsView.Value=8;SetVerticalWindow(0);MarkStart(raw.Rate*10);vertical.Focus();}
        internal async Task PracticeArrangeAsync(string folder)
        {
            Exception? failure=null;
            await ArrangeAsync(dialog=>{
                try
                {
                    var controls=dialog.Controls[0].Controls.Cast<Control>().SelectMany(x=>x.Controls.Cast<Control>()).ToArray();
                    var mode=controls.OfType<ComboBox>().First(c=>c.Name=="musicMode");
                    var detail=controls.OfType<Button>().First(c=>c.Text=="詳細を閉じる");
                    void Shot(string name){dialog.PerformLayout();dialog.Refresh();CaptureControl(dialog,Path.Combine(folder,name+".png"));}
                    Shot("details");
                    detail.PerformClick();
                    foreach(var (index,name) in new[]{(0,"tone"),(1,"pitch"),(2,"adaptive")})
                    { mode.SelectedIndex=index; Shot(name); }
                    var apply=controls.OfType<Button>().First(c=>c.Text=="この配置を採用");
                    if(!apply.Enabled) throw new Exception("apply disabled");
                    apply.PerformClick();
                }
                catch(Exception error){failure=error;dialog.DialogResult=DialogResult.Cancel;}
            });
            if(failure!=null)throw failure;
        }
    }
}
