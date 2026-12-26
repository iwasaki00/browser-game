namespace RhythmAudioLab;

// Reassign only after the normal chart is complete. The selection and PCM stay identical.
public static class SpecialScratch
{
    public static void Place(Dictionary<int,BuilderRow> rows,Dictionary<int,SoundFeature> features,
        DrumMap drums,Dictionary<string,SourceColumn> kinds,List<(int At,int Lane)> used,
        int rate,int mode,CancellationToken token)
    {
        if(mode==0)return;
        bool active=mode==2;
        var chosen=rows.Values.Where(r=>r.Choice==Proposal.Take).ToArray();
        var occupied=used.Where(n=>n.Lane==6).Select(n=>n.At).ToList();
        var groups=features.Values.GroupBy(f=>f.GroupKey).ToDictionary(g=>g.Key,g=>g.Count());
        var centers=features.Values.Where(f=>f.Spectrum.Length==28).GroupBy(f=>f.Source)
            .ToDictionary(g=>g.Key,g=>Enumerable.Range(0,24).Select(i=>g.Average(f=>f.Spectrum[i])).ToArray());
        foreach(var r in chosen.OrderByDescending(r=>r.Strength).ThenBy(r=>r.Id))
        {
            token.ThrowIfCancellationRequested();
            var f=features[r.Id];
            bool drum=kinds[r.Source].Kind==0;
            var voice=drums.Voices[r.Id];
            if(r.Protected || r.Manual || r.Pin>0 || f.Spectrum.Length!=28 ||
                drum && (voice.Confidence=="手動" || voice.Role is "キック系" or "スネア系" || voice.Role.Contains("ハイハット")))continue;
            var center=centers[r.Source];
            double dot=0,energy=0,spread=0;
            for(int i=0;i<24;i++)
            {
                dot+=center[i]*f.Spectrum[i];
                energy+=center[i]*center[i];
                spread+=Math.Pow(f.Spectrum[i],4);
            }
            double difference=1-dot/Math.Sqrt(Math.Max(1e-10,.85*energy));
            double breadth=.85*.85/Math.Max(1e-10,spread);
            double head=f.Spectrum[24]*f.Spectrum[24]/.15;
            double tail=f.Spectrum[27]*f.Spectrum[27]/.15;
            bool distinct=difference>(active?.15:.24);
            bool broad=breadth>(active?6:8) && f.Hz==null;
            bool accent=r.Strength>(active?.52:.68) && r.Rise>.55;
            bool envelope=head>.74 || tail>.32;
            bool sparse=groups[f.GroupKey]<=4;
            bool isolated=!used.Any(n=>n.At!=r.Frame && Math.Abs(n.At-r.Frame)<rate*.09);
            if(!(distinct || broad) || !(accent || envelope) || f.Hz.HasValue && !accent)continue;
            if(!active && !(accent && (sparse || broad || envelope) && isolated))continue;
            var cues=new List<string>();
            if(distinct)cues.Add("音源内の平均と周波数分布が異なる");
            if(broad)cues.Add("広い周波数帯に成分がある");
            if(accent)cues.Add("立ち上がりが強い");
            if(envelope)cues.Add(head>.74?"冒頭に音が集中":"後半にも強い響き");
            if(sparse)cues.Add("同系音が少ない");
            if(isolated)cues.Add("前後の音と間隔がある");
            string why=string.Join("・",cues);
            bool blocked=occupied.Any(t=>Math.Abs(t-r.Frame)<rate*(active?.42:.85)) ||
                used.Count(n=>Math.Abs(n.At-r.Frame)<rate*.075)>(active?2:1);
            var item=r with{ScratchEvidence=why,Contrast=difference,Breadth=breadth,Head=head,Tail=tail};
            if(blocked)
                rows[r.Id]=item with{KeyReason=r.KeyReason+"。近接音があるためSCRATCHは見送り"};
            else
            {
                occupied.Add(r.Frame);
                rows[r.Id]=item with{Lane=6,KeyCode="scratch",KeyReason=why+"。特徴音としてSCRATCHを提案"};
            }
        }
    }
}
