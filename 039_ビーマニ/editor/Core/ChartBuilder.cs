namespace RhythmAudioLab;

public enum Proposal { Take, Wait, Skip }
public sealed record BuilderOptions(string[] Sources,int Difficulty,int Policy,decimal Bpm)
{
    public int Scratch {get;init;} // Legacy JSON only.
    public int GapMs => new[]{260,165,95}[Difficulty];
    public int Chord => Difficulty+2;
    public int PerSecond => new[]{3,5,8}[Difficulty];
    public int Travel => 2+Difficulty;
    public double Floor => new[]{.52,.36,.22}[Difficulty];
}
public sealed record BuilderRow(int Id,string Source,int Frame,int Before,int Lane,string Tone,string Group,
    double Strength,double Rms,double Rise,double Repeat,double Beat,double Rank,double Bonus,double Priority,string Quality,
    Proposal Choice,string Code,string Reason,string KeyCode,string KeyReason,bool Protected,int Pin,bool Manual=false)
{
    public string? ScratchEvidence {get;init;}
    public double Contrast {get;init;}
    public double Breadth {get;init;}
    public double Head {get;init;}
    public double Tail {get;init;}
    public bool Uncertain {get;init;}
}
public sealed record BuilderReport(int Version,BuilderOptions Options,BuilderRow[] Rows,string Signature);
public sealed record ChartDraft(AssistState State,ChartNote[] Notes,int NextId,BuilderReport Report);

public static class ChartBuilder
{
    // Include the whole timeline: a foreign note can invalidate a placement.
    public static string Signature(AssistState state,ChartNote[] notes,IEnumerable<LoadedStem> stems,decimal bpm)
    {
        var data=System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new{
            state.Grid,state.Candidates,state.Musical,state.Runs,notes,bpm,
            tracks=stems.Select(s=>new{s.Spec.Id,s.Spec.Name,s.Spec.Path,s.Spec.Gain,s.Spec.Active,s.Spec.IncludeInBackground,
                s.Spec.Category,s.Spec.Group,s.Spec.Invert,s.Aligned?.OffsetFrames,s.Raw.Frames,s.Raw.Rate})});
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(data));
    }

    public static ChartDraft Build(AudioTrack raw,LoadedStem[] stems,AssistState state,ChartNote[] notes,int next,
        BuilderOptions options,CancellationToken token=default,Action<int>? step=null)
    {
        void Stage(int n){token.ThrowIfCancellationRequested();step?.Invoke(n);}
        options = options with { Scratch = 0 };
        Stage(1);
        var sources=stems.Where(s=>options.Sources.Contains(s.Spec.Id)).ToDictionary(s=>s.Spec.Id);
        if(sources.Count==0 || sources.Count!=options.Sources.Length || options.Bpm<=0)
            throw new InvalidOperationException("対象の分離音源とBPMを確認してください。");
        foreach(var s in sources.Values)
            if(!s.Spec.Active || !s.Spec.IncludeInBackground || s.Aligned is not {} a || a.Track.Rate!=raw.Rate ||
                a.Track.Frames!=raw.Frames || state.Candidates.Any(c=>c.SourceId==s.Spec.Id &&
                (c.SourceOffset!=a.OffsetFrames || c.Cut.Intersect(a.Coverage)!=c.Cut)))
                throw new InvalidOperationException(s.Spec.Name+" の採用設定・背景生成・位置補正を確認し、必要なら再解析してください。");
        Stage(2);
        foreach(var (id,s) in sources.OrderBy(k=>k.Key,StringComparer.Ordinal))
        {
            var a=s.Aligned!;
            if(state.Runs.Any(r=>r.SourceId==id && r.SourceOffset==a.OffsetFrames))continue;
            var opt=new AssistOptions(raw.Extent);
            var found=ChartAssist.Detect(a,id,opt,state.Grid,options.Bpm,token);
            state=ChartAssist.Merge(state,new(state.Runs.Select(r=>r.Id).DefaultIfEmpty().Max()+1,id,a.OffsetFrames,
                opt,DateTimeOffset.Now,found.Length,Bpm:options.Bpm,Grid:state.Grid),found,raw.Rate);
        }
        Stage(3);
        var selected=state.Candidates.Where(c=>sources.ContainsKey(c.SourceId)).ToArray();
        var subset=state with{Candidates=selected};
        var features=MusicalArrangement.Analyze(subset,sources.ToDictionary(s=>s.Key,s=>s.Value.Aligned!.Track),notes,token);
        var drums=new DrumMap(subset,features);
        var kinds=SourceColumn.Build(stems.Select(s=>s.Spec),state,notes,[]).ToDictionary(s=>s.Id);
        var repeats=features.Values.CountBy(f=>f.GroupKey).ToDictionary();
        var byId=selected.ToDictionary(c=>c.Id);
        var events=notes.ToDictionary(n=>n.Id);
        var rows=new Dictionary<int,BuilderRow>();
        var prior=state.Builder;
        var held=state.History.Where(h=>h.Action=="未採用へ戻す").SelectMany(h=>h.CandidateIds).ToHashSet();
        bool valid=prior!=null && prior.Signature==Signature(state,notes,stems,options.Bpm);
        foreach(var group in selected.GroupBy(c=>c.SourceId))
        {
            var stem=sources[group.Key];
            var aligned=stem.Aligned!;
            var list=group.OrderBy(c=>c.Onset).ToArray();
            var pitches=list.Select(c=>features[c.Id].Hz).OfType<double>().Order().ToArray();
            double peak=Math.Max(1e-12,list.Max(c=>c.Strength));
            var part=kinds[group.Key];
            for(int i=0;i<list.Length;i++)
            {
                token.ThrowIfCancellationRequested();
                var c=list[i];
                var f=features[c.Id];
                var voice=drums.Voices[c.Id];
                bool drum=part.Kind==0;
                var clip=ChartAssist.Preview(aligned.Track,c,stem.Spec.Gain);
                var quality=TailAnalysis.Inspect(aligned.Track,aligned.Coverage,c,i+1<list.Length?list[i+1].Onset:null,clip,false);
                double rms=quality.Level.Rms;
                double rise=rms/(rms+quality.BeforeRms+.0001);
                double strength=Math.Sqrt(c.Strength/peak);
                double repeat=Math.Min(1,(repeats[f.GroupKey]-1)/5d);
                var grid=state.Grid;
                double pulse=(c.Onset-grid.Origin)*(double)options.Bpm/(60*raw.Rate*grid.Meter.Pulse());
                double beat=grid.OriginConfirmed ? (Math.Abs(pulse-Math.Round(pulse))<.09 ?
                    (Math.Round(pulse)%grid.Meter.Pulses()==0?1:.65):0):0;
                double bonus=drum ? voice.Confidence switch {"低"=>.03,"中"=>.12,_=>.16} : part.Kind==1?.09:f.Hz.HasValue?.07:0;
                double rank=.50*strength+.22*rise+.12*repeat+.10*beat+bonus-.04*quality.Reasons.Length;
                var tone=drum?voice.Role+"（"+voice.Confidence+"）":part.Label+" / "+f.PitchLabel;
                var pin=drum && voice.Pin>0?voice.Pin:state.Musical?.Pins.GetValueOrDefault(f.GroupKey)??0;
                int lane=1+Math.Max(0,f.Group-1)%5;
                string key="tone",why=$"類似音色グループ {f.Group} を同じKEYへ";
                if(drum && voice.Lane>0){lane=voice.Lane;key="drum";why=tone+" の基本配置";}
                else if(!drum && f.Hz is double hz && pitches.Length>1)
                {
                    lane=1+(int)Math.Round(4d*Array.IndexOf(pitches,hz)/(pitches.Length-1));
                    key="pitch";why=$"推定 {hz:F1} Hz を音源内の低音から高音の順に配置";
                }
                if(pin>0){lane=pin;key="pin";why="指定済みの固定KEYを優先";}
                var old=valid?prior!.Rows.FirstOrDefault(r=>r.Id==c.Id && r.Source==c.SourceId && r.Manual):null;
                bool protect=c.Status!=CandidateStatus.Pending || c.Edited || held.Contains(c.Id) || old!=null;
                var note=events.GetValueOrDefault(c.ChartNoteId??-1);
                int before=note?.Lane??c.Lane;
                if(protect){lane=before;key="keep";why="既存の配置・手動編集を維持";}
                var choice=c.Status switch{CandidateStatus.Adopted=>Proposal.Take,CandidateStatus.Excluded=>Proposal.Skip,_=>Proposal.Wait};
                rows[c.Id]=new(c.Id,c.SourceId,note?.Start??c.Judge,before,lane,old?.Tone??tone,drum?voice.Group:f.GroupKey,
                    strength,rms,rise,repeat,beat,rank,bonus,options.Difficulty==2?rank/(.15+c.Cut.Length/(double)raw.Rate):rank,string.Join("・",quality.Reasons),choice,protect?"keep":"",
                    protect?"既存の採用・除外または手動編集を保護":"",key,why,protect,pin,old!=null){Uncertain=drum?voice.Confidence=="低":f.Hz==null && f.Similarity<.9};
            }
        }
        Stage(4);
        var used=notes.Select(n=>(At:n.Start,n.Lane)).ToList();
        var taken=rows.Values.Where(r=>r.Choice==Proposal.Take).ToList();
        long budget=ClipCapacity.FrameLimit(raw.Channels)-notes.Sum(n=>(long)n.Length);
        var load=Enumerable.Range(0,7).Select(l=>used.Count(n=>n.Lane==l)).ToArray();
        Stage(5);
        // Reserve protected notes first, then allocate globally in descending priority.
        foreach(var r in rows.Values.Where(r=>!r.Protected).OrderByDescending(r=>r.Priority).ThenBy(r=>r.Frame).ThenBy(r=>r.Id).ToArray())
        {
            token.ThrowIfCancellationRequested();
            var c=byId[r.Id];
            void Reject(Proposal value,string code,string why)=>rows[r.Id]=r with{Choice=value,Code=code,Reason=why,
                KeyReason=r.KeyReason+"（参考配置・未予約）"};
            if(r.Pin==6){Reject(Proposal.Wait,"fixed","SCRATCH固定のため手動採用を待ちます");continue;}
            if(r.Rms<.001){Reject(Proposal.Wait,"quiet","極小音量のため試聴を推奨");continue;}
            var similar=taken.FirstOrDefault(t=>t.Source!=r.Source && Math.Abs(byId[t.Id].Onset-c.Onset)<=raw.Rate*.012 &&
                Similar(features[t.Id],features[r.Id],kinds[t.Source].Kind==kinds[r.Source].Kind));
            if(similar!=null){Reject(Proposal.Wait,"similar",$"他音源 #{similar.Id} と発音・スペクトルが近く、重複の可能性");continue;}
            if(r.Rank<options.Floor)
            {
                Reject(r.Rank<options.Floor-.10?Proposal.Skip:Proposal.Wait,"rank",$"優先値 {r.Rank:F3} が基準 {options.Floor:F2} 未満");continue;
            }
            var near=used.Where(n=>Math.Abs(n.At-r.Frame)<raw.Rate).ToArray();
            // Check every one-second / chord window containing this candidate.
            bool Full(double seconds,int cap)
            {
                var times=near.Select(n=>n.At).Append(r.Frame).Order().ToArray();
                for(int i=cap;i<times.Length;i++)
                    if(times[i-cap]<=r.Frame && times[i]>=r.Frame && times[i]-times[i-cap]<seconds*raw.Rate)return true;
                return false;
            }
            if(Full(.045,options.Chord)){Reject(Proposal.Skip,"chord",$"45ms内の同時押し上限 {options.Chord} 音");continue;}
            if(Full(1,options.PerSecond)){Reject(Proposal.Skip,"density",$"1秒内の上限 {options.PerSecond} 音");continue;}
            bool Block(int lane)=>near.Any(n=>n.Lane==lane && Math.Abs(n.At-r.Frame)<raw.Rate*options.GapMs/1000d);
            var close=near.Where(n=>Math.Abs(n.At-r.Frame)<.16*raw.Rate && n.Lane<=5).ToArray();
            int Move(int lane)=>close.Select(n=>Math.Abs(n.Lane-lane)).DefaultIfEmpty().Max();
            var choices=Enumerable.Range(1,5).Where(l=>!Block(l) && Move(l)<=options.Travel).ToArray();
            if(notes.Any(n=>n.SourceId==c.SourceId && n.Start==c.Judge && n.Cut==c.Cut))
            {Reject(Proposal.Wait,"linked","同じ音源・切り抜きの既存ノートを保護");continue;}
            if(r.Pin>0 && Block(r.Pin)){Reject(Proposal.Wait,"fixed","固定KEYが競合するため配置を維持して保留");continue;}
            if(r.Pin==0 && choices.Length==0){Reject(Proposal.Wait,"busy","連打間隔と手の移動量を満たす空きKEYなし");continue;}
            if(budget<c.Cut.Length || used.Count>=Reconstructor.MaxNotes){Reject(Proposal.Wait,"capacity",budget<c.Cut.Length?"キー音メモリ上限":"ノート件数上限");continue;}
            double Cost(int l)=> (l==r.Lane?0:options.Policy==0?20:2)+Math.Abs(l-r.Lane)*.3+
                Move(l)*(options.Policy==1?2:.25)+(double)load[l]/(1+used.Count)*(options.Policy==2?16:1);
            int best=r.Pin>0?r.Pin:choices.MinBy(Cost);
            var change=best==r.Lane?"":Block(r.Lane)?"conflict":Move(r.Lane)>options.Travel?"travel":options.Policy==2?"balance":"reach";
            var reason=change switch{
                "conflict"=>near.Any(n=>n.Lane==r.Lane && n.At==r.Frame)?"同時刻のKEY競合を回避":$"同じKEYの{options.GapMs}ms未満の連打を回避",
                "travel"=>"160ms内の大きな移動を回避","balance"=>"KEY使用率を考慮","reach"=>"近接音への移動を短縮",_=>""};
            rows[r.Id]=r with {Choice=Proposal.Take,Lane=best,Code="rank-ok",
                Reason=$"優先値 {r.Rank:F3} ≥ {options.Floor:F2}・間隔と密度に空き。"+
                    $"相対強度 {r.Strength:F2} / 立ち上がり {r.Rise:F2} / 音色反復 {r.Repeat:F2} / 役割加点 {r.Bonus:F2}",
                KeyCode=change==""?r.KeyCode:change,KeyReason=change==""?r.KeyReason:r.KeyReason+$"（KEY{r.Lane}）より{reason}を優先"};
            taken.Add(rows[r.Id]);used.Add((r.Frame,best));load[best]++;budget-=c.Cut.Length;
        }
        Stage(6);

        var result=new ChartDraft(state,notes,next,new(2,options,rows.Values.OrderBy(r=>r.Frame).ThenBy(r=>r.Id).ToArray(),""));
        Stage(7);
        return result;
    }

    private static bool Similar(SoundFeature a,SoundFeature b,bool samePart)
    {
        if(a.Spectrum.Length==0 || a.Spectrum.Length!=b.Spectrum.Length)return false;
        return a.Spectrum.Zip(b.Spectrum,(x,y)=>x*y).Sum()>(samePart?.985:.996);
    }

    public static ChartDraft Materialize(ChartDraft draft,AudioTrack raw,LoadedStem[] stems)
    {
        var rows=draft.Report.Rows.Where(r=>!r.Protected).ToDictionary(r=>r.Id);
        var adopt=rows.Values.Where(r=>r.Choice==Proposal.Take).Select(r=>r.Id).ToHashSet();
        var state=draft.State;
        var notes=draft.Notes;
        int next=draft.NextId;
        var drum=new DrumMap(state,[]);
        foreach(var c in state.Candidates.Where(c=>rows.TryGetValue(c.Id,out var r) && r.Manual && DrumMap.Roles.Contains(r.Tone)))
            drum.Assign([c.Id],rows[c.Id].Tone,rows[c.Id].Tone,rows[c.Id].Pin);
        if(rows.Values.Any(r=>r.Manual && DrumMap.Roles.Contains(r.Tone)))
            state=state with{Musical=(state.Musical??new(MusicalMode.Adaptive,1,new(),new())) with{Drums=drum.Saved}};
        state=state with{Candidates=state.Candidates.Select(c=>rows.TryGetValue(c.Id,out var r) ?
            c with{Lane=r.Choice==Proposal.Take || r.Manual?r.Lane:c.Lane,Edited=r.Manual||c.Edited}:c).ToArray()};
        if(adopt.Count>0)
        {
            (state,notes,next)=ChartAssist.Adopt(state,notes,adopt,next,stems.Where(s=>s.Aligned!=null).ToDictionary(s=>s.Spec.Id,s=>s.Aligned!),raw);
            if(notes.Length!=draft.Notes.Length+adopt.Count)throw new InvalidOperationException("既存ノートと同じ切り抜きがあります。保留に戻してください。");
            state=ChartAssist.Record(state,"自動譜面作成",adopt);
        }
        if(rows.Values.Any(r=>r.Manual))state=ChartAssist.Record(state,"提案を手動修正",rows.Values.Where(r=>r.Manual).Select(r=>r.Id));
        ChartAssist.Validate(state,raw.Frames,raw.Rate);
        var report=draft.Report with{Signature=Signature(state,notes,stems,draft.Report.Options.Bpm)};
        return new(state with{Builder=report},notes,next,report);
    }
}
