namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task SpeedTestAsync(string folder)
    {
        const int rate=48000;
        var track=new AudioTrack("tone",rate,1,Enumerable.Range(0,rate).Select(i=>(float)(.1*Math.Sin(i*2*Math.PI*440/rate))).ToArray());
        var log=new List<string>();
        foreach(double speed in EditingStream.Rates)
        foreach(bool pitch in new[]{true,false})
        {
            var stream=new EditingStream(track,track.Extent,1,speed,pitch,false);
            var pcm=new float[4*rate+10];
            int n=stream.Read(pcm,0,pcm.Length);
            int crossings=Enumerable.Range(1,n-1).Count(i=>pcm[i]>0 && pcm[i-1]<=0);
            double hz=crossings*rate/(double)n;
            log.Add($"{speed} preserve={pitch} frames={n} Hz={hz:F2}");
            if(Math.Abs(hz-440*(pitch?1:speed))>10 || n!=rate/speed || stream.FrameAt(n/2)!=rate/2)
                throw new Exception(log.Last());
        }
        foreach(double speed in EditingStream.Rates)
        {
            float[] pulse=new float[rate];
            for(int i=rate/2;i<rate/2+960;i++) pulse[i]=.4f;
            var src=new EditingStream(new("pulse",rate,1,pulse),track.Extent,1,speed,true,false);
            var pcm=new float[4*rate];
            src.Read(pcm,0,pcm.Length);
            int onset=Array.FindIndex(pcm,x=>x>.1);
            int delta=src.FrameAt(Math.Max(0,onset))-rate/2;
            log.Add($"{speed} transient deviation {delta/48d:F2} ms");
            if(onset<0 || Math.Abs(delta)>rate*.03) throw new Exception(log.Last());
        }
        Size=new(1366,850);
        await UseDemoAsync();
        ShowAssistPanel(stemId:"demo",vertical:true);
        await Task.Delay(250);
        await assistPanel!.CheckSpeed(folder,log);
        File.WriteAllLines(Path.Combine(folder,"check.txt"),log);
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task CheckSpeed(string folder,List<string> log)
        {
            var audio=editor.output;
            async Task Wait(Func<bool> check)
            {
                for(int i=0;i<250;i++) {if(check())return;await Task.Delay(12);}
                throw new Exception(editor.status.Text+" "+audio.Frame);
            }
            foreach(double factor in new[]{.30,.40})
            foreach(bool keep in new[]{true,false})
            {
                speedBox.SelectedIndex=Array.IndexOf(EditingStream.Rates,factor);
                preservePitch.Checked=keep;
                log.Add($"chart {Speed} pitch={keep}");
                File.WriteAllLines(Path.Combine(folder,"check.txt"),log);
                waveLoop.Checked=true;
                chartLoop.Checked=true;
                int rate=raw!.Rate;
                editor.wave.Select(new(rate,rate+rate/4),true);
                await Task.Delay(150);
                CaptureControl(editor,Path.Combine(folder,"speed.png"));
                await PlayChartAsync(0);
                await Wait(()=>audio.Frame>rate+rate/12);
                var from=audio.Frame!.Value;
                var watch=System.Diagnostics.Stopwatch.StartNew();
                await Wait(()=>audio.Frame>from+rate/10);
                double observed=(audio.Frame!.Value-from)/(double)rate/watch.Elapsed.TotalSeconds;
                log.Add($"device speed {observed:F3}");
                if(Math.Abs(observed-factor)>.06)throw new Exception("device clock");
                audio.TogglePause();
                await Task.Delay(80);
                int? paused=audio.Frame;
                await Task.Delay(120);
                if(audio.Frame!=paused)throw new Exception("pause");
                log.Add($"paused {paused} at {rate} Hz");
                CaptureControl(editor,Path.Combine(folder,"loop.png"));
                audio.TogglePause();
                for(int i=0;i<3;i++){
                    await Wait(()=>audio.Frame>rate+rate/6);
                    await Wait(()=>audio.Frame<rate+rate/12);
                    log.Add($"loop {i+1} frame={audio.Frame}");
                }
                await PlayChartAsync(seekFrame:rate+rate/8,paused:true);
                if(audio.Frame!=rate+rate/8)throw new Exception("seek "+audio.Frame);
                log.Add($"seek {audio.Frame}");
                StopChartPlayback();
                chartLoop.Checked=false;
            }
            speedBox.SelectedIndex=Array.IndexOf(EditingStream.Rates,1);
            await PlayChartAsync(0);
            await Wait(()=>editor.output.Frame>raw.Rate/12);
            log.Add($"normal {editor.output.Frame}");
            StopChartPlayback();
        }
    }
}
