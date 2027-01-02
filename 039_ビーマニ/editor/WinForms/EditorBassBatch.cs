using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        Task OpenBassBatchAsync()=>GuardAsync(async ()=>{
            var stem=SelectedSource;
            if(editor.settingsDirty || stem.Aligned==null || !stem.Spec.Active)
                throw new InvalidOperationException("音源を有効にし、位置補正を反映してください。");
            if(OnsetReview.CategoryFor(stem.Spec)!="ベース" && MessageBox.Show(editor,
                stem.Spec.Name+" をBassとして調べますか？","音源を確認",MessageBoxButtons.YesNo,
                MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            var snapshot=editor.assist;
            var token=processing!.Token;
            var list=await Task.Run(()=>BassRepair.List(snapshot,stem,token),token);
            token.ThrowIfCancellationRequested();
            if(list.Length==0)throw new InvalidOperationException("先にこの音源の候補を生成してください。");
            using var ui=new BassBatch(editor,stem,list,auditionBoost.Checked);
            if(ui.ShowDialog(editor)!=DialogResult.OK)return;
            if(editor.assist!=snapshot)throw new InvalidOperationException("譜面が変更されました。一覧を開き直してください。");
            var changes=ui.CheckedRows;
            var message=await editor.CommitBassAsync(stem,list,changes,LabDialog.LocalFolder);
            var id=changes[0].Item.Id;
            suggestions.Clear();Reload(id);SelectCandidate(id);
            Report(message);
            MessageBox.Show(editor,message,"切り出しの修正結果");
        },true);
    }

    static double AfterAttack(BassRepair r,AudioTrack audio)
    {
        int from=Math.Max(0,r.Next!.Onset-r.Item.Cut.Start);
        if(from>=audio.Frames)return 0;
        return SignalLevel.Measure(audio.Samples.AsSpan(from*audio.Channels,
            Math.Min(audio.Frames-from,audio.FramesFromMs(20))*audio.Channels).ToArray()).Rms;
    }

    async Task<string> CommitBassAsync(LoadedStem stem,BassRepair[] rows,BassRepair[] changes,string folder)
    {
        var next=BassRepair.Stage(assist,notes,stem,changes);
        var bank=new TailBank(original!,stem,mix!,applied.Levels,[]);
        var drafts=changes.Select(r=>r.Recut()).ToArray();
        var log=changes.Select(r=>{
            var a=r.Item;
            if(a.ChartNoteId is int id && !mix!.Clips.Any(c=>c.Note.Id==id && c.ResolvedSourceId==a.SourceId && c.Note.Cut==a.Cut))
                throw new InvalidOperationException($"#{a.Id} のキー音と音源が一致しません。");
            var b=ResolveNote(a,a.ChartNoteId)?.Clip??throw new InvalidOperationException($"#{a.Id} の音声がありません。");
            var c=bank.Key(r.Recut(),drafts);
            if(SignalLevel.Measure(c.Samples).Peak==0)throw new InvalidOperationException($"#{a.Id} の変更後が無音です。チェックを外してください。");
            return new{a.Id,a.ChartNoteId,a.SourceId,a.Lane,a.Judge,r.State,r.Manual,r.Review,a.Onset,
                before=a.Cut,after=r.Recut().Cut,next=r.Next!.Onset,bRms=AfterAttack(r,b),cRms=AfterAttack(r,c)};
        }).ToArray();
        int remaining=rows.Count(r=>r.OverMs>0)-changes.Length;
        int removed=log.Count(x=>x.bRms>0 && x.cRms==0);
        Directory.CreateDirectory(folder);
        string path=Path.Combine(folder,$"batch-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid():N}");
        File.WriteAllText(path+".pending",JsonSerializer.Serialize(new{projectFile,stem.Spec.Name,rate=stem.Aligned!.Track.Rate,
            total=rows.Length,over=rows.Count(r=>r.OverMs>0),available=rows.Count(r=>r.Allowed),manual=rows.Count(r=>r.Manual),
            remaining,removed,log},new JsonSerializerOptions{WriteIndented=true}));
        await ApplyAssistAsync(next.State,chart:next.Notes==notes?null:next.Notes);
        string report=$"選択 {changes.Length} 件を修正。Ctrl＋Zで一括復元できます。\n次音越え {remaining+changes.Length} → {remaining} 件（残りは要確認）\n次音直後のPCM信号あり → なし {removed} 件。聴感は別途ご確認ください。";
        try{File.Move(path+".pending",path+".json");}
        catch(Exception e) when(e is IOException or UnauthorizedAccessException){return report+"\nログは .pending で保存されました。";}
        return report;
    }

    sealed partial class BassBatch:Form
    {
        readonly EditorForm editor;
        readonly LoadedStem stem;
        readonly BassRepair[] rows;
        readonly TailBank bank;
        readonly HashSet<int> marked=[];
        readonly AudioOutput output=new();
        readonly ClipWave wave=new(){Dock=DockStyle.Fill};
        readonly DataGridView grid=new(){Dock=DockStyle.Fill,ReadOnly=true,MultiSelect=false,RowHeadersVisible=false,
            AllowUserToAddRows=false,AllowUserToDeleteRows=false,SelectionMode=DataGridViewSelectionMode.FullRowSelect};
        readonly ComboBox filter=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=252};
        readonly ComboBox compare=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=140};
        readonly Label count=new(){AutoSize=true,Margin=new Padding(8)};
        readonly Label info=new(){AutoSize=true,Padding=new Padding(4)};
        readonly Button commit=new(){AutoSize=true,Text="チェックした切り出しを修正",BackColor=Color.LightCyan};
        readonly bool boost;
        BassRepair? Current=>grid.CurrentRow?.Tag as BassRepair;
        internal BassRepair[] CheckedRows=>rows.Where(r=>marked.Contains(r.Item.Id)).ToArray();
        bool refreshing;
        internal BassBatch(EditorForm owner,LoadedStem source,BassRepair[] list,bool compensate)
        {
            editor=owner;stem=source;rows=list;boost=compensate;
            bank=new TailBank(owner.original!,stem,owner.mix!,owner.applied.Levels,[]);
            Text="Bass切り出し一括修正  ｜  "+(owner.projectFile??owner.song.Text);
            Icon=owner.Icon;StartPosition=FormStartPosition.CenterParent;
            AutoScaleMode=AutoScaleMode.Dpi;Font=new Font("Yu Gothic UI",10);
            MinimumSize=new(740,530);Size=new(1200,760);
            var layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=6,Padding=new Padding(8)};
            layout.ColumnStyles.Add(new(SizeType.Percent,100));
            foreach(int size in new[]{0,0,72,28,0,0})layout.RowStyles.Add(size==0?new RowStyle(SizeType.AutoSize):new RowStyle(SizeType.Percent,size));
            Controls.Add(layout);
            void Bar(int i,params Control[] controls)
            {
                var bar=new FlowLayoutPanel{AutoSize=true,Dock=DockStyle.Fill};
                bar.Controls.AddRange(controls);layout.Controls.Add(bar,0,i);
            }
            Button Act(string text,Action action)
            {
                var b=new Button{Text=text,AutoSize=true};
                b.Click+=(_,_)=>action();return b;
            }
            filter.Items.AddRange(["すべて","次音への超過あり","超過100ms以上（効果大の目安）","採用済み","保留","手動保護","選択済み"]);
            compare.Items.AddRange(["B  現在","C  改善案"]);compare.SelectedIndex=0;
            Bar(0,new Label{Text=$"{source.Spec.Name}  /  {source.Spec.Id}   候補 {rows.Length}   次音越え {rows.Count(r=>r.OverMs>0)}（採用 {rows.Count(r=>r.Adopted&&r.OverMs>0)}）   修正可能 {rows.Count(r=>r.Allowed)}   手動保護 {rows.Count(r=>r.Manual)}",AutoSize=true});
            Bar(1,filter,count,Act("チェック解除",()=>{marked.Clear();Populate();}));
            layout.Controls.Add(grid,0,2);layout.Controls.Add(wave,0,3);layout.Controls.Add(info,0,4);
            Bar(5,compare,Act("試聴 F11",()=>_=Listen()),Act("停止",()=>output.Stop()),Act("発音解析実験LAB",()=>_=Lab()),commit,Act("閉じる",Close));
            foreach(var title in new[]{"選択","候補","KEY","状態","発音 秒","終了 秒","次音 秒","改善 秒","短縮 ms","超過 ms","混入の疑い","保護"})
                grid.Columns.Add(new DataGridViewTextBoxColumn{HeaderText=title,SortMode=DataGridViewColumnSortMode.NotSortable});
            grid.BackgroundColor=Color.FromArgb(243,247,251);
            grid.RowTemplate.Height=30;
            grid.ColumnHeadersHeight=34;
            grid.ColumnHeadersDefaultCellStyle.WrapMode=DataGridViewTriState.False;
            grid.AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.Fill;
            int[] widths=[54,60,88,54,91,91,91,91,78,78,152,125];
            foreach(DataGridViewColumn col in grid.Columns)
            {
                col.MinimumWidth=widths[col.Index];col.FillWeight=col.MinimumWidth;
            }
            grid.DefaultCellStyle.SelectionBackColor=Color.FromArgb(28,85,126);
            grid.CurrentCellChanged+=(_,_)=>UpdateView();
            grid.CellClick+=(_,e)=>{if(e.RowIndex>=0 && e.ColumnIndex==0)Toggle((BassRepair)grid.Rows[e.RowIndex].Tag!);};
            grid.KeyDown+=(_,e)=>{if(e.KeyCode==Keys.Space && Current!=null){e.SuppressKeyPress=true;Toggle(Current);}};
            filter.SelectedIndexChanged+=(_,_)=>Populate();
            compare.SelectedIndexChanged+=(_,_)=>output.Stop();
            commit.Click+=(_,_)=>Confirm();
            filter.SelectedIndex=0;
        }

        void Populate()
        {
            refreshing=true;grid.Rows.Clear();
            foreach(var r in rows.Where(r=>filter.SelectedIndex switch{
                1=>r.OverMs>0,2=>r.Large,3=>r.Adopted,4=>r.State=="保留",5=>r.Manual,6=>marked.Contains(r.Item.Id),_=>true}))
            {
                string Sec(int? frame)=>frame.HasValue?(frame.Value/(double)r.Rate).ToString("F6"):"—";
                var a=r.Item;
                int i=grid.Rows.Add(!r.Allowed?"—":marked.Contains(a.Id)?"☑":"☐","#"+a.Id,r.Key,r.State,Sec(a.Onset),Sec(a.Cut.End),
                    Sec(r.Next?.Onset),Sec(r.Boundary),r.ShorterMs.ToString("F1"),r.OverMs.ToString("F1"),r.Review,r.Guard);
                grid.Rows[i].Tag=r;
            }
            refreshing=false;UpdateView();
        }
        void Toggle(BassRepair r)
        {
            if(!r.Allowed)return;
            if(!marked.Remove(r.Item.Id))marked.Add(r.Item.Id);
            if(filter.SelectedIndex==6){Populate();return;}
            grid.CurrentRow!.Cells[0].Value=marked.Contains(r.Item.Id)?"☑":"☐";
            UpdateView();
        }

        (AudioTrack B,AudioTrack? C) Sounds(BassRepair r)
        {
            var b=editor.ResolveNote(r.Item,r.Item.ChartNoteId)?.Clip??throw new InvalidOperationException("試聴音がありません。");
            return (b,r.Allowed?bank.Key(r.Recut(),rows.Where(x=>x==r||marked.Contains(x.Item.Id)).Select(x=>x.Recut())):null);
        }
        void UpdateView()
        {
            if(refreshing)return;
            output.Stop();
            count.Text=$"表示 {grid.Rows.Count} 件　チェック {marked.Count} 件（非表示分を含む）";
            commit.Enabled=marked.Count>0;
            wave.LoadClip(null,default,default,null);info.Text="候補を選んでください。";
            if(Current is not {} r)return;
            try
            {
                var a=r.Item;
                wave.Marker=a.Onset;
                wave.LoadClip(stem.Aligned,a.Cut,r.Allowed?r.Recut().Cut:a.Cut,r.Next?.Onset);
                var (b,c)=Sounds(r);
                info.Text=$"#{a.Id}   {r.Key}  {r.State}   譜面ID {a.ChartNoteId?.ToString()??"なし"}   B {1000d*b.Frames/r.Rate:F1} ms";
                info.Text+=c==null?$"　C 対象外（{r.Review} / {r.Guard}）":
                    $" → C {1000d*c.Frames/r.Rate:F1} ms   次音から20msのRMS {AfterAttack(r,b):F5} → {AfterAttack(r,c):F5}\n{r.Review}　余韻も短くなるため、B / C を聴き比べてください。";
            }
            catch(Exception e){info.Text=e.Message;}
        }
        Task<bool>? lastPreview;
        async Task<bool> Listen()
        {
            output.Stop();
            if(Current is not {} r)return false;
            try
            {
                var (b,c)=Sounds(r);
                var clip=compare.SelectedIndex==0?b:c;
                if(clip!=null && SignalLevel.Measure(clip.Samples).Peak==0)throw new InvalidOperationException("無音のため試聴できません。");
                if(clip==null)throw new InvalidOperationException("この候補に試聴可能な改善案はありません。");
                float gain=TailAnalysis.CommonGain(b,c==null?[]:[c],boost);
                var pcm=PreviewAudio.PadClip(clip,gain,1);
                return await output.StartAsync(PreviewMode.Monitor,pcm,pcm.Extent,1,preparedClip:true);
            }
            catch(Exception e){if(!IsDisposed)info.Text=e.Message;return false;}
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys key)
        {
            if(key==Keys.F11){lastPreview=Listen();return true;}
            return base.ProcessCmdKey(ref msg,key);
        }
        async Task Lab()
        {
            if(Current is not {} r || !Enabled)return;
            output.Stop();Enabled=false;
            try
            {
                var src=stem.Aligned!;
                var state=editor.assist;
                var opt=state.Runs.First(x=>x.Id==r.Item.RunId).Options with{Range=src.Coverage};
                var tempo=editor.bpm.Value;
                var plan=await Task.Run(()=>OnsetPlan.Create(state,src,stem.Spec,opt,state.Grid,tempo));
                var pairs=await Task.Run(()=>AutoSplit.Find(state,src,plan));
                if(IsDisposed)return;
                using var lab=new LabDialog(editor,stem,plan,pairs,r.Item.Id,boost,comparisonOnly:true){Icon=Icon};
                lab.ShowDialog(this);
            }
            catch(Exception e){if(!IsDisposed)info.Text=e.Message;}
            finally{if(!IsDisposed)Enabled=true;}
        }
        void Confirm(Action<Form,Button,CheckBox?>? inspect=null)
        {
            output.Stop();
            var items=CheckedRows;
            if(items.Length==0)return;
            using var dialog=new Form{Text="切り出しの最終確認",StartPosition=FormStartPosition.CenterParent,Size=new(670,470),Font=Font,Icon=Icon};
            var summary=new Label{Dock=DockStyle.Top,AutoSize=true,Text=$"選択 {items.Length} 件　採用済み {items.Count(r=>r.Adopted)}　保留 {items.Count(r=>!r.Adopted)}　要確認 {items.Count(r=>r.Review.StartsWith("要確認"))}\n終了位置を短縮します。KEY・判定・採用状態・後続音の開始は維持します。"};
            var details=new ListBox{Dock=DockStyle.Fill,HorizontalScrollbar=true};
            foreach(var r in items)details.Items.Add($"#{r.Item.Id}   {r.Key}   {r.State}  {r.Guard}   {r.Item.Cut.End/(double)r.Rate:F6} → {r.Boundary/(double)r.Rate:F6} 秒   {r.Review}");
            var ok=new Button{Text="反映する",DialogResult=DialogResult.OK,AutoSize=true};
            var cancel=new Button{Text="キャンセル",DialogResult=DialogResult.Cancel,AutoSize=true};
            var bar=new FlowLayoutPanel{Dock=DockStyle.Bottom,AutoSize=true};
            int manual=items.Count(r=>r.Manual);
            CheckBox? unlock=null;
            if(manual>0)
            {
                unlock=new CheckBox{Text=$"手動保護 {manual} 件の短縮を許可",AutoSize=true};
                ok.Enabled=false;unlock.CheckedChanged+=(_,_)=>ok.Enabled=unlock.Checked;bar.Controls.Add(unlock);
            }
            bar.Controls.AddRange([cancel,ok]);dialog.Controls.AddRange([details,summary,bar]);dialog.CancelButton=cancel;dialog.AcceptButton=cancel;
            if(inspect!=null)dialog.Shown+=(_,_)=>inspect(dialog,ok,unlock);
            if(dialog.ShowDialog(this)==DialogResult.OK && ok.Enabled)DialogResult=DialogResult.OK;
        }
        protected override void Dispose(bool disposing){if(disposing)output.Dispose();base.Dispose(disposing);}
    }
}
