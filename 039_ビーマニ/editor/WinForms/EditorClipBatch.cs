namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    async Task FinishCutsAsync(Keys command)
    {
        if(assistPanel==null || !await assistPanel.EndCutsAsync())return;
        if(command==Keys.None)Close();
        else if(command!=Keys.Escape)TryEditingCommand(command,false);
    }

    private sealed partial class ChartAssistPanel
    {
        void DiscardCuts()
        {
            drafts.Clear();fadeModes.Clear();
            ChooseCut(current!);
        }

        AudioTrack CutAudio(bool after)
        {
            var n=current!;
            if(!after)return editor.ResolveNote(n,n.ChartNoteId)?.Clip??throw new InvalidOperationException("元の音源を確認してください。");
            var stem=editor.stems.Single(s=>s.Spec.Id==n.SourceId);
            var bank=new TailBank(raw,stem,editor.mix!,editor.applied.Levels,[]);
            return bank.Key(Draft,drafts.Values);
        }

        async Task HearCutAsync(bool after)
        {
            StopTrial();
            if(cutBusy || !Cutting)return;
            try
            {
                var sound=CutAudio(after);
                var level=SignalLevel.Measure(sound.Samples);
                if(level.Peak<=0 || chartVolume.Value==0){cutStatus.Text="無音または音量が0です。";return;}
                var clip=PreviewAudio.PadClip(sound,NoteAudition.PreviewGain(level,auditionBoost.Checked),1);
                cutStatus.Text=(after?"変更後":"変更前")+"を試聴　"+Ms(sound.Frames)+" ms";
                await trial.StartAsync(PreviewMode.Monitor,clip,clip.Extent,Gain(chartVolume),preparedClip:true);
            }
            catch(Exception ex){if(Cutting)cutStatus.Text=ex.Message;}
        }

        (AssistState State,ChartNote[] Notes) PrepareCuts()
        {
            var changes=drafts.Values.OrderBy(n=>n.Cut.Length-originals[n.Id].Cut.Length).ToArray();
            var state=editor.assist;
            var chart=editor.notes;
            var sources=editor.AssistSources();
            foreach(var n in changes)
            {
                var src=sources[n.SourceId];
                if(n.Id>0)(state,chart)=TailAnalysis.Apply(state,chart,n,src);
                else
                {
                    var note=chart.Single(c=>c.Id==n.ChartNoteId && c.SourceId==n.SourceId);
                    if(n.Cut.Intersect(src.Coverage)!=n.Cut)throw new InvalidOperationException("音源の範囲外です。");
                    var replacement=TailAnalysis.Recut(note,n,raw.Rate);
                    chart=chart.Select(c=>c.Id==note.Id?replacement:c).ToArray();
                }
            }
            if(chart.Sum(n=>(long)n.Length)>90L*raw.Rate)throw new InvalidOperationException("採用ノートの切り出し合計は90秒までです。");
            return (ChartAssist.Record(state with {History=editor.assist.History},"切り出しの一括変更",changes.Where(n=>n.Id>0).Select(n=>n.Id)),chart);
        }

        Form CutConfirmation(bool leaving)
        {
            var f=new Form{Text="切り出し編集 • 変更の確認",Icon=editor.Icon,StartPosition=FormStartPosition.CenterParent,
                AutoScaleMode=AutoScaleMode.Dpi,AutoScaleDimensions=new(96,96),ClientSize=new(730,390),MinimumSize=new(460,270),ShowInTaskbar=false};
            var list=new ListBox{Dock=DockStyle.Fill,HorizontalScrollbar=true,IntegralHeight=false};
            int starts=0,ends=0,fades=0;
            foreach(var n in drafts.Values.OrderBy(n=>n.Judge))
            {
                var o=originals[n.Id];
                if(o.Cut.Start!=n.Cut.Start)starts++;
                if(o.Cut.End!=n.Cut.End)ends++;
                if(o.FadeOut!=n.FadeOut)fades++;
                list.Items.Add($"{IdText(n)}　{CutText(o)} → {CutText(n)}　終端 {Ms(o.FadeOut)} → {Ms(n.FadeOut)} ms"+(n.Overlap?"　重なりあり":""));
            }
            var summary=new Label{Dock=DockStyle.Top,Height=62,TextAlign=ContentAlignment.MiddleLeft,BackColor=Color.FromArgb(19,47,79),ForeColor=Color.White,
                Text=$"   変更対象 {drafts.Count} 件　　開始 {starts} 件　終了 {ends} 件　フェード {fades} 件（重複あり）\n   反映後は Ctrl＋Z でまとめて元に戻せます。"};
            var ok=ButtonFor("変更をまとめて反映");ok.DialogResult=DialogResult.OK;
            var no=ButtonFor("変更を破棄");no.DialogResult=DialogResult.No;no.Visible=leaving;
            var stay=ButtonFor("編集を続ける");stay.DialogResult=DialogResult.Cancel;
            f.CancelButton=stay;f.Shown+=(_,_)=>stay.Focus();
            var actions=Buttons(ok,no,stay);actions.Dock=DockStyle.Bottom;actions.Padding=new(8);
            f.Controls.AddRange([list,summary,actions]);
            return f;
        }

        async Task<bool> CommitCutsAsync(bool leaving=false)
        {
            if(cutBusy || !Cutting || drafts.Count==0)return false;
            StopTrial();
            using var confirm=CutConfirmation(leaving);
            var answer=confirm.ShowDialog(editor);
            if(answer==DialogResult.No && leaving){DiscardCuts();return true;}
            if(answer!=DialogResult.OK)return false;
            cutBusy=true;
            cutHost!.Enabled=false;
            int id=current!.Id, count=drafts.Count;
            try
            {
                var next=PrepareCuts();
                await editor.ApplyAssistAsync(next.State,chart:next.Notes==editor.notes?null:next.Notes);
                drafts.Clear();fadeModes.Clear();
                Reload(id>0?id:null);
                editor.SaveTutorialDraft();
                editor.SetStatus($"切り出し {count}件を反映しました。Ctrl＋Zで戻せます。");
                return true;
            }
            catch(Exception ex){cutStatus.Text=ex.Message;return false;}
            finally{cutBusy=false;cutHost.Enabled=true;}
        }

        internal async Task<bool> EndCutsAsync(bool apply=false)
        {
            if(!Cutting || cutBusy)return false;
            if(drafts.Count>0 && !await CommitCutsAsync(!apply))return false;
            StopTrial();
            int? id=current?.Id;
            vertical.InlinePick=null;vertical.ClipChanges=null;
            chartSurface.Dock=DockStyle.None;
            chartHost.Controls.Add(chartSurface);
            var host=cutHost!;
            cutHost=null;
            host.Dispose();
            foreach(var c in suspended)if(!c.IsDisposed)c.Visible=true;
            suspended.Clear();
            current=null;order=[];originals.Clear();following.Clear();fadeModes.Clear();
            SizeChartSurface();
            editor.SynchronizeButtons();
            if(id>0)SelectCandidate(id.Value);
            RefreshVerticalSelection();
            editor.ActiveControl=vertical;
            vertical.Focus();
            return true;
        }
    }
}
