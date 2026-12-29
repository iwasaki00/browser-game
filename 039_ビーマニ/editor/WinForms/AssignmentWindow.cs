namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class AssignmentWindow : Form
    {
        readonly EditorForm owner;
        readonly AudioOutput audio=new();
        readonly AssignmentDraft draft=new();
        readonly System.Windows.Forms.Timer timer=new(){Interval=16};
        readonly AssignmentRoll roll=new(){Dock=DockStyle.Fill,TabStop=true};
        readonly FlowLayoutPanel setup=new(){Dock=DockStyle.Top,AutoSize=true,Padding=new(8)};
        readonly FlowLayoutPanel actions=new(){Dock=DockStyle.Bottom,AutoSize=true,Padding=new(8)};
        readonly Label statusLine=new(){Dock=DockStyle.Bottom,Height=52,TextAlign=ContentAlignment.MiddleLeft,Padding=new(10,0,0,0)};
        readonly ComboBox stemBox=ChoiceBox(), speed=ChoiceBox();
        readonly CheckBox repeat=new(){AutoSize=true,Text="ループ"}, pitch=new(){AutoSize=true,Text="音程維持"},
            excluded=new(){AutoSize=true,Text="除外も対象"}, adopted=new(){AutoSize=true,Text="採用済みも対象",Checked=true};
        readonly NumericUpDown first=Seconds(),last=Seconds(),tolerance=new(){Minimum=10,Maximum=250,Value=100,Width=64},
            correction=new(){Minimum=-100,Maximum=100,Width=64};
        readonly DataGridView grid=new(){Dock=DockStyle.Fill,AllowUserToAddRows=false,AllowUserToDeleteRows=false,
            RowHeadersVisible=false,BackgroundColor=Color.White,Visible=false,AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.DisplayedCells};
        readonly Button start=ButtonFor("再生して割当"),stop=ButtonFor("停止して比較"),again=ButtonFor("今回のテイクをやり直し"),
            discard=ButtonFor("仮割当を全破棄"),back=ButtonFor("編集へ戻る"),apply=ButtonFor("選択したものを採用"),
            all=ButtonFor("すべて採用（採用候補のみ）");
        readonly LoadedStem[] sources;
        readonly float gain;
        readonly int rate;
        FrameRange range;
        NoteCandidate[] targets=[];
        bool recording, committing, done;
        string sourceName="";

        double Speed=>(speed.SelectedIndex+1)*.25;
        static ComboBox ChoiceBox()=>new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=175};
        static NumericUpDown Seconds()=>new(){DecimalPlaces=3,Maximum=100000,Increment=.1m,Width=94};
        static Label Caption(string text)=>new(){Text=text,AutoSize=true,Margin=new(6,6,2,2)};
        public AssignmentWindow(EditorForm editor,LoadedStem? stem,FrameRange selected,double factor,bool maintain,bool loop,float level)
        {
            owner=editor;
            gain=level;
            rate=editor.original!.Rate;
            Icon=editor.Icon;
            Text="リアルタイム譜面割当";
            StartPosition=FormStartPosition.CenterParent;
            Size=new(1080,720);
            MinimumSize=new(740,550);
            KeyPreview=true;
            sources=editor.stems.Where(s=>s.Spec.Active && s.Spec.IncludeInBackground && s.Aligned!=null).ToArray();
            stemBox.Items.Add("原曲（全音源の候補）");
            foreach(var s in sources)stemBox.Items.Add(s.Spec.Name);
            stemBox.SelectedIndex=Array.IndexOf(sources,stem)+1;
            speed.Width=82;
            speed.Items.AddRange(["0.25×","0.50×","0.75×","1.00×","1.25×","1.50×"]);
            speed.SelectedIndex=(int)(factor*4)-1;
            pitch.Checked=maintain;
            repeat.Checked=loop;
            first.Value=Math.Round((decimal)selected.Start/rate,3);
            last.Value=Math.Ceiling((decimal)selected.End*1000/rate)/1000;
            setup.Controls.AddRange([Caption("音源"),stemBox,Caption("開始 秒"),first,Caption("終了 秒"),last,repeat,
                Caption("速度"),speed,pitch,adopted,excluded,Caption("許容 ±ms"),tolerance,Caption("入力補正 ms"),correction]);
            var header=new Label{Text="  ① 音源と区間を選択　 ② 線に合わせ A S D F G / Space　 ③ 停止して確認・採用",
                Dock=DockStyle.Top,Height=42,TextAlign=ContentAlignment.MiddleLeft,BackColor=Color.FromArgb(22,48,79),ForeColor=Color.White};
            actions.Controls.AddRange([start,stop,again,apply,all,discard,back]);
            Controls.AddRange([roll,grid,statusLine,actions,setup,header]);
            grid.Columns.Add(new DataGridViewCheckBoxColumn{HeaderText="採用"});
            foreach(string title in new[]{"テイク","音源","候補","時刻 秒","元の状態","元KEY","仮KEY","入力 秒","補正後差 ms","判定"})
                grid.Columns.Add(new DataGridViewTextBoxColumn{HeaderText=title,ReadOnly=true});
            foreach(DataGridViewColumn col in grid.Columns) col.SortMode=DataGridViewColumnSortMode.NotSortable;
            grid.RowTemplate.Height=30;
            grid.ColumnHeadersDefaultCellStyle.WrapMode=DataGridViewTriState.False;
            grid.Columns[0].MinimumWidth=58;
            grid.Columns[10].AutoSizeMode=DataGridViewAutoSizeColumnMode.Fill;
            grid.Columns[10].MinimumWidth=160;
            grid.ColumnHeadersHeightSizeMode=DataGridViewColumnHeadersHeightSizeMode.AutoSize;
            grid.AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.DisplayedCells;
            start.Click+=async(_,_)=>await BeginAsync(false);
            again.Click+=async(_,_)=>await BeginAsync(true);
            stop.Click+=(_,_)=>Review();
            back.Click+=(_,_)=>Close();
            discard.Click+=(_,_)=>{
                if(!ConfirmDiscard())return;
                draft.Entries.Clear();
                grid.Rows.Clear();
                Idle();
            };
            all.Click+=async(_,_)=>await AcceptAsync(true);
            apply.Click+=async(_,_)=>await AcceptAsync(false);
            stemBox.SelectedIndexChanged+=(_,_)=>UpdateTargets();
            adopted.CheckedChanged+=(_,_)=>UpdateTargets();
            excluded.CheckedChanged+=(_,_)=>UpdateTargets();
            first.ValueChanged+=(_,_)=>UpdateTargets();
            last.ValueChanged+=(_,_)=>UpdateTargets();
            timer.Tick+=(_,_)=>{
                try
                {
                    if(audio.Frame is int at) roll.UpdatePosition(at);
                }
                catch(Exception ex){Review(ex.Message);}
            };
            audio.Ended+=(error,_)=>Review(error?.Message);
            Deactivate+=(_,_)=>roll.Release();
            KeyUp+=(_,e)=>{int i=Array.IndexOf(DefaultLaneKeys,e.KeyCode);if(i>=0)roll.Light(i,false);};
            FormClosing+=(_,e)=>{
                if(committing){e.Cancel=true;return;}
                if(recording){Review();e.Cancel=true;return;}
                if(!done && !ConfirmDiscard())e.Cancel=true;
            };
            Idle();
        }
        bool ConfirmDiscard()=>draft.Entries.Count==0 || MessageBox.Show(this,"未採用の仮割当を破棄しますか？",Text,
            MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;

        void UpdateTargets()
        {
            var stem=stemBox.SelectedIndex==0 ? null : sources[stemBox.SelectedIndex-1];
            sourceName=stem?.Spec.Name??"原曲";
            range=new((int)Math.Round(first.Value*rate),Math.Min(owner.original!.Frames,(int)Math.Round(last.Value*rate)));
            targets=owner.assist.Candidates.Where(c=>(stem==null || c.SourceId==stem.Spec.Id)
                && (c.Status!=CandidateStatus.Excluded || excluded.Checked) && (c.Status!=CandidateStatus.Adopted || adopted.Checked)
                && c.Judge>=range.Start && c.Judge<range.End).OrderBy(c=>c.Judge).ToArray();
            roll.LoadChart(targets,range.Start,rate,draft);
            if(!grid.Visible)statusLine.Text=$"{sourceName}　対象 {targets.Length}件　入力補正は実時間で指定（遅押しはマイナス）。入力後に原曲上のずれを表示します。";
        }
        void Idle()
        {
            recording=false;
            grid.Visible=false;
            roll.Visible=setup.Enabled=true;
            stop.Visible=again.Visible=discard.Visible=apply.Visible=all.Visible=false;
            start.Text="再生して割当";
            UpdateTargets();
        }
        async Task BeginAsync(bool retry)
        {
            if(recording || committing)return;
            UpdateTargets();
            if(targets.Length==0 || range.Length<=0){statusLine.Text="対象がありません。区間・音源と候補の状態を確認してください。";return;}
            var track=stemBox.SelectedIndex==0?owner.original!:sources[stemBox.SelectedIndex-1].Aligned!.Track;
            try
            {
                recording=true;
                setup.Enabled=grid.Visible=again.Visible=discard.Visible=apply.Visible=all.Visible=start.Visible=back.Visible=false;
                roll.Visible=stop.Visible=true;
                roll.Focus();
                statusLine.Text="音声を準備しています…";
                if(!await audio.StartEditingAsync(PreviewMode.Monitor,track,range,gain,Speed,pitch.Checked,repeat.Checked))return;
                draft.Begin(retry);
                roll.LoadChart(targets,range.Start,rate,draft);
                statusLine.Text=$"テイク {draft.Take}　{sourceName}　{Speed:F2}×　候補に合わせて押してください。Space は SCRATCH 専用です。";
                timer.Start();
            }
            catch(Exception ex){Review(ex.Message);}
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys keyData)
        {
            int i=Array.IndexOf(DefaultLaneKeys,keyData);
            if(!recording || i<0)return base.ProcessCmdKey(ref msg,keyData);
            if((msg.LParam.ToInt64() & (1L<<30))==0 && !roll.Held[i])
            {
                try{Press(i);}catch(Exception ex){Review(ex.Message);}
            }
            return true;
        }
        void Press(int index)
        {
            if(audio.Frame is not int at || !audio.Started || at>=range.End)return;
            roll.Light(index,true);
            var entry=draft.Add(targets,at,index+1,rate,(int)tolerance.Value,(int)correction.Value,Speed,sourceName,range,repeat.Checked);
            roll.Preview(entry);
            string detail=entry.Target is {} t ? $"候補 #{t.Id}　{t.Judge/(double)rate:F3} 秒　差 {entry.Delta*1000d/rate:+0.0;-0.0;0} ms" : "対応候補なし";
            statusLine.Text=$"テイク {draft.Take}　{draft.Entries.Count}入力　{LaneName(index)}　{detail}　（仮登録）";
        }

        void Review(string? error=null)
        {
            timer.Stop();
            audio.Stop();
            roll.Release();
            recording=false;
            setup.Enabled=grid.Visible=start.Visible=back.Visible=true;
            roll.Visible=stop.Visible=false;
            start.Text="保持して再演奏";
            again.Visible=discard.Visible=apply.Visible=all.Visible=draft.Entries.Count>0;
            grid.Rows.Clear();
            var states=draft.Assess(owner.notes);
            string Key(int? lane)=>lane is >0 ? LaneName(lane.Value-1):"—";
            var names=owner.stems.ToDictionary(s=>s.Spec.Id,s=>s.Spec.Name);
            foreach(var e in draft.Entries)
            {
                var t=e.Target;
                string prior=t?.Status switch{CandidateStatus.Pending=>"保留",CandidateStatus.Excluded=>"除外",CandidateStatus.Adopted=>"採用",_=>"—"};
                int index=grid.Rows.Add(states[e]=="採用候補",e.Take,t==null?e.Source:names.GetValueOrDefault(t.SourceId,t.SourceId),
                    t?.Id.ToString()??"—",t==null?"—":$"{t.Judge/(double)rate:F3}",prior,Key(t?.Lane),Key(e.Lane),
                    $"{e.Input/(double)rate:F3}",t==null?"—":$"{e.Delta*1000d/rate:+0.0;-0.0;0}",states[e]);
                var row=grid.Rows[index];
                row.Tag=e;
                row.Cells[0].ReadOnly=t==null;
                if(states[e]!="採用候補")row.DefaultCellStyle.BackColor=t==null?Color.Gainsboro:Color.LemonChiffon;
            }
            statusLine.Text=error??$"入力 {draft.Entries.Count}件　競合・要確認は個別にチェックしてください。対応候補なしは採用できません。";
        }
        AssignmentDraft.Entry[] Picks(bool automatic)
        {
            grid.EndEdit();
            return grid.Rows.Cast<DataGridViewRow>().Where(r=>automatic ? r.Cells[10].Value as string=="採用候補" : r.Cells[0].Value is true)
                .Select(r=>(AssignmentDraft.Entry)r.Tag!).ToArray();
        }
        async Task AcceptAsync(bool automatic)
        {
            var rows=Picks(automatic);
            if(rows.Length==0){statusLine.Text="採用対象がありません。確認した行をチェックして「選択したものを採用」を押してください。";return;}
            int moved=rows.Count(e=>e.Target!.Status==CandidateStatus.Adopted);
            if(MessageBox.Show(this,$"新規採用 {rows.Length-moved}件、採用済みの割当 {moved}件を反映しますか？\n未選択の入力 {draft.Entries.Count-rows.Length}件は破棄します。Ctrl＋Zで譜面を戻せます。",Text,
                MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            committing=true;
            Enabled=false;
            try
            {
                await owner.CommitAssignmentsAsync(rows);
                done=true;
            }
            catch(Exception ex){statusLine.Text=ex.Message;}
            finally{committing=false;Enabled=true;}
            if(done)DialogResult=DialogResult.OK;
        }
        protected override void Dispose(bool disposing)
        {
            if(disposing){timer.Dispose();audio.Dispose();}
            base.Dispose(disposing);
        }
    }

    private sealed class AssignmentRoll : Control
    {
        public readonly bool[] Held=new bool[6];
        NoteCandidate[] notes=[];
        readonly Dictionary<int,int> assigned=[];
        int at,rate=1;
        public AssignmentRoll(){DoubleBuffered=true;ResizeRedraw=true;BackColor=Color.FromArgb(12,24,40);}
        public void Release(){Array.Clear(Held);Invalidate();}
        public void Light(int index,bool value){Held[index]=value;Invalidate();}
        public void LoadChart(NoteCandidate[] items,int start,int hz,AssignmentDraft history)
        {
            notes=items;
            rate=hz;
            assigned.Clear();
            foreach(var e in history.Entries) Preview(e);
            UpdatePosition(start);
        }
        public void Preview(AssignmentDraft.Entry input)
        {
            if(input.Target is {} candidate) assigned[candidate.Id]=input.Lane;
        }
        public void UpdatePosition(int frame){at=frame;Invalidate();}
        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            int w=Width/7,line=Height-68;
            using var blue=new SolidBrush(Color.FromArgb(40,132,255));
            using var dark=new SolidBrush(Color.FromArgb(7,15,29));
            using var pen=new Pen(Color.FromArgb(58,84,110));
            for(int i=0;i<6;i++)
            {
                int x=(i+1)*w;
                bool black=i is 1 or 3;
                if(black)g.FillRectangle(dark,x,0,w,line);
                g.DrawLine(pen,x,0,x,line);
                var key=new Rectangle(x+3,line+8,w-6,black?42:54);
                g.FillRectangle(Held[i]?Brushes.Cyan:i==5?Brushes.Orange:black?blue:Brushes.Ivory,key);
                TextRenderer.DrawText(g,KeyLabel(DefaultLaneKeys[i])+" · "+LaneName(i),Font,key,black&&!Held[i]?Color.White:Color.Black);
            }
            g.DrawLine(Pens.Cyan,0,line,Width,line);
            g.DrawString($"{at/(double)rate:F3} s",Font,Brushes.Cyan,6,line+10);
            foreach(var c in notes)
            {
                double dt=(c.Judge-at)/(double)rate;
                if(dt>2.5)break;
                if(dt<-.15)continue;
                bool preview=assigned.TryGetValue(c.Id,out int key);
                int lane=preview?key:c.Lane,y=line-(int)(dt*line/2.5);
                int inset=lane is 2 or 4 ? w/5:6;
                var bar=new Rectangle(lane*w+inset,y-5,w-2*inset,10);
                g.FillRectangle(lane switch{2 or 4=>blue,6=>Brushes.Orange,0=>Brushes.Gold,_=>Brushes.Ivory},bar);
                if(preview){bar.Inflate(2,2);g.DrawRectangle(Pens.Cyan,bar);}
                g.DrawString($"#{c.Id}  {c.Judge/(double)rate:F3}",Font,Brushes.LightBlue,4,y-19);
            }
        }
    }
}
