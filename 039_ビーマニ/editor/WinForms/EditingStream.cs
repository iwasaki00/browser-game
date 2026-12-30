using NAudio.Wave;

namespace RhythmAudioLab.Editor;

// All timing is relative to submitted PCM after device priming. No accumulated rounding.
internal sealed class EditingStream : ISampleProvider
{
    internal static readonly double[] Rates = [.25, .30, .40, .50, .75, 1, 1.25, 1.50];
    internal static void Populate(ComboBox box,double initial)
    {
        foreach(var value in Rates) box.Items.Add(value.ToString("0.00",System.Globalization.CultureInfo.InvariantCulture)+"×");
        box.SelectedIndex=Array.IndexOf(Rates,initial);
    }

    readonly AudioTrack track;
    readonly FrameRange range;
    readonly double speed;
    readonly bool loop;
    readonly int hop, channels, fade;
    readonly float[]? grain;
    bool first = true;
    long position, clipped;
    readonly long initial;
    volatile float gain;
    public long Length { get; }
    public WaveFormat WaveFormat { get; }
    public long Clamped => Interlocked.Read(ref clipped);
    public void SetGain(float value) => gain = value;
    public int FrameAt(long elapsed)
    {
        long played=initial+elapsed;
        return range.Start + (int)Math.Min(range.Length,
        !loop && played >= Length ? range.Length : Math.Floor(played % Length * speed));
    }

    public EditingStream(AudioTrack track, FrameRange range, float gain, double speed, bool preserve, bool loop, int? seek=null)
    {
        range.Validate(track.Frames);
        if (!(speed >= .25 && speed <= 1.5)) throw new ArgumentOutOfRangeException(nameof(speed));
        this.track = track;
        this.range = range;
        this.speed = speed;
        this.loop = loop;
        this.gain = gain;
        channels = track.Channels;
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(track.Rate, channels);
        Length = (long)Math.Ceiling(range.Length / speed);
        if (seek is int at && at>=range.Start && at<range.End)
            position=initial=(long)Math.Ceiling((at-range.Start)/speed);
        fade = (int)Math.Min(Length / 2, track.FramesFromMs(2));
        hop = Math.Max(1,track.FramesFromMs(16));
        if (preserve && speed != 1) grain = new float[2 * hop * channels];
    }

    // Waveform similarity overlap-add. A shared offset keeps stereo channels aligned.
    // Search around the absolute source position, never around the previous match.
    private void PrepareGrain()
    {
        var data = grain!;
        var start = FrameAt(position-position%hop-initial);
        var samples = track.Samples;
        int size = hop * channels;
        int readAt=start;
        if (!first)
        {
            Array.Copy(data,size,data,0,size);
            var radius = track.FramesFromMs(6);
            double best = double.NegativeInfinity;
            for (int x=Math.Max(range.Start,start-radius); x<=Math.Min(range.End-hop,start+radius); x+=2)
            {
                double dot=0, energy=1e-10;
                for(int j=0;j<size;j+=8*channels)
                {
                    float v = samples[x*channels+j];
                    dot += data[j]*v;
                    energy += v*v;
                }
                double score = dot / Math.Sqrt(energy);
                if (score > best) { best=score; readAt=x; }
            }
            if (double.IsFinite(best)) start=readAt;
        }
        for(int i=0;i<2*hop;i++)
        {
            float weight = first || i>=hop ? 1 : i/(float)hop;
            for(int c=0;c<channels;c++)
            {
                int j=i*channels+c;
                float input = start+i<range.End ? samples[(start+i)*channels+c] : 0;
                data[j] = weight*input + (1-weight)*data[j];
            }
        }
        first=false;
    }

    public int Read(float[] buffer,int offset,int count)
    {
        int written=0;
        while(written+channels<=count)
        {
            if(position==Length)
            {
                if(!loop) break;
                position=0; first=true;
            }
            int phase=(int)(position%hop);
            if(grain!=null && (first || phase==0)) PrepareGrain();
            double index=position*speed;
            int a=range.Start+(int)index,b=Math.Min(a+1,range.End-1);
            float f=(float)(index-(int)index);
            long edge=Length-1-position;
            if(loop || range.Start>0) edge=Math.Min(position,edge);
            float volume=gain*(edge<fade ? edge/(float)fade : 1);
            for(int c=0;c<channels;c++)
            {
                float v=grain!=null ? grain[phase*channels+c] :
                    track.Samples[a*channels+c]*(1-f)+track.Samples[b*channels+c]*f;
                v*=volume;
                if(Math.Abs(v)>1) Interlocked.Increment(ref clipped);
                buffer[offset+written++]=Math.Clamp(v,-1,1);
            }
            position++;
        }
        return written;
    }
}
