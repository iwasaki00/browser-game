namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task AssignmentTestAsync(string folder)
    {
        Size=new(1366,850);
        workspaceSettings=workspaceSettings with {AssignmentLine=new WorkspaceSettings().AssignmentLine,ReverseAssignmentWheel=false,AssignmentSpeed=null,AssignmentPitch=null,Windows=null};
        await UseDemoAsync();
        await InstallProjectAsync(original!,stems,[],applied,false);
        ShowAssistPanel(stemId:"demo",vertical:true);
        await assistPanel!.DetectForAssignment();
        if(assist.Candidates.Length<8) throw new Exception("解析 "+status.Text);
        var originalState=assist;
        var log=new List<string>();
        using var dialog=new AssignmentWindow(this,stems[0],original!.Extent,.30,true,false,.12f);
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
        var adopted=assist.Candidates.First(t=>t.ChartNoteId!=null);
        if(ResolveNote(adopted,adopted.ChartNoteId)?.Clip!=mix!.Clips.Single(c=>c.Note.Id==adopted.ChartNoteId).Audio)throw new Exception("clip reuse");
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
        using var second=new AssignmentWindow(this,stems[0],original!.Extent,.40,false,false,.12f);
        second.Show(this);
        await second.ExerciseAll(folder,log);
        second.FinishTest();
        var after=notes;
        await TravelAssistAsync(true);
        if(!notes.SequenceEqual(final))throw new Exception("All undo");
        await TravelAssistAsync(false);
        if(!notes.SequenceEqual(after))throw new Exception("All redo");
        string result=Path.Combine(folder,"all.ralproj.json");
        StudyJson.Save(result,StudyJson.RelativePaths(result,CaptureProject()));
        await RestoreProjectAsync(result);
        if(!notes.SequenceEqual(after))throw new Exception("all reload");
        CaptureControl(this,Path.Combine(folder,"all-applied.png"));
        log.Add("All commit undo/redo/reload OK");
        await ExerciseRestoreAsync(folder,log);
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
            Check(recording && !CanListen && !listen.Visible,"begin");
            Shot("recording");
            int[] inputOrder=[2,3,0,1,4,5];
            Check(heightSlider.Value==70,"default line");
            int[] initial=targets.Select(c=>c.Lane).ToArray();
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
                int lane=inputOrder[i];
                Send(lane,true);Send(lane,true,true);
                await Wait(()=>roll.Held[lane]);
                var entry=draft.Entries.Last();
                log.Add($"{DefaultLaneKeys[lane]} frame={entry.Input}, expected={t.Judge}, delta={entry.Delta*1000d/rate:F2} ms");
                Check(entry.Target==t && entry.Lane==lane+1 && draft.Entries.Count==i+1,"mapping");
                Check(roll.PreviewLane(t)==lane+1 && t.Lane==initial[i],"right preview");
                if(i==2)
                {
                    Shot("input");
                    film.Stop();
                    pause.PerformClick();
                    await Task.Delay(90);
                    Check(audio.Paused,"pause");
                    int frozen=roll.Position;
                    foreach(int height in new[]{90,45,60})
                    {
                        heightSlider.Value=height;
                        roll.Refresh();
                        Check(roll.Position==frozen && roll.Bar(t.Id,false).Y==roll.Bar(t.Id,true).Y,"line sync");
                    }
                    Shot("height");
                    var hit=roll.Bar(t.Id,false);
                    var point=new Point(hit.Left+4,hit.Top+3);
                    roll.HitTestNotes(point);
                    roll.HitTestNotes(point,true);
                    await Wait(()=>audition.Diagnostics?.Saw("first-nonzero-pcm")==true);
                    Check(audio.Paused && roll.Position==frozen && selectedNote==t && checks.Count==0,"paused preview");
                    Shot("paused-preview");
                    pause.PerformClick();
                    if(frames!=null)film.Start();
                }
                Send(lane,false);
                await Wait(()=>!roll.Held[lane]);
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
            Check(roll.PreviewLane(targets[6])==targets[6].Lane,"conflict stayed in place");
            int frozenAt=roll.Position;
            roll.Wheel(-120);
            Check(roll.Position==frozenAt+rate/4,"normal wheel");
            wheelMode.SelectedIndex=1;
            roll.Wheel(-120);
            Check(roll.Position==frozenAt,"reverse wheel");
            log.Add("standard down +250 ms, reverse down -250 ms");
            Check(acceptAll.Visible && all.Visible,"both buttons");
            MoveTo(frozenAt+rate/5);
            roll.Refresh();
            var target=targets[5];
            var left=roll.Bar(target.Id,false);
            var right=roll.Bar(target.Id,true);
            Check(left.Y==right.Y && left.Y>roll.Line && right.X>left.X,"passed and synced");
            roll.HitTestNotes(new(right.Left+4,right.Top+3));
            Check(selectedNote==target && sample!=null && !include.Checked,"select right");
            var reference=sample!.Clip;
            await ListenAsync();
            await ListenAsync();
            Check(audition.Active && checks.Count==0,"replay");
            include.Checked=true;
            Shot("selected");
            roll.HitTestNotes(new(left.Left+4,left.Top+3));
            Check(!audition.Active && include.Checked && sample!.Clip.Samples.SequenceEqual(reference.Samples),"left preserves check and clip");
            include.Checked=false;
            await ListenAsync();
            ShowChoice(0,true);
            Check(!audition.Active && checks.Count==0,"switch");
            await ListenAsync();
            var esc=new Message();
            Check(ProcessCmdKey(ref esc,Keys.Escape) && !audition.Active,"esc");
            Check(owner.ResolveNote(target with {SourceId="absent"},null)==null,"missing");
            Check(owner.ResolveNote(target with {Cut=new FrameRange(0,0)},null)==null,"invalid cut");
            log.Add("Paused and stopped audition, PCM supplied, both sides, replay, selection isolation, recording lock, switch, Esc, missing source OK");
            Size=new(730,560);
            Shot("compact");
            Check(roll.Width<=roll.Parent!.ClientSize.Width && actions.Controls.Cast<Control>().Where(c=>c.Visible).All(c=>actions.ClientRectangle.Contains(c.Bounds)),"compact roll fit");
            Size=new(1240,760);
            owner.SaveWorkspace();
            Check(WorkspaceSettings.Read(owner.UiSettingsFile) is {AssignmentLine:60,ReverseAssignmentWheel:true},"saved line");
            log.Add("fixed baseline, right change, pause, 45/60/90%, shared Y, post-line, linked selection, restored setting OK");
            log.Add("simultaneous keys, repeat suppression, individual and safe batch selection OK");
            var held=draft.Entries.ToArray();
            resumeSetup.PerformClick();
            first.Value=.3m;
            last.Value=.7m;
            repeat.Checked=true;
            speed.SelectedIndex=Array.IndexOf(EditingStream.Rates,.40);
            await BeginAsync(false);
            for(int lap=0;lap<2;lap++)
            {
                await Wait(()=>audio.Frame>=targets[0].Judge);
                roll.Refresh();
                Check(roll.Bar(targets[0].Id,false).Y==roll.Bar(targets[0].Id,true).Y,"loop Y");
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
            resumeSetup.PerformClick();
            reviewAgain.PerformClick();
            Check(Picks(true).Length==6 && reviewing,"review again");
            ShowChoice(0,true);
            using var scaled=new Font(Font.FontFamily,Font.Size*1.5f);
            Scale(new SizeF(1.5f,1.5f));
            Font=scaled;
            Size=new(1366,768);
            Shot("large-text");
            Check(roll.Bar(c.Id,true).Y==roll.Bar(c.Id,false).Y && apply.Bounds.Bottom<=actions.Height,"scaled");
            log.Add("730x560 and 150% control/font scaling simulation OK");
            log.Add("two live loop passes, duplicate blocked, retry preserves earlier take OK");
            return batch;
        }
    }
}
