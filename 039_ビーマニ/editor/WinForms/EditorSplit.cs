namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        sealed record Pair(int A,int B,NoteCandidate Before,NoteCandidate? PreviousB,int ModeA,int ModeB);
        readonly List<Pair> splits=[];
        readonly HashSet<int> added=[];
        // A draft lane is independent of the decision to add a playable note.
        readonly HashSet<int> takeClips=[];
        readonly HashSet<int> heldClips=[];
        Button takeClip=null!,holdClip=null!,cancelClip=null!;
        FlowLayoutPanel decisionRow=null!;
        bool CanDecide(NoteCandidate n)=>added.Contains(n.Id) ||
            n.Status==CandidateStatus.Pending && (n.ManualCreated || PairFor(n.Id)?.B==n.Id);
        void DecideClip(bool take)
        {
            var n=Draft;
            if(!CanDecide(n))return;
            if(take && n.Lane==0)
            {
                cutStatus.Text="KEY未指定のため採用できません。KEYを選んでください。";
                keyBox.Focus();keyBox.DroppedDown=true;
                return;
            }
            if(take){takeClips.Add(n.Id);heldClips.Remove(n.Id);}
            else{takeClips.Remove(n.Id);heldClips.Add(n.Id);}
            drafts[n.Id]=n;
            RefreshMarks();ShowCut();
            cutStatus.Text=take?"採用予定です。「変更をまとめて反映」で確定します。":"保留予定です。譜面には追加しません。";
        }
        NumericUpDown marker=null!,judgeBox=null!,riseBox=null!;
        ComboBox keyBox=null!;
        Label pointer=null!,partInfo=null!;
        Button partA=null!,partB=null!,split=null!,beforeSound=null!;
        int nextClip;
        Pair? PairFor(int id)=>splits.FirstOrDefault(p=>p.A==id||p.B==id);
        NoteCandidate Value(int id)=>drafts.GetValueOrDefault(id,originals[id]);
        string CountsText=>$"切り出し変更 {drafts.Keys.Count(id=>!added.Contains(id)&&PairFor(id)==null)}　分割 {splits.Count}　追加 {added.Count(id=>PairFor(id)==null)}　未反映 {drafts.Count}件";
        string LaneText(int lane)=>lane==0?"未割当／保留":(lane==6?"SCRATCH":"KEY"+lane)+" · "+KeyLabel(editor.laneKeys[lane-1]);
        void MoveMarker(int frame)
        {
            var extent=editor.AssistSources()[current!.SourceId].Coverage;
            clipWave.Marker=Math.Clamp(frame,extent.Start,extent.End-1);
            syncingCut=true;
            marker.Value=Math.Round(clipWave.Marker/(decimal)raw.Rate,3);
            syncingCut=false;
            clipWave.Invalidate();
        }
        void RefreshMarks()
        {
            vertical.NewClips=added;
            var staged=drafts.Values.Where(CanDecide).ToDictionary(n=>n.Id);
            vertical.PreviewMarks(marks.Where(m=>!staged.ContainsKey(m.CandidateId??0))
                .Concat(staged.Values.Select(n=>new VerticalChartView.Item(n.Judge,n.Lane,n.Id,null,
                    takeClips.Contains(n.Id)?CandidateStatus.Adopted:CandidateStatus.Pending,n.SourceId)))
                .OrderBy(m=>m.Frame).ToArray());
            order=order.Where(n=>originals.ContainsKey(n.Id)).Concat(added.Select(i=>originals[i])).DistinctBy(n=>n.Id).OrderBy(n=>n.Onset).ToArray();
        }
        void ShowParts()
        {
            var n=Draft;
            var pair=PairFor(n.Id);
            bool fresh=added.Contains(n.Id);
            bool isB=pair?.B==n.Id;
            partA.Enabled=partB.Enabled=pair!=null;
            partA.BackColor=pair!=null&&!isB?Color.LightCyan:SystemColors.Control;
            partB.BackColor=isB?Color.Moccasin:SystemColors.Control;
            split.Enabled=n.Id!=0 && pair==null && !fresh;
            beforeSound.Enabled=pair!=null || (!fresh && n.Id!=0);
            beforeSound.Text=pair!=null?"分割前を試聴":"変更前を試聴";
            keyBox.Enabled=CanDecide(n);
            judgeBox.Enabled=fresh;
            decisionRow.Visible=keyBox.Enabled;
            takeClip.Text=isB || n.SplitFromId!=null?"音Bを採用":"この音を採用";
            takeClip.BackColor=takeClips.Contains(n.Id)?Color.LightGreen:SystemColors.Control;
            holdClip.BackColor=takeClips.Contains(n.Id)?SystemColors.Control:Color.Moccasin;
            cancelClip.Text=fresh?"追加を取り消す":"変更を取り消す";
            riseBox.Value=Math.Round(n.FadeIn*1000m/raw.Rate,2);
            keyBox.SelectedIndex=n.Lane;
            judgeBox.Value=Math.Round(n.Judge/(decimal)raw.Rate,3);
            clipWave.IsB=isB;
            clipWave.Other=pair==null?null:Value(isB?pair.A:pair.B).Cut;
            partInfo.Text=pair!=null?$"音A {CutText(Value(pair.A))}　音B {CutText(Value(pair.B))}":fresh?"新規候補（緑枠）":"波形クリックで位置指定 • 黄色の▼をドラッグ";
            if(keyBox.Enabled && n.Lane==0)partInfo.Text+="　KEY未指定のため保留。KEYを選択してください。";
            cutTitle.Text=(pair!=null?(isB?"【音B】":"【音A】"):"")+(n.Id==0?"追加位置を選んでください":$"{IdText(n)}　{LaneText(n.Lane)}　{(takeClips.Contains(n.Id)?"採用予定":keyBox.Enabled?"保留予定":CandidateStatusText(n.Status))}")+"　"+editor.stems.Single(s=>s.Spec.Id==n.SourceId).Spec.Name;
        }
        void AssignNew()
        {
            if(syncingCut || current==null || !CanDecide(current))return;
            var n=Draft;
            int judge=judgeBox.Value==Math.Round(n.Judge/(decimal)raw.Rate,3)?n.Judge:(int)Math.Min(raw.Frames,Math.Round(judgeBox.Value*raw.Rate));
            if(judge>=raw.Frames || Math.Abs((long)n.Cut.Start-judge)>raw.Rate)
            {cutStatus.Text="判定は曲内で開始から±1秒以内にしてください。";ShowCut();return;}
            if(keyBox.SelectedIndex==0)takeClips.Remove(n.Id);
            else if(added.Contains(n.Id) && !heldClips.Contains(n.Id))takeClips.Add(n.Id);
            drafts[n.Id]=n with{Lane=keyBox.SelectedIndex,Judge=judge};
            cutStatus.Text=takeClips.Contains(n.Id)?"採用予定です。反映前に保留へ変更できます。":"保留予定です。採用する場合は採用ボタンを押してください。";
            RefreshMarks();ShowCut();
        }
        NoteCandidate[] Nearby(int pos,bool dividing)=>originals.Values.Where(n=>n.Id!=0 && n.SourceId==Draft.SourceId &&
            (!dividing || n.Id!=Draft.Id) && Math.Abs(n.Onset-pos)<=raw.FramesFromMs(35)).OrderBy(n=>Math.Abs(n.Onset-pos)).ToArray();

        void RequestNew(bool dividing)
        {
            int at=clipWave.Marker;
            foreach(var near in Nearby(at,dividing))
            {
                var answer=MessageBox.Show(editor,$"{cutTitle.Text}\n指定 {Sec(at)} 秒の近くに {IdText(near)} があります。\n発音 {Sec(near.Onset)} 秒　範囲 {CutText(Value(near.Id))}\nはい：既存候補を使用（KEY・状態は維持）\nいいえ：別の音として新規作成　キャンセル：中止",
                    "同じ音源の候補を確認",MessageBoxButtons.YesNoCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button3);
                if(answer==DialogResult.Cancel)return;
                if(answer==DialogResult.Yes){StageNote(dividing,at,near);return;}
            }
            StageNote(dividing,at,null);
        }

        bool StageNote(bool dividing,int at,NoteCandidate? reuse)
        {
            var a=Draft;
            bool Fail(string reason){cutStatus.Text=reason;return false;}
            if(reuse!=null && !dividing){ChooseCut(reuse);return true;}
            if(dividing && (a.Id==0 || added.Contains(a.Id) || PairFor(a.Id)!=null ||
                reuse!=null && (PairFor(reuse.Id)!=null || added.Contains(reuse.Id))))
                return Fail("既に分割中または仮追加中です。反映後に分割してください。");
            if(!editor.AssistSources().TryGetValue(a.SourceId,out var src) || src.OffsetFrames!=a.SourceOffset || !ChartAssist.Contains(src.Coverage,at))
                return Fail("分離音源または指定位置を確認してください。");
            int min=raw.FramesFromMs(10);
            int end=dividing?a.Cut.End:Math.Min(src.Coverage.End,at+raw.FramesFromMs(250));
            if(end-at<min || dividing && (at<=a.Onset || at-min<=a.Onset || at-min-a.Cut.Start<Math.Max(min,a.FadeIn)))
                return Fail("発音後に位置を指定し、10msの間隔と各音10ms以上を確保してください。");
            if(reuse==null && (editor.assist.Candidates.Length+added.Count>=ChartAssist.MaxCandidates || nextClip>20000000))
                return Fail("候補数またはIDの上限です。");
            var b=reuse??new NoteCandidate(nextClip++,a.SourceId,a.SourceOffset,0,at,new(at,end),0,0,at,
                raw.FramesFromMs(1),Math.Min(raw.FramesFromMs(14),(end-at)/3),false,false,Edited:true)
                {ManualCreated=true,SplitFromId=dividing&&a.Id>0?a.Id:null};
            if(dividing)
            {
                splits.Add(new(a.Id,b.Id,a,drafts.GetValueOrDefault(b.Id),fadeModes.GetValueOrDefault(a.Id),fadeModes.GetValueOrDefault(b.Id)));
                drafts[a.Id]=a with{Cut=new(a.Cut.Start,at-min),FadeOut=Math.Min(a.FadeOut,at-min-a.Cut.Start-a.FadeIn),Overlap=false};
            }
            if(reuse==null)
            {
                originals.Add(b.Id,b);added.Add(b.Id);drafts.Add(b.Id,b);
            }
            RefreshMarks();ChooseCut(b);
            return true;
        }

        void RemoveNew(int id)
        {
            takeClips.Remove(id);heldClips.Remove(id);
            if(added.Remove(id))originals.Remove(id);
            drafts.Remove(id);fadeModes.Remove(id);
        }
        void CancelCurrent()
        {
            var n=current!;
            if(PairFor(n.Id) is {} p)
            {
                splits.Remove(p);
                RemoveNew(p.B);
                if(p.PreviousB!=null)drafts[p.B]=p.PreviousB;
                fadeModes[p.B]=p.ModeB;
                n=originals[p.A];
                if(p.Before==n)drafts.Remove(n.Id);else drafts[n.Id]=p.Before;
                fadeModes[n.Id]=p.ModeA;
            }
            else RemoveNew(n.Id);
            RefreshMarks();ChooseCut(originals.GetValueOrDefault(n.Id)??order[0]);
        }
        void AdjustRise()
        {
            if(syncingCut || current==null || current.Id==0)return;
            int frames=(int)Math.Round(riseBox.Value*raw.Rate/1000m);
            if(frames+Draft.FadeOut>Draft.Cut.Length){ShowCut();cutStatus.Text="フェードの合計が音の長さを超えます。";return;}
            StopTrial();
            drafts[current.Id]=Draft with{FadeIn=frames};
            if(Draft==current && !takeClips.Contains(current.Id) && !added.Contains(current.Id) && PairFor(current.Id)==null)drafts.Remove(current.Id);
            ShowCut();
        }
        internal void ListenDraft()=>_=HearCutAsync(true);

        (AssistState State,ChartNote[] Notes,int Next) InsertNew(AssistState state,ChartNote[] chart)
        {
            int next=editor.nextNoteId;
            foreach(var group in added.Select(Value).GroupBy(n=>(n.SourceId,n.SourceOffset)))
            {
                var run=state.Runs.LastOrDefault(r=>r.SourceId==group.Key.SourceId && r.SourceOffset==group.Key.SourceOffset);
                if(run==null)
                {
                    run=new(state.Runs.Select(r=>r.Id).DefaultIfEmpty().Max()+1,group.Key.SourceId,group.Key.SourceOffset,new(raw.Extent),DateTimeOffset.Now,group.Count(),"manual");
                    state=state with{Runs=[..state.Runs,run]};
                }
                state=state with{Candidates=state.Candidates.Concat(group.Select(n=>n with{RunId=run.Id})).OrderBy(n=>n.Onset).ThenBy(n=>n.Id).ToArray()};
            }
            ChartAssist.Validate(state,raw.Frames,raw.Rate);
            var take=takeClips;
            if(take.Count>0)
            {
                int count=chart.Length;
                (state,chart,next)=ChartAssist.Adopt(state,chart,take,next,editor.AssistSources(),raw);
                if(chart.Length!=count+take.Count)throw new InvalidOperationException("同じ切り出し・判定・KEYが重複しています。変更は反映していません。");
            }
            return (state,chart,next);
        }
    }
}
