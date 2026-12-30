namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private readonly Button arrange = ButtonFor("譜面の配置を提案");

        private Dictionary<int, Attack> Attacks(AssistState state)
        {
            var tracks = editor.stems.Where(x => x.Aligned != null).ToDictionary(x => x.Spec.Id, x => x.Aligned!.Track);
            return state.Candidates.Where(x => tracks.ContainsKey(x.SourceId))
                .ToDictionary(x => x.Id, x => Attack.Measure(tracks[x.SourceId], x.Onset));
        }

        private async Task ArrangeAsync(Action<Form>? observe = null)
        {
            if (occupied || editor.busy || raw is null) return;
            editor.StopPlayback();
            StopTrial();
            if (source.SelectedItem is not LoadedStem targetStem) { Report("編集する音源を選んでください。"); return; }
            var targetId = targetStem.Spec.Id;
            var originalState = editor.assist;
            var originalChart = editor.notes;
            var state = originalState with { Candidates = SelectedSourceCandidates() };
            var chart = originalChart.Where(n => n.SourceId == targetId).ToArray();
            var foreign = originalChart.Where(n=>n.SourceId!=targetId).Select(n=>(n.Start,n.Lane)).ToHashSet();
            var column = SourceColumn.Build(loadedStems.Select(s=>s.Spec),originalState,originalChart,sourceOrder).First(c=>c.Id==targetId);
            var ids = Selection();
            Dictionary<int,Attack> attacks=[];
            var sourceNames=editor.stems.ToDictionary(s=>s.Spec.Id,s=>s.Spec.Name);
            var old=state.Musical;
            var sourceModes=new Dictionary<string,MusicalMode>(old?.Sources ?? []);
            var pins=new Dictionary<string,int>(old?.Pins ?? []);
            var features=new Dictionary<int,SoundFeature>();
            // Prevent edits while measuring; the dialog is shown once per snapshot.
            occupied=true;
            editor.UseWaitCursor=true;
            var cancelAnalysis=this.cancel;
            using var analysis=new CancellationTokenSource();
            var previousCancel=cancelAnalysis.Enabled;
            var previousVisible=cancelAnalysis.Visible;
            void Abort(object? sender,EventArgs args)=>analysis.Cancel();
            cancelAnalysis.Enabled=true;
            cancelAnalysis.Visible=true;
            cancelAnalysis.Click+=Abort;
            var revisionStems=editor.stems;
            var featureTracks=revisionStems.Where(s=>s.Aligned!=null).ToDictionary(s=>s.Spec.Id,s=>s.Aligned!.Track);
            try
            {
                features=await Task.Run(()=>MusicalArrangement.Analyze(state,featureTracks,chart,analysis.Token));
                analysis.Token.ThrowIfCancellationRequested();
                if(editor.IsDisposed || editor.stems!=revisionStems)return;
                attacks=Attacks(state);
            }
            catch(OperationCanceledException){Report("音色解析を中止しました。");return;}
            catch(Exception ex) { Report("解析できません。"+ex.Message); return; }
            finally { cancelAnalysis.Click-=Abort; cancelAnalysis.Enabled=previousCancel; cancelAnalysis.Visible=previousVisible; occupied=false;editor.UseWaitCursor=false; }
            if(editor.IsDisposed || editor.assist!=originalState || editor.notes!=originalChart || (source.SelectedItem as LoadedStem)?.Spec.Id != targetId) return;
            using var dialog = new Form
            {
                Text = "譜面の配置を提案  |  拍の設定とレーンを確認（時刻は保持）",
                ClientSize = new(1240, 830),
                MinimumSize = new(820, 600),
                StartPosition = FormStartPosition.CenterParent,
                AutoScaleMode = AutoScaleMode.Dpi,
                BackColor = Color.AliceBlue
            };
            var root = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new(10), ColumnCount = 1, RowCount = 7 };
            for (var i = 0; i < 7; i++) root.RowStyles.Add(new(i == 3 ? SizeType.Percent : SizeType.AutoSize, i == 3 ? 100 : 0));
            dialog.Controls.Add(root);
            var scope = Choice();
            scope.Items.AddRange(["保留のみ", "採用済みのみ", "採用＋保留", "選択のみ"]);
            scope.SelectedIndex = chart.Length>0?1:0;
            scope.Width=130;
            dialog.AutoScroll=true;
            root.MinimumSize=new Size(dialog.LogicalToDeviceUnits(1100),dialog.LogicalToDeviceUnits(650));
            var style = Choice();
            style.Items.AddRange(["リズム重視", "演奏しやすさ重視", "バランス重視", "繰り返し優先", "分散優先", "両立型（推奨）"]);
            style.SelectedIndex = (int)ArrangementStyle.Hybrid;
            style.Width = 156;
            var unit = Choice();
            unit.Items.AddRange(["1小節", "2小節", "4小節", "8小節"]);
            unit.SelectedIndex = old?.Bars switch {1=>0,4=>2,8=>3,_=>1};
            unit.Width = 84;
            var scratch = new CheckBox { Text = "SCRATCHも使う", AutoSize = true };
            var manual = new CheckBox { Text = "手動編集済みも含める", AutoSize = true };
            var speed = Number(1, 999, editor.bpm.Value, 2);
            var first = Number(-20000000, 20000000, (decimal)state.Grid.Origin * 1000 / raw.Rate, 3);
            first.Minimum = -(first.Maximum = (decimal)raw.Frames * 1000 / raw.Rate);
            speed.Dock = first.Dock = DockStyle.None;
            var confirmed = new CheckBox { Text = "第1拍を確認済み", AutoSize = true, Checked = state.Grid.OriginConfirmed };
            var method=Choice();
            method.Name="musicMode";
            method.Width=240;
            method.Items.AddRange(["音色をそろえる","音階に合わせる","音色＋音階を自動判断（推奨）","従来の配置方式","ドラム音色別に配置（推奨）"]);
            method.SelectedIndex=column.Kind==0?4:old is not null && old.Mode!=MusicalMode.Drums && Enum.IsDefined(old.Mode)?(int)old.Mode:2;
            var advanced=ButtonFor("詳細設定");
            var propose=ButtonFor("配置を提案");
            var guide=Info("",1080);
            var explanation=Info("",1080);
            var heading = Heading($"編集対象：{column.Name}　候補{state.Candidates.Length}件　{Counts(state.Candidates)}");
            heading.BackColor = VerticalChartView.SourceTint(column.Kind);
            var options=Buttons(heading,Info("対象"),scope,Info("配置方式"),method,style,Info("単位"),unit,propose,advanced,guide);
            root.Controls.Add(options,0,0);
            var meter = Choice();
            meter.Width = 76;
            meter.Items.AddRange(["4/4", "3/4", "6/8"]);
            meter.SelectedIndex = (int)state.Grid.Meter;
            decimal normalTempo = speed.Value;
            var switchTempo = ButtonFor("半分で比較");
            speed.Width = 82;
            first.Width = 102;
            var more=Buttons(Info("BPM"), speed,switchTempo,Info("第1拍 (ms)"),first,Info("拍子"),meter,scratch,manual,confirmed,explanation);
            root.Controls.Add(more,0,1);
            var estimate = ButtonFor("原曲から推定");
            var tap = ButtonFor("タップ BPM");
            var listen = ButtonFor("原曲を聴く");
            var mark = ButtonFor("ここを第1拍に");
            var clickTrack = new CheckBox { Text = "拍音", AutoSize = true };
            var assistText = Info("太線は小節、細線は拍。BPMは4分音符基準。", 400);
            assistText.MinimumSize = new(0, Font.Height * 2 + 8);
            var tempo=Buttons(estimate,tap,listen,mark,clickTrack,assistText);
            root.Controls.Add(tempo,0,2);
            var bySource=Choice();
            var overrideMode=Choice();
            var pin=Choice();
            overrideMode.Width=155;
            var sources=new[]{targetId};
            foreach(var id in sources) bySource.Items.Add(sourceNames[id]);
            overrideMode.Items.AddRange(["全体設定に従う","音色","音階","自動","従来方式"]);
            pin.Items.AddRange(["自動","KEY1","KEY2","KEY3","KEY4","KEY5"]);
            pin.SelectedIndex=0;
            var reasonList=new ListView{Name="candidateList",View=View.Details,Dock=DockStyle.Fill,FullRowSelect=true,MultiSelect=false,HideSelection=false,ShowItemToolTips=true};
            reasonList.Columns.Add("候補",60); reasonList.Columns.Add("前 → 後",76); reasonList.Columns.Add("音色",94); reasonList.Columns.Add("音高 / 根拠",230);
            var why=Info("行を選ぶと根拠を表示します。",395);
            var right=new TableLayoutPanel{Dock=DockStyle.Right,Width=420,RowCount=4,ColumnCount=1,Padding=new(6,0,0,0)};
            right.RowStyles.Add(new(SizeType.AutoSize)); right.RowStyles.Add(new(SizeType.Percent,100));
            right.RowStyles.Add(new(SizeType.AutoSize));right.RowStyles.Add(new(SizeType.AutoSize));
            bySource.Width=160;
            var sourceRow=Buttons(Info("音源別"),bySource,overrideMode);
            var groupRow=Buttons(Info("選択した音色グループの固定先"),pin);
            right.Controls.Add(sourceRow,0,0); right.Controls.Add(reasonList,0,1);
            right.Controls.Add(why,0,2); right.Controls.Add(groupRow,0,3);
            bool updating=false;
            void Detail(bool show)
            {
                more.Visible=tempo.Visible=sourceRow.Visible=groupRow.Visible=show;
                advanced.Text=show?"詳細を閉じる":"詳細設定";
            }
            // Existing automated transport tests use the expanded controls.
            Detail(observe!=null);
            advanced.Click+=(_,_)=>Detail(advanced.Text=="詳細設定");
            using var player = new AudioOutput();
            using var timer = new System.Windows.Forms.Timer { Interval = 40 };
            var taps = new List<double>();
            var panel = new Panel { Dock = DockStyle.Fill };
            var scroll = new VScrollBar { Dock = DockStyle.Right };
            var plot = new ArrangementPlot { Dock = DockStyle.Fill };
            panel.Controls.Add(plot);
            panel.Controls.Add(scroll);
            panel.Controls.Add(right);
            root.Controls.Add(panel, 0, 3);
            var summary = Info("", 940);
            root.Controls.Add(summary, 0, 5);
            var accept = ButtonFor("この配置を採用");
            var variant = ButtonFor("別の提案を見る");
            var cancel = ButtonFor("キャンセル");
            cancel.DialogResult = DialogResult.Cancel;
            dialog.CancelButton = cancel;
            accept.BackColor = Color.Honeydew;
            accept.DialogResult = DialogResult.OK;
            root.Controls.Add(Buttons(accept, variant, cancel), 0, 6);
            int seed = 0;
            ArrangementPlan plan = null!;
            var drums=new DrumMap(state,features);
            bool DrumMode()=>method.SelectedIndex==4;
            var groupButton=ButtonFor("音色グループ");
            groupButton.MinimumSize=new(110,28);
            var groups=new ListView{View=View.Details,FullRowSelect=true,MultiSelect=false,HideSelection=false,Dock=DockStyle.Fill,Name="drumGroups"};
            foreach(var (name,width) in new[]{("グループ",160),("推定・手動分類",165),("信頼",65),("件数",60),("KEY",70)})
                groups.Columns.Add(name,width);
            var role=Choice();
            role.Name="role";
            role.Width=188;
            role.Items.AddRange(DrumMap.Roles);
            var lane=Choice();
            lane.Name="drumLane";
            lane.Width=92;
            lane.Items.AddRange(["自動","KEY1","KEY2","KEY3","KEY4","KEY5","SCR"]);
            var edit=ButtonFor("分類・KEYを仮設定");
            var move=ButtonFor("右の候補をこの組へ");
            var split=ButtonFor("右の候補を分割");
            var merge=ButtonFor("右の候補の組を統合");
            var sheet=new TableLayoutPanel{ColumnCount=1,RowCount=4,Dock=DockStyle.Fill,Visible=false};
            sheet.ColumnStyles.Add(new(SizeType.Percent,100));
            sheet.RowStyles.Add(new(SizeType.Percent,100));
            for(int i=0;i<3;i++)sheet.RowStyles.Add(new(SizeType.AutoSize));
            sheet.Controls.Add(groups,0,0);
            sheet.Controls.Add(Buttons(role,lane,edit),0,1);
            sheet.Controls.Add(Buttons(move,split,merge),0,2);
            sheet.Controls.Add(Info("全候補を集計。左で組、右で候補を選択。設定は「この配置を採用」で保存します。",540),0,3);
            panel.Controls.Add(sheet);
            sheet.BringToFront();
            DrumMap.Voice? Group()=>groups.SelectedItems.Count==1?groups.SelectedItems[0].Tag as DrumMap.Voice:null;
            LaneChange? SelectedRow()=>reasonList.SelectedItems.Count==1?reasonList.SelectedItems[0].Tag as LaneChange:null;
            void FillGroups(string? focusGroup=null)
            {
                groups.BeginUpdate();
                groups.Items.Clear();
                foreach(var g in drums.Voices.Values.GroupBy(v=>v.Group).OrderBy(g=>g.Min(v=>v.Id)))
                {
                    var v=g.First();
                    var item=new ListViewItem(new[]{DrumMap.Code(v.Group),v.Role,string.Join("/",g.Select(x=>x.Confidence).Distinct()),g.Count().ToString(),
                        v.Lane==0?"自動":v.Lane==6?"SCR":"KEY"+v.Lane}){Tag=v};
                    groups.Items.Add(item);
                    if(v.Group==focusGroup)item.Selected=true;
                }
                groups.EndUpdate();
                if(Group()==null && groups.Items.Count>0)groups.Items[0].Selected=true;
                if(groups.SelectedItems.Count>0)groups.SelectedItems[0].EnsureVisible();
            }
            groups.SelectedIndexChanged+=(_,_)=>{
                if(Group() is not {} v)return;
                role.SelectedItem=v.Role;
                lane.SelectedIndex=v.Pin;
            };
            groupButton.Click+=(_,_)=>{
                sheet.Visible=!sheet.Visible;
                plot.Visible=!sheet.Visible;
                if(sheet.Visible)FillGroups(SelectedRow()?.CandidateId is int id?drums.Voices[id].Group:null);
                groupButton.Text=sheet.Visible?"譜面へ戻る":"音色グループ";
            };
            void ChangeGroup(Button action)
            {
                if(Group() is not {} g || role.SelectedIndex<0 || lane.SelectedIndex<0)return;
                var selected=drums.Voices.GetValueOrDefault(SelectedRow()?.CandidateId??-1);
                if(action!=edit && selected==null){why.Text="右の候補を選んでください。";return;}
                var target=g.Group;
                int[] members;
                if(action==split)
                {
                    target=$"個別 #{selected!.Id}";
                    while(drums.Voices.Values.Any(x=>x.Group==target))target+="′";
                    members=[selected.Id];
                }
                else if(action==move)members=[selected!.Id];
                else members=drums.Voices.Values.Where(v=>v.Group==(action==edit?g.Group:selected!.Group)).Select(v=>v.Id).ToArray();
                if(action==edit) drums.Assign(members,target,role.Text,lane.SelectedIndex);
                else if(action==split) drums.Assign(members,target,selected!.Role,selected.Pin);
                else drums.Assign(members,target,g.Role,g.Pin);
                FillGroups(target);
                RefreshPlan();
            }

            void Highlight(int id)
            {
                var item=reasonList.Items.Cast<ListViewItem>().FirstOrDefault(x=>(x.Tag as LaneChange)?.CandidateId==id);
                if(item==null)return;
                item.Selected=true;
                item.EnsureVisible();
            }
            plot.Picked+=Highlight;
            var one=ButtonFor("♪ 選択音を試聴");
            editor.hints.SetToolTip(one,"候補行を選択し、F11で試聴できます。");
            var many=ButtonFor("♪ 音色グループを試聴");
            var triple=new CheckBox{Text="3回",AutoSize=true};
            var ab=Choice();
            ab.Name="ab";
            ab.Items.AddRange(["A 変更前","B 提案後"]);ab.SelectedIndex=1;ab.Width=110;
            var music=Choice();
            music.Name="listenMode";
            music.Items.AddRange(["原曲",column.Label+"のみ","採用キー音のみ"]);
            music.SelectedIndex=1;music.Width=145;
            var sound=ButtonFor("▶ 聴く");
            var test=ButtonFor("▶ この配置を試奏");
            var halt=ButtonFor("■ 停止");
            var loopCheck=new CheckBox{Text="ループ",AutoSize=true};
            var begin=Number(0,(raw.Frames-1)/(decimal)raw.Rate,Math.Min(verticalStart,raw.Frames-1)/(decimal)raw.Rate,3);
            begin.Name="begin";
            var duration=Number(.1m,180,8,2);
            var now=Info("自動再生の音は同じです。A/Bは手動試奏で比べてください。",490);
            now.Name="liveStatus";
            now.ForeColor=Color.Teal;
            var transport=Buttons(groupButton,one,triple,many,music,sound,ab,test,halt,Buttons(Info("開始 秒"),begin,Info("長さ 秒"),duration),loopCheck,now);
            transport.BackColor=Color.FromArgb(225,240,248);
            transport.SetFlowBreak(halt,true);
            root.Controls.Add(transport,0,4);
            var board=new GameBoard{Dock=DockStyle.Fill,Visible=false,KeysText=editor.laneKeys.Select(KeyLabel).ToArray()};
            panel.Controls.Add(board);
            board.BringToFront();
            var down=new HashSet<Keys>();
            var candidateById=state.Candidates.ToDictionary(c=>c.Id);
            var sequence=new Queue<int>();
            Reconstruction? practiceMix=null;
            ArrangementPlan? cachedPlan=null;
            AudioTrack? keysOnly=null;
            Practice? game=null;
            Action? replay=null;
            int generation=0, firstFrame=0;
            bool previewing=false,restoreGroups=false;
            void StopLive()
            {
                bool gameWasVisible=board.Visible;
                generation++;
                previewing=false;sequence.Clear();replay=null;down.Clear();game=null;
                board.Visible=false;
                if(gameWasVisible){sheet.Visible=restoreGroups;plot.Visible=!restoreGroups;groupButton.Enabled=true;}
                test.Text="▶ この配置を試奏";
                EndListen();
                now.Text="停止中";
            }
            foreach(var b in new[]{edit,move,split,merge})b.Click+=(_,_)=>ChangeGroup(b);
            halt.Click+=(_,_)=>StopLive();
            ab.SelectedIndexChanged+=(_,_)=>StopLive();
            dialog.FormClosing+=(_,_)=>StopLive();
            async Task SafeLive(Func<int,Task> action)
            {
                int token=generation;
                try{await action(token);}
                catch(Exception e){if(token==generation && !dialog.IsDisposed){StopLive();now.Text=e.Message;}}
            }
            Task NextSound()=>SafeLive(async token=>{
                if(!sequence.TryDequeue(out int id))return;
                var c=candidateById[id];
                var note=PrepareNote(c,c.ChartNoteId)??throw new InvalidOperationException("位置補正と音源を確認してください。");
                var data=PreviewAudio.PadClip(note.Clip,note.Gain(true),triple.Checked?3:1);
                Highlight(id);
                now.Text=$"試聴中  #{id}　{drums.Voices[id].Label}　残り{sequence.Count}件";
                await player.StartAsync(PreviewMode.Monitor,data,data.Extent,1,preparedClip:true);
            });
            one.Click+=async (_,_)=>{
                var selected=SelectedRow();
                StopLive();
                if(selected?.CandidateId is not int id){now.Text="右の候補を選んでください。";return;}
                sequence.Enqueue(id);
                await NextSound();
            };
            many.Click+=async (_,_)=>{
                var v=sheet.Visible?Group():drums.Voices.GetValueOrDefault(SelectedRow()?.CandidateId??-1);
                StopLive();
                if(v==null){now.Text="音色グループまたは候補を選んでください。";return;}
                bool Match(DrumMap.Voice x)=>DrumMode()?x.Group==v.Group:
                    x.Id==v.Id || features.TryGetValue(v.Id,out var f) && f.Group!=0 && features.GetValueOrDefault(x.Id)?.GroupKey==f.GroupKey;
                foreach(var member in drums.Voices.Values.Where(Match)
                    .OrderByDescending(x=>candidateById[x.Id].Strength).ThenBy(x=>x.Id))sequence.Enqueue(member.Id);
                await NextSound();
            };
            FrameRange Segment()
            {
                int from=Math.Clamp((int)Math.Round(begin.Value*raw.Rate),0,raw.Frames-1);
                return new(from,Math.Min(raw.Frames,from+(int)Math.Round(duration.Value*raw.Rate)));
            }
            sound.Click+=async (_,_)=>{
                StopLive();
                replay=sound.PerformClick;
                var range=Segment();
                firstFrame=range.Start;
                await SafeLive(async token=>{
                    var track=raw;
                    if(music.SelectedIndex==1)track=targetStem.Aligned?.Track??throw new InvalidOperationException("位置補正を確認してください。");
                    if(music.SelectedIndex==2)
                    {
                        var mix=editor.mix!;
                        var clips=mix.Clips.Where(c=>c.Note.SourceId==targetId).ToArray();
                        if(clips.Length==0)throw new InvalidOperationException("この音源に採用ノートがありません。");
                        track=keysOnly??=await Task.Run(()=>PreviewAudio.AdoptedOnly(mix with {Clips=clips}));
                    }
                    if(token!=generation)return;
                    previewing=true;
                    scroll.Value=Math.Min(scroll.Maximum-scroll.LargeChange+1,(int)(range.Start*100L/raw.Rate));
                    if(await player.StartAsync(PreviewMode.Monitor,track,range,.45f) && token==generation)timer.Start();
                });
            };
            test.Click+=async (_,_)=>{
                StopLive();
                var snapshot=plan;
                bool useB=ab.SelectedIndex==1;
                var range=Segment();
                replay=test.PerformClick;
                now.Text="試奏を準備中…";
                await SafeLive(async token=>{
                    var lanes=snapshot.Rows.Where(r=>r.NoteId!=null).ToDictionary(r=>r.NoteId!.Value,r=>useB?r.After:r.Before);
                    var notes=chart.Select(n=>n with {Lane=lanes.GetValueOrDefault(n.Id,n.Lane)}).ToList();
                    int next=editor.nextNoteId;
                    foreach(var r in snapshot.Rows.Where(r=>r.Eligible && r.NoteId==null && r.CandidateId.HasValue))
                    {
                        var c=candidateById[r.CandidateId!.Value];
                        if(c.SourceOffset!=targetStem.Aligned?.OffsetFrames)throw new InvalidOperationException("位置補正後に再解析してください。");
                        notes.Add(new(next++,useB?r.After:r.Before,c.Judge,c.Cut.Length,c.FadeIn,c.FadeOut,1,c.Cut.Start-c.Judge,c.Cut.Start,SourceId:targetId));
                    }
                    if(notes.Any(n=>n.Lane is <1 or >6))throw new InvalidOperationException("未設定のKEYがあります。先にレーンを指定してください。");
                    var stems=editor.stems;
                    var levels=editor.applied.Levels;
                    if(!targetStem.Spec.Active || !targetStem.Spec.IncludeInBackground)
                        throw new InvalidOperationException("音源設定でこの音源を採用し、背景生成に含めてください。");
                    if(!ReferenceEquals(cachedPlan,snapshot))
                    {
                        var built=await Task.Run(()=>Reconstructor.BuildStems(raw,stems,false,notes,levels));
                        if(token!=generation)return;
                        practiceMix=built;
                        cachedPlan=snapshot;
                    }
                    // A/B share the exact background and key PCM. Only lane metadata changes.
                    var byId=notes.ToDictionary(n=>n.Id);
                    var mix=practiceMix! with {Clips=practiceMix!.Clips.Select(c=>c with {Note=byId[c.Note.Id]}).ToArray()};
                    var round=new Practice(mix,range,false,.45f,true);
                    if(round.Notes.Length==0)throw new InvalidOperationException("この範囲に試奏できる音がありません。");
                    game=board.Game=round;
                    board.Frame=round.First;
                    board.ClearJudgments();
                    Array.Clear(board.Flash);
                    restoreGroups=sheet.Visible;sheet.Visible=plot.Visible=false;
                    groupButton.Enabled=false;
                    board.Visible=true;board.Focus();
                    test.Text="▶ リトライ";
                    firstFrame=range.Start;
                    if(await player.StartPracticeAsync(round) && token==generation)timer.Start();
                });
            };
            player.Ended+=(error,clipped)=>{
                if(dialog.IsDisposed)return;
                timer.Stop();
                if(error!=null){StopLive();now.Text=error.Message;return;}
                if(sequence.Count>0){_=NextSound();return;}
                var repeat=loopCheck.Checked?replay:null;
                StopLive();
                now.Text="再生終了";
                repeat?.Invoke();
            };
            dialog.KeyPreview=true;
            dialog.KeyUp+=(_,e)=>down.Remove(e.KeyCode);
            dialog.Deactivate+=(_,_)=>{if(game!=null)StopLive();};
            dialog.KeyDown+=(_,e)=>{
                if(e.KeyCode==Keys.F11){e.SuppressKeyPress=true;one.PerformClick();return;}
                if(game==null || !board.Focused)return;
                int key=Array.IndexOf(editor.laneKeys,e.KeyCode)+1;
                if(key==0)return;
                e.SuppressKeyPress=true;
                if(!down.Add(e.KeyCode) || !player.Started || player.Frame is not int frame)return;
                game.Advance(frame);
                var count=game.Results.Count;
                int free=game.FreeCount;
                game.Hit(key,frame);
                board.Flash[key-1]=frame+raw.Rate/8;
                if(game.Results.Count>count)board.Judgment(key,game.Results[^1].Grade);
                else if(free!=game.FreeCount)board.Judgment(key,"FREE");
            };
            MusicalSettings Preferences()=>new((MusicalMode)method.SelectedIndex,1<<unit.SelectedIndex,new(sourceModes),new(pins)){Drums=drums.Saved};
            bool Custom()=>method.SelectedIndex!=3 || sourceModes.Count>0;
            void RefreshPlan()
            {
                if(game!=null || replay!=null)StopLive();
                groupButton.Visible=DrumMode();
                if(!DrumMode()){sheet.Visible=false;plot.Visible=true;groupButton.Text="音色グループ";}
                sourceRow.Enabled=groupRow.Enabled=!DrumMode();
                var settings = new ArrangementOptions(speed.Value, (int)Math.Round(first.Value * raw.Rate / 1000),
                    (style.SelectedIndex >= 3 ? new[] { 4, 8, 16, 32 } : new[] { 1, 4, 8, 16 })[unit.SelectedIndex], (ArrangementScope)scope.SelectedIndex,
                    (ArrangementStyle)style.SelectedIndex, scratch.Checked, manual.Checked, seed, (Meter)meter.SelectedIndex, confirmed.Checked);
                plan = BeatArrangement.Preview(state, chart, raw.Rate, settings, ids, standaloneNote, attacks);
                var preferences=Preferences();
                if(DrumMode()) plan=drums.Arrange(plan,foreign);
                else if(Custom()) plan=MusicalArrangement.Suggest(plan,raw.Rate,preferences,features);
                var pendingOverlap = plan.Rows.Count(r=>r.Eligible && !r.NoteId.HasValue && foreign.Contains((r.Frame,r.After)));
                var collisions = DrumMode()?0:plan.Rows.Count(r=>r.Before!=r.After && r.NoteId.HasValue && foreign.Contains((r.Frame,r.After)));
                if (collisions>0) plan=plan with { Conflicts=plan.Conflicts+collisions };
                var description=method.SelectedIndex switch
                {
                    4=>"同じ打楽器を同じKEYに。推定は「音色グループ」で試聴・修正できます。",
                    0=>"似た音を同じKEYにまとめます。ドラムなどにおすすめです。",
                    1=>"低い音を左、高い音を右へ。音階不明なら元のKEYを優先します。",
                    2=>"安定した音は高さで、短い音や混合音は音色で配置します。",
                    _=>"これまでの拍・繰り返し・分散の設定で配置します。"
                };
                guide.Text=description+"　"+(scope.SelectedIndex switch {0=>"保留はまだ使うか決めていない音です。",1=>"採用済みは譜面に使う音です。",2=>"採用と保留の両方を並べ替えます。",_=>"選択中の音だけを並べ替えます。"})+
                    (sourceModes.Count>0?$"　音源別指定 {sourceModes.Count} 件を優先":"");
                explanation.Text="SCRATCH　オンで配置先に追加、オフで既存SCRを保護。　手動編集　オンで移動可、オフで保護。　確認済み　オフの第1拍は仮設定。";
                style.Visible=method.SelectedIndex==3 || sourceModes.ContainsValue(MusicalMode.Classic);
                updating=true;
                reasonList.Columns[3].Text=DrumMode()?"分類・信頼度 / 理由":"音高 / 根拠";
                int? prior=(reasonList.SelectedItems.Count==1 ? reasonList.SelectedItems[0].Tag as LaneChange : null)?.CandidateId;
                reasonList.BeginUpdate();
                reasonList.Items.Clear();
                foreach(var r in plan.Rows.Where(x=>DrumMode() || x.Eligible || x.Reason=="手動保護"))
                {
                    var f=r.CandidateId.HasValue?features.GetValueOrDefault(r.CandidateId.Value):null;
                    var group=f==null || f.Group==0 ? "—" : f.Group==r.CandidateId ? $"#{f.Group} 基準" : $"#{f.Group} {f.Similarity:P0}";
                    var v=DrumMode()?drums.Voices.GetValueOrDefault(r.CandidateId??-1):null;
                    var item=new ListViewItem(new[]{r.CandidateId is int cid ? $"#{cid}" : $"N{r.NoteId}",$"{r.Before} → {r.After}",v==null?group:DrumMap.Code(v.Group),
                        v==null?f?.PitchLabel??r.Reason:$"{v.Label}（{v.Confidence}） {r.Reason}"});
                    item.Tag=r;
                    item.ToolTipText=item.SubItems[3].Text;
                    if(r.Before!=r.After) item.ForeColor=Color.Teal;
                    reasonList.Items.Add(item);
                    if(prior!=null && prior==r.CandidateId) item.Selected=true;
                }
                reasonList.EndUpdate();
                updating=false;
                if(reasonList.SelectedItems.Count==0 && reasonList.Items.Count>0) reasonList.Items[0].Selected=true;
                ShowReason();
                if(reasonList.SelectedIndices.Count>0) reasonList.EnsureVisible(reasonList.SelectedIndices[0]);
                var active = plan.Rows.Where(r => r.Eligible).ToArray();
                string Totals(bool after) => string.Join("  /  ", Enumerable.Range(1, 6)
                    .Select(k => active.Count(r => (after ? r.After : r.Before) == k)));
                var adopted = plan.Adopted;
                var measured = adopted.Total == 0 ? plan.All : adopted;
                string distribution = $"{(adopted.Total == 0 ? "全候補" : "採用")} {measured.Total} 件　KEY1～5 / SCR　{string.Join(" / ", measured.Counts)}";
                if (measured.Counts.Take(5).Sum() > 0) distribution += $"　最多 KEY{measured.BusiestKey}（{measured.MaxShare:P1}）　KEY1 {measured.Key1Share:P1}";
                summary.Text = $"{column.Label}　案 {seed + 1}　移動 {plan.Moved} 件　変更なし {plan.Rows.Length - plan.Moved} 件（手動保護 {adopted.ManualProtected} 件）　対象 {active.Length} 件　{(confirmed.Checked ? "第1拍確認済み" : "第1拍は仮設定")}\n"
                    + distribution + "\n" + $"対象の KEY1～5 / SCR　{Totals(false)}　→　{Totals(true)}\n" + plan.Density
                    + (plan.Conflicts > 0 ? "　競合あり。対象や同時押しを見直してください。" : active.Length == 0 ? "　対象がありません。条件を変更してください。" : "");
                summary.Text += $"　競合 {plan.Conflicts} 件\n{plan.Pattern.Summary}\n{plan.Pattern.Trend}　{plan.Pattern.Example}";
                if(Custom()) summary.Text=summary.Text.Split("　競合 ")[0]+$"　競合 {plan.Conflicts} 件\n音高推定 {features.Values.Count(x=>x.Hz!=null)} 件 ／ 不明 {features.Values.Count(x=>x.Hz==null)} 件（全候補）　音色は類似度の目安です。固定先が重なる場合は変更してください。";
                if(DrumMode())
                {
                    summary.Text=$"{column.Label}　対象 {active.Length}件　移動 {plan.Moved}件　手動固定 {drums.Fixed}件　同時発音を回避 {drums.Exceptions}件　競合 {plan.Conflicts}件\n"
                        +drums.Rates(plan)+"　（組内の最多KEY比率。分類の正答率ではありません）";
                    if(drums.Stale>0)summary.Text+=$"\n再解析で対応が変わった手動設定 {drums.Stale}件は未適用です。再確認してください。";
                }
                summary.ForeColor = plan.Conflicts > 0 ? Color.Firebrick : Color.MidnightBlue;
                accept.Enabled = plan.Conflicts == 0 && (plan.Moved > 0 || System.Text.Json.JsonSerializer.Serialize(preferences)!=System.Text.Json.JsonSerializer.Serialize(old) || speed.Value != editor.bpm.Value || settings.Origin != state.Grid.Origin || settings.Meter != state.Grid.Meter || settings.OriginConfirmed != state.Grid.OriginConfirmed);
                if(pendingOverlap>0) summary.Text+=$"　保留のうち他音源と同じ時刻・KEYが{pendingOverlap}件。採用前に確認してください。";
                if(collisions>0) summary.Text+=$"　他音源と同じ時刻・KEYへの移動 {collisions}件";
                if(active.Length==0)
                {
                    accept.Enabled=false;
                    summary.Text+=state.Candidates.Length==0 && chart.Length==0 ? "　この音源は候補がありません。発音を解析してください。" :
                        "　対象がありません。採用・保留、選択範囲、手動保護を確認してください。";
                }
                inspectDrums?.Invoke(drums,plan,player);
                plot.ShowPlan(plan, raw.Rate, scroll.Value);
            }
            void ShowReason()
            {
                if(updating)return;
                updating=true;
                var r=reasonList.SelectedItems.Count==1?reasonList.SelectedItems[0].Tag as LaneChange:null;
                var f=r?.CandidateId is int id ? features.GetValueOrDefault(id) : null;
                pin.Enabled=f is {Group:>0} && sourceModes.GetValueOrDefault(f.Source,(MusicalMode)method.SelectedIndex)!=MusicalMode.Classic;
                pin.SelectedIndex=f!=null ? Math.Clamp(pins.GetValueOrDefault(f.GroupKey),0,5) : 0;
                why.Text=r==null?"配置対象を選んでください。":$"{r.Frame/(double)raw.Rate:F3} 秒　{r.Reason}　→ {(r.After==6?"SCR":"KEY"+r.After)}\n{f?.PitchLabel}　{(f!=null?sourceNames[f.Source]:"")}";
                plot.Selection=r?.CandidateId;
                plot.Invalidate();
                if(DrumMode() && r?.CandidateId is int cid && drums.Voices.TryGetValue(cid,out var voice))
                    why.Text=$"#{cid}  {r.Frame/(double)raw.Rate:F3} 秒　{voice.Label}（{voice.Confidence}）\n{DrumMap.Code(voice.Group)}　KEY{r.Before} → KEY{r.After}　{r.Reason}";
                if(r!=null && game==null && !previewing) scroll.Value=(int)Math.Clamp(r.Frame*100L/raw.Rate-80,0,scroll.Maximum-scroll.LargeChange+1);
                updating=false;
            }
            reasonList.SelectedIndexChanged+=(_,_)=>ShowReason();
            pin.SelectionChangeCommitted+=(_,_)=>{
                if(reasonList.SelectedItems.Count!=1 || reasonList.SelectedItems[0].Tag is not LaneChange {CandidateId:int id} || !features.TryGetValue(id,out var f))return;
                if(pin.SelectedIndex==0)pins.Remove(f.GroupKey);else pins[f.GroupKey]=pin.SelectedIndex;
                RefreshPlan();
            };
            bySource.SelectedIndexChanged+=(_,_)=>{
                if(bySource.SelectedIndex>=0)overrideMode.SelectedIndex=sourceModes.TryGetValue(sources[bySource.SelectedIndex],out var m) && Enum.IsDefined(m)?1+(int)m:0;
            };
            if(sources.Length>0)bySource.SelectedIndex=0;
            overrideMode.SelectionChangeCommitted+=(_,_)=>{
                if(bySource.SelectedIndex<0)return;
                string id=sources[bySource.SelectedIndex];
                if(overrideMode.SelectedIndex==0)sourceModes.Remove(id);else sourceModes[id]=(MusicalMode)(overrideMode.SelectedIndex-1);
                RefreshPlan();
            };
            propose.Click+=(_,_)=>RefreshPlan();
            method.SelectedIndexChanged+=(_,_)=>{
                if(method.SelectedIndex!=3 && style.SelectedIndex<3)style.SelectedIndex=5;
                else RefreshPlan();
            };
            scroll.Maximum = Math.Max(0, (int)Math.Ceiling(raw.Frames * 100d / raw.Rate) - 1);
            scroll.LargeChange = Math.Min(600, scroll.Maximum + 1);
            scroll.SmallChange = 40;
            scroll.ValueChanged += (_, _) => plot.ShowPlan(plan, raw.Rate, scroll.Value);
            plot.MouseWheel += (_, e) => scroll.Value = Math.Clamp(scroll.Value - e.Delta, 0, scroll.Maximum - scroll.LargeChange + 1);
            variant.Click += (_, _) => { seed = (seed + 1) % 5; RefreshPlan(); };
            style.SelectedIndexChanged += (_, _) =>
            {
                var priorUnit = unit.Text;
                unit.Items.Clear();
                if (style.SelectedIndex >= 3) unit.Items.AddRange(["1小節", "2小節", "4小節", "8小節"]);
                else unit.Items.AddRange(["1拍", "1小節", "2小節", "4小節"]);
                unit.SelectedIndex = unit.Items.Contains(priorUnit) ? unit.Items.IndexOf(priorUnit) : 1;
            };
            foreach (var field in new[] { scope, meter, unit }) field.SelectedIndexChanged += (_, _) => { if (unit.SelectedIndex >= 0) RefreshPlan(); };
            estimate.Click += async (_, _) =>
            {
                estimate.Enabled = false;
                try
                {
                    assistText.Text = "原曲の周期を調べています…";
                    var guess = await Task.Run(() => BeatTools.Analyze(raw));
                    if (dialog.IsDisposed || !dialog.Visible) return;
                    if (guess == null) { assistText.Text = "周期が不明です。タップで指定してください。"; return; }
                    confirmed.Checked = false;
                    normalTempo = guess.Bpm;
                    switchTempo.Text = "半分で比較";
                    speed.Value = guess.Bpm;
                    first.Value = guess.Origin * 1000m / raw.Rate;
                    assistText.Text = $"推定 {guess.Bpm}（半分 {Math.Round(guess.Bpm / 2, 2, MidpointRounding.AwayFromZero):F2}・倍 {guess.Bpm * 2:F1}）{(guess.Weak ? "信頼度低" : "周期あり")}\n先頭の拍は仮位置です。耳で確認してください。";
                    scroll.Value = 0;
                }
                catch (Exception ex) { if (!dialog.IsDisposed) assistText.Text = ex.Message; }
                finally { if (!dialog.IsDisposed) estimate.Enabled = true; }
            };
            tap.Click += (_, _) =>
            {
                double now = System.Diagnostics.Stopwatch.GetTimestamp() / (double)System.Diagnostics.Stopwatch.Frequency;
                if (taps.Count > 0 && now - taps[^1] > 2.2) taps.Clear();
                taps.Add(now);
                if (taps.Count > 8) taps.RemoveAt(0);
                var value = BeatTools.Tap(taps, (Meter)meter.SelectedIndex);
                if (value.HasValue) speed.Value = value.Value;
                assistText.Text = value.HasValue ? $"タップ {taps.Count} 回　約 {value} BPM" : $"タップ {taps.Count} 回　一定の間隔で4～8回押してください。";
            };
            meter.SelectedIndexChanged += (_, _) => { taps.Clear(); assistText.Text = meter.SelectedIndex == 2 ? "6/8 は付点4分音符で2回ずつタップします。" : "1拍ごとにタップしてください。"; };
            void EndListen()
            {
                timer.Stop();
                player.Stop();
                listen.Text = "原曲を聴く";
                plot.CursorFrame = null;
                plot.Invalidate();
            }
            timer.Tick += (_, _) =>
            {
                try
                {
                    if (player.Frame is not int frame) { StopLive(); return; }
                    if(game!=null)
                    {
                        if(!player.Started)return;
                        var count=game.Results.Count;
                        game.Advance(frame);
                        for(int i=count;i<game.Results.Count;i++)board.Judgment(game.Results[i].Lane,game.Results[i].Grade);
                        board.Frame=frame;
                        board.Invalidate();
                    }
                    now.Text=game!=null && frame<firstFrame ? $"{ab.Text}　開始まで {(firstFrame-frame)/(double)raw.Rate:F1} 秒" :
                        $"{(game!=null?ab.Text+" 試奏・アドリブON":previewing?music.Text:"原曲")}　原曲位置 {frame/(double)raw.Rate:F2} 秒　経過 {(frame-firstFrame)/(double)raw.Rate:F2} 秒";
                    plot.CursorFrame = frame;
                    if (frame * 100L / raw.Rate >= scroll.Value + 600)
                        scroll.Value = Math.Min(scroll.Maximum - scroll.LargeChange + 1, (int)(frame * 100L / raw.Rate));
                    plot.Invalidate();
                }
                catch (Exception ex) { StopLive(); now.Text = ex.Message; }
            };
            int auditionStart = 0;
            listen.Click += async (_, _) =>
            {
                if (timer.Enabled && !previewing && game==null) { StopLive(); return; }
                StopLive();
                int request=generation;
                listen.Enabled = false;
                try
                {
                    auditionStart = scroll.Value;
                    int from = (int)(scroll.Value * (long)raw.Rate / 100);
                    firstFrame=from;
                    var settings = plan.Options;
                    var preview = clickTrack.Checked ? await Task.Run(() => BeatTools.WithClicks(raw, settings)) : raw;
                    if (dialog.IsDisposed || !dialog.Visible || request!=generation || settings != plan.Options) return;
                    if (await player.StartAsync(PreviewMode.Original, preview, new(from, raw.Frames), .45f) && !dialog.IsDisposed && dialog.Visible)
                    { listen.Text = "原曲を停止"; timer.Start(); }
                }
                catch (Exception ex) { if (!dialog.IsDisposed) assistText.Text = ex.Message; }
                finally { if (!dialog.IsDisposed) listen.Enabled = true; }
            };
            mark.Click += (_, _) =>
            {
                int? frame;
                try { frame = player.Frame ?? markedFrame; }
                catch (Exception ex) { StopLive(); now.Text = ex.Message; return; }
                if (frame == null) { assistText.Text = "原曲を聴きながら押すか、縦譜面の目盛りで開始位置を指定してください。"; return; }
                confirmed.Checked = false;
                first.Value = Math.Clamp(frame.Value * 1000m / raw.Rate, first.Minimum, first.Maximum);
                assistText.Text = "第1拍を仮設定しました。採用時に反映します。";
            };
            void ResetClickTrack()
            {
                if (timer.Enabled && clickTrack.Checked) StopLive();
            }
            meter.SelectedIndexChanged += (_, _) => { confirmed.Checked = false; ResetClickTrack(); };
            bool switching = false;
            switchTempo.Click += (_, _) =>
            {
                if (!listen.Enabled || !estimate.Enabled) return;
                var again = timer.Enabled;
                if (again) { StopLive(); scroll.Value = auditionStart; }
                switching = true;
                try
                {
                    bool half = speed.Value == normalTempo;
                    speed.Value = half ? Math.Max(1m, Math.Round(normalTempo / 2, 2, MidpointRounding.AwayFromZero)) : normalTempo;
                    switchTempo.Text = half ? "元のBPMに戻す" : "半分で比較";
                    assistText.Text = $"比較中　{normalTempo:F2} / {Math.Round(normalTempo/2,2,MidpointRounding.AwayFromZero):F2} BPM　拍音で確認してください。";
                }
                finally { switching = false; }
                clickTrack.Checked = true;
                if (again) listen.PerformClick();
            };
            switchTempo.AutoSize = false;
            switchTempo.Size = new(122,30);
            speed.ValueChanged += (_, _) => { if (!switching) { normalTempo = speed.Value; switchTempo.Text = "半分で比較"; } };
            confirmed.CheckedChanged += (_, _) => RefreshPlan();
            clickTrack.CheckedChanged += (_, _) => { if (timer.Enabled) StopLive(); };
            dialog.FormClosed += (_, _) => EndListen();
            foreach (var field in new[] { manual, scratch }) field.CheckedChanged += (_, _) => RefreshPlan();
            foreach (var field in new[] { speed, first }) field.ValueChanged += (_, _) => { confirmed.Checked = false; ResetClickTrack(); RefreshPlan(); };
            RefreshPlan();
            var focus = plan.Rows.FirstOrDefault(x => x.Before != x.After)?.Frame ?? verticalStart;
            scroll.Value = (int)Math.Clamp(focus * 100L / raw.Rate - 60, 0, scroll.Maximum - scroll.LargeChange + 1);
            if(DrumMode())dialog.Shown+=(_,_)=>{
                if(plan.Rows.FirstOrDefault(r=>r.Eligible && r.CandidateId.HasValue) is {CandidateId:int chosen} firstRow)
                {
                    Highlight(chosen);
                    begin.Value=Math.Clamp(firstRow.Frame/(decimal)raw.Rate-.6m,begin.Minimum,begin.Maximum);
                }
            };
            if (observe != null) dialog.Shown += (_, _) => observe(dialog);
            editor.RememberWindow(dialog,"Arrangement");
            if (dialog.ShowDialog(editor) != DialogResult.OK || !accept.Enabled) return;
            await GuardAsync(async () =>
            {
                if (editor.assist != originalState || editor.notes != originalChart || (source.SelectedItem as LoadedStem)?.Spec.Id != targetId) throw new InvalidOperationException("編集内容が変わりました。もう一度提案を開いてください。");
                var result = plan.Apply(originalState, originalChart);
                await editor.ApplyAssistAsync(result.State with { Musical=Preferences() }, plan.Options.Bpm, result.Notes == originalChart ? null : result.Notes);
                ReadGrid();
                Reload(focusedId);
                var message=$"{column.Name}：{plan.Moved}件のKEY配置を変更しました。Ctrl＋Zで戻せます。";
                Report(message);
                editor.SetStatus(message);
            });
        }
    }

    private sealed class ArrangementPlot : Control
    {
        internal int? Selection;
        internal event Action<int>? Picked;
        private readonly List<(Rectangle Box,int Id)> hits=[];
        protected override void OnMouseDown(MouseEventArgs e)
        {
            foreach(var hit in hits)
                if(hit.Box.Contains(e.Location)){Picked?.Invoke(hit.Id);break;}
        }
        internal int? CursorFrame;
        private ArrangementPlan? plan;
        private int rate, start;
        public ArrangementPlot() { DoubleBuffered = true; BackColor = Color.FromArgb(15, 27, 43); }
        public void ShowPlan(ArrangementPlan value, int sampleRate, int centiseconds)
        {
            plan = value; rate = sampleRate; start = (int)((long)rate * centiseconds / 100); Invalidate();
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            hits.Clear();
            if (plan is null) return;
            var g = e.Graphics;
            int header = Font.Height * 3, span = rate * 6;
            int Y(double sample) => header + (int)((sample - start) * (Height - header) / span);
            var step = rate * 60d / (double)plan.Options.Bpm * plan.Options.Meter.Pulse();
            int pulses = plan.Options.Meter.Pulses();
            var origin = plan.Options.Origin;
            using var gridPen = new Pen(Color.FromArgb(54, 75, 96));
            for (int side = 0; side < 2; side++)
            {
                int x = side * Width / 2, lane = (Width / 2 - LogicalToDeviceUnits(76)) / 6, left = x + LogicalToDeviceUnits(70);
                g.DrawString(side == 0 ? "現在の配置" : "提案  /  オレンジ枠が移動する音", Font, Brushes.White, x + 8, 3);
                for (int k = 0; k < 6; k++)
                {
                    g.DrawString(k == 5 ? "SCR" : $"KEY{k + 1}", Font, k == 5 ? Brushes.Orange : Brushes.LightCyan, left + k * lane, Font.Height + 5);
                    g.DrawLine(gridPen, left + k * lane, header, left + k * lane, Height);
                }
                for (int i = (int)Math.Ceiling((start - origin) / step); origin + i * step < start + span; i++)
                {
                    var y = Y(origin + i * step);
                    g.DrawLine(i % pulses == 0 ? Pens.SteelBlue : gridPen, left, y, left + 6 * lane, y);
                    if (i % pulses == 0) g.DrawString($"{i / pulses + 1} 小節", Font, Brushes.LightSteelBlue, x + 2, y);
                }
                if (CursorFrame is int frame && frame >= start && frame < start + span) g.DrawLine(Pens.Cyan, left, Y(frame), left + 6 * lane, Y(frame));
                using var border = new Pen(Color.Orange, 2);
                foreach (var row in plan.Rows.Where(r => r.Frame >= start && r.Frame < start + span))
                {
                    var key = side == 0 ? row.Before : row.After;
                    if (key == 0) continue;
                    var box = new Rectangle(left + (key - 1) * lane + 3, Y(row.Frame), lane - 6, LogicalToDeviceUnits(7));
                    g.FillRectangle(!row.Eligible ? Brushes.SlateGray : row.NoteId.HasValue ? Brushes.Turquoise : Brushes.Khaki, box);
                    if (row.Before != row.After) g.DrawRectangle(border, box);
                    if(row.CandidateId is int id)
                    {
                        hits.Add((box,id));
                        if(Selection==id)g.DrawRectangle(Pens.White,Rectangle.Inflate(box,2,2));
                    }
                }
            }
        }
    }
}
