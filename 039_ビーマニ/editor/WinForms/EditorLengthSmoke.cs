namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task LengthTestAsync(string folder)
    {
        string Here(string f)=>Path.Combine(folder,f);
        var checks=new List<string>();
        void Check(bool ok,string result)
        {
            if(!ok) throw new InvalidOperationException(result+" / "+status.Text);
            checks.Add(result);
            StudyJson.Save(Here("length-checks.json"),checks);
        }
        testProjectPicker=_=>null;
        Size=new(1920,1080);
        var source=Here("four.ralproj.json");
        if(!File.Exists(source))source=Path.GetFullPath(Here("../v945-sources-test/four.ralproj.json"));
        await OpenProjectFileAsync(source);
        Check(stems.Length==4 && assist.Candidates.Length==904 && gameLength==null,"original project");
        var legacy=await ExportAsync(folder,true);
        StudyJson.Save(Here("legacy.json"),legacy);
        int rate=original!.Rate;
        var extra=new Dictionary<int,(int Lane,int At)>();
        void Take(string name,double second,int lane,double? judge=null)
        {
            var id=stems.Single(s=>s.Spec.Name.Contains(name)).Spec.Id;
            var candidate=assist.Candidates.Where(c=>c.SourceId==id && c.Status==CandidateStatus.Pending && !extra.ContainsKey(c.Id))
                .MinBy(c=>Math.Abs(c.Onset-second*rate))!;
            extra.Add(candidate.Id,(lane,judge.HasValue?(int)(judge.Value*rate):candidate.Judge));
        }
        Take("Other",9,5);
        Take("Drums",10.65,1);
        Take("Other",11.32,2);
        Take("Vocals",12.35,3);
        Take("Bass",25,4,25);
        Take("Drums",25,1,25);
        Take("Vocals",25,1,25);
        Take("Other",25,6,25);
        Take("Bass",35,2);
        Take("Other",74,5);
        var next=assist with {Candidates=assist.Candidates.Select(c=>extra.TryGetValue(c.Id,out var part)?
            c with {Lane=part.Lane,Judge=part.At,Edited=true}:c).ToArray()};
        var adopted=ChartAssist.Adopt(next,notes,extra.Keys.ToHashSet(),nextNoteId,AssistSources(),original);
        await ApplyAssistAsync(adopted.State,chart:adopted.Notes,newId:adopted.NextId);
        var savedNotes=notes.ToArray();
        Check(notes.Length==14 && notes.GroupBy(n=>n.SourceId).All(g=>g.Count()>=2),"multiple per stem");
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        assistPanel!.StartSourcesTest();
        var dialog=new LengthDialog(this);
        using(dialog)
        {
            dialog.Show(this);
            for(int k=0;k<200&&!dialog.Ready;k++)await Task.Delay(30);
            Check(dialog.Ready,"waveform");
            var w=dialog.wave;
            dialog.region.SelectedIndex=3;
            await dialog.Listen(false);
            for(int k=0;k<100&&!dialog.Started;k++)await Task.Delay(25);
            Check(dialog.Started && dialog.time.Text.StartsWith("原曲 "),"full original "+dialog.time.Text);
            dialog.region.SelectedIndex=0;
            dialog.from.Value=10;dialog.to.Value=75;
            dialog.head.Checked=true;dialog.tail.Checked=true;
            dialog.curve.SelectedIndex=1;
            Check(dialog.Value==new GameLength(10*rate,75*rate,rate/2,rate*3,FadeCurve.Smooth),"numeric + fades");
            CaptureControl(dialog,Here("length-1.png"));
            var saved=dialog.Value;
            int anchor=w.X(rate*10), at=w.FrameAt(anchor);
            w.Magnify(4,anchor);
            Check(Math.Abs(w.FrameAt(anchor)-at)<=1 && dialog.Value==saved,"4x anchor unchanged");
            w.ScrollTo(rate*6);
            CaptureControl(dialog,Here("length-4.png"));
            void Drag(int start,int end)
            {
                void Send(string name,int sec)=>typeof(LengthWave).GetMethod(name,System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic)!
                    .Invoke(w,[new MouseEventArgs(MouseButtons.Left,1,w.X(rate*sec),w.Height/2,0)]);
                Send("OnMouseDown",start);
                Send("OnMouseMove",end);
                Send("OnMouseUp",end);
            }
            Drag(10,11);
            Check(Math.Abs(dialog.from.Value-11)<.05m,"start marker at 4x");
            dialog.from.Value=10;
            w.ScrollTo(rate*62);
            Drag(75,74);
            Check(Math.Abs(dialog.to.Value-74)<.05m,"end marker at 4x");
            dialog.to.Value=75;
            w.Magnify(1);
            Check(w.First==0 && dialog.Value==saved,"reset zoom preserves fades");
            foreach(bool edited in new[]{false,true})
            {
                await dialog.Listen(edited);
                for(int k=0;k<100&&!dialog.Started;k++)await Task.Delay(25);
                Check(dialog.Started,edited?"after playback":"before playback");
            }
            await Task.Delay(450);
            CaptureControl(dialog,Here("length.png"));
            dialog.pause.PerformClick();
            var frozen=dialog.time.Text;
            await Task.Delay(200);
            Check(frozen==dialog.time.Text && frozen.Contains("01:05.000") && frozen.Contains("原曲位置"),"pause "+frozen);
            dialog.pause.PerformClick();
            await Task.Delay(250);
            Check(dialog.time.Text!=frozen,"resume "+dialog.time.Text);
            dialog.Close();
            ApplyLength(dialog.Value);
        }
        var settings=gameLength!;
        await TravelAssistAsync(true);
        Check(gameLength==null && notes.SequenceEqual(savedNotes),"undo");
        await TravelAssistAsync(false);
        Check(gameLength==settings && notes.SequenceEqual(savedNotes),"redo");
        var path=Here("trim.ralproj.json");
        Check(await SaveProjectFileAsync(path),"save copy");
        await OpenProjectFileAsync(path);
        Check(gameLength==settings && notes.SequenceEqual(savedNotes),"reload");
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        assistPanel!.CaptureLengthCharts(folder);
        var rendered=await Task.Run(()=>settings.Render(mix!));
        await Task.Run(()=>AuditRounds(rendered,folder));
        var comparison=rendered.Compare(rendered.Original.Extent);
        Check(comparison.MaxAbsoluteError<1e-6 && comparison.AutoOver==0,"aligned auto");
        var package=await ExportAsync(folder,true);
        var manifest=PlayerPackage.ReadAndValidate(package.Path);
        Check(manifest.DurationSamples==65*rate && package.Notes==13 && manifest.InitialKeys?.Single().Lane==5,"Web crop and carry");
        Check(manifest.Notes.Count(n=>n.JudgeSample==15*rate)==4 && manifest.Notes.Count(n=>n.JudgeSample==15*rate && n.Lane==1)==2,"chord and same lane layers");
        Check(package.Verification.MaxVsOriginal<=3d/32768 && package.Verification.Clipped==0,"PCM16");
        StudyJson.Save(Here("export.json"),new {package.Path,package.Notes,package.Verification,comparison,package.Gain,settings});
        OpenPractice();
        for(int k=0;k<800 && practice==null;k++)await Task.Delay(25);
        var p=practice!;
        Check(p!=null && p.area.Items.Count==3 && p.game.Range.Length==65*rate,"practice options");
        Check(p!.area.SelectedIndex==0 && p.game.Range.Start==0 && p.area.Text.StartsWith("曲全体") && p.area.Text.Contains($"{65:F3}"),"whole 65s by default");
        Size=new(1366,768);
        p.back.Focus();
        await Task.Yield();
        p.Refresh();
        CaptureControl(this,Here("whole-trimmed.png"));
        p.area.SelectedIndex=1;
        Check(p.game.Range.Length<65*rate,"switch to trimmed view");
        p.area.SelectedIndex=2;
        Check(p.game.Range.End==65*rate,"marker respects trimmed end");
        p.area.SelectedIndex=0;
        p.freeKeys.Checked=true;
        p.game.Hit(5,0);
        Check(p.game.FreeCount==1,"carry free sound");
        p.area.SelectedIndex=1;
        Check(p.game.Range.Start==13*rate,"view");
        p.area.SelectedIndex=2;
        Check(p.game.Range.Start==14*rate,"marker");
        // Advance the PCM reader to the instant all four chosen stems are judged.
        var chord=15*rate;
        var pre=new float[(chord-p.game.First)*original.Channels];
        Check(p.game.Read(pre,0,pre.Length)==pre.Length,"count-in and seek");
        foreach(int lane in new[]{1,4,6})p.game.Hit(lane,chord);
        var hits=p.game.Results.Where(r=>r.ScheduledFrame==chord).ToArray();
        Check(hits.Length==4 && hits.Count(h=>h.Lane==1)==2,"four manual sounds from three keys");
        var voices=rendered.Clips.Where(c=>hits.Any(h=>h.NoteId==c.Note.Id)).ToArray();
        var pcm=new float[1024*original.Channels];
        p.game.Read(pcm,0,pcm.Length);
        Check(voices.Select(c=>c.ResolvedSourceId).Distinct().Count()==4 && Enumerable.Range(0,pcm.Length).All(i=>
            Math.Abs(pcm[i]-Gain(previewGain)*(rendered.Background.Samples[chord*original.Channels+i]+voices.Sum(c=>c.Audio.Samples[i])))<1e-6),"manual 4-stem PCM");
        p.automatic.Checked=true;
        await p.StartAsync();
        for(int i=0;i<360 && p.game.Results.Count(r=>r.JudgeFrame==15*rate)<4;i++) await Task.Delay(25);
        Check(p.game.Results.Count(r=>r.JudgeFrame==15*rate && r.Grade=="PERFECT")==4,"auto playback "+p.game.Score+" "+p.Status);
        CaptureControl(this,Here("practice.png"));
        p.stop.PerformClick();
        p.back.PerformClick();
        Check(practice==null && notes.SequenceEqual(savedNotes),"unchanged");
        OpenPractice();
        for(int k=0;k<800 && practice==null;k++)await Task.Delay(25);
        Check(practice!.area.SelectedIndex==0 && practice.game.Range==new FrameRange(0,65*rate),"trimmed whole on re-entry");
        practice.back.PerformClick();
    }

    private sealed partial class ChartAssistPanel
    {
        internal void CaptureLengthCharts(string folder)
        {
            StartSourcesTest();
            SetChartFocus(false);
            secondsView.Value=8;
            void Shot(int second,string file)
            {
                SetVerticalWindow(second*raw!.Rate);
                vertical.Update();
                CaptureControl(editor,Path.Combine(folder,file+".png"));
            }
            var timings=new List<double>();
            for(int j=0;j<3;j++)
            {
                var timer=System.Diagnostics.Stopwatch.StartNew();
                for(int i=0;i<60;i++){SetVerticalWindow(i*raw!.Rate/32);vertical.Update();}
                timings.Add(timer.Elapsed.TotalMilliseconds/60);
            }
            StudyJson.Save(Path.Combine(folder,"scroll.json"),new {vertical.Width,vertical.Height,marks.Length,timings});
            Shot(7,"start");
            Shot(71,"end");
            sourceView.SelectedIndex=0;
            Shot(23,"combined");
            sourceView.SelectedIndex=1;
            markedFrame=24*raw!.Rate;
        }
    }
}
