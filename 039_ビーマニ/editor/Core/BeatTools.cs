namespace RhythmAudioLab;

public enum Meter { Four, Three, Compound }

public static class BeatTools
{
    // BPM is always expressed in quarter notes. 6/8 has two dotted-quarter pulses.
    public static int Quarters(this Meter meter) => meter == Meter.Four ? 4 : 3;
    public static int Pulses(this Meter meter) => meter == Meter.Compound ? 2 : meter.Quarters();
    public static double Pulse(this Meter meter) => meter == Meter.Compound ? 1.5 : 1;
    public static decimal? Tap(IEnumerable<double> seconds, Meter meter)
    {
        var stamps = seconds.TakeLast(8).ToArray();
        if (stamps.Length < 4) return null;
        var gaps = stamps.Zip(stamps.Skip(1), (a,b) => b-a).Order().ToArray();
        var median = gaps[gaps.Length/2];
        var good = gaps.Where(g => g is >= .18 and <= 2 && Math.Abs(g-median) <= .18*median).ToArray();
        return good.Length < Math.Max(3, gaps.Length/2+1) ? null :
            Math.Round((decimal)(60 * meter.Pulse()/good.Average()), 2);
    }

    public sealed record Estimate(decimal Bpm, int Origin, double Correlation, double Margin)
    {
        public bool Weak => Correlation < .32 || Margin < .025;
    }

    public static AudioTrack WithClicks(AudioTrack original, ArrangementOptions options)
    {
        // Mix into a temporary buffer. Positions are rounded independently to avoid drift.
        var samples=(float[])original.Samples.Clone();
        double step=60d*original.Rate*options.Meter.Pulse()/(double)options.Bpm;
        int length=Math.Max(1,original.Rate/40);
        for(int beat=(int)Math.Ceiling(-options.Origin/step); ;beat++)
        {
            int at=(int)Math.Round(options.Origin+beat*step);
            if(at>=original.Frames) break;
            double hz=beat%options.Meter.Pulses()==0 ? 1320 : 880;
            for(int i=0;i<length && at+i<original.Frames;i++)
            {
                float click=(float)(.14*Math.Sin(2*Math.PI*hz*i/original.Rate)*Math.Exp(-6d*i/length));
                for(int ch=0;ch<original.Channels;ch++)
                {
                    int index=(at+i)*original.Channels+ch;
                    samples[index]=Math.Clamp(samples[index]+click,-1,1);
                }
            }
        }
        return original with { Samples=samples };
    }

    public static Estimate? Analyze(AudioTrack audio)
    {
        const int hz = 200;
        var rises = new double[(int)((long)audio.Frames*hz/audio.Rate)];
        if (rises.Length < 4*hz) return null;
        double prev = 0;
        for (int i=0; i<rises.Length; i++)
        {
            int from = (int)((long)i*audio.Rate/hz)*audio.Channels;
            int to = (int)((long)(i+1)*audio.Rate/hz)*audio.Channels;
            double sum=0;
            for (int s=from;s<to;s++) sum+=audio.Samples[s]*audio.Samples[s];
            double level=Math.Sqrt(sum/Math.Max(1,to-from));
            rises[i]=Math.Max(0,level-prev);
            prev=level;
        }
        // Smooth over 25 ms before measuring the normalized lag correlation.
        var envelope=new double[rises.Length];
        for(int i=2;i<rises.Length-2;i++)
            envelope[i]=rises[i-2]+2*rises[i-1]+3*rises[i]+2*rises[i+1]+rises[i+2];
        double mean=envelope.Average();
        if(mean<1e-6) return null;
        for(int i=0;i<envelope.Length;i++) envelope[i]-=mean;
        double Score(int lag)
        {
            double cross=0,a=0,b=0;
            for(int i=lag;i<envelope.Length;i++)
            {
                var x=envelope[i]; var y=envelope[i-lag];
                cross+=x*y; a+=x*x; b+=y*y;
            }
            return cross/Math.Sqrt(a*b+1e-15);
        }
        var scores=Enumerable.Range(60,141).ToDictionary(k=>k,Score);
        var best=scores.OrderByDescending(k=>k.Value).First();
        if(best.Value<.04) return null;
        var rival=scores.Where(k=>Math.Abs(k.Key-best.Key)>5).Max(k=>k.Value);
        // Refine the period over several beats, so rounding to one hop does not accumulate.
        double period=best.Key;
        int multiple=Math.Min(12,envelope.Length/(3*best.Key));
        if(multiple>=2)
        {
            int lag=Enumerable.Range(best.Key*multiple-multiple,2*multiple+1).MaxBy(Score);
            if(Score(lag)>best.Value*.5) period=(double)lag/multiple;
        }
        var phase=new double[(int)Math.Ceiling(period)];
        for(int i=0;i<envelope.Length;i++) phase[(int)(i%period)]+=envelope[i];
        int peak=Array.IndexOf(phase,phase.Max());
        return new(Math.Round((decimal)(60*hz/period),2),(int)Math.Round(peak*audio.Rate/(double)hz),best.Value,best.Value-rival);
    }
}
