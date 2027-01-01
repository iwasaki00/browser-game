using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task OnsetTestAsync(string folder)
    {
        var lines=new List<string>();
        string At(string name)=>Path.Combine(folder,name);
        void Log(string line){lines.Add(line);File.WriteAllLines(At("results.txt"),lines);}
        void Check(bool pass,string message)
        {
            if(!pass)throw new Exception(message);
            Log("PASS "+message);
        }
        void Inspect(string kind,AudioTrack t,StemSpec spec,AssistState state,AssistOptions opt)
        {
            var src=new AlignedTarget(t,t.Extent,0);
            var plan=OnsetPlan.Create(state,src,spec,opt,state.Grid,120);
            var result=plan.Apply(state,t);
            var current=result.Candidates.ToDictionary(n=>n.Id);
            Check(state.Candidates.All(n=>current[n.Id].Lane==n.Lane && current[n.Id].Judge==n.Judge && current[n.Id].Status==n.Status &&
                (!n.Edited && !n.ManualCreated && n.Status==CandidateStatus.Pending && n.Lane!=6 || current[n.Id]==n)),kind+" state and manual protection");
            Check(OnsetPlan.Create(result,src,spec,opt,state.Grid,120).Apply(result,t)==result,kind+" idempotent");
            Log($"{kind} actual A={plan.Rows.Count(r=>r.Cross)} C-in-cut={plan.Rows.Count(r=>r.Rejected!=null)} protected={plan.Rows.Count(r=>r.Locked)} trimmed={plan.Rows.Count(r=>!r.Locked&&r.Trim)} weak-add={plan.Rows.Count(r=>r.Weak)}");
            File.WriteAllLines(At(kind+"-diagnosis.csv"),new[]{"id,source,onset_s,start_s,end_s,proposed_end_s,next_gap_ms,strength,cross,weak,rejected_frame,protected,reason"}.Concat(plan.Rows.Select(r=>
                FormattableString.Invariant($"{r.Before.Id},{kind},{t.MsFromFrames(r.Before.Onset)/1000:F6},{t.MsFromFrames(r.Before.Cut.Start)/1000:F6},{t.MsFromFrames(r.Before.Cut.End)/1000:F6},{t.MsFromFrames(r.After.Cut.End)/1000:F6},{(r.Next is int at?t.MsFromFrames(at-r.Before.Onset):(double?)null):F3},{r.Before.Strength:F6},{r.Cross},{r.Weak},{r.Rejected},{r.Locked},{r.Reason}"))),System.Text.Encoding.UTF8);
            using var dialog=new OnsetDialog(plan,new(spec,t,src),.4f);
            dialog.Shown+=(_,_)=>dialog.BeginInvoke(()=> {
                try
                {
                    void Shot(string name,int mode,bool change)
                    {
                        dialog.SelectExample(mode,change);
                        dialog.Refresh();CaptureControl(dialog,At(name+".png"));
                    }
                    if(kind=="RealBass"){Shot("diagnosis",1,false);Shot("comparison",5,true);}
                    if(kind=="Tail"){Shot("before",2,false);Shot("after",2,true);}
                    if(kind=="Quiet")Shot("recovered",3,true);
                }
                finally{dialog.Close();}
            });
            if(kind is "RealBass" or "Tail" or "Quiet")dialog.ShowDialog(this);
        }
        const int rate=48000;
        foreach(string kind in new[]{"Bass","Drums","Quiet","Tail","Sustain","Simultaneous","Silence","Noise","Fade","Pulse"})
        {
            var x=new float[rate];
            void Tone(int start,int length,double hz,double level,double decay=0)
            {
                for(int i=0;i<length*48;i++)
                    x[start*48+i]+=(float)(level*Math.Sin(2*Math.PI*hz*i/rate)*Math.Exp(-decay*i/rate));
            }
            int[] truth=kind switch{"Bass"=>[200,372],"Drums"=>[200,240],"Quiet" or "Tail"=>[200,400],"Silence" or "Noise" or "Fade"=>[],_=>[200]};
            switch(kind)
            {
                case "Bass":Tone(200,172,110,.46,9);Tone(372,230,147,.5,8);break;
                case "Drums":Tone(200,18,1200,.5,65);Tone(240,18,1900,.35,65);break;
                case "Quiet":Tone(200,70,440,.65);Tone(400,60,880,.035);break;
                case "Tail":Tone(200,360,220,.6,12);Tone(400,80,880,.45);break;
                case "Sustain":Tone(200,670,110,.5);break;
                case "Simultaneous":Tone(200,240,220,.33);Tone(200,170,660,.22);break;
                case "Noise":var rng=new Random(21);for(int i=0;i<x.Length;i++)x[i]=(float)(.003*(rng.NextDouble()-.5));break;
                case "Fade":Tone(0,1000,440,.4);for(int i=0;i<x.Length;i++)x[i]*=(float)Math.Pow(Math.Sin(Math.PI*i/rate),2);break;
                case "Pulse":Tone(200,2,2000,.6);break;
            }
            var path=At(kind+".wav");
            WaveFiles.WritePcm16(path,new(kind,rate,1,x),1);
            Compare(kind,WaveFiles.Read(path),truth,kind=="Bass"?"ベース":kind=="Drums"?"ドラム":"その他");
        }
        if(Environment.GetEnvironmentVariable("RAL_ONSET_PROJECT") is {} file)
        {
            string hash=WebReplay.Fingerprint(file);
            var p=StudyJson.ReadProject(file);
            foreach(var s in p.Stems??[])
            {
                var cat=string.IsNullOrEmpty(s.Category)?StemWorkflow.Guess(s.Name):s.Category;
                if(cat is not ("ベース" or "ドラム"))continue;
                var path=StudyJson.ResolvePath(file,s.Path)!;
                var before=WebReplay.Fingerprint(path);
                var track=WaveFiles.Read(path);
                if(track.Rate!=p.Rate || track.Frames!=p.Frames || s.OffsetMs!=0)throw new Exception("alignment required");
                var kind=cat=="ドラム"?"RealDrums":"RealBass";
                Compare(kind,track,null,cat);
                Inspect(kind,track,s,p.ChartAssist!,p.ChartAssist!.Runs.LastOrDefault(r=>r.SourceId==s.Id)?.Options??new(track.Extent));
                if(before!=WebReplay.Fingerprint(path))throw new Exception("source hash");
            }
            if(hash!=WebReplay.Fingerprint(file))throw new Exception("project hash");
            Log("real source + project hashes unchanged");
        }
        File.Copy(At("Tail.wav"),At("reference.wav"),true);
        await LoadWavAsync(At("reference.wav"),false);
        await RegisterWavsAsync([At("Tail.wav")]);
        var stem=stems.Single();
        var plan=OnsetPlan.Create(assist,stem.Aligned!,stem.Spec,new(original!.Extent),assist.Grid,120);
        var length=plan.Rows[0].After.Cut.Length;
        await ApplyAssistAsync(plan.Apply(assist,original));
        Check(assist.Candidates.Length==2 && plan.Rows[0].Trim && assist.Candidates.First().Cut.Length==length,"preview applied");
        await TravelAssistAsync(true);
        Check(assist.Candidates.Length==0,"preview undo");
        await TravelAssistAsync(false);
        Check(assist.Candidates.Length==2 && assist.Candidates.First().Cut.Length==length,"preview redo");
        var next=PrepareAdoption(assist.Candidates.Select(n=>n.Id).ToHashSet());
        await ApplyAssistAsync(next.State,chart:next.Notes,newId:next.NextId);
        var save=At("review.ralproj.json");
        StudyJson.Save(save,StudyJson.RelativePaths(save,CaptureProject()));
        await RestoreProjectAsync(save);
        Check(notes.Length==2 && mix!.Compare(original!.Extent).MaxAbsoluteError<1e-6,"review reload and reconstruction");
        var export=PrepareExport(true);
        var output=WebOutput.Write(folder,WebFormat.Zip,dir=>export(dir,default),r=>r.Path);
        WebOutput.WithFolder(output.Files.Zip!,dir=>{
            var package=PlayerPackage.ReadAndValidate(dir);
            Check(package.Notes.Length==2 && package.KeySounds.Length==2 && package.Notes.First().SliceLengthSamples==length,"review ZIP frames "+length);
            return true;
        });

        void Compare(string kind,AudioTrack t,int[]? truth,string cat)
        {
            var src=new AlignedTarget(t,t.Extent,0);
            var opt=new AssistOptions(t.Extent);
            if(kind is "Quiet" or "Tail")
            {
                var run=new AnalysisRun(1,kind,0,opt,DateTimeOffset.Now,0);
                var old=ChartAssist.Merge(AssistState.Empty,run,ChartAssist.Detect(src,kind,opt,new(),120),t.Rate);
                Inspect(kind,t,new(kind,kind,kind+".wav","test",null,Category:cat),old,opt);
            }
            foreach(bool improved in new[]{false,true})
            {
                NoteCandidate[] Run()=>improved?OnsetReview.Analyze(src,kind,opt,new(),120,cat).Improved:ChartAssist.Detect(src,kind,opt,new(),120);
                var result=Run();
                var times=new List<double>();long allocated=0;
                for(int i=0;i<5;i++)
                {
                    long mem=GC.GetAllocatedBytesForCurrentThread();
                    var start=Stopwatch.GetTimestamp();
                    result=Run();
                    times.Add(Stopwatch.GetElapsedTime(start).TotalMilliseconds);
                    allocated+=GC.GetAllocatedBytesForCurrentThread()-mem;
                }
                var name=kind+(improved?"-new":"-old");
                if(kind is "Bass" or "Tail" or "Drums" or "Quiet")
                {
                    var key=ChartAssist.Preview(t,result[0]);
                    WaveFiles.WritePcm16(At(name+"-key.wav"),key,1);
                    var beyond=key.Samples.Skip(t.FramesFromMs(truth![1])-result[0].Cut.Start).Select(Math.Abs).DefaultIfEmpty().Max();
                    Log($"{name} first key peak after true second={beyond:F5}");
                    if(kind is "Tail" or "Bass")Check(improved?beyond==0:beyond>.1,name+" actual PCM");
                    if(kind=="Quiet"&&improved)Check(result.Length==2,"quiet hit recovered");
                    if(kind=="Drums")Check(ChartAssist.Detect(src,kind,opt with{MinGapMs=30},new(),120).Length==2,"40ms pair retained at 30ms minimum");
                }
                if(kind=="Sustain" && improved)
                {
                    var a=result.Single();
                    Check(OnsetReview.ProtectTail(t,a,a with{Onset=t.FramesFromMs(360)},"ベース").Cut==a.Cut,"sustained bass retained");
                    Check(ChartAssist.Detect(src,kind,opt with{Cycle=[6]},new(),120).All(n=>n.Lane!=6),"no automatic SCRATCH");
                }
                var left=result.ToList();var errors=new List<double>();
                foreach(int ms in truth??[])
                {
                    var chosen=left.MinBy(n=>Math.Abs(t.MsFromFrames(n.Onset)-ms));
                    if(chosen!=null && Math.Abs(t.MsFromFrames(chosen.Onset)-ms)<=20)
                    {left.Remove(chosen);errors.Add(Math.Abs(t.MsFromFrames(chosen.Onset)-ms));}
                }
                string score=truth==null?$"medianMs={times.Order().ElementAt(2):F2} allocBytes={allocated/5}":
                    $"TP={errors.Count} FN={truth.Length-errors.Count} FP={left.Count} errorSumMs={errors.Sum():F4} times="+string.Join(",",result.Select(n=>t.MsFromFrames(n.Onset).ToString("F3")));
                var evidence=OnsetReview.Analyze(src,kind,opt,new(),120,cat).Evidence;
                Log($"{name} weak={evidence.Weak.Count} gapReject={evidence.Suppressed.Count} n={result.Length} overlaps={result.Count(n=>n.Overlap)} {score}");
                File.WriteAllLines(At(name+".csv"),new[]{"index,onset,start,end,nextGapMs,strength,overlap"}.Concat(result.Select((n,i)=>FormattableString.Invariant($"{i+1},{n.Onset},{n.Cut.Start},{n.Cut.End},{(i+1==result.Length?0:t.MsFromFrames(result[i+1].Onset-n.Onset)):F3},{n.Strength:F6},{n.Overlap}"))));
            }
        }
    }
}
