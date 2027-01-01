namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    sealed class SplitReview : Form
    {
        readonly SplitProposal[] pairs;
        readonly LoadedStem stem;
        readonly AudioTrack t;
        readonly float volume;
        readonly AudioOutput audio=new();
        readonly DataGridView grid=new(){Dock=DockStyle.Fill,ReadOnly=true,AllowUserToAddRows=false,AllowUserToDeleteRows=false,
            RowHeadersVisible=false,MultiSelect=false,SelectionMode=DataGridViewSelectionMode.FullRowSelect,BackgroundColor=Color.White};
        readonly ClipWave wave=new();
        readonly Label info=new(){Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft};
        readonly ComboBox key=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=118};
        readonly NumericUpDown shift=new(){Minimum=-6,Maximum=2,Width=60};
        readonly CheckBox include=new(){Text="反映する",AutoSize=true};
        readonly CheckBox before=new(){Text="分割前を表示",AutoSize=true};
        readonly Button apply=ButtonFor("チェックした変更を反映");
        readonly bool[] marked;
        readonly int[] offsets,lanes;
        bool loading;
        int index=>grid.CurrentCell!.RowIndex;
        int part=1;
        SplitProposal Pair=>pairs[index];
        string Sec(int f)=>(f/(double)t.Rate).ToString("F4");
        string Range(FrameRange r)=>Sec(r.Start)+" – "+Sec(r.End);
        static string Status(NoteCandidate n)=>n.Status switch{CandidateStatus.Adopted=>"採用",CandidateStatus.Excluded=>"除外",_=>"保留"};
        static string Key(int k)=>k==6?"SCRATCH":k==0?"未割当":"KEY"+k;
        internal (SplitProposal Proposal,int Adjustment,int Lane)[] Choices=>pairs.Select((p,i)=>(p,offsets[i],lanes[i])).Where((_,i)=>marked[i]).ToArray();

        internal SplitReview(SplitProposal[] pairs,LoadedStem stem,float volume)
        {
            this.pairs=pairs;this.stem=stem;this.volume=volume;t=stem.Aligned!.Track;
            marked=new bool[pairs.Length];offsets=new int[pairs.Length];lanes=pairs.Select(p=>p.B.Lane).ToArray();
            Text="発音診断  ｜  自動分割候補  •  "+stem.Spec.Name;
            StartPosition=FormStartPosition.CenterParent;
            AutoScaleDimensions=new(96,96);AutoScaleMode=AutoScaleMode.Dpi;
            ClientSize=new(1110,680);MinimumSize=new(740,560);
            BackColor=Color.FromArgb(241,246,251);
            var layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=7,Padding=new(12)};
            layout.ColumnStyles.Add(new(SizeType.Percent,100));
            foreach(int h in new[]{58,0,63,158,49,52,52})layout.RowStyles.Add(h==0?new(SizeType.Percent,100):new(SizeType.Absolute,h));
            Controls.Add(layout);
            layout.Controls.Add(new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft,Padding=new(10,0,0,0),
                BackColor=Color.FromArgb(16,44,73),ForeColor=Color.White,
                Text=$"{stem.Spec.Name}   ｜   自動分割候補 {pairs.Length} 件   　音A（水色）と音B（橙）を試聴 → 境界とKEYを確認 → 反映する にチェック\n新規BはKEY指定で採用、未割当なら保留。既存のKEY・状態は保持します。完全な同時音は時間方向の分割では対応不可。"},0,0);
            void Bar(int row,params Control[] items)
            {
                var flow=new FlowLayoutPanel{Dock=DockStyle.Fill,WrapContents=false,AutoScroll=true};
                flow.Controls.AddRange(items);layout.Controls.Add(flow,0,row);
            }
            Label Lab(string text)=>new(){Text=text,AutoSize=true,Padding=new(0,6,0,0)};
            string[] titles=["反映","音A → 音B","発音A 秒","発音B 秒","音B","信頼度","現状 A／B","音B KEY","反映後"];
            int[] widths=[58,145,99,99,105,121,121,105,159];
            for(int i=0;i<titles.Length;i++)grid.Columns.Add(new DataGridViewTextBoxColumn{HeaderText=titles[i],Width=widths[i],SortMode=DataGridViewColumnSortMode.NotSortable});
            foreach(var p in pairs)grid.Rows.Add("—",$"#{p.Original.Id} → #{p.B.Id}",Sec(p.Original.Onset),Sec(p.B.Onset),
                p.New?"新規":"既存利用",p.Confidence,Status(p.Original)+"／"+Status(p.B),Key(p.B.Lane),p.Protected?"保護・試聴のみ":p.Duplicate?"重複・要確認":"未選択");
            layout.Controls.Add(grid,0,1);layout.Controls.Add(info,0,2);layout.Controls.Add(wave,0,3);
            var stop=ButtonFor("停止");stop.Click+=(_,_)=>audio.Stop();
            Button Listen(string text,int mode){var b=ButtonFor(text);b.Click+=async(_,_)=>await Play(mode);return b;}
            Bar(4,Listen("分割前",0),Listen("音A",1),Listen("音B",2),stop,before,Lab("F11 で再試聴"));
            for(int i=0;i<=6;i++)key.Items.Add(Key(i));
            var next=ButtonFor("次の候補へ");next.Click+=(_,_)=>grid.CurrentCell=grid[1,(index+1)%pairs.Length];
            Bar(5,Lab("境界補正 ms"),shift,Lab("音B"),key,include,next);
            var cancel=ButtonFor("変更せず戻る");cancel.DialogResult=DialogResult.Cancel;CancelButton=cancel;
            Bar(6,apply,cancel);
            apply.Click+=(_,_)=>{
                audio.Stop();
                using var f=Confirmation();
                if(f.ShowDialog(this)==DialogResult.OK)DialogResult=DialogResult.OK;
            };
            key.SelectedIndexChanged+=(_,_)=>UpdatePair();
            shift.ValueChanged+=(_,_)=>UpdatePair();
            include.CheckedChanged+=(_,_)=>UpdatePair();
            before.CheckedChanged+=(_,_)=>UpdatePair();
            grid.CurrentCellChanged+=(_,_)=>SelectPair();
            grid.CellClick+=(_,e)=>{if(e.RowIndex>=0 && e.ColumnIndex==0 && include.Enabled)include.Checked=!include.Checked;};
            grid.CurrentCell=grid[1,0];SelectPair();
        }
        internal Form Confirmation()
        {
            var selected=Choices;
            int fresh=selected.Count(x=>x.Proposal.New),assigned=selected.Count(x=>x.Proposal.New&&x.Lane>0);
            var f=new Form{Text="自動分割の一括反映",StartPosition=FormStartPosition.CenterParent,Icon=Icon,
                ClientSize=new(505,300),AutoScaleMode=AutoScaleMode.Dpi,AutoScaleDimensions=new(96,96)};
            var ok=ButtonFor("まとめて反映");ok.DialogResult=DialogResult.OK;
            var cancel=ButtonFor("戻る");cancel.DialogResult=DialogResult.Cancel;f.CancelButton=cancel;
            var bar=Buttons(ok,cancel);bar.Dock=DockStyle.Bottom;
            var affected=new HashSet<int>();
            foreach(var (p,offset,lane) in selected)
            {
                var (a,b)=p.Parts(offset,lane);
                if(a.Cut!=p.Original.Cut)affected.Add(a.Id);
                if(!p.New && b.Cut!=p.B.Cut)affected.Add(b.Id);
            }
            int existing=affected.Count;
            f.Controls.Add(new Label{Dock=DockStyle.Fill,Padding=new(18),Text=$"分割候補 {pairs.Length}件中、チェックした {selected.Length}件を反映します。\n\n既存ノート範囲修正　{existing}件\n新規ノート作成　{fresh}件\n　KEY割当済み・採用　{assigned}件　／　未割当・保留　{fresh-assigned}件\n\n保護のため対象外　{pairs.Count(p=>p.Protected)}件\n重複のため要確認　{pairs.Count(p=>p.Duplicate)}件\n\n反映後は Ctrl＋Z でまとめて戻せます。"});
            f.Controls.Add(bar);f.Shown+=(_,_)=>cancel.Focus();return f;
        }
        void SelectPair()
        {
            if(grid.CurrentCell==null)return;
            loading=true;
            shift.Value=(decimal)Math.Round(t.MsFromFrames(offsets[index]));
            key.SelectedIndex=lanes[index];include.Checked=marked[index];
            shift.Enabled=include.Enabled=Pair.Available;
            key.Enabled=Pair.New&&Pair.Available;
            part=1;loading=false;UpdatePair();
        }
        void UpdatePair()
        {
            if(loading || grid.CurrentCell==null)return;
            audio.Stop();
            int i=index;
            var p=Pair;
            offsets[i]=Math.Sign(shift.Value)*t.FramesFromMs((double)Math.Abs(shift.Value));
            lanes[i]=key.SelectedIndex;marked[i]=include.Checked&&p.Available;
            var (a,b)=p.Parts(offsets[i],lanes[i]);
            var cells=grid.Rows[i].Cells;
            cells[0].Value=marked[i]?"✓":"—";cells[7].Value=Key(lanes[i]);
            if(p.Available)cells[8].Value=!marked[i]?"未選択":!p.New?"範囲修正":lanes[i]>0?"音Bを採用":"音Bを保留";
            apply.Enabled=marked.Any(x=>x);
            info.Text=$"分割前 {Range(p.Original.Cut)} 秒　｜　音A {Range(a.Cut)}　音B {Range(b.Cut)} 秒\n{p.Basis}　強度 {b.Strength:F5}　判定A {Sec(a.Judge)} / B {Sec(b.Judge)} 秒"+(b.Overlap?"　次音と重なる可能性あり":"");
            wave.Other=before.Checked?null:b.Cut;wave.Marker=a.Onset;
            wave.LoadClip(stem.Aligned,p.Original.Cut,before.Checked?p.Original.Cut:a.Cut,b.Onset);
            wave.FitPair(new(a.Cut.Start,Math.Max(b.Cut.End,p.Original.Cut.End)));
        }
        internal void Example(int i)=>grid.CurrentCell=grid[1,i];
        internal async Task Exercise(string folder)
        {
            void Shot(string name){Refresh();CaptureControl(this,Path.Combine(folder,name+".png"));}
            Shot("list");before.Checked=true;Shot("before");
            before.Checked=false;Shot("parts");shift.Value=-1;Shot("boundary");
            key.SelectedIndex=2;include.Checked=true;Shot("key");
            grid.CurrentCell=grid[1,1];
            key.SelectedIndex=6;include.Checked=true;Shot("second");
            grid.CurrentCell=grid[1,0];
            if(key.SelectedIndex!=2 || !include.Checked)throw new Exception("selection");
            Shot("checked");
            for(int i=0;i<3;i++){if(!await Play(i))File.AppendAllText(Path.Combine(folder,"playback.txt"),info.Text+"\n");else File.AppendAllText(Path.Combine(folder,"playback.txt"),"started "+i+"\n");await Task.Delay(400);}
            using var f=Confirmation();
            f.Shown+=(_,_)=>f.BeginInvoke(()=>{f.Refresh();CaptureControl(f,Path.Combine(folder,"confirm.png"));f.Close();});
            f.ShowDialog(this);
        }
        internal async Task<bool> Play(int mode)
        {
            audio.Stop();part=mode;
            var (a,b)=Pair.Parts(offsets[index],lanes[index]);
            try
            {
                var sound=ChartAssist.Preview(t,mode==0?Pair.Original:mode==1?a:b,stem.Spec.Gain*(stem.Spec.Invert?-1:1));
                var pcm=PreviewAudio.PadClip(sound,1,1);
                return await audio.StartAsync(PreviewMode.Monitor,pcm,pcm.Extent,volume,preparedClip:true);
            }
            catch(Exception ex){if(!IsDisposed)info.Text=ex.Message;return false;}
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys keyData)
        {
            if(keyData!=Keys.F11)return base.ProcessCmdKey(ref msg,keyData);
            _=Play(part);return true;
        }
        protected override void Dispose(bool disposing){if(disposing)audio.Dispose();base.Dispose(disposing);}
    }
}
