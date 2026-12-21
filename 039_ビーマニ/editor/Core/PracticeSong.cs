namespace RhythmAudioLab;

// Use the same section mix and absolute positions as the Web export, without a package.
// Only key clips survive preparation. Read the original in short, prefetched blocks.
public sealed class PracticeSong
{
    public int Frames { get; }
    public int Rate { get; }
    public int Channels { get; }
    public readonly List<NoteClip> Clips=[];
    public readonly Dictionary<int,int> LocalIds=[];
    public NoteClip[] InitialKeys { get; }=[];
    internal GameLength? Length => game;
    private readonly GameLength? game;
    private readonly AudioTrack? demo;
    private readonly string path;
    private readonly int block;
    private readonly AudioTrack first;

    public PracticeSong(SectionProject project, CancellationToken token=default)
    {
        demo=project.DemoOriginal?DemoAudio.Create().Original:null;
        path=project.OriginalPath??"";
        Rate=project.Original.Rate;
        Channels=project.Original.Channels;
        if(project.Original.Frames>Rate*(long)FullSong.MaxSeconds || demo==null && WaveFiles.Inspect(path)!=project.Original)
            throw new InvalidDataException("全曲には保存時と同じ300秒以内の原曲WAVを使用してください。");
        game=project.GameLength?.Checked(project.Original.Frames);
        Frames=game?.Frames ?? (int)project.Original.Frames;
        block=Rate*3;
        var cache=new SectionAudioCache();
        var sections=project.Sections.Where(s=>s.State.Notes.Length>0).OrderBy(s=>s.Start).ToArray();
        if(sections.Sum(s=>s.State.Notes.Length) is 0 or >PlayerPackage.MaxNotes ||
           sections.Sum(s=>s.State.Notes.Sum(n=>(long)n.Length))*Channels*2 > PlayerPackage.MaxPcmBytes)
            throw new InvalidDataException("全曲のノートは1～2,000件、キー音はPCM16換算で160MiB以内にしてください。");
        long end=0;
        foreach(var section in sections)
        {
            if(section.Start<end || section.State.Levels.Original!=1)
                throw new InvalidDataException("編集区間の重複を解消し、各区間の原曲音量を100%にしてください。");
            end=section.End;
            var (raw,stems)=cache.Load(project,section,token:token);
            var s=section.State;
            var mix=Reconstructor.BuildStems(raw,stems,s.UseFullMix,s.Notes,s.Levels);
            foreach(var clip in mix.Clips.OrderBy(x=>x.Note.Start).ThenBy(x=>x.Note.Id))
            {
                token.ThrowIfCancellationRequested();
                var n=clip.Note;
                var global=n with { Id=Clips.Count+1,Start=(int)section.ToOriginal(n.Start),CutStart=(int)section.ToOriginal(n.Cut.Start) };
                if(!clip.HasAssignedAudio || game==null && (global.PlaybackStart<0 || global.PlaybackStart+n.Length>Frames))
                    throw new InvalidDataException($"{section.Name} のノート #{n.Id} の参照音源・位置を確認してください。");
                FullSong.ProtectBoundary(clip,section.Length);
                Clips.Add(clip with {Note=global});
                if(section.Id==project.Active)LocalIds[global.Id]=n.Id;
            }
        }
        if(game!=null)
        {
            InitialKeys=GameLength.Carry(Clips,game.Start,Frames);
            var kept=Clips.Where(c=>c.Note.Start>=game.Start && c.Note.Start<game.End)
                .Select(c=>game.Crop(c,game.Start,game.End)).ToArray();
            Clips.Clear();
            Clips.AddRange(kept);
        }
        first=ReadBlock(0,token);
    }

    private AudioTrack ReadBlock(int from,CancellationToken token)
    {
        int absolute=from+(game?.Start??0);
        var count=Math.Min(block,Frames-from);
        var audio=demo==null ? WaveFiles.ReadFrames(path,absolute,count,token)
            : demo with {Samples=demo.Samples.AsSpan(absolute*Channels,count*Channels).ToArray()};
        game?.Envelope(audio,absolute);
        return audio;
    }

    internal Action<float[],int,FrameRange> Reader(bool auto,int start=0)
    {
        var current=start==0?first:ReadBlock(start,default);
        Task<AudioTrack>? ahead=null;
        void PrepareNext()
        {
            int from=start+block;
            ahead=from>=Frames?null:Task.Run(()=>ReadBlock(from,default));
        }
        return (buffer,offset,range)=>{
            if (ahead==null && Frames>start+block) PrepareNext();
            for(int frame=range.Start;frame<range.End;)
            {
                if(frame>=start+block)
                {
                    current=ahead!.GetAwaiter().GetResult();
                    start+=block;
                    PrepareNext();
                }
                int length=Math.Min(range.End-frame,current.Frames-(frame-start));
                Array.Copy(current.Samples,(frame-start)*Channels,buffer,offset+(frame-range.Start)*Channels,length*Channels);
                frame+=length;
            }
            foreach(var clip in Clips)
            {
                Mix(clip,game==null?clip.Note.Cut.Start:clip.Note.PlaybackStart,-1);
                if(auto) Mix(clip,clip.Note.PlaybackStart,1);
            }
            void Mix(NoteClip clip,int at,int sign)
            {
                int from=Math.Max(range.Start,at), to=Math.Min(range.End,at+clip.Audio.Frames);
                for(int i=0;i<(to-from)*Channels;i++)
                    buffer[offset+(from-range.Start)*Channels+i]+=sign*clip.Audio.Samples[(from-at)*Channels+i];
            }
        };
    }
}
