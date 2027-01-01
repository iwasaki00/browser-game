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
            foreach(var id in added.ToArray())RemoveNew(id);
            splits.Clear();takeClips.Clear();heldClips.Clear();drafts.Clear();fadeModes.Clear();RefreshMarks();
            ChooseCut(originals.GetValueOrDefault(current!.Id)??order[0]);
        }

        AudioTrack CutAudio(bool after)
        {
            var n=current!;
            if(n.Id==0)throw new InvalidOperationException("先にノートを追加してください。");
            if(!after && PairFor(n.Id) is {} pair)return new TailBank(raw,editor.stems.Single(s=>s.Spec.Id==n.SourceId),editor.mix!,editor.applied.Levels,[]).Key(pair.Before);
            if(!after)return editor.ResolveNote(n,n.ChartNoteId)?.Clip??throw new InvalidOperationException("元の音源を確認してください。");
            var stem=editor.stems.Single(s=>s.Spec.Id==n.SourceId);
            var bank=new TailBank(raw,stem,editor.mix!,editor.applied.Levels,[]);
            return bank.Key(Draft,drafts.Values,takeClips);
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

        (AssistState State,ChartNote[] Notes,int Next) PrepareCuts()
        {
            var changes=drafts.Values.OrderBy(n=>n.Cut.Length-originals[n.Id].Cut.Length).ToArray();
            var state=editor.assist;
            var chart=editor.notes;
            var sources=editor.AssistSources();
            foreach(var n in changes)
            {
                if(added.Contains(n.Id))continue;
                var src=sources[n.SourceId];
                if(n.Id>0)
                {
                    (state,chart)=TailAnalysis.Apply(state,chart,n,src);
                    if(CanDecide(n))state=state with{Candidates=state.Candidates.Select(c=>c.Id==n.Id?c with{Lane=n.Lane}:c).ToArray()};
                }
                else
                {
                    var note=chart.Single(c=>c.Id==n.ChartNoteId && c.SourceId==n.SourceId);
                    if(n.Cut.Intersect(src.Coverage)!=n.Cut)throw new InvalidOperationException("音源の範囲外です。");
                    var replacement=TailAnalysis.Recut(note,n,raw.Rate);
                    chart=chart.Select(c=>c.Id==note.Id?replacement:c).ToArray();
                }
            }
            ClipCapacity.Measure(chart,raw).Ensure();
            return InsertNew(ChartAssist.Record(state with {History=editor.assist.History},"切り出しの一括変更",changes.Where(n=>n.Id>0).Select(n=>n.Id)),chart);
        }

        Form CutConfirmation(bool leaving)
        {
            var f=new Form{Text="切り出し編集 • 変更の確認",Icon=editor.Icon,StartPosition=FormStartPosition.CenterParent,
                AutoScaleMode=AutoScaleMode.Dpi,AutoScaleDimensions=new(96,96),ClientSize=new(730,390),MinimumSize=new(460,270),ShowInTaskbar=false};
            var list=new ListBox{Dock=DockStyle.Fill,HorizontalScrollbar=true,IntegralHeight=false};
            var planned=editor.notes.Select(c=>(c.Start,c.Lane)).Concat(takeClips.Select(Value).Select(n=>(n.Judge,n.Lane))).ToArray();
            foreach(var n in drafts.Values.OrderBy(n=>n.Judge))
            {
                var o=originals[n.Id];
                var tag=(added.Contains(n.Id)?"新規 ":"")+(takeClips.Contains(n.Id)?"採用":CandidateStatusText(n.Status));
                if(PairFor(n.Id) is {} p)tag+=p.A==n.Id?" 音A":" 音B";
                if(originals.Values.Any(o=>o.Id!=0 && o.Id!=n.Id && o.SourceId==n.SourceId && Math.Abs(o.Onset-n.Onset)<=raw.FramesFromMs(35)))tag+=" 近接あり";
                list.Items.Add($"{tag} {IdText(n)}　発音 {Sec(n.Onset)} 秒　判定 {Sec(n.Judge)} 秒　{LaneText(n.Lane)}");
                bool overlaps=originals.Values.Any(t=>t.Id!=0 && t.Id!=n.Id && t.SourceId==n.SourceId && Value(t.Id).Cut.Intersect(n.Cut).Length>0);
                list.Items.Add($"　{CutText(o)} → {CutText(n)}　フェード 入 {Ms(n.FadeIn)} / 出 {Ms(n.FadeOut)} ms"+(overlaps?"　重なりあり":""));
            }
            var summary=new Label{Dock=DockStyle.Top,Height=90,TextAlign=ContentAlignment.MiddleLeft,BackColor=Color.FromArgb(19,47,79),ForeColor=Color.White,
                Text=$"   {CountsText}　反映後 {planned.Length}ノート\n   新規 {added.Count}件　新規採用 {takeClips.Count}件　保留 {drafts.Values.Count(n=>n.Status==CandidateStatus.Pending&&!takeClips.Contains(n.Id))}件　KEY未指定 {drafts.Values.Count(n=>n.Lane==0)}件\n   {ChartAssist.Density(planned,raw.Rate)}"};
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
                await editor.ApplyAssistAsync(next.State,chart:next.Notes==editor.notes?null:next.Notes,newId:next.Next);
                int adoptedNow=takeClips.Count;
                if(adoptedNow>0)editor.workflow=editor.workflow.Advance(WorkflowStep.Adopted);
                drafts.Clear();fadeModes.Clear();added.Clear();splits.Clear();takeClips.Clear();heldClips.Clear();
                Reload(id>0?id:null);
                editor.SaveTutorialDraft();
                editor.SetStatus($"変更 {count}件を反映。新規採用 {adoptedNow}件 ／ 全体 {editor.notes.Length}ノート ／ 保留 {editor.assist.Candidates.Count(n=>n.Status==CandidateStatus.Pending)}件。Ctrl＋Zで戻せます。");
                return true;
            }
            catch(Exception ex){cutStatus.Text=$"未反映 {count}件（未採用 {takeClips.Count}件）　{ex.Message}";return false;}
            finally{cutBusy=false;cutHost.Enabled=true;}
        }

        internal async Task<bool> EndCutsAsync(bool apply=false)
        {
            if(!Cutting || cutBusy)return false;
            if(drafts.Count>0 && !await CommitCutsAsync(!apply))return false;
            StopTrial();
            int? id=current?.Id;
            vertical.NewClips=null;vertical.PreviewMarks(marks);vertical.InlinePick=null;vertical.ClipChanges=null;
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
