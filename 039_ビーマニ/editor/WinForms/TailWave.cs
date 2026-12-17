namespace RhythmAudioLab.Editor;

internal sealed class TailWave : Control
{
    private TailBank? bank;
    private TailComparison? compare;
    internal TailWave() { DoubleBuffered=true; ResizeRedraw=true; BackColor=Color.FromArgb(15,30,49); }
    public void UpdateView(TailBank source,TailComparison? view) { bank=source; compare=view; Invalidate(); }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (compare is not { } view || bank is null) return;
        var g=e.Graphics;
        var range=view.View;
        var item=view.Check.Item;
        var proposed=view.Proposal;
        int left=LogicalToDeviceUnits(57), width=Width-left-10, line=Font.Height+5, h=(Height-line*2)/3;
        if (width<1 || h<4) return;
        int X(int frame)=>left+(int)Math.Round(width*(frame-(double)range.Start)/range.Length);
        using var fade=new SolidBrush(Color.FromArgb(85,201,138,255));
        using var region=new SolidBrush(Color.FromArgb(35,94,207,249));
        using var tail=new SolidBrush(Color.FromArgb(70,63,232,157));
        using var current=new Pen(Color.SkyBlue);
        using var proposal=new Pen(Color.Aquamarine);
        using var raw=new Pen(Color.LightSteelBlue);
        var source=bank.Source;
        float peak=SignalLevel.Measure(source.Samples.AsSpan(range.Start*source.Channels,range.Length*source.Channels)).Peak;
        peak=Math.Max(peak,Math.Max(view.Check.Level.Peak,SignalLevel.Measure(view.Tracks[2].Samples).Peak));
        void Draw(int row,string label,AudioTrack audio,int offset,NoteCandidate note,Pen pen)
        {
            int y=line+row*h, middle=y+h/2;
            int a=X(note.Cut.Start), b=X(note.Cut.End);
            g.FillRectangle(region,a,y,b-a,h-1);
            if(row==2) g.FillRectangle(tail,X(item.Cut.End),y,b-X(item.Cut.End),h-1);
            g.FillRectangle(fade,a,y,X(note.Cut.Start+note.FadeIn)-a,h-1);
            g.FillRectangle(fade,X(note.Cut.End-note.FadeOut),y,b-X(note.Cut.End-note.FadeOut),h-1);
            g.DrawString(label,Font,Brushes.White,4,middle-Font.Height/2);
            g.DrawLine(Pens.DarkSlateGray,left,middle,left+width,middle);
            for(int x=0;x<width && peak>0;x++)
            {
                int start=range.Start+(int)((long)x*range.Length/width)-offset;
                int end=range.Start+(int)((long)(x+1)*range.Length/width)-offset;
                float level=0;
                for(int i=Math.Max(0,start)*audio.Channels; i<Math.Min(audio.Frames,Math.Max(start+1,end))*audio.Channels;i++)
                    level=Math.Max(level,Math.Abs(audio.Samples[i]));
                int scale=(int)Math.Round(level/peak*h*.44);
                if(scale>0) g.DrawLine(pen,left+x,middle-scale,left+x,middle+scale);
            }
            g.DrawLine(pen,a,y,a,y+h-1);
            g.DrawLine(pen,b,y,b,y+h-1);
        }
        Draw(0,"分離音",source,0,item,raw);
        Draw(1,"現在",view.Tracks[1],item.Cut.Start,item,current);
        Draw(2,"提案",view.Tracks[2],proposed.Cut.Start,proposed,proposal);
        void Marker(int frame,Pen pen,string label)
        {
            if (frame<range.Start || frame>range.End) return;
            int x=X(frame);
            g.DrawLine(pen,x,line,x,line+3*h);
            g.DrawString(label,Font,pen.Brush,Math.Min(x,Width-LogicalToDeviceUnits(70)),2);
        }
        Marker(item.Onset,Pens.Gold,"発音");
        if(view.Check.Next is int next) Marker(next,Pens.Salmon,"次の発音");
        g.DrawString("青  切り抜き　　 緑  延長　　 紫  フェード　　 共通の波形倍率（試聴補正前）",Font,Brushes.LightSteelBlue,6,Height-line);
    }
}
