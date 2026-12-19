using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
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
        var version=CurrentVersion;
        ShowAssistPanel(vertical:true);
        assistPanel!.PracticeView();
        assistPanel.CheckWorkflow();
        Check(true,"panel order, stage 3 / 4 and workspace mask");
        CaptureControl(this,Here("workflow.png"));
        practiceButton.PerformClick();
        var p=practice!;
        Check(!p.freeKeys.Checked && !p.game.FreeKeys,"default off");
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
        await At(105840);
        Press();
        await Task.Delay(66);
        Press();
        Check(p.game.FreeCount==2 && p.game.Used[3].Grade=="MISS","repeated #3 after MISS");
        CaptureControl(this,Here("free-playing.png"));
        p.pause.PerformClick();
        var saved=p.board.Frame;
        await Task.Delay(80);
        Check(saved==p.board.Frame,"pause");
        p.pause.PerformClick();
        await At(231525);
        Press();
        Check(p.game.FreeCount==3 && p.game.Used[9].Grade=="MISS","new #9 after MISS");
        while(!p.Finished && sw.Elapsed.TotalSeconds<18)await Task.Delay(20);
        Check(p.Finished && points==p.game.Score && p.game.Counts["MISS"]==15,"no added points");
        Check(p.game.FreeInputs.SelectMany(x=>x.FreeSounds!).Select(s=>s.NoteId).SequenceEqual(new[]{3,3,9}),"assigned 3 3 9");
        using(var file=File.Create(Here("free-win.json")))p.WriteTake(file);
        p.retry.PerformClick();
        await Task.Delay(500);
        Check(p.Running && p.game.FreeCount==0,"retry");
        p.stop.PerformClick();
        p.area.SelectedIndex=2;
        Check(p.game.Assigned(5,441000)[0].Note.Start<441000,"10 s marker");
        p.stop.PerformClick();
        p.area.SelectedIndex=1;
        p.repeat.Checked=true;
        var prior=p.game;
        await p.StartAsync();
        prior=p.game;
        sw.Restart();
        while(ReferenceEquals(prior,p.game) && sw.Elapsed.TotalSeconds<15)await Task.Delay(50);
        Check(!ReferenceEquals(prior,p.game) && p.game.FreeCount==0 && p.game.Assigned(5,105840)[0].Note.Id==3,"repeat resets time and assignment");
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
