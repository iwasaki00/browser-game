using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    // Replay fixed input frames against new production rounds, independent of device latency.
    private static void AuditRounds(Reconstruction mix, string folder)
    {
        using var trace = new StreamWriter(Path.Combine(folder,"rounds.jsonl"));
        int rate=mix.Original.Rate;
        var ranges=new[]{ mix.Original.Extent, new FrameRange(0,8*rate), new FrameRange(10*rate,18*rate) };
        var clips=mix.InitialKeys.Concat(mix.Clips).ToArray();
        int channels=mix.Original.Channels;
        var buffer=new float[8192*channels];
        foreach(var range in ranges)
        for(int lap=1;lap<=40;lap++)
        {
            bool auto=lap%4==0, free=lap%2==1;
            var game=new Practice(mix,range,auto,1,free);
            if(game.Used.Count+game.FreeCount+game.Cursor+game.Combo+game.Score+game.Results.Count!=0)
                throw new Exception("dirty round");
            int cursor=game.First;
            void RenderTo(int frame)
            {
                while(cursor<frame)
                {
                    int count=Math.Min(frame-cursor,8192);
                    if(game.Read(buffer,0,count*channels)!=count*channels)throw new Exception("early EOF");
                    cursor+=count;
                }
            }
            var events=new List<object>();
            void Press(int lane,int frame)
            {
                var expected=clips.Where(c=>c.Note.Lane==lane && c.Note.Start<=frame)
                    .GroupBy(c=>c.Note.Start).MaxBy(g=>g.Key)?.Select(c=>c.Note.Id).Order().ToArray()??[];
                var assigned=game.Assigned(lane,frame).ToArray().Select(c=>c.Note.Id).ToArray();
                if(!assigned.SequenceEqual(expected))throw new Exception($"assignment {lap}/{frame}/{lane}");
                RenderTo(frame);
                game.Advance(frame);
                int before=game.Results.Count,prior=game.FreeCount,score=game.Score;
                game.Hit(lane,frame);
                var hits=game.Results.Skip(before).ToArray();
                var sounds=game.FreeCount==prior ? Array.Empty<int>() :
                    game.FreeInputs.Last().FreeSounds!.Select(s=>s.NoteId).ToArray();
                if(sounds.Length>0 && (hits.Length!=0 || score!=game.Score || !free || !sounds.SequenceEqual(expected)))
                    throw new Exception("FREE isolation");
                events.Add(new{frame,lane,assigned,sounds,ids=hits.Select(h=>h.NoteId).ToArray(),grade=hits.FirstOrDefault()?.Grade});
            }
            for(int i=0;i<3;i++)for(int lane=1;lane<=6;lane++)Press(lane,range.Start+i);
            // Leave every fifth note untouched. Exercise both sides of each grade window.
            var offsets=new[]{0,25,26,50,51,85,86,130,131,-26,-86};
            foreach(var e in game.Notes.Select((c,i)=>(lane:c.Note.Lane,i,
                frame:c.Note.Start+(int)Math.Round(rate*offsets[(i+lap)%offsets.Length]/1000d)))
                .Where(e=>e.i%5!=0 && e.frame>=range.Start+3 && e.frame<range.End-3).OrderBy(e=>e.frame))
                Press(e.lane,e.frame);
            for(int i=3;i>0;i--)for(int lane=1;lane<=6;lane++)Press(lane,range.End-i);
            RenderTo(game.End);
            game.Advance(game.End);
            if(game.Used.Count!=game.Notes.Length || game.Results.Count!=game.Notes.Length ||
                auto && game.Score!=1000*game.Notes.Length)throw new Exception("round finish");
            foreach(var hit in game.Results)
                if(auto && hit.ScheduledFrame!=game.Notes.First(n=>n.Note.Id==hit.NoteId).Note.PlaybackStart)
                    throw new Exception("auto schedule");
            trace.WriteLine(JsonSerializer.Serialize(new{lap,start=range.Start,end=range.End,auto,free,events,
                game.Score,game.MaxCombo,game.Counts,results=game.Results.Select(h=>new{h.NoteId,h.Lane,h.JudgeFrame,h.Grade,h.ScheduledFrame})}));
        }
    }
}
