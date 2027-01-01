namespace RhythmAudioLab;

// One source at a time. Never derive a key's timing or volume from its lane.
public sealed class TailBank
{
    private readonly LoadedStem stem;
    private readonly TrackLevels levels;
    private readonly Dictionary<int,NoteClip> clips;
    public AudioTrack Original { get; }
    public AudioTrack Source => stem.Aligned!.Track;
    public FrameRange Coverage => stem.Aligned!.Coverage;
    public string Name => stem.Spec.Name;
    public TailCheck[] Checks { get; }
    public int Skipped { get; }
    private float Gain => stem.Spec.Gain * (stem.Spec.Invert ? -1 : 1);

    public TailBank(AudioTrack original, LoadedStem stem, Reconstruction mix, TrackLevels levels, NoteCandidate[] candidates)
    {
        Original=original;
        this.stem=stem;
        this.levels=levels;
        clips=mix.Clips.Where(x=>x.ResolvedSourceId==stem.Spec.Id && x.HasAssignedAudio).ToDictionary(x=>x.Note.Id);
        var items=candidates.Where(c=>c.SourceId==stem.Spec.Id).OrderBy(c=>c.Onset).ToArray();
        var checks=new List<TailCheck>();
        for (int i=0; i<items.Length; i++)
        {
            var item=items[i];
            if (stem.Aligned is null || stem.Aligned.OffsetFrames!=item.SourceOffset) continue;
            NoteClip? linked=null;
            if (item.ChartNoteId is int id)
            {
                if (!clips.TryGetValue(id,out linked) || linked.Note.SourceId!=stem.Spec.Id) continue;
                var n=linked.Note;
                item=item with { Cut=n.Cut, FadeIn=n.FadeIn, FadeOut=n.FadeOut };
            }
            if (item.Cut.Intersect(Coverage)!=item.Cut) continue;
            int j=i+1;
            while (j<items.Length && items[j].Onset==item.Onset) j++;
            int? next=j<items.Length ? items[j].Onset : null;
            var key=linked?.Audio ?? ChartAssist.Preview(Source,item,Gain);
            checks.Add(TailAnalysis.Inspect(Source,Coverage,item,next,key,Overlaps(item)));
        }
        Checks=checks.ToArray();
        Skipped=items.Length-Checks.Length;
    }

    public bool Overlaps(NoteCandidate item) => clips.Values.Any(c=>c.Note.Id!=item.ChartNoteId && c.Note.Cut.Intersect(item.Cut).Length>0);

    public AudioTrack Key(NoteCandidate item, IEnumerable<NoteCandidate>? drafts=null, IReadOnlySet<int>? staged=null)
    {
        if (item.Cut.Intersect(Coverage)!=item.Cut) throw new ArgumentException("音源の範囲を超えています。");
        // Negative chart IDs exist only during audition. Use the same overlap weights as the final mix.
        static ChartNote Temporary(NoteCandidate n)=>new(-n.Id,n.Lane,n.Judge,n.Cut.Length,n.FadeIn,n.FadeOut,1,
            n.Cut.Start-n.Judge,n.Cut.Start,SourceId:n.SourceId);
        if(item.ChartNoteId==null && staged?.Contains(item.Id)!=true)return ChartAssist.Preview(Source,item,Gain);
        var current=item.ChartNoteId is int linked?clips[linked]:null;
        var note=current==null?Temporary(item):TailAnalysis.Recut(current.Note,item,Source.Rate);
        if (drafts==null && current!=null && note.Cut==current.Note.Cut && note.FadeIn==current.Note.FadeIn && note.FadeOut==current.Note.FadeOut)
            return current.Audio;

        // Only re-evaluate the selected interval. Other notes share the same subtraction envelope.
        var changes=drafts?.Where(n=>n.ChartNoteId!=null && n.SourceId==item.SourceId).ToDictionary(n=>n.ChartNoteId!.Value);
        var extra=drafts?.Where(n=>n.SourceId==item.SourceId && staged?.Contains(n.Id)==true && (n.Lane>0 || n.Id==item.Id)).Select(Temporary)??[];
        var parts=clips.Values.Select(c=>c.Note.Id==note.Id ? note : changes!=null && changes.TryGetValue(c.Note.Id,out var d) ? TailAnalysis.Recut(c.Note,d,Source.Rate) : c.Note).Concat(extra).Where(n=>n.Cut.Intersect(note.Cut).Length>0).ToArray();
        var pcm=new float[note.Length*Source.Channels];
        for (int i=0; i<note.Length; i++)
        {
            int frame=note.Cut.Start+i;
            float sum=0, max=0;
            foreach (var n in parts)
            {
                int relative=frame-n.Cut.Start;
                if (relative<0 || relative>=n.Length) continue;
                float weight=Reconstructor.Fade(n,relative)*Math.Abs(Gain);
                sum+=weight;
                max=Math.Max(max,weight);
            }
            if (sum==0) continue;
            float factor=Reconstructor.Share(levels,max,sum,Reconstructor.Fade(note,i)*Gain);
            for (int ch=0; ch<Source.Channels; ch++)
                pcm[i*Source.Channels+ch]=Source.Samples[frame*Source.Channels+ch]*factor;
        }
        return (current?.Audio??Source) with { Samples=pcm };
    }
}

public sealed class TailComparison
{
    public TailCheck Check { get; }
    public NoteCandidate Proposal { get; }
    public AudioTrack[] Tracks { get; }
    public FrameRange View { get; }
    public float Gain(bool boost) => TailAnalysis.CommonGain(Tracks[1],Tracks,boost);
    public AudioTrack Padded(int index,bool boost,int repeats) => PreviewAudio.PadClip(Tracks[index],Gain(boost),repeats);

    public TailComparison(TailBank bank,TailCheck check,int? extra,int shift=0,int fade=0)
    {
        Check=check;
        var track=bank.Source;
        var c=check.Item;
        Proposal=check.Propose(track,extra,shift,fade);
        if (Proposal.Cut.Start<bank.Coverage.Start) throw new InvalidOperationException("開始位置が音源の先頭より前です。");
        int margin=track.FramesFromMs(180);
        int end=Math.Max(c.Cut.End+margin, Math.Min(check.Next ?? 0,c.Cut.End+track.FramesFromMs(400))+track.FramesFromMs(20));
        View=new(Math.Max(bank.Coverage.Start,c.Cut.Start-margin),Math.Min(bank.Coverage.End,end));
        var context=new FrameRange(View.Start,Math.Min(bank.Coverage.End,c.Cut.End+margin));
        Tracks=[PreviewAudio.Cut(track,context,"分離音の周辺"), bank.Key(c), bank.Key(Proposal), PreviewAudio.Cut(bank.Original,context,"原曲の周辺")];
    }
}
