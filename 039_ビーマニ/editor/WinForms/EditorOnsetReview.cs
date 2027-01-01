namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        async Task ReviewOnsetsAsync()
        {
            int? open=null;
            await GuardAsync(async ()=>{
                var stem=SelectedSource;
                if(stem.Aligned is not {} src || !stem.Spec.Active || !stem.Spec.IncludeInBackground || editor.settingsDirty)
                    throw new InvalidOperationException("有効な分離WAVを選び、位置補正を反映してください。");
                var opt=CurrentDetectionOptions();
                var grid=GridFromFields();
                var bpm=editor.Simple?editor.bpm.Value:tempo.Value;
                var snapshot=editor.assist;
                var token=processing!.Token;
                Report("発音の位置と切り出し終端を比較しています…");
                var plan=await Task.Run(()=>OnsetPlan.Create(snapshot,src,stem.Spec,opt,grid,bpm,token),token);
                token.ThrowIfCancellationRequested();
                var pairs=await Task.Run(()=>AutoSplit.Find(snapshot,src,plan,token),token);
                token.ThrowIfCancellationRequested();
                using var dialog=new OnsetDialog(plan,stem,Gain(chartVolume),pairs){Icon=editor.Icon};
                var result=dialog.ShowDialog(editor);
                if(result==DialogResult.Retry)open=dialog.Selected?.Before.Id;
                if(result!=DialogResult.OK){Report("診断を終了しました。譜面は変更していません。");return;}
                if(editor.assist!=snapshot)throw new InvalidOperationException("編集内容が変わりました。診断をやり直してください。");
                if(dialog.Splits is {} changes)
                {
                    var batch=AutoSplit.Apply(snapshot,editor.notes,editor.nextNoteId,editor.AssistSources(),raw,changes);
                    await editor.ApplyAssistAsync(batch.State,chart:batch.Notes==editor.notes?null:batch.Notes,newId:batch.NextId);
                    suggestions.Clear();Reload();
                    Report($"自動分割 {changes.Length}件を反映しました。Ctrl＋Zで戻せます。");
                    return;
                }
                var updated=plan.Apply(snapshot,raw);
                if(updated==snapshot)return;
                await editor.ApplyAssistAsync(updated);
                suggestions.Clear();
                editor.workflow=editor.workflow.Advance(WorkflowStep.Candidates);
                Reload();
                Report("改善案を保留候補へ反映しました。Ctrl＋Zで元に戻せます。");
            },true);
            if(open is int id && !editor.busy)
            {
                if(AdoptedFocus)adoptedFocus.Checked=false;
                filter.SelectedIndex=0;
                Reload(id);
                SelectCandidate(id);
                BeginCuts();
            }
        }
    }

    sealed class OnsetDialog : Form
    {
        readonly DataGridView table=new(){ReadOnly=true,AllowUserToAddRows=false,AllowUserToDeleteRows=false,RowHeadersVisible=false,
            MultiSelect=false,SelectionMode=DataGridViewSelectionMode.FullRowSelect,Dock=DockStyle.Fill,BackgroundColor=Color.White,
            AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.None,VirtualMode=true,BorderStyle=BorderStyle.None};
        readonly ClipWave wave=new();
        readonly AudioOutput audio=new();
        readonly Label info=new(){Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft,AutoEllipsis=true};
        readonly Button jump=ButtonFor("切り出し編集へ"),listen=ButtonFor("現在を試聴"),preview=ButtonFor("改善案を試聴");
        readonly CheckBox newer=new(){Text="改善案の範囲を表示",AutoSize=true,Checked=true};
        readonly ComboBox filter=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=185};
        readonly OnsetPlan plan;
        readonly LoadedStem stem;
        readonly AudioTrack track;
        OnsetRow[] rows=[];
        internal OnsetRow? Selected=>table.CurrentCell is {} cell?rows.ElementAtOrDefault(cell.RowIndex):null;
        string Sec(int f)=>(f/(double)track.Rate).ToString("F3");
        internal (SplitProposal Proposal,int Adjustment,int Lane)[]? Splits;
        internal OnsetDialog(OnsetPlan plan,LoadedStem stem,float volume,SplitProposal[]? pairs=null)
        {
            this.plan=plan;this.stem=stem;track=stem.Aligned!.Track;
            Text="発音診断  ｜  "+stem.Spec.Name;
            StartPosition=FormStartPosition.CenterParent;
            AutoScaleDimensions=new(96,96);AutoScaleMode=AutoScaleMode.Dpi;
            ClientSize=new(1080,680);MinimumSize=new(710,550);
            BackColor=Color.FromArgb(241,246,251);
            var body=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=7,Padding=new(12)};
            body.ColumnStyles.Add(new(SizeType.Percent,100));
            foreach(int size in new[]{64,43,0,46,168,43,52})body.RowStyles.Add(size==0?new(SizeType.Percent,100):new(SizeType.Absolute,size));
            Controls.Add(body);
            var old=plan.Review.Original;var after=plan.Review.Improved;
            int changes=plan.Rows.Count(r=>!r.Locked && !r.Added && r.Trim),add=plan.Rows.Count(r=>r.Added);
            var title=new Label{Dock=DockStyle.Fill,BackColor=Color.FromArgb(16,44,73),ForeColor=Color.White,Padding=new(10,0,0,0),
                TextAlign=ContentAlignment.MiddleLeft,Text=$"再解析比較　旧方式 {old.Length}件 → 改善案 {after.Length}件　｜　次音越え {old.Count(n=>n.Overlap)} → {after.Count(n=>n.Overlap)}件　｜　{plan.Review.Category}  {stem.Spec.Name}\n現在の候補と追加案を表示。採用・除外・手動編集は保護します。B? と C は実際の発音とは限りません。"};
            body.Controls.Add(title,0,0);
            void Bar(int row,params Control[] controls)
            {
                var bar=new FlowLayoutPanel{Dock=DockStyle.Fill,WrapContents=false,AutoScroll=true};
                bar.Controls.AddRange(controls);body.Controls.Add(bar,0,row);
            }
            filter.Items.AddRange(["すべて","要確認","次の発音を含む","検出漏れの可能性","最小間隔で間引き","終端の短縮案"]);
            var split=ButtonFor($"自動分割候補（{pairs?.Length??0}件）");
            split.BackColor=Color.PaleTurquoise;
            split.Click+=(_,_)=>{
                audio.Stop();
                if(pairs is not {Length:>0}){info.Text="分割対象がありません。先に発音候補を登録してください。完全な同時音は時間方向の分割では対応不可です。";return;}
                using var review=new SplitReview(pairs,stem,volume){Icon=Icon};
                if(review.ShowDialog(this)!=DialogResult.OK)return;
                Splits=review.Choices;DialogResult=DialogResult.OK;
            };
            Bar(1,split,filter,newer,jump);
            string[] titles=["候補ID","発音 秒","開始 秒","現終端","提案終端","次まで ms","強度","診断","反映対象"];
            for(int i=0;i<titles.Length;i++)
                table.Columns.Add(new DataGridViewTextBoxColumn{HeaderText=titles[i],Width=i==7?245:i==8?122:91,SortMode=DataGridViewColumnSortMode.NotSortable});
            table.CellValueNeeded+=(_,e)=>{
                if(e.RowIndex<0 || e.RowIndex>=rows.Length)return;
                var r=rows[e.RowIndex];var n=r.Before;
                e.Value=e.ColumnIndex switch{0=>(r.Added?"+":"#")+n.Id,1=>Sec(n.Onset),2=>Sec(n.Cut.Start),3=>Sec(n.Cut.End),
                    4=>Sec(r.After.Cut.End),5=>r.Next is int next?track.MsFromFrames(next-n.Onset).ToString("F1"):"—",
                    6=>n.Strength.ToString("F5"),7=>r.Reason,_=>r.Locked?"保護":r.Added?"保留へ追加":r.Trim?"短縮":"変更なし"};
            };
            table.SelectionChanged+=(_,_)=>RefreshWave();
            body.Controls.Add(table,0,2);body.Controls.Add(info,0,3);body.Controls.Add(wave,0,4);
            var stop=ButtonFor("停止");stop.Click+=(_,_)=>audio.Stop();
            listen.Click+=async(_,_)=>await Play(false);preview.Click+=async(_,_)=>await Play(true);
            Bar(5,listen,preview,stop,new Label{AutoSize=true,Padding=new(4,7,0,0),Text="黄  発音　／　赤  次の発音　／　破線  元範囲"});
            var apply=ButtonFor($"改善案を反映（短縮 {changes}・追加 {add}）");
            apply.Enabled=changes+add>0;apply.BackColor=Color.PaleTurquoise;
            apply.Click+=(_,_)=>{
                audio.Stop();
                if(MessageBox.Show(this,$"全フィルターを通じて、未編集の保留 {changes}件の終端を短縮し、{add}件を保留に追加します。\n採用中の音は変わりません。反映しますか？","改善案の反映",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes)DialogResult=DialogResult.OK;
            };
            var close=ButtonFor("変更せず閉じる");close.DialogResult=DialogResult.Cancel;CancelButton=close;
            Bar(6,apply,close);
            jump.Click+=(_,_)=>DialogResult=DialogResult.Retry;
            newer.CheckedChanged+=(_,_)=>RefreshWave();
            filter.SelectedIndexChanged+=(_,_)=>{
                table.RowCount=0;
                rows=plan.Rows.Where(r=>filter.SelectedIndex switch{1=>r.Attention,2=>r.Cross,3=>r.Weak,4=>r.Rejected!=null,5=>r.Trim,_=>true}).ToArray();
                table.RowCount=rows.Length;
                if(rows.Length>0)table.CurrentCell=table[0,0];
                RefreshWave();
            };
            filter.SelectedIndex=plan.Rows.Any(r=>r.Attention)?1:0;
            async Task Play(bool proposed)
            {
                if(Selected is not {} r)return;
                audio.Stop();
                try
                {
                    var key=ChartAssist.Preview(track,proposed?r.After:r.Before,stem.Spec.Gain*(stem.Spec.Invert?-1:1));
                    var pcm=PreviewAudio.PadClip(key,1,1);
                    await audio.StartAsync(PreviewMode.Monitor,pcm,pcm.Extent,volume,preparedClip:true);
                }
                catch(Exception ex){if(!IsDisposed)info.Text=ex.Message;}
            }
        }
        void RefreshWave()
        {
            audio.Stop();
            var row=Selected;
            wave.Visible=preview.Enabled=row!=null;
            jump.Enabled=row is {Added:false};
            listen.Enabled=row is {Weak:false};
            if(row==null){info.Text="該当する候補がありません。";return;}
            var n=row.Before;
            var shown=newer.Checked?row.After:n;
            wave.Marker=n.Onset;
            wave.LoadClip(stem.Aligned,n.Cut,shown.Cut,row.Next);
            info.Text=$"{(newer.Checked?"改善案":"現範囲")}  #{n.Id}　{Sec(n.Cut.Start)} ～ {Sec(shown.Cut.End)} 秒　{row.Reason}"+
                (row.Rejected is int at?$"（間引き {Sec(at)} 秒）":"")+(row.Locked?"　保護中・変更なし":row.Weak?"　旧方式にない追加案":"");
        }
        internal void SelectExample(int mode,bool proposal)
        {
            filter.SelectedIndex=mode;newer.Checked=proposal;
        }
        protected override void Dispose(bool disposing){if(disposing)audio.Dispose();base.Dispose(disposing);}
    }
}
