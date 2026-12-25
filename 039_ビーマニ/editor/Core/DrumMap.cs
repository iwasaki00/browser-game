namespace RhythmAudioLab;

public sealed record DrumGuess(string Role, string Confidence)
{
    public static readonly DrumGuess Unknown=new("不明・混合音","低");
    public static DrumGuess Estimate(double low,double body,double high,double centroid,double spread,double tail,double peakBin,double duration)
    {
        if(duration<.018 || low>.24 && high>.22) return Unknown;
        if(low>.60 && centroid<850) return new("キック系",low>.85?"高":"中");
        if(body>.58 && centroid<1050 && peakBin>.08) return new("タム系","中");
        if(high>.58 && centroid>4400 && spread>800 && peakBin<.09)
        {
            if(duration>=.18 && tail>.36) return new("シンバル系","中");
            if(duration>=.11 && tail>.055) return new("オープンハイハット系","中");
            if(tail<.055) return new("クローズドハイハット系",high>.85?"高":"中");
            return new("ハイハット系","中");
        }
        if(low<.20 && high<.55 && body>.09 && centroid>850 && spread>600 && peakBin<.32)
            return new("スネア系","中");
        if(low<.15 && centroid>550 && centroid<4200 && tail<.1 && spread>350)
            return new("その他の打楽器","中");
        return Unknown;
    }
}

public sealed record DrumBinding(int Run,int Offset,int Onset,FrameRange Cut,string Group,string Role,int Key);
public sealed class DrumMap
{
    public static readonly string[] Roles=["キック系","タム系","スネア系","シンバル系","クローズドハイハット系",
        "オープンハイハット系","ハイハット系","クラップ系","その他の打楽器","不明・混合音"];
    // Stable display IDs stay independent of sorting and of later manual role changes.
    public static string Code(string group)
    {
        int i=Array.IndexOf(Roles,group);
        return i>=0 ? $"G{i+1:00}" : group;
    }
    public sealed record Voice(int Id,string Group,string Role,string Confidence,int Pin)
    {
        public int Lane=>Pin>0?Pin:Role switch
        {
            "キック系"=>1, "タム系" or "その他の打楽器"=>2, "スネア系" or "クラップ系"=>3,
            "シンバル系"=>4, "不明・混合音"=>0, _=>5
        };
        public string Label=>Confidence=="中"?Role+"の可能性":Role;
    }
    public Dictionary<int,Voice> Voices {get;}=[];
    public Dictionary<string,DrumBinding> Saved {get;}
    private readonly Dictionary<int,NoteCandidate> candidates;
    public int Stale {get;}
    public int Exceptions {get;private set;}
    public int Fixed {get;private set;}
    private static string Id(NoteCandidate c)=>$"{c.SourceId}/{c.Id}";
    public DrumMap(AssistState state,Dictionary<int,SoundFeature> features)
    {
        Saved=new(state.Musical?.Drums??[]);
        candidates=state.Candidates.ToDictionary(c=>c.Id);
        foreach(var c in candidates.Values)
        {
            var f=features.GetValueOrDefault(c.Id);
            var guess=f?.Drum??DrumGuess.Unknown;
            var group=guess==DrumGuess.Unknown?$"音色 #{f?.Group??0}":guess.Role;
            var voice=new Voice(c.Id,group,guess.Role,guess.Confidence,0);
            if(Saved.TryGetValue(Id(c),out var b))
            {
                if(b.Run==c.RunId && b.Onset==c.Onset && b.Offset==c.SourceOffset && b.Cut==c.Cut)
                    voice=new(c.Id,b.Group,b.Role,"手動",b.Key);
                else Stale++;
            }
            Voices[c.Id]=voice;
        }
        // Re-analysis can replace IDs. Don't silently bind a new detection to an old edit.
        if(candidates.Count>0)
        {
            var prefix=candidates.Values.First().SourceId+"/";
            var keys=candidates.Values.Select(Id).ToHashSet();
            Stale+=Saved.Keys.Count(k=>k.StartsWith(prefix,StringComparison.Ordinal) && !keys.Contains(k));
        }
    }
    public void Assign(IEnumerable<int> ids,string group,string role,int pin)
    {
        if(!Roles.Contains(role)||pin is <0 or >6 || string.IsNullOrWhiteSpace(group))throw new ArgumentException("楽器とKEYを選んでください。");
        foreach(int id in ids.ToArray())
        {
            var c=candidates[id];
            Saved[Id(c)]=new(c.RunId,c.SourceOffset,c.Onset,c.Cut,group,role,pin);
            Voices[id]=new(id,group,role,"手動",pin);
        }
    }
    public ArrangementPlan Arrange(ArrangementPlan plan,HashSet<(int,int)> foreign)
    {
        Exceptions=Fixed=0;
        var rows=plan.Rows.ToArray();
        var occupied=new HashSet<(int,int)>(foreign);
        var defaults=new Dictionary<string,int>();
        int conflicts=0;
        Voice? Find(LaneChange row)=>Voices.GetValueOrDefault(row.CandidateId??-1);
        foreach(var r in rows.Where(r=>!r.Eligible))occupied.Add((r.Frame,r.Before));
        foreach(var i in Enumerable.Range(0,rows.Length).Where(i=>rows[i].Eligible)
            .OrderByDescending(i=>Find(rows[i])?.Pin>0).ThenBy(i=>rows[i].Frame).ThenBy(i=>rows[i].CandidateId))
        {
            var row=rows[i];
            var v=Find(row);
            if(v==null)continue;
            if(v.Pin>0)Fixed++;
            int key=v.Lane;
            if(key==0 && !defaults.TryGetValue(v.Group,out key))
                defaults[v.Group]=key=Math.Clamp(row.After,1,5);
            string reason=v.Pin>0?"手動固定":"音色統一";
            if(key==6 && !plan.Options.Scratch)
            {
                conflicts++;
                reason="SCR使用を有効にしてください";
                key=row.Before;
            }
            else if(occupied.Contains((row.Frame,key)))
            {
                var next=Enumerable.Range(1,plan.Options.Scratch?6:5).OrderBy(k=>Math.Abs(k-key))
                    .FirstOrDefault(k=>!occupied.Contains((row.Frame,k)));
                if(v.Pin>0 || next==0){conflicts++;reason="固定先または同時押しが競合";}
                else {key=next;Exceptions++;reason="同時発音を回避";}
            }
            occupied.Add((row.Frame,key));
            rows[i]=row with {After=key,Reason=reason};
        }
        return plan with {Rows=rows,Conflicts=conflicts};
    }

    public string Rates(ArrangementPlan plan)
    {
        var data=plan.Rows.Where(r=>r.Eligible && r.CandidateId.HasValue)
            .Select(r=>(row:r,v:Voices[r.CandidateId!.Value])).ToArray();
        return string.Join("　",new[]{"キック","スネア","ハイハット","その他"}.Select(name=>{
            var groups=data.Where(x=>(x.v.Role.Contains("ハイハット")?"ハイハット":x.v.Role switch {
                "キック系"=>"キック","スネア系"=>"スネア",_=>"その他"})==name).GroupBy(x=>x.v.Group).ToArray();
            int n=groups.Sum(g=>g.Count());
            double Rate(bool after)=>groups.Sum(g=>g.GroupBy(x=>after?x.row.After:x.row.Before).Max(a=>a.Count()))/(double)n;
            return name+(n==0?" —":$" {Rate(false):P0}→{Rate(true):P0}");
        }));
    }
}
