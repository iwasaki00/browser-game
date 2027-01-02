using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        async Task OpenLabAsync()
        {
            int? edit=null;
            await GuardAsync(async ()=>{
                if(Selected is not {} candidate)throw new InvalidOperationException("調べるノート候補を選択してください。");
                var stem=editor.stems.Single(s=>s.Spec.Id==candidate.SourceId);
                if(editor.settingsDirty || stem.Aligned is not {} source || !stem.Spec.Active)
                    throw new InvalidOperationException("音源を有効にし、位置補正を反映してください。");
                var state=editor.assist;
                var token=processing!.Token;
                var options=state.Runs.First(r=>r.Id==candidate.RunId).Options with{Range=source.Coverage};
                var tempo=editor.bpm.Value;
                var plan=await Task.Run(()=>OnsetPlan.Create(state,source,stem.Spec,options,state.Grid,tempo,token),token);
                var pairs=await Task.Run(()=>AutoSplit.Find(state,source,plan,token),token);
                token.ThrowIfCancellationRequested();
                using var dialog=new LabDialog(editor,stem,plan,pairs,candidate.Id,auditionBoost.Checked){Icon=editor.Icon};
                var result=dialog.ShowDialog(editor);
                int id=dialog.Target.Id;
                if(result==DialogResult.Retry)edit=id;
                if(result!=DialogResult.OK || dialog.Approved==null)return;
                if(editor.assist!=state)throw new InvalidOperationException("譜面が変更されました。再度確認してください。");
                await editor.ApplyLabAsync(dialog.Approved,source);
                suggestions.Clear();Reload(id);SelectCandidate(id);
                Report($"#{id} の切り出しを変更し、キー音を再生成しました。Ctrl＋Zで戻せます。");
            },true);
            if(edit is int selected && !editor.busy)
            {
                if(AdoptedFocus)adoptedFocus.Checked=false;
                filter.SelectedIndex=0;Reload(selected);SelectCandidate(selected);BeginCuts();
            }
        }
    }

    async Task ApplyLabAsync(NoteCandidate change,AlignedTarget source)
    {
        var (state,chart)=TailAnalysis.Apply(assist,notes,change,source);
        await ApplyAssistAsync(state,chart:chart==notes?null:chart);
    }

    sealed class LabDialog:Form
    {
        readonly EditorForm editor;
        readonly LoadedStem stem;
        readonly NoteCandidate[] items;
        readonly Dictionary<int,SplitProposal> pairs;
        readonly TailBank bank;
        readonly OnsetPlan plan;
        readonly AudioOutput output=new();
        readonly ClipWave wave=new();
        readonly ComboBox picker=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=295,MaxDropDownItems=18};
        readonly ComboBox method=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=175};
        readonly ComboBox sample=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=172};
        readonly CheckBox second=new(){Text="後続音を試聴",AutoSize=true},boost=new(){Text="試聴補正",AutoSize=true};
        readonly TextBox memo=new(){Width=245,PlaceholderText="聴いた結果をメモ（任意）"};
        readonly Label summary=new(){Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft,BackColor=Color.FromArgb(16,44,73),ForeColor=Color.White,Padding=new(10,0,0,0)};
        readonly Panel plot=new(){Dock=DockStyle.Fill,BackColor=Color.FromArgb(12,32,54)};
        double[] rms=[],high=[];
        int plotAt=-1;
        readonly Label metrics=new(){Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft};
        readonly Label status=new(){Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft};
        readonly Button apply=ButtonFor("選択案で音Aを修正"),batch=ButtonFor("記録分を一括解析");
        readonly DataGridView table=new(){ReadOnly=true,AllowUserToAddRows=false,AllowUserToDeleteRows=false,RowHeadersVisible=false,
            MultiSelect=false,SelectionMode=DataGridViewSelectionMode.FullRowSelect,Dock=DockStyle.Fill,BackgroundColor=Color.White};
        readonly Dictionary<int,(int? Mark,int? Edge,string Memo)> records=new();
        readonly string folder;
        BassLab lab=null!;
        LabPair?[] variants=[];
        int? mark,custom;
        int Reference=>mark??lab.Detected??Target.Cut.End;
        internal NoteCandidate Target=>items[picker.SelectedIndex];
        internal NoteCandidate? Approved;
        bool loading=true;
        internal static string LocalFolder=>Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RhythmAudioLab","BassLab");
        internal LabDialog(EditorForm editor,LoadedStem stem,OnsetPlan plan,SplitProposal[] pairs,int selected,bool compensate,string? saveDir=null,bool comparisonOnly=false)
        {
            this.editor=editor;this.stem=stem;this.plan=plan;this.pairs=pairs.ToDictionary(p=>p.Original.Id);
            folder=saveDir??Path.Combine(LocalFolder,DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..6]);
            bank=new(editor.original!,stem,editor.mix!,editor.applied.Levels,[]);
            items=editor.assist.Candidates.Where(n=>n.SourceId==stem.Spec.Id).OrderBy(n=>n.Onset).ToArray();
            Text="発音解析実験LAB  ｜  "+stem.Spec.Name;
            AutoScaleDimensions=new(96,96);AutoScaleMode=AutoScaleMode.Dpi;
            StartPosition=FormStartPosition.CenterParent;ClientSize=new(1130,755);MinimumSize=new(720,500);
            BackColor=Color.FromArgb(240,245,251);
            var scroll=new Panel{Dock=DockStyle.Fill,AutoScroll=true};
            var body=new TableLayoutPanel{Dock=DockStyle.Fill,MinimumSize=new(1070,722),ColumnCount=1,RowCount=10,Padding=new(12)};
            scroll.Controls.Add(body);Controls.Add(scroll);
            body.ColumnStyles.Add(new(SizeType.Percent,100));
            foreach(int h in new[]{48,58,0,44,69,151,44,47,46,50})body.RowStyles.Add(h==0?new(SizeType.Percent,100):new(SizeType.Absolute,h));
            void Bar(int row,params Control[] children)
            {
                var bar=new FlowLayoutPanel{Dock=DockStyle.Fill,WrapContents=false,AutoScroll=true};
                bar.Controls.AddRange(children);body.Controls.Add(bar,0,row);
            }
            Button B(string name,Action action){var b=ButtonFor(name);b.Click+=(_,_)=>action();return b;}
            Label L(string text)=>new(){Text=text,AutoSize=true,Padding=new(0,6,0,0)};
            picker.Items.AddRange(items.Select(n=>$"#{n.Id}　{n.Onset/(double)bank.Source.Rate:F6} 秒　{State(n)}").ToArray());
            picker.SelectedIndex=Array.FindIndex(items,n=>n.Id==selected);
            Bar(0,picker,B("前へ",()=>MoveBy(-1)),B("次へ",()=>MoveBy(1)),B("次音越えへ",NextCross),
                B("拡大",()=>wave.Zoom(.65)),B("縮小",()=>wave.Zoom(1.5)),B(comparisonOnly?"一覧へ戻る":"切り出し編集へ",()=>DialogResult=DialogResult.Retry));
            body.Controls.Add(summary,0,1);body.Controls.Add(wave,0,2);
            method.Items.AddRange(["低エネルギー位置","発音の5ms前","発音の10ms前","発音の20ms前","手動境界"]);
            method.SelectedIndex=0;
            Bar(3,L("D 境界"),method,L("波形クリック＝2音目の発音　Shift＋クリック＝境界"),B("指定を解除",()=>{mark=custom=null;method.SelectedIndex=0;UpdateView();}));
            var bands=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=2,RowCount=1,Margin=Padding.Empty};
            bands.ColumnStyles.Add(new(SizeType.Percent,100));bands.ColumnStyles.Add(new(SizeType.Absolute,275));
            bands.Controls.Add(metrics,0,0);bands.Controls.Add(plot,1,0);
            plot.Paint+=(_,e)=>{
                int w=plot.ClientSize.Width,h=plot.ClientSize.Height;
                if(w<4||h<36||rms.Length==0)return;
                void Line(double[] values,Color color)
                {
                    using var pen=new Pen(color,1.6f);
                    double scale=(h-Font.Height-9)/Math.Max(values.Max(),1e-12);
                    e.Graphics.DrawLines(pen,values.Select((v,i)=>new PointF((w-1)*i/(float)(values.Length-1),h-4-(float)(scale*v))).ToArray());
                }
                e.Graphics.DrawLine(Pens.Salmon,w/2,Font.Height+2,w/2,h);
                TextRenderer.DrawText(e.Graphics,"RMS",Font,new Point(1,0),Color.Cyan);
                TextRenderer.DrawText(e.Graphics,"高域",Font,new Point(48,0),Color.Orange);
                TextRenderer.DrawText(e.Graphics,"各最大比 ±80 ms",Font,new Point(98,0),Color.White);
                Line(rms,Color.Cyan);Line(high,Color.Orange);
            };
            body.Controls.Add(bands,0,4);
            string[] headers=["試聴・生成元","開始 秒","終了 秒","長さ ms","フレーム","フェード ms","補正 ×","PCM","次音20ms RMS","終端振幅"];
            int[] widths=[170,97,97,83,92,111,72,90,121,96];
            for(int i=0;i<headers.Length;i++)table.Columns.Add(new DataGridViewTextBoxColumn{HeaderText=headers[i],Width=widths[i],SortMode=DataGridViewColumnSortMode.NotSortable});
            body.Controls.Add(table,0,5);
            sample.Items.AddRange(["A 分離WAV","B 現在のキー音","C v0.9.5.16案","D 実験案"]);sample.SelectedIndex=1;
            boost.Checked=compensate;
            Bar(6,sample,second,boost,B("試聴 F11",()=>_=Listen()),B("停止",()=>output.Stop()),apply);
            Bar(7,memo,B("このノートを2音混入として記録",SaveRecord),batch,B("記録先を開く",()=>{
                try{Directory.CreateDirectory(folder);System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(folder){UseShellExecute=true});}
                catch(Exception ex){status.Text=ex.Message;}
            }));
            body.Controls.Add(status,0,8);
            var close=B("変更せず閉じる",()=>DialogResult=DialogResult.Cancel);CancelButton=close;
            Bar(9,close,L("破線＝現在　水色＝選択範囲　黄＝発音　赤＝2音目の参照位置　｜　記録は譜面と別に保存"));
            picker.SelectedIndexChanged+=(_,_)=>LoadItem();
            method.SelectedIndexChanged+=(_,_)=>{if(sample.SelectedIndex!=3)sample.SelectedIndex=3;else UpdateView();};
            second.CheckedChanged+=(_,_)=>UpdateView();boost.CheckedChanged+=(_,_)=>UpdateView();
            sample.SelectedIndexChanged+=(_,_)=>UpdateView();
            table.CellClick+=(_,e)=>{if(e.RowIndex>=0)sample.SelectedIndex=e.RowIndex;};
            wave.Positioned+=at=>{
                sample.SelectedIndex=3;
                if((ModifierKeys&Keys.Shift)!=0){custom=at;method.SelectedIndex=4;}
                else mark=at;
                UpdateView();
            };
            if(comparisonOnly)apply.Visible=false;
            apply.Click+=(_,_)=>Confirm();
            batch.Click+=async(_,_)=>await AnalyzeRecords();
            LoadItem();
        }
        static string State(NoteCandidate n)=>n.Status switch{CandidateStatus.Adopted=>"採用",CandidateStatus.Excluded=>"除外",_=>"保留"};
        void MoveBy(int d)=>picker.SelectedIndex=(picker.SelectedIndex+items.Length+d)%items.Length;
        void NextCross()
        {
            for(int i=1;i<=items.Length;i++)
            {
                int j=(picker.SelectedIndex+i)%items.Length;
                if(j+1<items.Length && items[j].Cut.End>items[j+1].Onset){picker.SelectedIndex=j;return;}
            }
            status.Text="次の発音候補を含むノートはありません。";
        }
        BassLab Build(int index)
        {
            var n=items[index];
            var current=editor.ResolveNote(n,n.ChartNoteId)??throw new InvalidOperationException("音源の位置補正を確認してください。");
            return new(bank,n,items.ElementAtOrDefault(index+1),pairs.GetValueOrDefault(n.Id),current,
                plan.Rows.FirstOrDefault(r=>r.Before.Id==n.Id)?.Rejected);
        }
        void LoadItem()
        {
            output.Stop();loading=true;apply.Enabled=false;
            try
            {
                lab=Build(picker.SelectedIndex);
                plotAt=-1;var record=records.GetValueOrDefault(Target.Id);
                mark=record.Mark;custom=record.Edge;memo.Text=record.Memo??"";
                loading=false;UpdateView();
            }
            catch(Exception ex){variants=[];rms=[];plot.Invalidate();status.Text=ex.Message;summary.Text="試聴不可";wave.LoadClip(null,default,default,null);table.Rows.Clear();metrics.Text="";}
        }
        (AudioTrack Pcm,NoteCandidate N)? Sound(int i)
        {
            if(variants.Length==0)return null;
            if(i==0)return second.Checked?null:(lab.Raw,Target);
            if(variants[i] is not {} pair)return null;
            if(!second.Checked)return(pair.First,pair.A);
            return pair.Second==null?null:(pair.Second,pair.B!);
        }
        int Edge()=>method.SelectedIndex switch{0=>lab.LowPoint(Reference),1=>Reference-lab.Ms(5),2=>Reference-lab.Ms(10),3=>Reference-lab.Ms(20),_=>custom??-1};
        void UpdateView()
        {
            if(loading)return;
            output.Stop();
            var n=Target;int at=Reference;
            int i=sample.SelectedIndex;
            var p=lab.Proposal;
            variants=[null,lab.CurrentPair(),p==null?null:lab.Render(p.Boundary,p.B.Onset),
                mark==null && lab.Detected==null?null:lab.Render(Edge(),at)];
            var s=Sound(i);
            string gap=lab.Next is {} next?$"次 #{next.Id} まで {lab.Source.MsFromFrames(next.Onset-n.Onset):F1} ms":"次候補なし";
            summary.Text=$"#{n.Id}  {stem.Spec.Name}　{State(n)}　{(n.Lane==6?"SCRATCH":n.Lane==0?"未割当":"KEY"+n.Lane)}　発音 {lab.Sec(n.Onset):F6} 秒　{gap}　{(p?.Protected==true||n.Edited||n.Status!=CandidateStatus.Pending?"自動変更から保護":"未編集")}\n{lab.Causes}　｜　{(lab.FreshMatches?"現PCMと再生成が一致":"PCM不一致・反映不可")}";
            if(plotAt!=at)
            {
                plotAt=at;
                var frames=Enumerable.Range(-10,21).Select(k=>lab.Bands(at+k*lab.Ms(8)-1024)).ToArray();
                rms=frames.Select(x=>x.Rms).ToArray();high=frames.Select(x=>x.High).ToArray();
                plot.Invalidate();
            }
            var left=lab.Bands(at-2048);var right=lab.Bands(at);
            metrics.Text=$"参照 {lab.Sec(at):F6} 秒（{(mark!=null?"手動":lab.Detected!=null?"候補":"終端・2音目を指定")}）　前 → 後　RMS {left.Rms:F5} → {right.Rms:F5}　ピーク {left.Peak:F5} → {right.Peak:F5}　正のスペクトル変化 {BassLab.Flux(left,right):G3}\n帯域エネルギー　低域 <250 Hz {left.Low:G3} → {right.Low:G3}　中域 {left.Mid:G3} → {right.Mid:G3}　高域 ≥2 kHz {left.High:G3} → {right.High:G3}";
            table.Rows.Clear();
            for(int j=0;j<4;j++)
            {
                if(Sound(j) is not {} x){table.Rows.Add(sample.Items[j]!,"対象なし");continue;}
                var stats=lab.Measure(x.Pcm,x.N.Cut.Start,at,boost.Checked);
                string F(int f)=>lab.Source.MsFromFrames(f).ToString("F1");
                table.Rows.Add(sample.Items[j]!,lab.Sec(x.N.Cut.Start).ToString("F6"),lab.Sec(x.N.Cut.End).ToString("F6"),F(stats.Frames),stats.Frames,
                    j==0?"なし":F(x.N.FadeIn)+" / "+F(x.N.FadeOut),stats.Gain.ToString("F2"),j==1&&x.N.ChartNoteId!=null?"生成済み":"新規計算",
                    stats.AttackRms.ToString("F6"),stats.Edge.ToString("F5"));
            }
            table.CurrentCell=table[0,i];
            wave.Marker=n.Onset;
            wave.LoadClip(stem.Aligned,n.Cut,s?.N.Cut??n.Cut,at);
            apply.Enabled=lab.FreshMatches && i>=2 && !second.Checked && s!=null && s.Value.N.Cut.End<n.Cut.End;
            status.Text=s==null?"利用できる案がありません。参照位置と境界を確認してください。":
                $"記録 {records.Count}件　｜　音Aだけを変更します。後続音は既存範囲を維持し、重なりの配分を再計算します。";
            batch.Enabled=records.Count>0;
        }
        internal async Task<bool> Listen()
        {
            output.Stop();
            if(Sound(sample.SelectedIndex) is not {} s)return false;
            try
            {
                var level=SignalLevel.Measure(s.Pcm.Samples);
                if(level.Peak==0){status.Text="無音です。";return false;}
                var pcm=PreviewAudio.PadClip(s.Pcm,NoteAudition.PreviewGain(level,boost.Checked),1);
                return await output.StartAsync(PreviewMode.Monitor,pcm,pcm.Extent,1,preparedClip:true);
            }
            catch(Exception ex){if(!IsDisposed)status.Text=ex.Message;return false;}
        }
        internal async Task Exercise(string dir,Action<bool,string> check)
        {
            void Shot(string name){Refresh();CaptureControl(this,Path.Combine(dir,name+".png"));}
            Shot("lab");
            for(int i=0;i<4;i++)
            {
                sample.SelectedIndex=i;
                check(await Listen(),"LAB playback "+i);
                await Task.Delay(600);
                if(i==2)Shot("proposal");
            }
            second.Checked=true;check(await Listen(),"second playback");second.Checked=false;
            mark=Reference;custom=mark-lab.Ms(10);method.SelectedIndex=4;
            Shot("experiment");
            memo.Text="自動テスト用の仮登録・聴感評価なし";SaveRecord();
            NextCross();memo.Text="自動テスト用の仮登録・聴感評価なし";SaveRecord();await AnalyzeRecords();
            check(records.Count==2 && Directory.GetFiles(folder,"batch-*.json").Length==2,"two test records + batch");
        }
        void Confirm()
        {
            if(!apply.Enabled || variants[sample.SelectedIndex] is not {} pair)return;
            output.Stop();
            if(MessageBox.Show(this,$"#{Target.Id}（{State(Target)}）の終端を {lab.Sec(Target.Cut.End):F6} 秒から {lab.Sec(pair.A.Cut.End):F6} 秒に変更します。\nKEY・採用状態・判定時刻は保持します。Ctrl＋Zで戻せます。よろしいですか？","音Aの切り出し変更",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            Approved=pair.A;DialogResult=DialogResult.OK;
        }
        void Write(string prefix,BassLab value,int? at,int? edge,string text)
        {
            Directory.CreateDirectory(folder);
            var report=value.Report(at??value.Detected??value.Note.Cut.End,at,edge,boost.Checked,text);
            File.WriteAllText(Path.Combine(folder,$"{prefix}-{value.Note.Id}-{Guid.NewGuid():N}.json"),JsonSerializer.Serialize(report,new JsonSerializerOptions{WriteIndented=true}));
        }
        void SaveRecord()
        {
            if(loading)return;
            try
            {
                Write("heard",lab,mark,custom,memo.Text);
                records[Target.Id]=(mark,custom,memo.Text);batch.Enabled=true;
                status.Text=$"#{Target.Id} を記録しました。計 {records.Count}件　{folder}";
            }
            catch(Exception ex){status.Text=ex.Message;}
        }
        async Task AnalyzeRecords()
        {
            output.Stop();Enabled=false;
            try
            {
                foreach(var (id,r) in records)
                {
                    var value=Build(Array.FindIndex(items,n=>n.Id==id));
                    Write("batch",value,r.Mark,r.Edge,r.Memo);
                    await Task.Yield();
                }
                status.Text=$"{records.Count}件を同じ条件で解析しました。{folder}";
            }
            catch(Exception ex){status.Text=ex.Message;}
            finally{Enabled=true;}
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys data)
        {
            if(data!=Keys.F11)return base.ProcessCmdKey(ref msg,data);
            _=Listen();return true;
        }
        protected override void Dispose(bool disposing){if(disposing)output.Dispose();base.Dispose(disposing);}
    }
}
