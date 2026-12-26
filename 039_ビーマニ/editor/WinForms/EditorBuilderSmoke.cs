namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task BuilderTestAsync(string folder)
    {
        var checks=new List<string>();
        void Check(bool result,string name)
        {
            if(!result)throw new InvalidOperationException(name+" / "+status.Text);
            checks.Add(name);
            StudyJson.Save(Path.Combine(folder,"checks.json"),checks);
        }
                const int rate=44100;
        var reference=new AudioTrack("test",rate,1,new float[rate]);
        LoadedStem Burst(string id,int hz)
        {
            var pcm=new float[rate];
            for(int i=0;i<8000;i++)pcm[4410+i]=(float)(.7*Math.Cos(2*Math.PI*hz*i/rate)*Math.Exp(-i/2200d));
            var audio=reference with{Samples=pcm};
            return new(new(id,id,id,"test",null),audio,new(audio,audio.Extent,0));
        }
        LoadedStem[] artificial=[Burst("Drums",80),Burst("Bass",440),Burst("Other",80)];
        var test=ChartBuilder.Build(reference,artificial,AssistState.Empty,[],1,new(["Drums","Bass","Other"],1,0,120));
        var voices=test.Report.Rows;
        StudyJson.Save(Path.Combine(folder,"synthetic.json"),voices);
        Check(voices.Count(r=>r.Choice==Proposal.Take)==2 && voices.Single(r=>r.Code=="similar").Choice==Proposal.Wait &&
            voices.Single(r=>r.Source=="Drums").Lane==1 && voices.All(r=>Math.Abs(r.Frame-4410)<441),"100ms kick + separate pitch + duplicate");
        var forced=ChartBuilder.Build(reference,artificial,test.State,[new(1,1,voices.Single(r=>r.Source=="Drums").Frame,100,0,0,1)],2,test.Report.Options);
        Check(forced.Report.Rows.Single(r=>r.Source=="Drums").KeyCode=="conflict","forced chord conflict");
        var map=new DrumMap(test.State,[]);
        var kick=voices.Single(r=>r.Source=="Drums");
        map.Assign([kick.Id],"manual","スネア系",4);
        var fixedState=test.State with{Musical=new MusicalSettings(MusicalMode.Drums,1,new(),new()){Drums=map.Saved}};
        foreach(int mode in new[]{0,1,2})
        {
            var pinned=ChartBuilder.Build(reference,artificial,fixedState,[],1,test.Report.Options with{Scratch=mode});
            Check(pinned.Report.Rows.Single(r=>r.Id==kick.Id) is {Lane:4,Pin:4},"protected manual KEY4 "+mode);
        }
        string copy=Path.Combine(folder,"input.ralproj.json");
        File.Copy(Path.Combine(folder,"../v949sources/four.ralproj.json"),copy);
        testProjectPicker=_=>null;
        await OpenProjectFileAsync(copy);
        var raw=original!;
        var tracks=stems.ToArray();
        var sources=tracks.Select(s=>s.Spec.Id).ToArray();
        var settings=new BuilderOptions(sources,1,0,bpm.Value);
        var chart=notes;var state=assist;
        var guarded=await Task.Run(()=>ChartBuilder.Build(raw,tracks,state,chart,nextNoteId,settings));
        var kept=ChartBuilder.Materialize(guarded,raw,tracks);
        Check(chart.Length>0 && chart.All(kept.Notes.Contains) && state.Candidates.Where(c=>c.Edited||c.Status!=CandidateStatus.Pending)
            .All(kept.State.Candidates.Contains),"existing project protected "+chart.Length+" notes");
        using var cancel=new CancellationTokenSource();
        try{ChartBuilder.Build(raw,tracks,state,chart,1,settings,cancel.Token,i=>cancel.Cancel());Check(false,"cancel");}
        catch(OperationCanceledException){Check(assist==state && notes==chart,"cancel before commit");}
        await ApplyAssistAsync(AssistState.Empty,chart:[]);
        ShowAssistPanel(stemId:sources[0],vertical:true);
        var originalState=assist;
        Size=new(1366,768);await Task.Delay(200);
        CaptureControl(this,Path.Combine(folder,"main.png"));
        Exception? failure=null;
        await assistPanel!.InspectBuilder(async window=>{
            try
            {
                void Shot(string name){window.Refresh();CaptureControl(window,Path.Combine(folder,name+".png"));}
                window.CaptureStage=i=>{if(i==3){Shot("progress");window.CaptureStage=null;}};
                window.Size=new(1320,720);await Task.Delay(120);Shot("settings");
                int frame=0;
                using var capture=new System.Windows.Forms.Timer{Interval=200};
                capture.Tick+=(_,_)=>{if(frame<120 && window.Width==1320 && window.Height==720)Shot($"frame{frame++:000}");};
                foreach(int d in new[]{0,2,1})
                {
                    window.level.SelectedIndex=d;
                    if(d==1)capture.Start();
                    var sw=System.Diagnostics.Stopwatch.StartNew();
                    await window.Generate();sw.Stop();
                    var draft=window.draft??throw new Exception(window.status.Text);
                    var report=draft.Report;var rows=report.Rows;
                    Check(rows.Length==904 && report.Options.Difficulty==d,"904 candidates "+d);
                    var proposed=ChartBuilder.Materialize(draft,raw,tracks);
                    var ok=rows.Where(r=>r.Choice==Proposal.Take).ToArray();
                    var groups=ok.GroupBy(r=>(r.Source,r.Group));
                    var scratch=rows.Where(r=>r.ScratchEvidence!=null).Select(r=>new{r.Id,r.Tone,r.Frame,r.Lane,r.ScratchEvidence,r.KeyReason}).ToArray();
                    Check(ok.Where(r=>r.Lane==6).All(r=>r.ScratchEvidence!=null && !r.Protected && r.Pin==0 && r.KeyCode=="scratch"),"SCR reasons "+d);
                    var stats=new{difficulty=d,scratch,ms=sw.ElapsedMilliseconds,workingMiB=Environment.WorkingSet/1048576,
                        peakMiB=System.Diagnostics.Process.GetCurrentProcess().PeakWorkingSet64/1048576,
                        total=rows.Length,take=ok.Length,wait=rows.Count(r=>r.Choice==Proposal.Wait),skip=rows.Count(r=>r.Choice==Proposal.Skip),
                        rate=ok.Length*raw.Rate/(double)raw.Frames,
                        conflict=ok.Length-ok.DistinctBy(r=>(r.Frame,r.Lane)).Count(),agreement=groups.Sum(g=>g.CountBy(r=>r.Lane).Max(x=>x.Value))/(double)ok.Length,
                        source=SourceColumn.Build(tracks.Select(s=>s.Spec),draft.State,[],[]).Select(s=>new{s.Label,s.Count,accepted=ok.Count(r=>r.Source==s.Id),
                            roles=s.Kind==0?rows.Where(r=>r.Source==s.Id).GroupBy(r=>r.Group).Select(g=>new{g.Key,n=g.Count(),accepted=g.Count(r=>r.Choice==Proposal.Take)}):null}),
                        reasons=rows.CountBy(r=>r.Code).ToDictionary(),placement=rows.CountBy(r=>r.KeyCode).ToDictionary()};
                    StudyJson.Save(Path.Combine(folder,$"level{d}.json"),stats);
                    Check(stats.conflict==0 && ok.Length==proposed.Notes.Length && rows.All(r=>r.KeyReason!="" && r.Reason!="" &&
                        (r.Code!="rank-ok" || r.Rank>=report.Options.Floor) && (r.Code!="rank" || r.Rank<report.Options.Floor)),"reasons + no collision "+d);
                    if(d!=1)continue;
                    var repeat=await Task.Run(()=>ChartBuilder.Build(raw,tracks,draft.State,[],1,settings));
                    Check(rows.SequenceEqual(repeat.Report.Rows),"repeatable from same candidates");
                    Shot("summary");await Task.Delay(400);capture.Stop();
                    Check(window.table.Items.Count==0,"summary before table");
                    foreach(var mode in new[]{0,2}){
                        var alt=await Task.Run(()=>ChartBuilder.Build(raw,tracks,draft.State,[],1,settings with{Scratch=mode}));
                        var scr=alt.Report.Rows.Where(r=>r.Lane==6 && r.Choice==Proposal.Take).ToArray();
                        Check((mode!=0 || scr.Length==0) && alt.Report.Rows.Select(r=>(r.Id,r.Choice)).SequenceEqual(rows.Select(r=>(r.Id,r.Choice))),"policy "+mode+" SCR "+scr.Length+" stable IDs");
                        StudyJson.Save(Path.Combine(folder,$"scratch{mode}.json"),scr.Select(r=>new{r.Id,r.Frame,r.Tone,r.KeyReason}));
                    }
                    capture.Start();
                    foreach(int index in new[]{2,3,4,5,6,1}){
                        window.filterBy.SelectedIndex=index;await Task.Delay(450);
                        int count=window.table.Items.Count;
                        Check(index switch{1=>count==904,2=>count>0,6=>count==scratch.Length,_=>count==rows.Count(r=>(int)r.Choice==index-3)},"filter "+index+" "+count);
                        if(index==2)Shot("review");
                        if(index==6){
                            Shot("scratch");
                            window.technical.Checked=true;await Task.Delay(600);Shot("analysis");window.technical.Checked=false;
                        }
                    }
                    capture.Stop();
                    foreach(int scale in new[]{125,150}){
                        window.ClientSize=new(1366*100/scale,728*100/scale);
                        await Task.Delay(90);
                        Shot("compact"+scale);
                        Check(window.table.Columns.Cast<ColumnHeader>().Sum(c=>c.Width)<=window.table.ClientSize.Width,"columns fit "+scale);
                    }
                    window.Size=new(1320,720);
                    window.Render(ok.First().Id);Shot("decision");
                    window.Render(ok.FirstOrDefault(r=>r.KeyCode=="conflict")?.Id??ok.Last().Id);Shot("placement");
                    window.Render(rows.First(r=>r.Choice==Proposal.Skip).Id);Shot("sources");
                    window.Render(ok.Last().Id);
                    window.choice.SelectedIndex=1;window.Modify();
                    Check(rows.Count(r=>r.Choice==Proposal.Take)==ok.Length-1,"manual hold");
                    window.choice.SelectedIndex=0;window.Modify();
                    Check(rows.Count(r=>r.Choice==Proposal.Take)==ok.Length,"manual take");
                    await window.Listen();await Task.Delay(260);
                    foreach(int mode in new[]{0,1})
                    {
                        window.ab.SelectedIndex=mode;
                        await window.Play();await Task.Delay(500);
                        Check(window.Playing,"A/B practice "+mode+" "+window.status.Text);
                        if(mode==1){await Task.Delay(2550);Shot("practice");Check(await window.HitFirst(),"judged first note using audio clock");}
                    }
                    capture.Start();
                    window.scope.SelectedIndex=1;
                    FrameRange? last=null;
                    foreach(var pair in new[]{1,2}){
                        window.compare.SelectedIndex=pair;
                        foreach(int side in new[]{0,1}){
                            window.ab.SelectedIndex=side;
                            await window.Play();await Task.Delay(350);
                            Check(window.Playing && (last==null || last==window.TrialRange),"difficulty "+pair+"/"+side+" "+window.status.Text);
                            last=window.TrialRange;
                            if(side==1)Shot("pair"+pair);
                        }
                    }
                    capture.Stop();
                    Check(originalState==assist && notes.Length==0,"preview non-destructive");
                    await window.Confirm();
                    if(window.DialogResult!=DialogResult.OK)throw new Exception(window.status.Text);
                }
            }
            catch(Exception e){failure=e;window.DialogResult=DialogResult.Cancel;}
        });
        if(failure!=null)throw failure;
        var expected=notes;
        Check(notes.Length>0 && assist.Builder!=null,"commit");
        await assistPanel.TravelShortcutAsync(true);
        Check(notes.Length==0 && assist.Candidates.Length==0,"undo");
        await assistPanel.TravelShortcutAsync(false);
        Check(notes.SequenceEqual(expected),"redo");
        var saved=Path.Combine(folder,"saved.ralproj.json");
        Check(await SaveProjectFileAsync(saved),"save");
        await OpenProjectFileAsync(saved);
        Check(notes.SequenceEqual(expected) && assist.Builder?.Rows.Length==904,"reload");
        Check(assist.Builder!.Signature==ChartBuilder.Signature(assist,notes,stems,bpm.Value),"signature");
        Check(assist.Builder.Options.Scratch==1 && notes.Count(n=>n.Lane==6)>0,"SCR saved and restored");
        var rerun=await Task.Run(()=>ChartBuilder.Build(raw,tracks,assist,expected,nextNoteId,settings));
        Check(ChartBuilder.Materialize(rerun,raw,tracks).Notes.SequenceEqual(expected),"no duplicates on reapply");
        var web=await ExportAsync(folder,true);
        Check(PlayerPackage.ReadAndValidate(web.Path).Notes.Length==notes.Length,"web "+notes.Length);
    }
    private sealed partial class ChartAssistPanel
    {
        internal Task InspectBuilder(Action<BuilderWindow> inspect)=>BuildChartAsync(inspect);
    }
}
