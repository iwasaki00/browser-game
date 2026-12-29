namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task AssignmentTestAsync(string folder)
    {
        Size=new(1366,850);
        await UseDemoAsync();
        await InstallProjectAsync(original!,stems,[],applied,false);
        ShowAssistPanel(stemId:"demo",vertical:true);
        await assistPanel!.DetectForAssignment();
        if(assist.Candidates.Length<8) throw new Exception("解析 "+status.Text);
        var originalState=assist;
        var log=new List<string>();
        using var dialog=new AssignmentWindow(this,stems[0],original!.Extent,.5,true,false,.12f);
        dialog.Show(this);
        var picked=await dialog.ExerciseAsync(folder,log);
        dialog.FinishTest();
        if(assist!=originalState || notes.Length!=0)throw new Exception("仮割当で変更");
        try
        {
            await CommitAssignmentsAsync([picked[0],picked[0]]);
            throw new Exception("競合受付");
        }
        catch(InvalidOperationException) {if(assist!=originalState || notes.Length!=0)throw;}
        await CommitAssignmentsAsync(picked);
        var final=notes;
        if(final.Length!=6 || !final.Select(n=>n.Lane).Order().SequenceEqual(Enumerable.Range(1,6)) ||
            picked.Any(e=>!notes.Any(n=>n.Start==e.Target!.Judge && n.Lane==e.Lane)))throw new Exception("採用");
        await TravelAssistAsync(true);
        if(notes.Length!=0 || !assist.Candidates.SequenceEqual(originalState.Candidates))throw new Exception("undo");
        await TravelAssistAsync(false);
        if(!notes.SequenceEqual(final))throw new Exception("redo");
        await Task.Delay(180);
        CaptureControl(this,Path.Combine(folder,"adopted.png"));
        var path=Path.Combine(folder,"check.ralproj.json");
        StudyJson.Save(path,StudyJson.RelativePaths(path,CaptureProject()));
        await RestoreProjectAsync(path);
        if(!notes.SequenceEqual(final))throw new Exception("reload");
        log.Add("6 lanes, timing unchanged, atomic rejection, undo/redo, save/reload OK");
        File.WriteAllLines(Path.Combine(folder,"check.txt"),log);
    }

    private sealed partial class ChartAssistPanel
    {
        internal Task DetectForAssignment()=>AnalyzeAsync();
    }

    private sealed partial class AssignmentWindow
    {
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool PostMessage(IntPtr window,int message,IntPtr key,IntPtr flags);
        public void FinishTest(){done=true;Close();}
        internal async Task<AssignmentDraft.Entry[]> ExerciseAsync(string folder,List<string> log)
        {
            void Check(bool valid,string label){if(!valid)throw new Exception(label+" "+statusLine.Text);}
            void Shot(string name){Refresh();CaptureControl(this,Path.Combine(folder,name+".png"));}
            var test=new AssignmentDraft();
            test.Begin(false);
            var c=targets[0];
            var duplicate=c with {Id=50001,Judge=c.Judge+100};
            AssignmentDraft.Entry Add(int at,params NoteCandidate[] list)=>test.Add(list,at,1,rate,100,0,.5,"demo",range,false);
            var ambiguous=Add(c.Judge,c,duplicate);
            Check(test.Assess([])[ambiguous].Contains("近接"),"close");
            Add(c.Judge,c);
            Check(test.Assess([])[ambiguous].Contains("競合"),"conflict");
            test.Begin(true);
            Check(test.Entries.Count==0,"retry");
            var miss=Add(c.Judge+rate,c);
            Check(miss.Target==null,"miss");
            var late=test.Add([c],c.Judge+rate/25,1,rate,100,-80,.5,"demo",range,false);
            Check(late.Delta==0,"offset");
            test.Begin(false);
            var existing=Add(c.Judge,duplicate with {Status=CandidateStatus.Adopted});
            Check(test.Assess([])[existing].Contains("既存") && test.Entries.Count==3,"protect");
            log.Add("ambiguous, conflict, retry, no match, correction, preserve, adopted review OK");
            await BeginAsync(false);
            Check(recording,"begin");
            Shot("recording");
            var frames=Environment.GetEnvironmentVariable("RAL_CAPTURE_ASSIGN");
            using var film=new System.Windows.Forms.Timer{Interval=80};
            int index=0;
            if(frames!=null)
            {
                Directory.CreateDirectory(frames);
                film.Tick+=(_,_)=>CaptureControl(this,Path.Combine(frames,$"{index++:D4}.png"));
                film.Start();
            }
            async Task Wait(Func<bool> ready)
            {
                for(int i=0;i<350;i++){if(ready())return; await Task.Delay(6);}
                throw new Exception($"timeout {audio.Frame} {draft.Entries.Count} "+statusLine.Text);
            }
            void Send(int i,bool down,bool repeatKey=false)=>PostMessage(roll.Handle,down?256:257,(IntPtr)DefaultLaneKeys[i],(IntPtr)(repeatKey?0x40000001:1));
            for(int i=0;i<6;i++)
            {
                var t=targets[i];
                await Wait(()=>audio.Frame>=t.Judge);
                Send(i,true);Send(i,true,true);
                await Wait(()=>roll.Held[i]);
                var entry=draft.Entries.Last();
                log.Add($"{DefaultLaneKeys[i]} frame={entry.Input}, expected={t.Judge}, delta={entry.Delta*1000d/rate:F2} ms");
                Check(entry.Target==t && entry.Lane==i+1 && draft.Entries.Count==i+1,"mapping");
                if(i==2)Shot("input");
                Send(i,false);
                await Wait(()=>!roll.Held[i]);
            }
            await Wait(()=>audio.Frame>=targets[6].Judge);
            Send(0,true);Send(1,true);
            await Wait(()=>roll.Held[0]&&roll.Held[1]);
            Send(0,false);Send(1,false);
            film.Stop();
            Review();
            Shot("review");
            var batch=Picks(true);
            Check(batch.Length==6 && draft.Entries.Count==8,"batch");
            grid.Rows[0].Cells[0].Value=false;
            Check(Picks(false).Length==5,"selection");
            log.Add("simultaneous keys, repeat suppression, individual and safe batch selection OK");
            var held=draft.Entries.ToArray();
            first.Value=.3m;
            last.Value=.7m;
            repeat.Checked=true;
            await BeginAsync(false);
            for(int lap=0;lap<2;lap++)
            {
                await Wait(()=>audio.Frame>=targets[0].Judge);
                Send(3,true);
                await Wait(()=>roll.Held[3]);
                Send(3,false);
                await Wait(()=>audio.Frame<rate*.4);
            }
            Review();
            Check(draft.Entries.Count==held.Length+2 && Picks(true).Length==5,"loop conflicts");
            await BeginAsync(true);
            Check(draft.Entries.SequenceEqual(held),"retry last only");
            Review();
            log.Add("two live loop passes, duplicate blocked, retry preserves earlier take OK");
            return batch;
        }
    }
}
