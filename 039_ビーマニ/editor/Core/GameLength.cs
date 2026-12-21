namespace RhythmAudioLab;

public enum FadeCurve { Linear, Smooth, Fast }

// All endpoints are original WAV frames. End is exclusive. Null means legacy rendering.
public sealed record GameLength(int Start, int End, int FadeIn = 0, int FadeOut = 0, FadeCurve Curve = FadeCurve.Linear)
{
    [System.Text.Json.Serialization.JsonIgnore]
    public int Frames => End - Start;

    public GameLength? Checked(long total)
    {
        if (Start < 0 || End <= Start || End > total || FadeIn < 0 || FadeOut < 0 ||
            (long)FadeIn + FadeOut > Frames || !Enum.IsDefined(Curve))
            throw new InvalidDataException("開始と終了を原曲の中に設定し、フェードの合計を使用時間以内にしてください。");
        return Start == 0 && End == total && FadeIn == 0 && FadeOut == 0 ? null : this;
    }

    public float Gain(int absolute)
    {
        if (absolute < Start || absolute >= End) return 0;
        int head = absolute - Start, tail = End - 1 - absolute;
        if (head >= FadeIn && tail >= FadeOut) return 1;
        float x = head < FadeIn ? head / (float)Math.Max(1, FadeIn - 1) : tail / (float)Math.Max(1, FadeOut - 1);
        return Curve switch { FadeCurve.Smooth => x*x*(3-2*x), FadeCurve.Fast => x*x, _ => x };
    }

    // Only apply to owned output buffers, never to section cache entries.
    internal void Envelope(AudioTrack audio, int absolute)
    {
        for (int i=0; i<audio.Frames; i++)
        {
            float gain = Gain(absolute+i);
            if (gain == 1) continue;
            for (int ch=0; ch<audio.Channels; ch++) audio.Samples[i*audio.Channels+ch] *= gain;
        }
    }

    // Only attenuate a shifted voice where the actual envelope is quieter
    // than the one already baked into its WAV. Never amplify a quiet key.
    public float VoiceGain(int frame,int? bakedFrame)
    {
        float wanted=Gain(frame);
        float baked=bakedFrame is int b?Gain(b):1;
        return wanted>=baked?1:wanted/baked;
    }

    // Keep only the most recent assignment per lane. These are free sounds, never chart notes.
    internal static NoteClip[] Carry(IEnumerable<NoteClip> clips,int start,int duration) =>
        clips.Where(c=>c.Note.Start<start && c.HasAssignedAudio).GroupBy(c=>c.Note.Lane)
            .SelectMany(group=>{int last=group.Max(c=>c.Note.Start);return group.Where(c=>c.Note.Start==last);})
            .OrderBy(c=>c.Note.Id).Select(c=>c with {
                Note=c.Note with {Start=-1, TimingOffset=0, CutStart=0,Length=Math.Min(duration,c.Audio.Frames)},
                Audio=c.Audio.Frames<=duration?c.Audio:c.Audio with {Samples=c.Audio.Samples[..(duration*c.Audio.Channels)]}
            }).ToArray();

    internal NoteClip Crop(NoteClip clip, int first, int limit)
    {
        var note=clip.Note;
        int skip=Math.Max(0,first-Math.Min(note.Cut.Start,note.PlaybackStart));
        int length=Math.Min(note.Length,limit-Math.Max(note.Cut.Start,note.PlaybackStart))-skip;
        if(length<=0) throw new InvalidDataException($"ノート #{note.Id} の切り抜きまたは発音が範囲外です。曲尺を広げてください。");
        int at=note.PlaybackStart+skip;
        var audio=clip.Audio with { Samples=clip.Audio.Samples.AsSpan(skip*clip.Audio.Channels,length*clip.Audio.Channels).ToArray() };
        Envelope(audio,at);
        return clip with { Audio=audio, Note=note with { Start=note.Start-first, TimingOffset=note.TimingOffset+skip,
            CutStart=note.Cut.Start+skip-first, Length=length } };
    }

    public Reconstruction Render(Reconstruction mix, int offset=0)
    {
        int first=Math.Max(Start,offset), limit=Math.Min(End,offset+mix.Original.Frames);
        if(first>=limit) throw new InvalidDataException("編集中の区間はゲーム使用範囲外です。別の区間を選択してください。");
        int frames=limit-first, channels=mix.Original.Channels;
        var source=mix.Original with {Samples=mix.Original.Samples.AsSpan((first-offset)*channels,frames*channels).ToArray()};
        Envelope(source,first);
        var clips=new List<NoteClip>();
        var bed=source with {Name="background",Samples=(float[])source.Samples.Clone()};
        foreach(var c in mix.Clips)
        {
            var n=c.Note;
            if(n.Start+offset<first || n.Start+offset>=limit) continue;
            var clip=Crop(c with {Note=n with {Start=n.Start+offset,CutStart=n.Cut.Start+offset}},first,limit);
            clips.Add(clip);
            // Paired subtraction at the actual scheduled sample, even for a pre-roll or timing correction.
            Mix(bed,clip,-1);
        }
        var auto=bed with {Name="auto",Samples=(float[])bed.Samples.Clone()};
        foreach(var c in clips) Mix(auto,c,1);
        return mix with {Original=source,Background=bed,Auto=auto,Clips=clips,
            InitialKeys=Carry(mix.Clips,first-offset,frames), GameLength=this, GameOrigin=first};
        void Mix(AudioTrack track,NoteClip c,int sign)
        {
            int at=c.Note.PlaybackStart*channels;
            for(int i=0;i<c.Audio.Samples.Length;i++) track.Samples[at+i]+=sign*c.Audio.Samples[i];
        }
    }

    public SectionMetadata Trim(SectionMetadata section) => section with {
        StartSample=Math.Max(Start,section.StartSample),EndSample=Math.Min(End,section.EndSample) };
}
