namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task DrumTestAsync(string folder)
    {
        var checks=new List<string>();
        void Check(bool result,string name)
        {
            if(!result)throw new InvalidOperationException(name+" / "+status.Text);
            checks.Add(name);
            StudyJson.Save(Path.Combine(folder,"drums.json"),checks);
        }
        testProjectPicker=_=>null;
        Size=new(1920,1080);
        string copy=Path.Combine(folder,"input.ralproj.json");
        File.Copy(Path.Combine(folder,"../v949focus2/result.ralproj.json"),copy);
        await OpenProjectFileAsync(copy);
        var drums=stems.Single(s=>s.Spec.Name.Contains("Drums")).Spec.Id;
        ShowAssistPanel(stemId:drums,vertical:true);
        var panel=assistPanel!;
        panel.StartSourcesTest();
        panel.ChooseColumn(drums);
        await panel.CheckDrums(folder,Check);
        var saved=Path.Combine(folder,"saved.ralproj.json");
        var expected=notes;
        var mapping=assist.Musical!.Drums!;
        Check(await SaveProjectFileAsync(saved),"save");
        await OpenProjectFileAsync(saved);
        Check(notes.SequenceEqual(expected) && mapping.Count>0 && mapping.All(k=>assist.Musical?.Drums?[k.Key]==k.Value),"reload manual bindings");
        var web=await ExportAsync(folder,true);
        Check(PlayerPackage.ReadAndValidate(web.Path).Notes.Length==notes.Length,"Web "+notes.Length);
    }

    private sealed partial class ChartAssistPanel
    {
        private Action<DrumMap,ArrangementPlan,AudioOutput>? inspectDrums;
        internal async Task CheckDrums(string folder,Action<bool,string> check)
        {
            SetAdoptedFocus(false);
            ShowSuggestions();
            var other=editor.notes;
            check(SelectedSourceCandidates().Length==281 && other.Length==144,"281 + 144, suggestions "+suggestions.Count);
            var ids=suggestions.Concat(SelectedSourceCandidates().Select(c=>c.Id)).Distinct().Take(169).ToHashSet();
            await AdoptAsync(ids);
            var original=editor.notes;
            check(original.Length==313,"adopt 169 / pending 112");
            var drum=SelectedSource.Spec.Id;
            var subset=editor.assist with {Candidates=SelectedSourceCandidates()};
            var features=MusicalArrangement.Analyze(subset,new Dictionary<string,AudioTrack>{{drum,SelectedSource.Aligned!.Track}},original);
            check(features.Count==281,"real analysis");
            var map=new DrumMap(subset,features);
            StudyJson.Save(Path.Combine(folder,"groups.json"),map.Voices.Values.GroupBy(v=>v.Role).Select(g=>new{g.Key,total=g.Count(),adopted=g.Count(v=>ids.Contains(v.Id)),high=g.Count(v=>v.Confidence=="高")}));
            var row=BeatArrangement.Preview(subset,original.Where(n=>n.SourceId==drum).ToArray(),raw.Rate,new(120,0,Scope:ArrangementScope.Adopted,IncludeManual:true));
            var a=row.Rows.First(r=>r.Eligible);
            var b=row.Rows.Last(r=>r.Eligible) with {Frame=a.Frame};
            var sample=new DrumMap(subset,features);
            sample.Assign([a.CandidateId!.Value],"test","キック系",1);
            sample.Assign([b.CandidateId!.Value],"test2","キック系",0);
            var pair=sample.Arrange(row with {Rows=[b,a]},[]);
            check(pair.Rows[1].After==1 && pair.Rows[0].After!=1 && sample.Exceptions==1,"pin wins chord");
            var c=subset.Candidates.Single(x=>x.Id==a.CandidateId);
            var reversed=new DrumMap(subset with {Candidates=subset.Candidates.Reverse().ToArray()},features);
            check(map.Voices.All(p=>reversed.Voices[p.Key]==p.Value),"order independent groups");
            var stale=new DrumMap(subset with {Musical=new MusicalSettings(MusicalMode.Drums,1,[],[]){Drums=sample.Saved},
                Candidates=[c with {RunId=c.RunId+1}]},features);
            check(stale.Stale>0 && stale.Voices[c.Id].Pin==0,"stale analysis protected");
            Synthetic(c,check);
            Exception? failure=null;
            AudioOutput? audio=null;
            ArrangementPlan? plan=null;
            inspectDrums=(d,p,o)=>{plan=p;audio=o;};
            await ArrangeAsync(async dialog=>{
                try
                {
                    IEnumerable<Control> Walk(Control parent)=>parent.Controls.Cast<Control>().SelectMany(c=>Walk(c).Prepend(c));
                    T Find<T>(string name)where T:Control=>Walk(dialog).OfType<T>().First(x=>x.Name==name || x.Text==name);
                    void Click(string label)=>Find<Button>(label).PerformClick();
                    void Shot(string name){dialog.Refresh();CaptureControl(dialog,Path.Combine(folder,name+".png"));}
                    async Task WaitFor(Func<bool> ok)
                    {
                        for(int i=0;i<180&&!ok();i++)await Task.Delay(30);
                        if(!ok())throw new Exception("timeout "+Find<Label>("liveStatus").Text);
                    }
                    await Task.Delay(150);
                    check(Find<ComboBox>("musicMode").SelectedIndex==4,"Drums default");
                    Click("詳細を閉じる");
                    Shot("mode");
                    check(plan!.Rows.Count(r=>r.Eligible)==169,"scope 169");
                    check(plan.Conflicts==0,map.Rates(plan)+$" moved {plan.Moved} conflicts {plan.Conflicts}");
                    Find<CheckBox>("3回").Checked=true;
                    typeof(Form).GetMethod("OnKeyDown",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic)!
                        .Invoke(dialog,[new KeyEventArgs(Keys.F11)]);
                    await WaitFor(()=>audio?.Diagnostics?.Saw("first-nonzero-pcm")==true);
                    Shot("audition");
                    check(audio!.Active,"F11 + triple playback");
                    Find<CheckBox>("3回").Checked=false;
                    Click("■ 停止");
                    Click("音色グループ");
                    var list=Find<ListView>("drumGroups");
                    Shot("groups");
                    foreach(ListViewItem item in list.Items)
                    {
                        item.Selected=true;
                        Click("♪ 音色グループを試聴");
                        await WaitFor(()=>audio?.Diagnostics?.Saw("first-nonzero-pcm")==true);
                        Click("■ 停止");
                    }
                    check(true,"group previews "+list.Items.Count);
                    int priorCount=list.Items.Count;
                    var selectedRow=Find<ListView>("candidateList");
                    var firstRow=selectedRow.Items.Cast<ListViewItem>().First(i=>i.Tag is LaneChange {Eligible:true});
                    firstRow.Selected=true;
                    var firstVoice=map.Voices[((LaneChange)firstRow.Tag!).CandidateId!.Value];
                    Click("右の候補を分割");
                    check(list.Items.Count==priorCount+1,"split");
                    list.Items.Cast<ListViewItem>().First(i=>((DrumMap.Voice)i.Tag!).Group==firstVoice.Group).Selected=true;
                    Click("右の候補の組を統合");
                    check(list.Items.Count==priorCount,"merge");
                    list.Items[0].Selected=true;
                    Find<ComboBox>("role").SelectedItem="クラップ系";
                    Find<ComboBox>("drumLane").SelectedIndex=2;
                    Click("分類・KEYを仮設定");
                    Shot("manual");
                    Click("譜面へ戻る");
                    var listRows=Find<ListView>("candidateList");
                    var chosen=listRows.Items.Cast<ListViewItem>().First(i=>i.Tag is LaneChange {Eligible:true});
                    chosen.Selected=true;
                    chosen.EnsureVisible();
                    Shot("compare");
                    int start=plan.Rows.Where(r=>r.Eligible).OrderBy(r=>r.Frame).Skip(8).First().Frame;
                    Find<NumericUpDown>("begin").Value=(start-raw.Rate/2)/(decimal)raw.Rate;
                    foreach(int index in new[]{0,1,2})
                    {
                        Find<ComboBox>("listenMode").SelectedIndex=index;
                        Click("▶ 聴く");
                        await WaitFor(()=>audio?.Diagnostics?.Saw("first-nonzero-pcm")==true);
                        Click("■ 停止");
                        check(true,"range audio "+index);
                    }
                    AudioTrack[]? previousPcm=null;
                    foreach(int index in new[]{1,0})
                    {
                        Find<ComboBox>("ab").SelectedIndex=index;
                        Click("▶ この配置を試奏");
                        var board=Find<GameBoard>("");
                        await WaitFor(()=>board.Visible && board.Game!=null && board.Frame>start-raw.Rate/2);
                        var game=board.Game;
                        check(game.FreeKeys && game.Notes.Length>0 && game.Notes.All(n=>plan.Rows.Any(r=>r.NoteId==n.Note.Id && n.Note.Lane==(index==1?r.After:r.Before))),"AB "+index);
                        if(previousPcm!=null)check(game.Notes.Select(n=>n.Audio).SequenceEqual(previousPcm),"AB shared audio");
                        previousPcm=game.Notes.Select(n=>n.Audio).ToArray();
                        var first=game.Notes.First();
                        await WaitFor(()=>board.Frame>=first.Note.Start);
                        typeof(Form).GetMethod("OnKeyDown",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic)!
                            .Invoke(dialog,[new KeyEventArgs(editor.laneKeys[first.Note.Lane-1])]);
                        check(game.Results.Any(h=>h.InputFrame!=null),"manual hit "+index);
                        Shot("practice"+index);
                        Click("■ 停止");
                    }
                    Find<ComboBox>("ab").SelectedIndex=1;
                    check(original.SequenceEqual(editor.notes) && editor.assist.Musical?.Drums==null,"draft isolated");
                    check(Find<Button>("この配置を採用").Enabled,"apply enabled");
                    Click("この配置を採用");
                }
                catch(Exception e){failure=e;dialog.DialogResult=DialogResult.Cancel;}
            });
            inspectDrums=null;
            if(failure!=null)throw failure;
            check(editor.notes.Where(n=>n.SourceId!=drum).SequenceEqual(other) && editor.assist.Musical?.Drums?.Count>0,"Other preserved");
            var result=editor.notes;
            await TravelAsync(true);
            check(original.SequenceEqual(editor.notes) && editor.assist.Musical?.Drums==null,"undo");
            await TravelAsync(false);
            check(result.SequenceEqual(editor.notes) && editor.assist.Musical?.Drums?.Count>0,"redo");
        }

        private static void Synthetic(NoteCandidate model,Action<bool,string> check)
        {
            const int rate=44100;
            foreach(var (name,hz,decay,level,seconds) in new[]{
                ("キック系",80,22,.6,.2),("タム系",250,20,.6,.2),("スネア系",205,22,.6,.2),
                ("クローズドハイハット系",0,45,.4,.2),("オープンハイハット系",0,7,.4,.2),
                ("シンバル系",0,1,.4,.2),("短音",80,20,.6,.01),("微小",80,20,.000001,.2),("混合",80,20,.7,.2)})
            {
                var samples=new float[(int)(seconds*rate)];
                var rnd=new Random(59);
                double last=0,lp=0;
                for(int i=0;i<samples.Length;i++)
                {
                    double t=i/(double)rate,noise=rnd.NextDouble()*2-1;
                    lp=.72*lp+.28*noise;
                    double x=Math.Sin(2*Math.PI*hz*t);
                    if(name=="スネア系")x=.22*x+lp;
                    if(hz==0)x=noise-last;
                    if(name=="混合")x=.6*x+.5*(noise-last);
                    last=noise;
                    samples[i]=(float)(level*x*Math.Exp(-t*decay));
                }
                var track=new AudioTrack(name,rate,1,samples);
                var state=new AssistState(new(),[],[model with {ChartNoteId=null,Cut=track.Extent}],[]);
                var guess=MusicalArrangement.Analyze(state,new Dictionary<string,AudioTrack>{{model.SourceId,track}},[])[model.Id].Drum;
                check(guess.Role==(name is "短音" or "微小" or "混合"?"不明・混合音":name),name+" → "+guess.Role);
            }
        }
    }
}
