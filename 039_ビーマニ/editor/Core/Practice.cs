using NAudio.Wave;

namespace RhythmAudioLab;

// Frames are on the editor's original timeline, including during a count-in.
public sealed record PracticeHit(int NoteId, int Lane, int JudgeFrame, int? InputFrame, int? ScheduledFrame,
    double? DeltaMs, string Grade);

public sealed class Practice : ISampleProvider
{
    public readonly FrameRange Range;
    public readonly NoteClip[] Notes;
    public readonly bool Auto;
    public readonly int Rate, First, End;
    public WaveFormat WaveFormat { get; }
    public int Combo { get; private set; }
    public int MaxCombo { get; private set; }
    public int Score { get; private set; }
    public int Cursor { get; private set; }
    public List<PracticeHit> Results { get; } = [];
    public Dictionary<int, PracticeHit> Used { get; } = [];
    public Dictionary<string,int> Counts { get; } = new() { ["PERFECT"]=0, ["GREAT"]=0, ["GOOD"]=0, ["BAD"]=0, ["MISS"]=0 };
    private readonly Reconstruction? mix;
    private readonly Action<float[],int,FrameRange>? readSong;
    private readonly int duration;
    private readonly float volume;
    private readonly GameLength? envelope;
    private readonly int origin;
    private readonly object gate = new();
    private readonly List<(NoteClip clip,int at)> voices = [];
    private readonly List<(NoteClip Clip,int At,float Gain)> extras = [];
    private readonly NoteClip[][] lanes;
    public bool FreeKeys { get; }
    public bool CanPlay => Notes.Length>0 || FreeKeys && lanes.Any(l=>l.Length>0 && l[0].Note.Start<Range.End);
    public List<WebReplay.Input> FreeInputs { get; } = [];
    public int FreeCount { get; private set; }
    public const int MaxFreeVoices=32;

    // Index the entire chart, including notes before the start of a practice range.
    private static NoteClip[][] Index(IEnumerable<NoteClip> clips) => Enumerable.Range(1,6)
        .Select(lane=>clips.Where(c=>c.Note.Lane==lane).OrderBy(c=>c.Note.Start).ThenBy(c=>c.Note.Id).ToArray()).ToArray();

    public ReadOnlySpan<NoteClip> Assigned(int lane,int frame)
    {
        if(lane is <1 or >6) return [];
        var list=lanes[lane-1];
        int lo=0,hi=list.Length;
        while(lo<hi)
        {
            int mid=(lo+hi)/2;
            if(list[mid].Note.Start<=frame) lo=mid+1; else hi=mid;
        }
        if(lo==0)return [];
        int first=lo-1;
        while(first>0 && list[first-1].Note.Start==list[lo-1].Note.Start) first--;
        return list.AsSpan(first,lo-first);
    }

    private static string Lane(int lane)=>lane==6?"SCRATCH":$"KEY{lane}";
    private void PlayFree(int lane,int frame)
    {
        if(!FreeKeys || frame<Range.Start || frame>=Range.End || lane is <1 or >6)return;
        var group=Assigned(lane,frame);
        var sounds=new List<WebReplay.FreeSound>();
        lock(gate)
        {
            int total=extras.Count+group.Length;
            // Keep layers together. Never steal a scored voice to admit a free hit.
            if(total<=MaxFreeVoices && next<Range.End && group.Length>0)
            {
                int at=Math.Max(frame,next);
                float gain=.70f/MathF.Sqrt(total);
                foreach(var clip in group)
                {
                    extras.Add((clip,at,gain));
                    sounds.Add(new(clip.Note.Id,at,$"key-{clip.Note.Id:D4}",gain));
                }
                FreeCount++;
            }
        }
        if(FreeInputs.Count<5000)
            FreeInputs.Add(new(Lane(lane),null,frame,frame,[],[],FreeSounds:sounds.ToArray(),ClockFrame:frame));
    }
    private int next;

    public Practice(Reconstruction snapshot, FrameRange range, bool auto, float gain, bool freeKeys=false)
    {
        mix = snapshot;
        envelope=snapshot.GameLength;
        origin=snapshot.GameOrigin;
        FreeKeys=freeKeys && !auto;
        lanes=Index(snapshot.InitialKeys.Concat(snapshot.Clips));
        duration=mix.Original.Frames;
        Range = range;
        range.Validate(mix.Original.Frames);
        Auto = auto;
        Rate = mix.Original.Rate;
        volume = Math.Clamp(gain,0,1);
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(Rate, mix.Original.Channels);
        Notes = mix.Clips.Where(InRange).OrderBy(c => c.Note.Start).ThenBy(c => c.Note.Id).ToArray();
        First = next = range.Start - Rate * 2;
        // Preserve the final attack and allow the last judgement window to close.
        End = range.End + Rate / 2;
        if (!auto)
            foreach (var c in mix.Clips.Where(c => !InRange(c) && c.Playback.Intersect(range).Length > 0))
                voices.Add((c,c.Note.PlaybackStart));
    }
    public Practice(PracticeSong song,bool auto,float gain,bool freeKeys=false, FrameRange? range=null)
    {
        FreeKeys=freeKeys && !auto;
        envelope=song.Length;
        origin=envelope?.Start??0;
        lanes=Index(song.InitialKeys.Concat(song.Clips));
        duration=song.Frames;
        Range=range??new(0,duration);
        Range.Validate(duration);
        Rate=song.Rate;
        Auto=auto;
        volume=Math.Clamp(gain,0,1);
        WaveFormat=WaveFormat.CreateIeeeFloatWaveFormat(Rate,song.Channels);
        Notes=song.Clips.Where(InRange).ToArray();
        First=next=Range.Start-2*Rate;
        End=Range.End+Rate/2;
        readSong=song.Reader(auto,Range.Start);
        if(!auto)
            foreach(var c in song.Clips.Where(c=>!InRange(c) && c.Playback.Intersect(Range).Length>0))
                voices.Add((c,c.Note.PlaybackStart));
    }

    private bool InRange(NoteClip c) => c.Note.Start >= Range.Start && c.Note.Start < Range.End;

    // Match player/game.js including BAD, equal-time layers and earliest tie break.
    public void Advance(int frame)
    {
        while (Cursor < Notes.Length)
        {
            var clip = Notes[Cursor];
            long elapsed = (frame - (long)clip.Note.Start) * 1000;
            if (Auto ? elapsed < 0 : elapsed <= 130L * Rate) break;
            Cursor++;
            if (!Used.ContainsKey(clip.Note.Id))
                Add(clip, null, Auto ? clip.Note.PlaybackStart : null, Auto ? 0 : null);
        }
    }

    public void Hit(int lane, int frame)
    {
        if (Auto || frame < 0 || frame < First || frame >= End || frame >= duration) return;
        Advance(frame);
        var target = Notes.Skip(Cursor).TakeWhile(c => (c.Note.Start - (long)frame)*1000 <= Rate*130L)
            .Where(c => c.Note.Lane == lane && !Used.ContainsKey(c.Note.Id)).MinBy(c => Math.Abs(c.Note.Start - frame));
        if (target is null) { PlayFree(lane,frame); return; }
        lock (gate)
        {
            if (next >= End) return;
            foreach (var c in Notes.Where(c => c.Note.Start == target.Note.Start && c.Note.Lane == lane && !Used.ContainsKey(c.Note.Id)))
            {
                // As on the Web, manual keys start at input, not at the auto playback offset.
                var at = Math.Max(Range.Start, next);
                voices.Add((c,at));
                Add(c,frame,at,(frame - c.Note.Start)*1000d/Rate);
            }
        }
    }

    private void Add(NoteClip clip, int? input, int? scheduled, double? delta)
    {
        var (grade, points) = Math.Abs(delta ?? double.PositiveInfinity) switch
        {
            <=25 => ("PERFECT",1000), <=50 => ("GREAT",800), <=85 => ("GOOD",500), <=130 => ("BAD",100), _ => ("MISS",0)
        };
        Score += points;
        Combo = points <= 100 ? 0 : Combo + 1;
        MaxCombo = Math.Max(Combo,MaxCombo);
        Counts[grade]++;
        var n = clip.Note;
        var result = new PracticeHit(n.Id,n.Lane,n.Start,input,scheduled,delta,grade);
        Used.Add(n.Id,result);
        Results.Add(result);
    }

    // No exported package exists here. v1 supports chart-only comparison without invented CRCs.
    public WebReplay.Take ManualTake(string title)
    {
        if (Auto || mix==null) throw new InvalidOperationException("単一区間の手動演奏を選んでください。");

        var chart=mix.Clips.Select(c=>new WebReplay.ChartPosition(c.Note.Id,Lane(c.Note.Lane),c.Note.Start,
            Math.Max(0,c.Note.PlaybackStart),$"key-{c.Note.Id:D4}",0,c.Playback.Intersect(mix.Original.Extent).Length,1)).ToArray();
        var hits=Results.Where(r=>r.InputFrame!=null).GroupBy(r=>(r.InputFrame,r.Lane,r.JudgeFrame))
            .Select(g=>new WebReplay.Input(Lane(g.Key.Lane),g.First().Grade,g.Key.InputFrame,g.Key.InputFrame,
                g.Where(h=>h.ScheduledFrame<mix.Original.Frames).Select(h=>new WebReplay.Sound(h.NoteId,h.ScheduledFrame!.Value)).ToArray(),
                g.Select(h=>h.NoteId).ToArray())).Concat(FreeInputs).OrderBy(i=>i.InputFrame).ToArray();
        return new("rhythm-audio-lab-input",1,title,"manual",2,Rate,mix.Original.Frames,0,null,chart,hits,
            [new("playing",Range.Start),new("stopped",Range.End)],Range.End,
            Results.Where(r=>r.Grade=="MISS").Select(r=>new WebReplay.Miss(r.NoteId)).ToArray(),
            Guid.NewGuid().ToString("N"),InputDevices:["keyboard"],Summary:new(Score,MaxCombo,Counts),StartFrame:Range.Start,FreeKeys:FreeKeys);
    }

    public int Read(float[] buffer, int offset, int count)
    {
        lock (gate)
        {
            int ch = WaveFormat.Channels, end = Math.Min(End,next + count/ch);
            int length = (end-next)*ch;
            if (length == 0) return 0;
            Array.Clear(buffer,offset,length);
            var span = Range.Intersect(new(next,end));
            if (span.Length > 0)
            {
                int dest=offset+(span.Start-next)*ch;
                if (mix is null) readSong!(buffer,dest,span);
                else Array.Copy((Auto ? mix.Auto : mix.Background).Samples,span.Start*ch,buffer,dest,span.Length*ch);
            }
            // Only allow the keys of this exercise to ring out beyond the practice boundary.
            if (Auto && end > Range.End)
                foreach (var c in Notes) Mix(c,c.Note.PlaybackStart,Range.End,End);
            foreach (var (clip, at) in voices) Mix(clip,at,Range.Start,InRange(clip) ? End : Range.End);
            voices.RemoveAll(v => v.at + v.clip.Audio.Frames <= end);
            foreach(var extra in extras) Mix(extra.Clip,extra.At,Range.Start,End,extra.Gain);
            extras.RemoveAll(v=>v.At+v.Clip.Audio.Frames<=end);
            void Mix(NoteClip clip, int at, int low, int high,float gain=1)
            {
                var from = Math.Max(Math.Max(low,next),at);
                var to = Math.Min(Math.Min(high,end),at+clip.Audio.Frames);
                if(envelope!=null)to=Math.Min(to,duration);
                for(int frame=from;frame<to;frame++)
                {
                    float level=gain;
                    if(envelope!=null && at!=clip.Note.PlaybackStart)
                        level*=envelope.VoiceGain(origin+frame,clip.Note.Start<0?null:origin+clip.Note.PlaybackStart+frame-at);
                    for(int c=0;c<ch;c++)buffer[offset+(frame-next)*ch+c]+=clip.Audio.Samples[(frame-at)*ch+c]*level;
                }
            }
            for (int i=0;i<length;i++)
            {
                float v=buffer[offset+i]*volume;
                buffer[offset+i]=FreeKeys && Math.Abs(v)>.9f
                    ? MathF.CopySign(.9f+.1f*MathF.Tanh((Math.Abs(v)-.9f)*10),v) : Math.Clamp(v,-1f,1f);
            }
            next = end;
            return length;
        }
    }
}
