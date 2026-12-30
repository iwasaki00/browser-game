namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class AssignmentWindow
    {
        readonly AudioOutput audition=new();
        readonly Button listen=ButtonFor("選択ノートを試聴"), silence=ButtonFor("試聴停止 Esc");
        NoteCandidate? selectedNote;
        NoteAudition? sample;
        string details="";
        bool rightSide;
        bool CanListen=>!committing && (!recording || audio.Paused);

        void BindAudition()
        {
            listen.Click+=async(_,_)=>await ListenAsync();
            silence.Click+=(_,_)=>StopListening();
            audition.Ended+=(error,_)=>ShowSound(error?.Message??"試聴可能");
            roll.Pick+=PickNote;
            roll.Replay+=async()=>await ListenAsync();
            SetListeningMode(true);
        }

        void SetListeningMode(bool enabled)
        {
            StopListening();
            selectedNote=null;
            sample=null;
            details="";
            focus=-1;
            Project();
            listen.Visible=silence.Visible=enabled;
            listen.Enabled=false;
        }

        void StopListening()
        {
            audition.Stop();
            if(sample!=null)ShowSound("試聴可能");
            silence.Enabled=false;
        }

        void ShowSound(string message)
        {
            silence.Enabled=audition.Active || audition.Preparing;
            statusLine.Text=details+"　"+message;
        }

        void PickNote(int[] ids,bool right)
        {
            if(!CanListen)return;
            rightSide=right;
            var hits=ids.SelectMany(id=>{
                var indices=Enumerable.Range(0,draft.Entries.Count).Where(i=>draft.Entries[i].Target?.Id==id);
                return indices.DefaultIfEmpty(-1).Select(index=>(id,index));
            }).ToArray();
            int current=Array.FindIndex(hits,h=>h.id==selectedNote?.Id && h.index==focus);
            var hit=hits[(current+1)%hits.Length];
            if(hit.index>=0){ShowChoice(hit.index,false);return;}
            focus=-1;
            updating=true;
            match.Visible=include.Checked=include.Enabled=false;
            updating=false;
            SelectSound(roll.FindNote(hit.id),null);
            Project();
        }

        void SelectSound(NoteCandidate? note,AssignmentDraft.Entry? entry)
        {
            StopListening();
            selectedNote=note;
            sample=null;
            listen.Enabled=false;
            if(note==null){details="対応候補なし";return;}
            var name=owner.stems.FirstOrDefault(s=>s.Spec.Id==note.SourceId)?.Spec.Name??note.SourceId;
            if(name.Length>24)name=name[..21]+"…";
            var state=note.Status switch{CandidateStatus.Adopted=>"採用済み",CandidateStatus.Excluded=>"除外",_=>"保留"};
            string Key(int lane)=>lane>0?LaneName(lane-1):"未配置";
            var label=entry==null?"仮入力なし":$"入力 {focus+1}/{draft.Entries.Count}　テイク {entry.Take}　差 {entry.Delta*1000d/rate:+0.0;-0.0;0} ms　{states[entry]}";
            details=$"{(rightSide?"右・仮割当後":"左・変更前")}　#{note.Id}　{note.Judge/(double)rate:F3}秒　元 {Key(note.Lane)} → 仮 {Key(entry?.Lane??note.Lane)}　{state}　{name}\n{label}　選択 {checks.Count}件";
            try
            {
                var sound=owner.ResolveNote(note,note.ChartNoteId);
                if(sound==null){ShowSound("試聴不可・音源または切り抜き位置を確認");return;}
                if(sound.ClipLevel.Peak<=0 || gain<=0){ShowSound(gain<=0?"試聴不可・音量が0です":"試聴不可・無音です");return;}
                sample=sound;
                listen.Enabled=true;
                ShowSound("試聴可能");
            }
            catch(Exception ex){ShowSound("試聴不可・"+ex.Message);}
        }

        async Task ListenAsync()
        {
            if(!CanListen || sample is not {} sound)return;
            StopListening();
            try
            {
                var clip=PreviewAudio.PadClip(sound.Clip,sound.Gain(owner.assistPanel?.BoostEnabled??true),1);
                var started=audition.StartAsync(PreviewMode.Monitor,clip,clip.Extent,gain,preparedClip:true);
                ShowSound("試聴中");
                await started;
            }
            catch(Exception ex){if(!IsDisposed)ShowSound("試聴不可・"+ex.Message);}
        }
    }
}
