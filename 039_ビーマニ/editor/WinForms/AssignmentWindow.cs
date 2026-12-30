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
        readonly Button start=ButtonFor("再生して割当"),stop=ButtonFor("停止して比較"),again=ButtonFor("今回のテイクをやり直し"),
            discard=ButtonFor("仮割当を全破棄"),back=ButtonFor("編集へ戻る"),apply=ButtonFor("選択したものを採用"),
            all=ButtonFor("安全な変更を一括採用");
        readonly LoadedStem[] sources;
        readonly float gain;
        readonly int rate;
        FrameRange range;
        NoteCandidate[] targets=[];
        bool recording, committing, done;
        string sourceName="";

        double Speed=>EditingStream.Rates[speed.SelectedIndex];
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
            AutoScaleDimensions=new SizeF(96,96);
            AutoScaleMode=AutoScaleMode.Dpi;
            Size=new(1240,760);
            MinimumSize=new(700,520);
            MaximizeBox=true;
            KeyPreview=true;
            sources=editor.stems.Where(s=>s.Spec.Active && s.Spec.IncludeInBackground && s.Aligned!=null).ToArray();
            stemBox.Items.Add("原曲（全音源の候補）");
            foreach(var s in sources)stemBox.Items.Add(s.Spec.Name);
            stemBox.SelectedIndex=Array.IndexOf(sources,stem)+1;
            speed.Width=82;
            var prefs=owner.workspaceSettings;
            EditingStream.Populate(speed,prefs.AssignmentSpeed is double previous && EditingStream.Rates.Contains(previous)?previous:factor);
            pitch.Checked=prefs.AssignmentPitch??maintain;
            adopted.Checked=prefs.IncludeAdopted;
            excluded.Checked=prefs.IncludeExcluded;
            repeat.Checked=loop;
            first.Value=Math.Round((decimal)selected.Start/rate,3);
            last.Value=Math.Ceiling((decimal)selected.End*1000/rate)/1000;
            setup.Controls.AddRange([Caption("音源"),stemBox,Caption("開始 秒"),first,Caption("終了 秒"),last,repeat,
                Caption("速度"),speed,pitch,adopted,excluded,Caption("許容 ±ms"),tolerance,Caption("入力補正 ms"),correction]);
            BuildComparison();
            start.Click+=async(_,_)=>await BeginAsync(false);
            again.Click+=async(_,_)=>await BeginAsync(true);
            stop.Click+=(_,_)=>Review();
            back.Click+=(_,_)=>Close();
            discard.Click+=(_,_)=>{
                if(!ConfirmDiscard())return;
                draft.Entries.Clear();
                checks.Clear();
                Idle();
            };
            acceptAll.Click+=async(_,_)=>await AcceptAvailableAsync();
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
            audio.Ended+=(error,_)=>{if(error==null)roll.UpdatePosition(range.End);Review(error?.Message);};
            Deactivate+=(_,_)=>roll.Release();
            KeyUp+=(_,e)=>{int i=Array.IndexOf(DefaultLaneKeys,e.KeyCode);if(i>=0)roll.Light(i,false);};
            FormClosed+=(_,_)=>owner.workspaceSettings=owner.workspaceSettings with {
                AssignmentSpeed=Speed,AssignmentPitch=pitch.Checked,IncludeAdopted=adopted.Checked,IncludeExcluded=excluded.Checked };
            owner.RememberWindow(this);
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
            SetListeningMode(true);
            var stem=stemBox.SelectedIndex==0 ? null : sources[stemBox.SelectedIndex-1];
            sourceName=stem?.Spec.Name??"原曲";
            range=new((int)Math.Round(first.Value*rate),Math.Min(owner.original!.Frames,(int)Math.Round(last.Value*rate)));
            targets=owner.assist.Candidates.Where(c=>(stem==null || c.SourceId==stem.Spec.Id)
                && (c.Status!=CandidateStatus.Excluded || excluded.Checked) && (c.Status!=CandidateStatus.Adopted || adopted.Checked)
                && c.Judge>=range.Start && c.Judge<range.End).OrderBy(c=>c.Judge).ToArray();
            roll.LoadChart(targets,range.Start,rate,false);
            states=draft.Assess(owner.notes);
            Project();
            if(!reviewing)statusLine.Text=$"{sourceName}　対象 {targets.Length}件　入力補正は実時間で指定（遅押しはマイナス）。入力後に原曲上のずれを表示します。";
        }
        void Idle()
        {
            recording=false;
            reviewing=false;
            focus=-1;
            checks.Clear();
            pause.Visible=resumeSetup.Visible=navigation.Visible=scrub.Visible=false;
            setup.Visible=true;
            roll.Visible=setup.Enabled=true;
            stop.Visible=apply.Visible=acceptAll.Visible=all.Visible=false;
            reviewAgain.Visible=discard.Visible=again.Visible=draft.Entries.Count>0;
            start.Text=draft.Entries.Count>0?"保持して再演奏":"再生して割当";
            UpdateTargets();
        }
        async Task BeginAsync(bool retry)
        {
            if(recording || committing)return;
            Idle();
            if(targets.Length==0 || range.Length<=0){statusLine.Text="対象がありません。区間・音源と候補の状態を確認してください。";return;}
            var track=stemBox.SelectedIndex==0?owner.original!:sources[stemBox.SelectedIndex-1].Aligned!.Track;
            try
            {
                SetListeningMode(false);
                recording=true;
                pause.Visible=true;
                pause.Text="一時停止";
                reviewAgain.Visible=setup.Enabled=again.Visible=discard.Visible=apply.Visible=acceptAll.Visible=all.Visible=start.Visible=back.Visible=false;
                roll.Visible=stop.Visible=true;
                roll.Focus();
                statusLine.Text="音声を準備しています…";
                if(!await audio.StartEditingAsync(PreviewMode.Monitor,track,range,gain,Speed,pitch.Checked,repeat.Checked))return;
                draft.Begin(retry);
                roll.LoadChart(targets,range.Start,rate,false);
                states=draft.Assess(owner.notes);
                Project();
                statusLine.Text=$"テイク {draft.Take}　{sourceName}　{Speed:F2}×　候補に合わせて押してください。Space は SCRATCH 専用です。";
                timer.Start();
            }
            catch(Exception ex){Review(ex.Message);}
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys keyData)
        {
            if(keyData==Keys.Escape && (audition.Active || audition.Preparing)){StopListening();return true;}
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
            if(audio.Paused || audio.Frame is not int at || !audio.Started || at>=range.End)return;
            roll.Light(index,true);
            var entry=draft.Add(targets,at,index+1,rate,(int)tolerance.Value,(int)correction.Value,Speed,sourceName,range,repeat.Checked);
            states=draft.Assess(owner.notes);
            Project(entry.Target?.Id);
            string detail=entry.Target is {} t ? $"候補 #{t.Id}　{t.Judge/(double)rate:F3} 秒　差 {entry.Delta*1000d/rate:+0.0;-0.0;0} ms" : "対応候補なし";
            statusLine.Text=$"テイク {draft.Take}　{draft.Entries.Count}入力　{LaneName(index)}　{detail}　{states[entry]}";
        }

        async Task AcceptAsync(bool automatic)
        {
            StopListening();
            var rows=Picks(automatic);
            if(rows.Length==0){statusLine.Text="採用対象がありません。ノートを選び「採用する」にチェックを入れてください。";return;}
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
            if(disposing){timer.Dispose();audition.Dispose();audio.Dispose();}
            base.Dispose(disposing);
        }
    }
}
