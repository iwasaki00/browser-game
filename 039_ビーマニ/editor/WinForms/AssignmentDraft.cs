namespace RhythmAudioLab.Editor;

// A take describes editing decisions, not performance hits. No chart mutations here.
internal sealed class AssignmentDraft
{
    internal sealed record Entry(int Take, int Input, int Corrected, int Lane, NoteCandidate? Target,
        bool Ambiguous, string Source)
    {
        public NoteCandidate[] Alternatives {get; init;}=[];
        public int? Delta => Corrected - Target?.Judge;
    }
    public readonly List<Entry> Entries = [];
    public int Take { get; private set; }
    public void Begin(bool retry)
    {
        if(retry) Entries.RemoveAll(e=>e.Take==Take);
        if(!retry || Take==0) Take++;
    }

    public Entry Add(NoteCandidate[] targets, int frame, int lane, int rate, int toleranceMs,
        int correctionMs, double speed, string source, FrameRange range, bool loop)
    {
        // Correction is wall-time ms. Tolerance and displayed differences are song time.
        int corrected=frame+(int)Math.Round(correctionMs*speed*rate/1000);
        if(loop) corrected=range.Start+((corrected-range.Start)%range.Length+range.Length)%range.Length;
        var close=targets.Where(c=>c.Judge>=range.Start && c.Judge<range.End)
            .Select(c=>(Item:c,Distance:Math.Abs(c.Judge-corrected)))
            .Where(x=>x.Distance<=rate*toleranceMs/1000)
            .OrderBy(x=>x.Distance).ThenBy(x=>x.Item.Id).ToArray();
        bool ambiguous=close.Length>1 && close[1].Distance-close[0].Distance<=rate*.025;
        var entry=new Entry(Take,frame,corrected,lane,close.FirstOrDefault().Item,ambiguous,source)
        {
            Alternatives=ambiguous ? close.TakeWhile(x=>x.Distance-close[0].Distance<=rate*.025).Select(x=>x.Item).ToArray() : []
        };
        Entries.Add(entry);
        return entry;
    }

    public Dictionary<Entry,string> Assess(ChartNote[] chart)
    {
        var counts=Entries.Where(e=>e.Target!=null).CountBy(e=>e.Target!.Id).ToDictionary();
        var lanes=Entries.Where(e=>e.Target!=null).CountBy(e=>(e.Target!.Judge,e.Lane)).ToDictionary();
        var occupied=chart.ToLookup(n=>(n.Start,n.Lane));
        var result=new Dictionary<Entry,string>();
        foreach(var e in Entries)
        {
            var t=e.Target;
            result[e]=t==null ? "対応候補なし" :
                counts[t.Id]>1 ? "競合・同じ候補" :
                lanes[(t.Judge,e.Lane)]>1 || occupied[(t.Judge,e.Lane)].Any(n=>n.Id!=t.ChartNoteId) ? "競合・同じKEY" :
                e.Ambiguous ? "要確認・近接" :
                t.Status!=CandidateStatus.Pending || t.Edited ? "要確認・既存編集" : "採用候補";
        }
        return result;
    }
}

internal sealed partial class EditorForm
{
    private async Task CommitAssignmentsAsync(AssignmentDraft.Entry[] rows)
    {
        if(rows.Length==0 || rows.Any(r=>r.Target==null) || rows.DistinctBy(r=>r.Target!.Id).Count()!=rows.Length)
            throw new InvalidOperationException("同じ候補は1件だけ選んでください。");
        if(settingsDirty || applied.UseFullMix)
            throw new InvalidOperationException("音源設定を反映し、ノート割り当て先を使用してください。");
        var picks=rows.ToDictionary(r=>r.Target!.Id);
        var catalog=assist.Candidates.ToDictionary(c=>c.Id);
        if(rows.Any(r=>catalog.GetValueOrDefault(r.Target!.Id)!=r.Target || r.Lane is <1 or >6))
            throw new InvalidOperationException("候補が変更されています。");
        var existing=rows.Where(e=>e.Target!.Status==CandidateStatus.Adopted).ToArray();
        var moves=existing.ToDictionary(r=>r.Target!.ChartNoteId!.Value);
        if(existing.Any(r=>!notes.Any(n=>n.Id==r.Target!.ChartNoteId && n.Start==r.Target.Judge)))
            throw new InvalidOperationException("採用ノートの時刻と候補が一致しません。");
        var chart=notes.Select(n=>moves.TryGetValue(n.Id,out var row)?n with {Lane=row.Lane}:n).ToArray();
        var pending=rows.Where(r=>r.Target!.Status!=CandidateStatus.Adopted).Select(r=>r.Target!.Id).ToHashSet();
        var updated=assist with {Candidates=assist.Candidates.Select(c=>picks.TryGetValue(c.Id,out var row)
            ? c with {Lane=row.Lane,Edited=true}:c).ToArray()};
        int next=nextNoteId;
        if(pending.Count>0)
            (updated,chart,next)=ChartAssist.Adopt(updated,chart,pending,next,AssistSources(),original!);
        var occupancy=chart.CountBy(n=>(n.Start,n.Lane)).ToDictionary();
        if(chart.Length!=notes.Length+pending.Count || rows.Any(r=>occupancy.GetValueOrDefault((r.Target!.Judge,r.Lane))!=1))
            throw new InvalidOperationException("同じ時刻・同じKEYに重なります。選択を見直してください。");
        await ApplyAssistAsync(ChartAssist.Record(updated,"リアルタイム譜面割当",picks.Keys),chart:chart,newId:next);
        workflow=workflow.Advance(WorkflowStep.Adopted);
    }

    private sealed partial class ChartAssistPanel
    {
        private void OpenAssignment()
        {
            if(editor.busy || occupied) return;
            if(!editor.assist.Candidates.Any())
            {
                editor.SetStatus("分離音源を選び「発音を解析」で候補を作成してください。",true);
                return;
            }
            StopChartPlayback();
            var selection=waveLoop.Checked && chartLoop.Checked ? waveform.Selection :
                TimelineViewport.Playback(markedFrame,verticalStart,verticalSpan,raw.Frames,chartLoop.Checked,fromView.Checked);
            using var dialog=new AssignmentWindow(editor, PlaybackStem,selection,Speed,preservePitch.Checked,chartLoop.Checked,Gain(chartVolume));
            if(dialog.ShowDialog(editor)==DialogResult.OK || dialog.HasApplied)
            {
                Reload();
                editor.SaveTutorialDraft();
                editor.SetStatus(dialog.Completion+" Ctrl＋Zで戻せます。");
            }
        }
    }
}
