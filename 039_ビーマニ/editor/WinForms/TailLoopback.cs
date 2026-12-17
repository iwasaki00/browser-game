using NAudio.Wave;

namespace RhythmAudioLab.Editor;

// QA only. Persist measurements, never the device mix.
internal static class TailLoopback
{
    public static async Task<object> MeasureAsync(AudioTrack expected, Func<Task> play)
    {
        using var data=new MemoryStream();
        using var capture=new WasapiLoopbackCapture();
        var stopped=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        capture.DataAvailable+=(_,e)=> { if(data.Length<8_000_000) data.Write(e.Buffer,0,e.BytesRecorded); };
        capture.RecordingStopped+=(_,e)=> { if(e.Exception!=null) stopped.TrySetException(e.Exception); else stopped.TrySetResult(); };
        capture.StartRecording();
        try { await play(); }
        finally { capture.StopRecording(); await stopped.Task.WaitAsync(TimeSpan.FromSeconds(4)); }
        var format=capture.WaveFormat;
        int count=(int)data.Length/format.BlockAlign;
        if(count==0) throw new InvalidOperationException("ループバックのデータがありません。");
        var bytes=data.ToArray();
        return await Task.Run(()=>new { format=format.ToString(), frames=count,
            channels=Enumerable.Range(0,Math.Min(2,Math.Min(format.Channels,expected.Channels)))
                .Select(ch=>Compare(bytes,format,expected,ch)).ToArray() });
    }

    private static object Compare(byte[] data,WaveFormat fmt,AudioTrack source,int ch)
    {
        int rate=fmt.SampleRate;
        var signal=new float[data.Length/fmt.BlockAlign];
        for(int i=0;i<signal.Length;i++)
        {
            int offset=i*fmt.BlockAlign+ch*fmt.BitsPerSample/8;
            signal[i]=fmt.BitsPerSample switch {
                16=>BitConverter.ToInt16(data,offset)/32768f,
                32 when fmt.Encoding==WaveFormatEncoding.Pcm=>BitConverter.ToInt32(data,offset)/2147483648f,
                32=>BitConverter.ToSingle(data,offset),
                _=>throw new InvalidOperationException("未対応のループバック形式")
            };
        }
        var reference=new double[PreviewAudio.MapFrame(source.Frames,source.Rate,rate)];
        int peak=0;
        for(int i=0;i<reference.Length;i++)
        {
            double position=i*(double)source.Rate/rate;
            int k=(int)position;
            var a=source.Samples[Math.Min(k,source.Frames-1)*source.Channels+ch];
            var b=source.Samples[Math.Min(k+1,source.Frames-1)*source.Channels+ch];
            reference[i]=a+(b-a)*(position-k);
            if(Math.Abs(reference[i])>Math.Abs(reference[peak])) peak=i;
        }
        // Loopback may omit silent packets before or after the key. Require the
        // entire sounding range plus 5 ms at each end, not all 250 ms of padding.
        int trim=rate*85/1000;
        reference=reference[trim..^(rate*155/1000)];
        peak-=trim;
        int radius=rate/200;
        int start=Math.Max(0,peak-radius), end=Math.Min(reference.Length,peak+radius);
        double best=0, power=0;
        for(int i=start;i<end;i++) power+=reference[i]*reference[i];
        int lag=0;
        for(int offset=0;offset<=signal.Length-reference.Length;offset++)
        {
            double sum=0, norm=0;
            for(int i=start;i<end;i++)
            {
                double y=signal[i+offset];
                sum+=reference[i]*y;
                norm+=y*y;
            }
            double score=norm*power>0 ? sum/Math.Sqrt(norm*power) : 0;
            if(score>best) { best=score; lag=offset; }
        }
        if(best<.55) return new { ch,matched=false,peakCorrelation=best };
        double cross=0, xx=0, yy=0;
        for(int i=0;i<reference.Length;i++)
        {
            double y=signal[lag+i];
            cross+=reference[i]*y; xx+=reference[i]*reference[i]; yy+=y*y;
        }
        double gain=cross/xx, error=0, max=0;
        int worst=0;
        for(int i=0;i<reference.Length;i++)
        {
            double diff=Math.Abs(signal[i+lag]-reference[i]*gain);
            error+=diff*diff;
            if(diff>max) { max=diff; worst=i; }
        }
        return new { ch, matched=true, alignedFrame=lag, gain, correlation=cross/Math.Sqrt(xx*yy),
            residualRms=Math.Sqrt(error/reference.Length), maxResidual=max, worstMsFromKey=worst*1000d/rate-5 };
    }
}
