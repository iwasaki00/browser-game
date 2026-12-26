using NAudio.Dsp;

namespace RhythmAudioLab;

public enum MusicalMode { Tone, Pitch, Adaptive, Classic, Drums }
public sealed record MusicalSettings(MusicalMode Mode, int Bars, Dictionary<string, MusicalMode> Sources,
    Dictionary<string, int> Pins)
{
    public Dictionary<string,DrumBinding>? Drums {get;init;}
}
public sealed record SoundFeature(string Source, int Group, double Similarity, double? Hz, double Confidence, string Detail)
{
    internal double[] Spectrum {get;init;}=[];
    public DrumGuess Drum {get;init;}=DrumGuess.Unknown;
    public string GroupKey => $"{Source}/{Group}";
    public string PitchLabel => Hz is double hz ? $"{hz:F1} Hz（安定度 {Confidence:P0}）" : "音階不明・" + Detail;
}

public static class MusicalArrangement
{
    private sealed record Profile(double[] Bands, double? Hz, double Confidence, string Detail, DrumGuess? Drum=null);
    private static Profile Measure(AudioTrack track, FrameRange cut)
    {
        cut = cut.Intersect(track.Extent);
        if (cut.Length < 2) return new([],null,0,"範囲外");
        int rate = track.Rate, channels = track.Channels;
        int size = Math.Min(cut.Length,rate/5);
        int channel = 0;
        double max = 0;
        for (int c=0;c<channels;c++)
        {
            double power = 0;
            for(int i=0;i<size;i++) { var v=track.Samples[(cut.Start+i)*channels+c]; power+=v*v; }
            if (power>max) { max=power; channel=c; }
        }
        if (max/size < 1e-10) return new([],null,0,"微小信号");
        float Sample(int index) => track.Samples[(cut.Start+index)*channels+channel];
        // Normalize log-frequency bands and four envelope segments separately.
        int bits = Math.Clamp((int)Math.Ceiling(Math.Log2(rate*.09)),9,14);
        int n=1<<bits, len=Math.Min(n,size);
        var spectrum=new Complex[n];
        var bands=new double[28];
        for(int i=0;i<len;i++)
            spectrum[i].X=(float)(Sample(i)*(.5-.5*Math.Cos(2*Math.PI*i/len)));
        FastFourierTransform.FFT(true,bits,spectrum);
        double Power(int k)=>spectrum[k].X*spectrum[k].X+spectrum[k].Y*spectrum[k].Y;
        double energy=0,low=0,body=0,high=0,sum=0,sum2=0,strongest=0;
        for(int k=1;k<n/2;k++)
        {
            double p=Power(k);
            bands[Math.Clamp((int)(3*Math.Log2(k*(double)rate/n/40)),0,23)]+=p;
            double hzBin=k*(double)rate/n;
            if(hzBin<145)low+=p;
            else if(hzBin<520)body+=p;
            else if(hzBin>5000)high+=p;
            sum+=hzBin*p;
            sum2+=hzBin*hzBin*p;
            strongest=Math.Max(strongest,p);
            energy+=p;
        }
        for(int i=0;i<24;i++) bands[i]=Math.Sqrt(.85*bands[i]/Math.Max(energy,1e-24));
        for(int i=0;i<size;i++) bands[24+i*4/size]+=Sample(i)*Sample(i);
        for(int i=24;i<28;i++) bands[i]=Math.Sqrt(.15*bands[i]/max);
        double den=Math.Max(energy,1e-24), center=sum/den;
        var drum=DrumGuess.Estimate(low/den,body/den,high/den,center,Math.Sqrt(Math.Max(0,sum2/den-center*center)),
            (bands[26]*bands[26]+bands[27]*bands[27])/.15,strongest/den,size/(double)rate);
        Profile Unknown(string why) => new(bands,null,0,why,drum);
        if (size < rate*.09) return Unknown("90ms未満");

        // Check periodicity in two overlapping windows. Reject weak fundamentals and mixed spectra.
        int stride=Math.Max(1,rate/8000);
        double sr=(double)rate/stride;
        var x=new double[size/stride];
        for(int i=0;i<x.Length;i++)
            for(int j=0;j<stride;j++) x[i]+=Sample(i*stride+j)/stride;
        double mean=x.Average();
        for(int i=0;i<x.Length;i++) x[i]-=mean;
        (double hz,double strength) Pitch(int from,int to)
        {
            int limit=Math.Min((to-from)/2,(int)(sr/38));
            var r=new double[limit+1];
            int best=0;
            for(int lag=1;lag<=limit;lag++)
            {
                double cross=0,power=0;
                for(int i=from;i<to-lag;i++)
                {
                    double a=x[i],b=x[i+lag];
                    cross+=a*b; power+=a*a+b*b;
                }
                r[lag]=2*cross/Math.Max(power,1e-16);
                int mid=lag-1;
                if(mid>=sr/1250 && r[mid]>r[lag] && r[mid]>=r[mid-1] && r[mid]>r[best]+.055) best=mid;
            }
            if(best==0) return (0,0);
            double offset=.5*(r[best-1]-r[best+1])/(r[best-1]-2*r[best]+r[best+1]);
            return (sr/(best+offset),r[best]);
        }
        var a=Pitch(x.Length/12,x.Length*2/3);
        var b=Pitch(x.Length/3,x.Length);
        double strength=Math.Min(a.strength,b.strength);
        if (strength<.76 || Math.Abs(12*Math.Log2(a.hz/b.hz))>.65) return Unknown("周期が不安定");
        double hz=Math.Sqrt(a.hz*b.hz), basePower=0, harmonics=0;
        for(int k=1;k<n/2;k++)
        {
            double f=k*(double)rate/n,p=Power(k);
            if(Math.Abs(f-hz)<Math.Max(rate*1.6/n,hz*.035)) basePower+=p;
            if(Math.Abs(f-Math.Round(f/hz)*hz)<Math.Min(hz*.35,Math.Max(rate*1.6/n,f*.035))) harmonics+=p;
        }
        if(basePower<energy*.09 || harmonics<energy*.78) return Unknown("基音が弱い・混合の可能性");
        return new(bands,hz,strength,"周期安定",drum);
    }

    public static Dictionary<int,SoundFeature> Analyze(AssistState state, IReadOnlyDictionary<string,AudioTrack> sources,
        IReadOnlyList<ChartNote> notes,CancellationToken token=default)
    {
        var chart=notes.ToDictionary(n=>n.Id);
        var result=new Dictionary<int,SoundFeature>();
        foreach(var source in state.Candidates.GroupBy(c=>c.SourceId))
        {
            if(!sources.TryGetValue(source.Key,out var audio)) continue;
            var groups=new List<(int id,double[] bands)>();
            foreach(var c in source.OrderBy(c=>c.Id))
            {
                token.ThrowIfCancellationRequested();
                var cut=c.ChartNoteId is int id && chart.TryGetValue(id,out var note) ? note.Cut : c.Cut;
                var feature=Measure(audio,cut);
                double best=0;
                int group=0;
                foreach(var entry in groups)
                {
                    double similarity=0;
                    for(int k=0;k<feature.Bands.Length;k++) similarity+=feature.Bands[k]*entry.bands[k];
                    if(similarity>best) { best=similarity; group=entry.id; }
                }
                if(feature.Bands.Length>0 && best<.86)
                {
                    group=c.Id;
                    groups.Add((group,feature.Bands));
                    best=1;
                }
                result[c.Id]=new(source.Key,group,best,feature.Hz,feature.Confidence,feature.Detail){Spectrum=feature.Bands,Drum=feature.Drum??DrumGuess.Unknown};
            }
        }
        return result;
    }

    public static ArrangementPlan Suggest(ArrangementPlan baseline, int rate, MusicalSettings settings,
        IReadOnlyDictionary<int,SoundFeature> features)
    {
        var rows=baseline.Rows.ToArray();
        var o=baseline.Options;
        var span=rate*60d/(double)o.Bpm*o.Meter.Pulse()*o.Meter.Pulses()*settings.Bars;
        SoundFeature? Feature(LaneChange r)=>r.CandidateId is int id ? features.GetValueOrDefault(id) : null;
        MusicalMode Mode(SoundFeature f)=>settings.Sources.GetValueOrDefault(f.Source,settings.Mode);
        bool UsePitch(SoundFeature f)=>(Mode(f) is MusicalMode.Pitch or MusicalMode.Adaptive) && f.Hz.HasValue;
        int Pin(SoundFeature f)=>settings.Pins.GetValueOrDefault(f.GroupKey);
        var targets=new Dictionary<int,int>();
        var tonal=rows.Where(r=>r.Eligible && Feature(r) is { } f && UsePitch(f));
        var previous=new Dictionary<(string,int),int>();
        foreach(var phrase in tonal.GroupBy(r=>(Feature(r)!.Source,Bar:(long)Math.Floor((r.Frame-o.Origin)/span))))
        {
            double Midi(LaneChange r)=>69+12*Math.Log2(Feature(r)!.Hz!.Value/440);
            var clusters=new List<List<LaneChange>>();
            foreach(var row in phrase.OrderBy(Midi))
            {
                if(clusters.Count==0 || Midi(row)-Midi(clusters[^1][0])>.7) clusters.Add([]);
                clusters[^1].Add(row);
            }
            int Rank(int i)=>clusters.Count<=5 ? i+1 : 1+(int)Math.Round(i*4d/(clusters.Count-1));
            int MidiKey(int i)=>(int)Math.Round(clusters[i].Average(Midi));
            var shift=Enumerable.Range(0,6-Rank(clusters.Count-1)).OrderByDescending(s=>
                Enumerable.Range(0,clusters.Count).Count(i=>previous.GetValueOrDefault((phrase.Key.Source,MidiKey(i)))==Rank(i)+s)).First();
            for(int i=0;i<clusters.Count;i++)
            {
                var key=Rank(i)+shift;
                previous[(phrase.Key.Source,MidiKey(i))]=key;
                foreach(var row in clusters[i]) targets[row.CandidateId!.Value]=key;
            }
        }

        var assigned=new Dictionary<string,int>();
        int conflicts=0;
        int[] use=new int[7];
        int Priority(LaneChange r)
        {
            if(!r.Eligible) return 0;
            if(Feature(r) is not {} f || Mode(f)==MusicalMode.Classic) return 4;
            if(Pin(f)>0) return 1;
            return Mode(f)==MusicalMode.Tone || Mode(f)==MusicalMode.Adaptive && !UsePitch(f) ? 2 : 3;
        }
        foreach(var chord in Enumerable.Range(0,rows.Length).GroupBy(i=>rows[i].Frame))
        {
            var used=new HashSet<int>();
            foreach(int i in chord.OrderBy(i=>Priority(rows[i])))
            {
                var row=rows[i];
                var f=Feature(row);
                if(!row.Eligible)
                {
                    if(row.After>0 && !used.Add(row.After) && row.NoteId.HasValue) conflicts++;
                    continue;
                }
                var wanted=row.After;
                var reason="従来方式";
                bool pinned=false;
                if(f!=null && Mode(f)!=MusicalMode.Classic)
                {
                    if(Pin(f) is >=1 and <=5)
                    { wanted=Pin(f); reason="音色グループの指定"; pinned=true; }
                    else if(targets.TryGetValue(row.CandidateId!.Value,out var pitch))
                    { wanted=pitch; reason="フレーズ内の音高順"; }
                    else if(Mode(f)==MusicalMode.Pitch || f.Group==0)
                    { wanted=row.Before; reason="音階不明のため維持"; }
                    else
                    {
                        if(!assigned.TryGetValue(f.GroupKey,out wanted))
                            wanted=Enumerable.Range(1,5).OrderBy(k=>used.Contains(k)).ThenBy(k=>use[k]).ThenBy(k=>(k-1+o.Variant)%5).First();
                        assigned[f.GroupKey]=wanted;
                        reason=f.Group==row.CandidateId ? "音色グループの基準" : $"音色 #{f.Group} と類似";
                    }
                }
                int lane=wanted;
                if(!pinned && (lane<=0 || used.Contains(lane)))
                {
                    lane=Enumerable.Range(1,o.Scratch?6:5).Where(k=>!used.Contains(k))
                        .OrderBy(k=>Math.Abs(k-wanted)).ThenBy(k=>use[k]).FirstOrDefault();
                    reason+="・同時押しを分離";
                }
                if(lane==0 || !used.Add(lane)) { conflicts++; reason="競合・固定先を確認"; }
                if(lane>0) use[lane]++;
                rows[i]=row with { After=lane,Reason=reason };
            }
        }
        return baseline with { Rows=rows, Conflicts=conflicts, Density=ChartAssist.Density(rows.Select(x=>(x.Frame,x.After)),rate) };
    }
}
