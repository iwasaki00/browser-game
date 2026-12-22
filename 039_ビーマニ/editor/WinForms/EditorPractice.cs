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

    private sealed partial class PlayPanel : UserControl
    {
        internal readonly ComboBox area=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=210};
        internal readonly CheckBox repeat=new(){Text="ループ",AutoSize=true,Margin=new(4,9,8,0)};
        internal readonly CheckBox freeKeys=new FreeSwitch();
        internal readonly CheckBox automatic=new(){Text="オート演奏",AutoSize=true,Margin=new(10,9,10,0)};
        internal readonly Button start=ButtonFor("▶ スタート"), pause=ButtonFor("一時停止"), stop=ButtonFor("■ 停止"),
            retry=ButtonFor("↻ リトライ"), back=ButtonFor("譜面編集に戻る");
        private readonly Label info=Info("",1100);
        internal readonly ListBox misses=new(){Dock=DockStyle.Fill,IntegralHeight=false};
        private readonly Button log=ButtonFor("手動ログを保存");
        internal readonly Button jump=ButtonFor("選んだMISSへ戻る");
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
            AutoScaleDimensions=new SizeF(96,96);
            AutoScaleMode=AutoScaleMode.Dpi;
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
            freeKeys.CheckedChanged+=(_,_)=>{
                editor.workspaceSettings=editor.workspaceSettings with {FreeKeys=freeKeys.Checked};
                if(editor.useLocalViewPreferences) editor.SaveWorkspace();
                ResetRound();
            };
            editor.hints.SetToolTip(repeat,"同じ範囲を2秒のカウントから繰り返します。結果とログは周回ごとにリセットします。");
            var bar=Buttons(back,Info("テストプレイ"),area,automatic,freeKeys,start,pause,stop,retry,repeat);
            layout.Controls.Add(bar,0,0); layout.SetColumnSpan(bar,2);
            layout.Controls.Add(board,0,1);
            var stats=BuildStats();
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
            string WholeLabel(long frames) => $"曲全体（{frames/(double)snapshot.Original.Rate:F3}秒）";
            if(editor.gameLength is {} length)
            {
                int offset=editor.SectionOffset-length.Start;
                var all=new FrameRange(0,prepared?.Frames??snapshot.Original.Frames);
                ranges.Add(all);
                area.Items.Add(WholeLabel(all.Length));
                if(view is {} shown && new FrameRange(shown.Start+offset,shown.End+offset).Intersect(all) is {Length:>0} visible)
                { ranges.Add(visible); area.Items.Add("現在の表示範囲"); }
                if(marker is int at && at+offset<all.End)
                { ranges.Add(new(Math.Max(0,at+offset),all.End)); area.Items.Add("指定位置から"); }
                area.SelectedIndex=0;
            }
            else
            {
                var project=editor.sectionProject;
                area.Items.Add(project==null ? WholeLabel(snapshot.Original.Frames) : "編集中の区間全体");
                ranges.Add(snapshot.Original.Extent);
                if(view is { Length: >0 } v)
                { area.Items.Add($"現在の表示範囲（{v.Length/(double)snapshot.Original.Rate:F1}秒）"); ranges.Add(v); }
                if(marker is int m && m<snapshot.Original.Frames)
                { area.Items.Add($"指定位置 {m/(double)snapshot.Original.Rate:F2}秒から"); ranges.Add(new(m,snapshot.Original.Frames)); }
                if(project!=null) area.Items.Add(WholeLabel(project.Original.Frames)+" 全区間");
                area.SelectedIndex=0;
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
                        if(!IsDisposed) {area.SelectedIndex=0;info.Text="全曲を準備できないため編集中の区間を表示しています。"+ex.Message;}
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
                jump.Enabled=Finished && selected!=null && (!Whole || full!.LocalIds.ContainsKey(selected.Id));
                if(Finished && selected!=null && !jump.Enabled)info.Text="別の区間のMISSです。区間一覧から該当区間を開いてください。";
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
                misses.ClearSelected();
                AppendMisses();
                ShowMisses(misses.Items.Count>0);
                UpdateState("結果");
            };
            editor.Deactivate+=Lost;
            ResetRound();
            // Only choose a default when entering this panel. For an untrimmed
            // multi-section project the last entry prepares the streaming song.
            if(editor.sectionProject!=null && !boundedFull) area.SelectedIndex=ranges.Count;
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
            board.ClearJudgments();
            ShowMisses(false);
            listed=0;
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
                var priorFree=game.FreeCount;
                game.Advance(frame);
                if(lane.HasValue && !game.Auto)
                {
                    board.Flash[lane.Value-1]=frame+game.Rate/8;
                    game.Hit(lane.Value,frame);
                }
                if(count!=game.Results.Count)
                {
                    for(int i=count;i<game.Results.Count;i++)
                    {
                        var hit=game.Results[i];
                        board.Judgment(hit.Lane,hit.Grade);
                        if(game.Auto) board.Flash[hit.Lane-1]=frame+game.Rate/8;
                    }
                    if(expanded) AppendMisses();
                }
                if(lane is int key && game.FreeCount!=priorFree) board.Judgment(key,"FREE");
                if(count!=game.Results.Count || game.FreeCount!=priorFree) UpdateStats("演奏中");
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
            freeKeys.Text=game.Auto ? "♪ アドリブ演奏 対象外" : game.FreeKeys ? "♪ アドリブ演奏 ON" : "♪ アドリブ演奏 OFF";
            freeKeys.BackColor=game.FreeKeys ? Color.FromArgb(14,119,81) : Color.FromArgb(222,228,235);
            freeKeys.ForeColor=game.FreeKeys ? Color.White : Color.FromArgb(54,68,86);
            freeKeys.AccessibleDescription=game.Auto ? "手動演奏で使えます" : game.FreeKeys ? "ノート以外でもキー音を鳴らせます" : "ノートの判定時のみ発音します";
            editor.hints.SetToolTip(freeKeys,freeKeys.AccessibleDescription+"。手動演奏の停止中に変更できます。");
            area.Enabled=automatic.Enabled=idle;
            pause.Enabled=audio.Active;
            pause.Text=audio.Paused?"再開":"一時停止";
            stop.Enabled=!idle;
            retry.Enabled=state!="準備中" && game.CanPlay;
            info.Text=!game.CanPlay ? "この範囲に採用ノートがありません。範囲を変更してください。" :
                !game.Auto ? freeKeys.AccessibleDescription+"。"+(state=="待機中"?"開始前に2秒カウントします。":"")+(game.FreeKeys?"FREEは各レーンの直前の音を鳴らします。採点には影響しません。":"停止中にアドリブ演奏を変更できます。") :
                "開始前に2秒カウントします。指定位置は縦譜面の時刻目盛りで設定できます。判定幅はWebと共通です。出力・入力の遅れは環境で異なります。";
            UpdateStats(state);
            board.Invalidate();
        }
        protected override void Dispose(bool disposing)
        {
            if(disposing){loading?.Cancel();revision++;editor.Deactivate-=Lost;timer.Dispose();audio.Dispose();}
            base.Dispose(disposing);
        }
    }

    internal sealed partial class GameBoard : Control
    {
        internal Practice Game=null!;
        internal string[] KeysText=[];
        internal bool ShowResults;
        internal int Frame;
        internal readonly int[] Flash=new int[6];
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
                Center($"{(i==5?"SCR":"KEY"+(i+1))}\n{KeysText[i]}",new(x,line+Font.Height+5,w,Height-line-Font.Height-5),i==5?Color.Orange:Color.White);
            }
            foreach(var c in Game.Notes)
            {
                var n=c.Note;
                if(n.Start>Frame+Game.Rate*1.7)break;
                if(n.Start<Frame-Game.Rate*.14 || Game.Used.ContainsKey(n.Id))continue;
                int y=line-(int)Math.Round((n.Start-Frame)*(line-top)/(1.7*Game.Rate));
                g.FillRectangle(n.Lane==6?Brushes.Orange:Brushes.Turquoise,left+(n.Lane-1)*w+4,Math.Min(line,y)-6,w-8,10);
            }
            DrawJudgments(g,left,w,line);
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
