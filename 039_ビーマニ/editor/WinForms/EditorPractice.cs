namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly Button practiceButton = ButtonFor("テストプレイ");
    private PlayPanel? practice;

    private sealed partial class ChartAssistPanel
    {
        internal FrameRange ViewRange => new(verticalStart, verticalStart + verticalSpan);
        internal int? PracticeMarker => markedFrame;
        internal void RevealMiss(int frame) => SetVerticalWindow(frame-verticalSpan/3);
    }

    private async void OpenPractice()
    {
        if (practice != null || busy || assistPanel?.Busy == true) return;
        if(tutorial!=null) { SetStatus("チュートリアルを終了して通常編集に戻ると、テストプレイができます。");return; }
        if (mix is null || mix.Clips.Count == 0 && sectionProject?.Sections.Any(s=>s.Id!=sectionProject.Active && s.State.Notes.Length>0)!=true) { SetStatus("採用したノートがありません。先に候補を採用してください。",true); return; }
        if (settingsDirty) { SetStatus("先に詳細編集で「処理設定を反映」を押してください。",true); return; }
        StopPlayback();
        assistPanel?.StopTrial();
        var workspace = workArea.Parent!;
        while (workspace.Parent != this) workspace=workspace.Parent!;
        var chart = assistOpen && assistPanel!.VerticalMode ? assistPanel : null;
        var snapshot=mix;
        PracticeSong? prepared=null;
        if(gameLength is {} game)
        {
            var project=sectionProject?.Capture(CaptureProject());
            await WorkAsync("ゲーム使用範囲を準備しています。",async ()=>{
                if(project!=null) prepared=await Task.Run(()=>new PracticeSong(project));
                else snapshot=await Task.Run(()=>game.Render(snapshot));
            });
            if(project!=null ? prepared==null : ReferenceEquals(snapshot,mix))return;
        }
        var screen = new PlayPanel(this,snapshot,chart?.ViewRange,chart?.PracticeMarker,prepared);
        practice=screen;
        screen.Back += miss =>
        {
            practice=null;
            screen.Dispose();
            workspace.Enabled=true;
            workspace.Visible=true;
            if(miss is int frame)
            {
                var candidate=assist.Candidates.FirstOrDefault(c=>c.ChartNoteId==frame);
                if(candidate!=null) ShowAssistPanel(candidate.Id,vertical:true);
                if(assistOpen) assistPanel!.RevealMiss(notes.First(n=>n.Id==frame).Start);
            }
            if(assistOpen) assistPanel!.Focus(); else practiceButton.Focus();
        };
        workspace.Enabled=false;
        workspace.Visible=false;
        Controls.Add(screen);
        screen.BringToFront();
        screen.Focus();
    }

    private sealed class PlayPanel : UserControl
    {
        internal readonly ComboBox area=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=169};
        internal readonly CheckBox repeat=new(){Text="ループ",AutoSize=true,Margin=new(4,9,8,0)};
        internal readonly CheckBox freeKeys=new(){Text="アドリブ演奏 OFF",AutoSize=true,Margin=new(6,9,10,0)};
        internal readonly CheckBox automatic=new(){Text="オート演奏",AutoSize=true,Margin=new(10,9,10,0)};
        internal readonly Button start=ButtonFor("▶ スタート"), pause=ButtonFor("一時停止"), stop=ButtonFor("■ 停止"),
            retry=ButtonFor("↻ リトライ"), back=ButtonFor("譜面編集に戻る");
        private readonly Label info=Info("",1100);
        private readonly ListBox misses=new(){Dock=DockStyle.Fill,IntegralHeight=false};
        private readonly Label score=new(){Dock=DockStyle.Fill,Padding=new(10),ForeColor=Color.FromArgb(23,48,82)};
        private readonly Button log=ButtonFor("手動ログを保存");
        private readonly Button jump=ButtonFor("選んだMISSへ戻る");
        internal readonly GameBoard board=new(){Dock=DockStyle.Fill};
        private readonly System.Windows.Forms.Timer timer=new(){Interval=16};
        private readonly AudioOutput audio=new();
        private readonly EditorForm editor;
        private readonly Reconstruction snapshot;
        private PracticeSong? full;
        private CancellationTokenSource? loading;
        private bool Whole => boundedFull || area.SelectedIndex==ranges.Count;
        private readonly bool boundedFull;
        private readonly List<FrameRange> ranges=[];
        internal Practice game=null!;
        internal string Status=>info.Text;
        internal bool Running => audio.Active && !audio.Paused;
        internal bool Finished {get;private set;}
        internal event Action<int?>? Back;
        private int revision;
        internal PlayPanel(EditorForm editor,Reconstruction snapshot,FrameRange? view,int? marker,PracticeSong? prepared=null)
        {
            this.editor=editor;
            this.snapshot=snapshot;
            Dock=DockStyle.Fill;
            BackColor=Color.FromArgb(241,245,251);
            ForeColor=Color.FromArgb(23,48,82);
            var layout=new TableLayoutPanel{Dock=DockStyle.Fill,Padding=new(12),RowCount=3,ColumnCount=2};
            layout.RowStyles.Add(new(SizeType.AutoSize));
            layout.RowStyles.Add(new(SizeType.Percent,100));
            layout.RowStyles.Add(new(SizeType.AutoSize));
            layout.ColumnStyles.Add(new(SizeType.Percent,100));
            layout.ColumnStyles.Add(new(SizeType.Absolute,310));
            Controls.Add(layout);
            freeKeys.Checked=editor.workspaceSettings.FreeKeys;
            editor.hints.SetToolTip(freeKeys,"ノートがない位置でも、KEYを押すと現在割り当てられている音を鳴らせます。次のノート位置に進むと音が切り替わります。\n途中開始では直前の割り当てを引き継ぎます。FREEは採点されません。");
            freeKeys.CheckedChanged+=(_,_)=>{
                editor.workspaceSettings=editor.workspaceSettings with {FreeKeys=freeKeys.Checked};
                ResetRound();
            };
            editor.hints.SetToolTip(repeat,"同じ範囲を2秒のカウントから繰り返します。結果とログは周回ごとにリセットします。");
            var bar=Buttons(back,Info("テストプレイ"),area,automatic,freeKeys,start,pause,stop,retry,repeat);
            layout.Controls.Add(bar,0,0); layout.SetColumnSpan(bar,2);
            layout.Controls.Add(board,0,1);
            var stats=new TableLayoutPanel{RowCount=4,ColumnCount=1,Dock=DockStyle.Fill,BackColor=Color.White,Padding=new(10)};
            stats.RowStyles.Add(new(SizeType.Absolute,342));
            stats.RowStyles.Add(new(SizeType.AutoSize));
            stats.RowStyles.Add(new(SizeType.Percent,100));
            stats.RowStyles.Add(new(SizeType.AutoSize));
            stats.Controls.Add(score,0,0); stats.Controls.Add(Info("MISSしたノート"),0,1);
            stats.Controls.Add(misses,0,2); stats.Controls.Add(Buttons(jump,log),0,3);
            log.Click+=(_,_)=>{
                using var picker=new SaveFileDialog{FileName="practice-input.json",Filter="演奏ログ (*.json)|*.json",OverwritePrompt=true};
                if(picker.ShowDialog(editor)!=DialogResult.OK)return;
                try
                {
                    using var file=new FileStream(picker.FileName,FileMode.CreateNew,FileAccess.Write);
                    WriteTake(file);
                    info.Text="演奏ログを保存しました。同じ譜面のWeb出力と照合できます。";
                }
                catch(Exception ex){info.Text="新しい名前で保存してください。"+ex.Message;}
            };
            layout.Controls.Add(stats,1,1);
            layout.Controls.Add(info,0,2); layout.SetColumnSpan(info,2);
            board.KeysText=editor.laneKeys.Select(KeyLabel).ToArray();
            full=prepared;
            boundedFull=prepared!=null;
            if(editor.gameLength is {} length)
            {
                int offset=editor.SectionOffset-length.Start;
                var all=new FrameRange(0,prepared?.Frames??snapshot.Original.Frames);
                ranges.Add(all);
                area.Items.Add("ゲーム使用範囲全体");
                if(view is {} shown && new FrameRange(shown.Start+offset,shown.End+offset).Intersect(all) is {Length:>0} visible)
                { ranges.Add(visible); area.Items.Add("現在の表示範囲"); }
                if(marker is int at && at+offset<all.End)
                { ranges.Add(new(Math.Max(0,at+offset),all.End)); area.Items.Add("指定位置から"); }
                area.SelectedIndex=0;
            }
            else
            {
            area.Items.Add(editor.sectionProject==null ? "曲全体" : "編集中の区間全体");
            ranges.Add(snapshot.Original.Extent);
            if(view is { Length: >0 } v) { area.Items.Add($"表示中の範囲（{v.Length/(double)snapshot.Original.Rate:F1}秒）"); ranges.Add(v); }
            if(marker is int m && m<snapshot.Original.Frames)
            { area.Items.Add($"指定位置 {m/(double)snapshot.Original.Rate:F2}秒から"); ranges.Add(new(m,snapshot.Original.Frames)); }
            if(editor.sectionProject is {DemoOriginal:false})area.Items.Add("曲全体（全区間）");
            area.SelectedIndex=view is { Length: >0 } ? 1 : 0;
            }
            area.SelectedIndexChanged+=async (_,_)=>{
                if(Whole && full==null)
                {
                    using var cancel=new CancellationTokenSource();
                    loading=cancel;
                    area.Enabled=start.Enabled=retry.Enabled=automatic.Enabled=freeKeys.Enabled=log.Enabled=jump.Enabled=false;
                    info.Text="全区間のキー音を準備しています。譜面編集に戻るとキャンセルできます。";
                    try
                    {
                        var project=editor.sectionProject!.Capture(editor.CaptureProject());
                        full=await Task.Run(()=>new PracticeSong(project,cancel.Token));
                    }
                    catch(Exception ex)
                    {
                        if(!IsDisposed) {area.SelectedIndex=0;info.Text=ex.Message;}
                        return;
                    }
                    finally { loading=null; }
                }
                if(!IsDisposed)ResetRound();
            };
            automatic.CheckedChanged+=(_,_)=>ResetRound();
            start.BackColor=Color.Honeydew;
            start.Click+=async (_,_)=>await StartAsync();
            retry.Click+=async (_,_)=>await StartAsync();
            stop.Click+=(_,_)=>ResetRound();
            pause.Click+=(_,_)=>Toggle();
            back.Click+=(_,_)=>Back?.Invoke(null);
            jump.Click+=(_,_)=>{ if(misses.SelectedItem is MissRow row) Back?.Invoke(Whole?full!.LocalIds[row.Id]:row.Id); };
            misses.SelectedIndexChanged+=(_,_)=>{
                var selected=misses.SelectedItem as MissRow;
                jump.Enabled=selected!=null && (!Whole || full!.LocalIds.ContainsKey(selected.Id));
                if(selected!=null && !jump.Enabled)info.Text="別の区間のMISSです。区間一覧から該当区間を開いてください。";
            };
            timer.Tick+=(_,_)=>Step();
            audio.Ended+=async (error,_)=>{
                if(error!=null){ResetRound();info.Text=error.Message;return;}
                timer.Stop();
                game.Advance(game.End);
                if(repeat.Checked && editor.ContainsFocus && !IsDisposed)
                {
                    await StartAsync();
                    return;
                }
                Finished=true;
                board.Frame=game.Range.End;
                board.ShowResults=true;
                foreach(var hit in game.Results.Where(r=>r.Grade=="MISS"))
                    misses.Items.Add(new MissRow(hit.NoteId,$"{hit.JudgeFrame/(double)game.Rate:F3} 秒　{LaneName(hit.Lane-1)}　#{hit.NoteId}"));
                UpdateState("結果");
            };
            editor.Deactivate+=Lost;
            ResetRound();
        }
        internal void WriteTake(Stream file)=>System.Text.Json.JsonSerializer.Serialize(file,game.ManualTake(editor.song.Text.Trim()),
            new System.Text.Json.JsonSerializerOptions{PropertyNamingPolicy=System.Text.Json.JsonNamingPolicy.CamelCase,WriteIndented=true});
        private sealed record MissRow(int Id,string Label){public override string ToString()=>Label;}
        private void Lost(object? sender,EventArgs args) { if (Running) Toggle(); }
        private void ResetRound()
        {
            revision++;
            timer.Stop(); audio.Stop();
            Finished=false;
            float gain=(float)editor.previewGain.Value/100;
            game=Whole?new Practice(full!,automatic.Checked,gain,freeKeys.Checked,boundedFull?ranges[area.SelectedIndex]:null):new Practice(snapshot,ranges[area.SelectedIndex],automatic.Checked,gain,freeKeys.Checked);
            board.Game=game;
            board.ShowResults=false;
            board.Frame=game.First;
            Array.Clear(board.Flash);
            Array.Clear(board.FreeFlash);
            misses.Items.Clear();
            jump.Enabled=false;
            UpdateState("待機中");
        }
        internal async Task StartAsync()
        {
            ResetRound();
            if(!game.CanPlay) return;
            int token=revision;
            try
            {
                UpdateState("準備中");
                if (!await audio.StartPracticeAsync(game) || token!=revision || IsDisposed) return;
                timer.Start();
                board.Focus();
                UpdateState("演奏中");
            }
            catch(Exception ex){ if(!IsDisposed && token==revision){ResetRound();info.Text="再生できません。出力先を確認してください。"+ex.Message;} }
        }

        private void Toggle()
        {
            try { audio.TogglePause();UpdateState(audio.Paused?"一時停止":"演奏中");board.Focus(); }
            catch(Exception ex){ResetRound();info.Text=ex.Message;}
        }
        internal void Step(int? lane=null)
        {
            if(!Running)return;
            try
            {
                if(audio.Frame is not int frame || !audio.Started) return;
                var count=game.Results.Count;
                game.Advance(frame);
                if(lane.HasValue && !game.Auto)
                {
                    board.Flash[lane.Value-1]=frame+game.Rate/8;
                    var previous=game.FreeCount;
                    game.Hit(lane.Value,frame);
                    if(game.FreeCount!=previous)
                    {
                        board.FreeFlash[lane.Value-1]=frame+game.Rate/3;
                        UpdateStats("演奏中");
                    }
                    else board.FreeFlash[lane.Value-1]=0;
                }
                if(count!=game.Results.Count)
                {
                    if(game.Auto) for(int i=count;i<game.Results.Count;i++) board.Flash[game.Results[i].Lane-1]=frame+game.Rate/8;
                    UpdateStats("演奏中");
                }
                board.Frame=frame;
                board.Invalidate();
            }
            catch(Exception ex){ ResetRound();info.Text=ex.Message; }
        }

        private void UpdateState(string state)
        {
            var idle=!audio.Active && state!="準備中";
            log.Enabled=Finished && !game.Auto && editor.sectionProject==null;
            start.Enabled=idle && game.CanPlay;
            freeKeys.Enabled=idle && !game.Auto;
            freeKeys.Text=game.Auto ? "アドリブ演奏 対象外" : game.FreeKeys ? "アドリブ演奏 ON" : "アドリブ演奏 OFF";
            area.Enabled=automatic.Enabled=idle;
            pause.Enabled=audio.Active;
            pause.Text=audio.Paused?"再開":"一時停止";
            stop.Enabled=!idle;
            retry.Enabled=state!="準備中" && game.CanPlay;
            info.Text=!game.CanPlay ? "この範囲に採用ノートがありません。範囲を変更してください。" :
                game.FreeKeys ? "2秒後に開始。ノートがない場所でもKEYを押すと直前の音が鳴ります。途中開始では直前の音を引き継ぎ、FREEは採点対象外です。" :
                "開始前に2秒カウントします。指定位置は縦譜面の時刻目盛りで設定できます。判定幅はWebと共通です。出力・入力の遅れは環境で異なります。";
            UpdateStats(state);
            board.Invalidate();
        }
        private void UpdateStats(string state)
        {
            string lanes=string.Join("\n",Enumerable.Range(1,6).Select(i=>
                $"{LaneName(i-1),-10}　{game.Results.Count(h=>h.Lane==i && h.Grade!="MISS")} / {game.Notes.Count(n=>n.Note.Lane==i)}"));
            var c=game.Counts;
            score.Text=$"{(game.Auto?"オート":"手動")}   /   {state}　　{game.Notes.Length} ノート\n\n"+
                $"スコア　{game.Score:N0}\nコンボ　{game.Combo}　 最大 {game.MaxCombo}\n\n"+
                $"PERFECT   {c["PERFECT"]}　 GREAT   {c["GREAT"]}\nGOOD   {c["GOOD"]}　 BAD   {c["BAD"]}　 MISS   {c["MISS"]}\n"+
                $"早押し {game.Results.Count(h=>h.DeltaMs<0)}　 遅押し {game.Results.Count(h=>h.DeltaMs>0)}\n\n発音 / 対象\n"+lanes+(game.FreeKeys?$"\n\nFREE　{game.FreeCount} 回（採点対象外）":"");
        }
        protected override void Dispose(bool disposing)
        {
            if(disposing){loading?.Cancel();revision++;editor.Deactivate-=Lost;timer.Dispose();audio.Dispose();}
            base.Dispose(disposing);
        }
    }

    internal sealed class GameBoard : Control
    {
        internal Practice Game=null!;
        internal string[] KeysText=[];
        internal bool ShowResults;
        internal int Frame;
        internal readonly int[] Flash=new int[6], FreeFlash=new int[6];
        public GameBoard(){DoubleBuffered=true;BackColor=Color.FromArgb(10,20,34);TabStop=true;}
        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            int top=Font.Height*3,line=Height-Font.Height*4,w=Math.Min(Width/6,LogicalToDeviceUnits(110)),left=(Width-w*6)/2;
            if(line<=top || w<10) return;
            void Center(string s,Rectangle rect,Color color)=>TextRenderer.DrawText(g,s,Font,rect,color,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
            if(ShowResults)
            {
                var accent=Color.FromArgb(82,231,224);
                int y=Math.Max(5,(Height-345)/2);
                Center(Game.Auto?"AUTO    /    オート演奏結果":"MANUAL    /    演奏結果",new(0,y,Width,32),accent);
                using var large=new Font(Font.FontFamily,26,FontStyle.Bold);
                TextRenderer.DrawText(g,$"{Game.Score:N0} pts",large,new Rectangle(0,y+35,Width,58),Color.White,
                    TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
                Center($"最大 {Game.MaxCombo} コンボ    /    {Game.Notes.Length} ノート",new(0,y+94,Width,32),Color.White);
                int column=Math.Min(430,Width-170),x0=(Width-column)/2;
                int pos=y+144;
                using var track=new SolidBrush(Color.FromArgb(34,52,74));
                foreach(var pair in Game.Counts)
                {
                    Center(pair.Key,new(x0-86,pos-8,86,30),Color.White);
                    g.FillRectangle(track,x0,pos,column,14);
                    g.FillRectangle(pair.Key=="MISS"?Brushes.Salmon:Brushes.Turquoise,x0,pos,column*pair.Value/Math.Max(1,Game.Notes.Length),14);
                    Center(pair.Value.ToString(),new(x0+column,pos-8,58,30),Color.White);
                    pos+=33;
                }
                Center("リトライで同じ範囲をもう一度演奏できます。",new(0,pos+6,Width,32),accent);
                return;
            }
            using var even=new SolidBrush(Color.FromArgb(24,41,62));
            using var odd=new SolidBrush(Color.FromArgb(17,32,50));
            using var warm=new SolidBrush(Color.FromArgb(53,44,42));
            using var glow=new SolidBrush(Color.FromArgb(26,98,125));
            for(int i=0;i<6;i++)
            {
                int x=left+i*w;
                bool flash=Flash[i]!=0 && Flash[i]>Frame;
                g.FillRectangle(flash?glow:i==5?warm:i%2==0?odd:even,x,top,w,line-top);
                g.DrawLine(Pens.SlateGray,x,top,x,line);
                Center($"{(i==5?"SCR":"KEY"+(i+1))}\n{KeysText[i]}",new(x,line+3,w,Height-line-3),i==5?Color.Orange:Color.White);
            }
            foreach(var c in Game.Notes)
            {
                var n=c.Note;
                if(n.Start>Frame+Game.Rate*1.7)break;
                if(n.Start<Frame-Game.Rate*.14 || Game.Used.ContainsKey(n.Id))continue;
                int y=line-(int)Math.Round((n.Start-Frame)*(line-top)/(1.7*Game.Rate));
                g.FillRectangle(n.Lane==6?Brushes.Orange:Brushes.Turquoise,left+(n.Lane-1)*w+4,Math.Min(line,y)-6,w-8,10);
            }
            for(int i=0;i<6;i++)
                if(FreeFlash[i]!=0 && FreeFlash[i]>Frame)
                {
                    var tag=new Rectangle(left+i*w+3,line+4,w-6,Height-line-6);
                    g.FillRectangle(Brushes.DarkSlateBlue,tag);
                    Center($"FREE\n{KeysText[i]}",tag,Color.White);
                }
            g.FillRectangle(Brushes.LightCyan,left,line,6*w,3);
            int now=Math.Clamp(Frame,Game.Range.Start,Game.Range.End);
            Center($"{(Game.Auto?"AUTO":"MANUAL")}     {now/(double)Game.Rate:F2} 秒      残り {(Game.Range.End-now)/(double)Game.Rate:F2} 秒      /      {Game.Score:N0} pts",new(0,0,Width,top),Color.White);
            var last=Game.Results.LastOrDefault();
            string caption=Frame<Game.Range.Start ? $"開始まで  {Math.Ceiling((Game.Range.Start-Frame)/(double)Game.Rate)}" :
                last!=null && Frame-(last.InputFrame??last.JudgeFrame)<Game.Rate*.55 ? $"{last.Grade}  {last.DeltaMs:+0;-0;0}   /   {Game.Combo} COMBO" : "";
            if(caption!="")
            {
                var rect=new Rectangle(Width/2-116,top,232,34);
                g.FillRectangle(Brushes.MidnightBlue,rect);
                Center(caption,rect,last?.Grade=="MISS"?Color.Salmon:Color.White);
            }
        }
    }
}
