using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task FreeRestoreAsync(string folder)
    {
        testProjectPicker=_=>null;
        await OpenProjectFileAsync(Path.Combine(folder,"copy.json"));
        practiceButton.PerformClick();
        var p=practice!;
        if(p.freeKeys.Checked || p.game.FreeKeys || notes.Length!=144) throw new InvalidOperationException("OFF on restart");
        p.area.SelectedIndex=0;
        await p.StartAsync();
        var time=Stopwatch.StartNew();
        while(p.Running && p.board.Frame<105840 && time.ElapsedMilliseconds<8000) await Task.Delay(8);
        p.Step(5);
        if(!p.Running || p.board.Frame<105840 || p.game.FreeCount!=0 || p.game.Score!=0) throw new InvalidOperationException("OFF input");
        p.stop.PerformClick();
        p.freeKeys.Checked=true;
        Size=new Size(1650,1000);
        p.Scale(new SizeF(1.5f,1.5f));
        p.PerformLayout();
        p.Refresh();
        if(!p.freeKeys.Visible || p.freeKeys.Width < TextRenderer.MeasureText(p.freeKeys.Text,p.freeKeys.Font).Width ||
            !p.ClientRectangle.Contains(p.RectangleToClient(p.freeKeys.RectangleToScreen(p.freeKeys.ClientRectangle))))
            throw new Exception("scaled switch layout");
        CaptureControl(this,Path.Combine(folder,"scale-150.png"));
        StudyJson.Save(Path.Combine(folder,"restored.json"),new{RestoredOff=true,FreeSounds=0,Scale=1.5,p.DeviceDpi});
        p.back.PerformClick();
    }

    internal async Task FreeTestAsync(string folder)
    {
        Size=new(1440,900);
        string Here(string name)=>Path.Combine(folder,name);
        var checks=new List<string>();
        void Check(bool ok,string label)
        {
            if(!ok) throw new InvalidOperationException(label+" "+practice?.Status);
            checks.Add(label);
            StudyJson.Save(Here("checks.json"),checks);
        }
        File.Copy(Here("../v941b/LazySong.ralproj.json"),Here("copy.json"));
        testProjectPicker=_=>null;
        await OpenProjectFileAsync(Here("copy.json"));
        Check(notes.Length==144 && assist.Candidates.Length==239,"239/144");
        var auditMix=mix!;
        await Task.Run(()=>AuditRounds(auditMix,folder));
        var version=CurrentVersion;
        ShowAssistPanel(vertical:true);
        assistPanel!.PracticeView();
        assistPanel.CheckWorkflow();
        Check(true,"panel order, stage 3 / 4 and workspace mask");
        CaptureControl(this,Here("workflow.png"));
        practiceButton.PerformClick();
        var p=practice!;
        Check(p.freeKeys.Checked && p.game.FreeKeys && p.freeKeys.Text.EndsWith("ON"),"new or upgraded ON");
        Check(p.area.SelectedIndex==0 && p.game.Range==original!.Extent,"whole song before selecting a view");
        p.area.SelectedIndex=1;
        Check(!p.misses.Visible,"miss list collapsed");
        p.freeKeys.Checked=false;
        Check(!p.game.FreeKeys && !WorkspaceSettings.Read(UiSettingsFile).FreeKeys,"explicit OFF saved");
        CaptureControl(this,Here("off.png"));
        p.freeKeys.Checked=true;
        Check(p.game.FreeKeys && p.game.Range.Length==8*44100,"8 s free keys");
        CaptureControl(this,Here("free-on.png"));
        await p.StartAsync();
        var sw=Stopwatch.StartNew();
        async Task At(int frame)
        {
            while(p.board.Frame<frame && p.Running && sw.Elapsed.TotalSeconds<16)await Task.Delay(4);
            Check(p.Running && p.board.Frame>=frame,$"clock {frame}");
        }
        void Press()
        {
            var key=laneKeys[4];
            var msg=Message.Create(Handle,0x100,(IntPtr)key,IntPtr.Zero);
            if(!ProcessCmdKey(ref msg,key))throw new InvalidOperationException("KEY5");
        }
        await At(76425);
        Press();
        int points=p.game.Score;
        Check(points>0 && p.game.FreeCount==0,"normal #1");
        Check(p.board.VisibleGrade(5)==p.game.Used[1].Grade && p.combo.Text=="1" && p.best.Text=="1" &&
            p.points.Text==points.ToString("N0") && !p.freeKeys.Enabled,"judgment + stats + locked");
        CaptureControl(this,Here("judgment.png"));
        await At(105840);
        Press();
        await Task.Delay(66);
        Press();
        Check(p.game.FreeCount==2 && p.game.Used[3].Grade=="MISS","repeated #3 after MISS");
        Check(p.board.VisibleGrade(5)=="FREE" && p.game.Score==points && p.Running,"FREE display while playing, unchanged points");
        CaptureControl(this,Here("free-playing.png"));
        p.pause.PerformClick();
        var saved=p.board.Frame;
        await Task.Delay(80);
        Check(saved==p.board.Frame && !p.freeKeys.Enabled,"pause");
        p.missToggle.PerformClick();
        Check(p.misses.Visible && p.misses.Items.Count==p.game.Counts["MISS"],"open misses");
        p.missToggle.PerformClick();
        Check(!p.misses.Visible,"close misses");
        p.pause.PerformClick();
        await At(231525);
        Press();
        Check(p.game.FreeCount==3 && p.game.Used[9].Grade=="MISS","new #9 after MISS");
        while(!p.Finished && sw.Elapsed.TotalSeconds<18)await Task.Delay(20);
        Check(p.Finished && points==p.game.Score && p.game.Counts["MISS"]==15,"no added points");
        Check(p.game.FreeInputs.SelectMany(x=>x.FreeSounds!).Select(s=>s.NoteId).SequenceEqual(new[]{3,3,9}),"assigned 3 3 9");
        Check(p.misses.Visible && p.misses.Items.Count==15,"automatic results list");
        p.misses.SelectedIndex=0;
        Check(p.jump.Enabled,"miss jump enabled");
        CaptureControl(this,Here("misses.png"));
        using(var file=File.Create(Here("free-win.json")))p.WriteTake(file);
        p.jump.PerformClick();
        Check(practice==null && CurrentVersion==version,"jump to chart");
        assistPanel.PracticeView();
        practiceButton.PerformClick();
        p=practice!;
        Check(p.area.SelectedIndex==0 && p.game.Range==original!.Extent && p.game.FreeKeys,"whole on re-entry");
        p.area.SelectedIndex=1;
        p.retry.PerformClick();
        await Task.Delay(500);
        Check(p.Running && p.game.FreeCount==0 && p.area.SelectedIndex==1 && p.game.Range.Length==8*44100,"retry keeps view");
        p.stop.PerformClick();
        p.area.SelectedIndex=2;
        Check(p.game.Assigned(5,441000)[0].Note.Start<441000,"10 s marker");
        p.stop.PerformClick();
        p.area.SelectedIndex=1;
        p.repeat.Checked=true;
        await p.StartAsync();
        using(var trace=new StreamWriter(Here("device.csv")){AutoFlush=true})
        {
            trace.WriteLine("lap,ms,frame,focus,running,finished,key,assignment,miss,free,changed");
            for(int lap=1;lap<=3;lap++)
            {
                var prior=p.game;
                bool triggered=false;
                sw.Restart();
                while(ReferenceEquals(prior,p.game) && sw.Elapsed.TotalSeconds<15)
                {
                    int frame=p.board.Frame;
                    var ids=string.Join("+",prior.Assigned(5,frame).ToArray().Select(c=>c.Note.Id));
                    trace.WriteLine($"{lap},{sw.ElapsedMilliseconds},{frame},{ContainsFocus},{p.Running},{p.Finished},5,{ids},{prior.Counts["MISS"]},{prior.FreeCount},false");
                    if(p.Finished)break;
                    if(!triggered && frame>=105840 && p.Running)
                    {
                        triggered=true;
                        Press();
                        Check(prior.FreeCount==1 && prior.FreeInputs.Last().FreeSounds!.Single().NoteId==3 &&
                            prior.Used[3].Grade=="MISS" && prior.Score==0,$"loop {lap} actual FREE after MISS");
                        if(lap==2)
                        {
                            p.pause.PerformClick();
                            int paused=p.board.Frame;
                            await Task.Delay(120);
                            Check(!p.Running && paused==p.board.Frame,"pause inside loop");
                            p.pause.PerformClick();
                        }
                    }
                    await Task.Delay(50);
                }
                Check(!ReferenceEquals(prior,p.game),$"loop {lap} round changed, focus={ContainsFocus} running={p.Running} finished={p.Finished}");
                Check(triggered && prior.Counts["MISS"]==prior.Notes.Length,"all notes missed before restart");
                // A new game object precedes asynchronous device preparation.
                for(int tick=0;tick<200 && !p.Running;tick++) await Task.Delay(10);
                Check(p.Running && p.board.Frame<0,$"loop {lap} restarted in count-in");
                var start=p.game.Assigned(5,0).Length;
                var id=p.game.Assigned(5,105840).ToArray().Single().Note.Id;
                trace.WriteLine($"{lap},{sw.ElapsedMilliseconds},{p.board.Frame},{ContainsFocus},{p.Running},{p.Finished},5,,{p.game.Counts["MISS"]},{p.game.FreeCount},true");
                Check(start==0 && p.game.FreeCount==0 && p.game.Used.Count==0 && id==3,$"loop {lap} clean, #3 at 2.4s");
            }
        }
        p.repeat.Checked=false;
        p.stop.PerformClick();
        p.automatic.Checked=true;
        Check(!p.game.FreeKeys,"auto ignores free");
        p.back.PerformClick();
        Check(CurrentVersion==version,"unchanged");
        SaveWorkspace();
        Check(WorkspaceSettings.Read(UiSettingsFile).FreeKeys,"setting restored");
        var package=await ExportAsync(folder,true);
        StudyJson.Save(Here("export.json"),new{package.Path,package.Notes,package.Verification});
        var replay=await Task.Run(()=>WebReplay.Read(Here("free-win.json"),package.Path));
        Check(replay.Rows.Count(r=>r.ScheduledFrame!=null)==1,"free hits excluded from scored rows");
        practiceButton.PerformClick();
        practice!.freeKeys.Checked=false;
        practice.back.PerformClick();
        SaveWorkspace();
        Check(!WorkspaceSettings.Read(UiSettingsFile).FreeKeys,"explicit OFF on close");
    }

    private sealed partial class ChartAssistPanel
    {
        internal void CheckWorkflow()
        {
            workspaceGroups[2].Switch.Checked=false;
            workspaceGroups[1].Switch.Checked=false;
            editor.stages[2].PerformClick();
            if(!analyze.Visible || CaptureWorkspace().Groups!=29)throw new Exception("audio group "+CaptureWorkspace());
            editor.stages[3].PerformClick();
            if(!tool.Visible || CaptureWorkspace().Groups!=31 || trackSlot.Top>=analysisStack.Top ||
                workspaceGroups[2].Switch.Top>=workspaceGroups[1].Switch.Top)throw new Exception("edit group "+CaptureWorkspace());
            leftScroll.AutoScrollPosition=Point.Empty;
        }
    }
}
