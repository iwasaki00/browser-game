using System.Diagnostics;

namespace RhythmAudioLab.Editor;
internal sealed partial class EditorForm
{
    internal async Task RecoveryTestAsync(string folder)
    {
        string At(string name)=>Path.Combine(folder,name);
        File.WriteAllText(At("events.txt"),"");
        void Log(string message)=>File.AppendAllText(At("events.txt"),message+Environment.NewLine);
        void Check(bool pass,string message){if(!pass)throw new Exception(message);Log("PASS "+message);}
        const int rate=48000;
        foreach(string kind in new[]{"Bass","Tail","Quiet","Drums40","Drums60","Drums84","Drums86","Sustain","Vibrato","Chord","NoiseTail","Timbre","Fade"})
        {
            bool drum=kind.StartsWith("Drums");
            int second=drum?200+int.Parse(kind[5..]):kind is "Bass" or "Tail" or "Quiet"?372:0;
            var samples=new float[rate];
            var rng=new Random(13);
            for(int j=200*48;j<rate;j++)
            {
                double s=(j-200*48)/(double)rate,b=s-(second-200)/1000d;
                double Sin(double hz,double time)=>Math.Sin(Math.Tau*hz*time);
                double a=kind=="Vibrato"?Math.Sin(Math.Tau*110*s+.7*Sin(5,s)):Sin(drum?1200:110,s);
                double val=drum?(s<.018?.5*a*Math.Exp(-65*s):0):.45*a;
                if(kind=="Bass")val*=Math.Exp(-12*s);
                if(kind=="NoiseTail")val=val*Math.Exp(-6*s)+.002*(rng.NextDouble()-.5);
                if(kind=="Timbre")val+=.15*Sin(880,s)*Math.Min(1,Math.Max(0,(s-.11)*8));
                if(kind=="Fade")val*=Math.Pow(Math.Sin(Math.PI*s/.8),2);
                if(kind=="Chord")val+=.2*Sin(660,s);
                if(kind=="Quiet" && s>.07)val=0;
                if(second>0 && b>=0 && b<(drum?.018:.2))
                    val+=(drum?.35:kind=="Quiet"?.025:kind=="Tail"?.18:.45)*Sin(drum?1900:kind=="Tail"?1760:440,b)*Math.Exp(-(drum?65:4)*b);
                samples[j]=(float)val;
            }
            var file=At(kind+".wav");
            WaveFiles.WritePcm16(file,new(kind,rate,1,samples),1);
            Compare(kind,WaveFiles.Read(file),drum?"ドラム":"ベース",kind=="Fade"?[]:second==0?[200]:[200,second]);
        }
        if(Environment.GetEnvironmentVariable("RAL_ONSET_PROJECT") is {} path)
        {
            string hash=WebReplay.Fingerprint(path);
            var project=StudyJson.ReadProject(path);
            foreach(var stem in project.Stems??[])
            {
                var cat=OnsetReview.CategoryFor(stem);
                if(cat is not ("ベース" or "ドラム"))continue;
                var name=StudyJson.ResolvePath(path,stem.Path)!;
                var fp=WebReplay.Fingerprint(name);
                var t=WaveFiles.Read(name);
                if(t.Rate!=project.Rate || t.Frames!=project.Frames || stem.OffsetMs!=0)throw new Exception("alignment required");
                Compare(cat=="ドラム"?"RealDrums":"RealBass",t,cat,null);
                if(cat=="ベース")
                {
                    var state=project.ChartAssist!;
                    var src=new AlignedTarget(t,t.Extent,0);
                    var plan=OnsetPlan.Create(state,src,stem,new(t.Extent),state.Grid,120);
                    var real=AutoSplit.Find(state,src,plan);
                    var example=real.Single(p=>p.Original.Id==4);
                    Log($"saved pairs={real.Length} available={real.Count(q=>q.Available)} protected={real.Count(q=>q.Protected)} duplicates={real.Count(q=>q.Duplicate)} new={real.Count(q=>q.New)}");
                    using var realView=new SplitReview(real,new(stem,t,src),.2f);
                    realView.Shown+=(_,_)=>realView.BeginInvoke(()=>{
                        realView.Example(Array.IndexOf(real,example));
                        realView.Refresh();CaptureControl(realView,At("real-bass.png"));realView.Close();
                    });
                    realView.ShowDialog(this);
                    Check(!example.New && example.B.Id==5 && example.Protected,$"saved #4 → #5 protected seam {example.Boundary/(double)t.Rate:F6}");
                }
                Check(fp==WebReplay.Fingerprint(name),"source hash "+cat);
            }
            Check(hash==WebReplay.Fingerprint(path),"project hash");
        }
        void Compare(string kind,AudioTrack t,string cat,int[]? truth)
        {
            var src=new AlignedTarget(t,t.Extent,0);
            var spec=new StemSpec(kind,kind,kind+".wav","test",null,Category:cat);
            OnsetPlan Analyze()=>OnsetPlan.Create(AssistState.Empty,src,spec,new(t.Extent),new(),120);
            var old=Analyze();
            var state=old.Apply(AssistState.Empty,t);
            var pairs=AutoSplit.Find(state,src,old);
            var times=new List<double>();var extra=new List<double>();long m=0,more=0;
            for(int j=0;j<5;j++)
            {
                var start=Stopwatch.GetTimestamp();var mem=GC.GetAllocatedBytesForCurrentThread();
                var o=Analyze();
                m+=GC.GetAllocatedBytesForCurrentThread()-mem;times.Add(Stopwatch.GetElapsedTime(start).TotalMilliseconds);
                start=Stopwatch.GetTimestamp();mem=GC.GetAllocatedBytesForCurrentThread();
                AutoSplit.Find(state,src,o);
                more+=GC.GetAllocatedBytesForCurrentThread()-mem;extra.Add(Stopwatch.GetElapsedTime(start).TotalMilliseconds);
            }
            var added=pairs.Where(p=>p.New).Select(p=>p.B).ToArray();
            string Score(IEnumerable<NoteCandidate> items)
            {
                if(truth==null)return "-";
                var list=items.ToList();var errors=new List<double>();
                foreach(int ms in truth)
                {
                    var n=list.MinBy(n=>Math.Abs(t.MsFromFrames(n.Onset)-ms));
                    if(n!=null && Math.Abs(t.MsFromFrames(n.Onset)-ms)<=20)
                    {list.Remove(n);errors.Add(Math.Abs(t.MsFromFrames(n.Onset)-ms));}
                }
                return $"{errors.Count}/{truth.Length-errors.Count}/{list.Count}/{errors.Sum():F4}";
            }
            Log($"{kind} truth={string.Join(",",truth??[])} old={Score(state.Candidates)} new={Score(state.Candidates.Concat(added))} detected={state.Candidates.Length} pairs={pairs.Length} added={added.Length} ms={times.Order().ElementAt(2):F2}+{extra.Order().ElementAt(2):F2} bytes={m/5}+{more/5}");
            File.WriteAllLines(At(kind+".csv"),new[]{"A,B,new,onsetA,onsetB,startA,seam,endB,strength,confidence,reason"}.Concat(pairs.Select(p=>$"{p.Original.Id},{p.B.Id},{p.New},{p.Original.Onset},{p.B.Onset},{p.Original.Cut.Start},{p.Boundary},{p.B.Cut.End},{p.B.Strength},{p.Confidence},{p.Basis}")));
            if(truth is {Length:2} && pairs.Length==1)
            {
                var pair=pairs.Single();
                var (a,b)=pair.Parts();
                var before=ChartAssist.Preview(t,pair.Original);var first=ChartAssist.Preview(t,a);var last=ChartAssist.Preview(t,b);
                int attack=truth[1]*48;
                float Peak(AudioTrack clip,NoteCandidate n)=>clip.Samples.Skip(attack-n.Cut.Start).Take(8*48).Select(Math.Abs).DefaultIfEmpty().Max();
                Log($"PCM {kind} before={Peak(before,pair.Original):F4} A={Peak(first,a):F4} B={Peak(last,b):F4} frames={first.Frames}/{last.Frames} edge={Math.Max(Math.Abs(first.Samples[^1]),Math.Abs(last.Samples[0])):F5}");
                Check(Math.Abs(attack-b.Onset)<rate/100 && a.Cut.End<=attack && Peak(first,a)==0 && Peak(last,b)>.1 && first.Frames>=576 && last.Frames>=576 && Math.Abs(first.Samples[^1])+Math.Abs(last.Samples[0])<.001,kind+" independent clips");
                WaveFiles.WritePcm16(At(kind+"-before.wav"),before,1);
                WaveFiles.WritePcm16(At(kind+"-A.wav"),first,1);WaveFiles.WritePcm16(At(kind+"-B.wav"),last,1);
            }
        }
        await RecoveryUiAsync(folder,Check);
    }
    async Task RecoveryUiAsync(string folder,Action<bool,string> check)
    {
        var path=Path.Combine(folder,"Drums.wav");
        var segment=WaveFiles.Read(Path.Combine(folder,"Drums40.wav"));
        var x=segment.Samples.Concat(segment.Samples).ToArray();
        WaveFiles.WritePcm16(path,new("Drums",48000,1,x),1);
        var copy=Path.Combine(folder,"reference.wav");File.Copy(path,copy,true);
        await LoadWavAsync(copy,false);await RegisterWavsAsync([path]);
        var stem=stems.Single();var src=stem.Aligned!;
        var plan=OnsetPlan.Create(assist,src,stem.Spec,new(original!.Extent),assist.Grid,120);
        await ApplyAssistAsync(plan.Apply(assist,original));
        ShowAssistPanel(stemId:stem.Spec.Id,vertical:true);
        var pairs=AutoSplit.Find(assist,src,plan);
        check(pairs.Length==2,"Drums UI "+plan.Review.Category);
        var p=pairs.First();
        var existing=p.B with{Id=100,Lane=4,ManualCreated=false,SplitFromId=null};
        var two=assist with{Candidates=[p.Original,existing]};
        var reuse=AutoSplit.Find(two,src,plan).Single();
        var kept=AutoSplit.Apply(two,notes,nextNoteId,AssistSources(),original,[(reuse,0,0)]);
        check(!reuse.New && kept.State.Candidates.Length==2 && kept.State.Candidates.Last().Lane==4 &&
            kept.State.Candidates.Last().Id==100 && kept.State.Candidates.First().Cut.End==kept.State.Candidates.Last().Cut.Start,"existing B preserved");
        check(AutoSplit.Find(two with{Candidates=[p.Original,existing with{Edited=true}]},src,plan).Single().Protected,"manual protection");
        var pending=AutoSplit.Apply(assist,notes,nextNoteId,AssistSources(),original,[(p,0,0)]);
        check(pending.State.Candidates.Single(n=>n.Id==p.B.Id).Lane==0 && pending.Notes.Length==0,"unassigned pending");
        using var review=new SplitReview(pairs,stem,.2f);
        review.Shown+=async(_,_)=>{
            try{await review.Exercise(folder);}
            finally{review.Close();}
        };
        review.ShowDialog(this);
        var batch=AutoSplit.Apply(assist,notes,nextNoteId,AssistSources(),original,review.Choices);
        await ApplyAssistAsync(batch.State,chart:batch.Notes,newId:batch.NextId);
        check(notes.Length==2 && notes[0].Lane==2 && notes[1].Lane==6 && assist.Candidates.Length==4,"B KEY2 and manual SCRATCH");
        await TravelAssistAsync(true);check(notes.Length==0 && assist.Candidates.Length==2,"undo");
        await TravelAssistAsync(false);check(notes.Length==2 && assist.Candidates.Length==4,"redo");
        check(!AutoSplit.Find(assist,src,plan).Any(q=>q.Available),"no duplicate");
        var adopt=PrepareAdoption(pairs.Select(q=>q.Original.Id).ToHashSet());
        await ApplyAssistAsync(adopt.State,chart:adopt.Notes,newId:adopt.NextId);
        Refresh();CaptureControl(this,Path.Combine(folder,"chart.png"));
        var save=Path.Combine(folder,"test.ralproj.json");
        StudyJson.Save(save,StudyJson.RelativePaths(save,CaptureProject()));
        await RestoreProjectAsync(save);
        check(notes.Length==4 && mix!.Compare(original!.Extent).MaxAbsoluteError<1e-6,"reload reconstruction");
        var export=PrepareExport(true);
        var output=WebOutput.Write(folder,WebFormat.Zip,dir=>export(dir,default),r=>r.Path);
        WebOutput.WithFolder(output.Files.Zip!,dir=>{
            var package=PlayerPackage.ReadAndValidate(dir);
            check(package.Notes.Length==4 && package.KeySounds.Length==4 && package.Notes.Select(n=>n.SliceLengthSamples).Order().SequenceEqual(notes.Select(n=>n.Cut.Length).Order()),"ZIP lengths");
            return true;
        });
    }
}
