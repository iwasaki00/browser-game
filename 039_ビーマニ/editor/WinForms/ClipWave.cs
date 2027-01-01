using System.Drawing.Drawing2D;

namespace RhythmAudioLab.Editor;

internal sealed class ClipWave : Control
{
    AudioTrack? track;
    FrameRange old,coverage;
    int first,span,drag,origin,anchor;
    int? next;
    internal int Marker;
    internal FrameRange? Other;
    internal bool IsB;
    internal event Action<int>? Positioned;
    internal event Action<int>? HoverFrame;
    internal void FitPair(FrameRange r){int margin=track!.Rate/18;View(r.Start-margin,r.Length+2*margin);}
    bool moved;
    internal FrameRange Range { get; private set; }
    internal event Action<FrameRange>? Changed;
    internal event Action? Released;
    public ClipWave()
    {
        DoubleBuffered=ResizeRedraw=true;
        BackColor=Color.FromArgb(10,27,45);
        Dock=DockStyle.Fill;
        TabStop=true;
    }
    int Pad=>LogicalToDeviceUnits(18);
    int Pixels=>Math.Max(1,Width-2*Pad);
    internal int X(int frame)=>Pad+(int)Math.Round((frame-(double)first)*Pixels/span);
    int Frame(int x)=>(int)Math.Round(first+(x-Pad)*(double)span/Pixels);
    public void LoadClip(AlignedTarget? source,FrameRange before,FrameRange range,int? onset)
    {
        drag=0; Capture=false;
        track=source?.Track;
        if(source!=null)
        {
            coverage=source.Coverage;
            old=before; Range=range; next=onset;
            int a=Math.Min(old.Start,range.Start),b=Math.Max(old.End,range.End);
            var margin=Math.Max(track!.Rate/15,(b-a)/5);
            View(a-margin,b-a+2*margin);
        }
        Invalidate();
    }
    void View(int start,int length)
    {
        if(track==null)return;
        span=Math.Clamp(length,Math.Min(track.Rate/100,coverage.Length),coverage.Length);
        first=Math.Clamp(start,coverage.Start,coverage.End-span);
        Invalidate();
    }
    internal void Zoom(double scale)
    {
        if(track!=null)View(first+(int)(span*(1-scale)/2),(int)(span*scale));
    }
    internal void Pan(int direction)=>View(first+direction*span/3,span);
    internal void SetCut(FrameRange range)
    {
        Range=range;
        Invalidate();
    }
    protected override void OnMouseWheel(MouseEventArgs e)
    {
        if(e is HandledMouseEventArgs handled)handled.Handled=true;
        Zoom(e.Delta>0 ? .7 : 1.4);
    }
    protected override void OnMouseDown(MouseEventArgs e)
    {
        if(track==null || e.Button!=MouseButtons.Left)return;
        Focus();
        var a=Math.Abs(X(Range.Start)-e.X);
        var b=Math.Abs(X(Range.End)-e.X);
        drag=Math.Min(a,b)>Pad?3:a<=b?1:2;
        if(e.Y<24 && Math.Abs(X(Marker)-e.X)<Pad)drag=4;
        origin=e.X;anchor=first;moved=false;Capture=true;
    }
    protected override void OnMouseMove(MouseEventArgs e)
    {
        if(track==null)return;
        HoverFrame?.Invoke(Math.Clamp(Frame(e.X),coverage.Start,coverage.End-1));
        Cursor=Math.Min(Math.Abs(X(Range.Start)-e.X),Math.Abs(X(Range.End)-e.X))<=Pad?Cursors.SizeWE:Cursors.Hand;
        if(drag==0 || !Capture || (!moved && Math.Abs(origin-e.X)<2))return;
        moved=true;
        if(drag==4){Positioned?.Invoke(Math.Clamp(Frame(e.X),coverage.Start,coverage.End-1));return;}
        if(drag==3){View(anchor+Frame(origin)-Frame(e.X),span);return;}
        int at=Math.Clamp(Frame(e.X),coverage.Start,coverage.End);
        Changed?.Invoke(drag==1?new(Math.Min(at,Range.End-1),Range.End):new(Range.Start,Math.Max(at,Range.Start+1)));
    }
    protected override void OnMouseUp(MouseEventArgs e)
    {
        if(!moved && drag==3)Positioned?.Invoke(Math.Clamp(Frame(e.X),coverage.Start,coverage.End-1));
        bool play=moved && drag is 1 or 2;
        drag=0;Capture=false;
        if(play)Released?.Invoke();
    }
    internal void DragForTest(int a,int b,int y=40)
    {
        OnMouseDown(new(MouseButtons.Left,1,a,y,0));
        OnMouseMove(new(MouseButtons.Left,1,b,y,0));
        OnMouseUp(new(MouseButtons.Left,1,b,y,0));
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        if(track==null || Height<50)return;
        var g=e.Graphics;
        int mid=Height/2;
        if(Other is {} other){using var fill=new SolidBrush(Color.FromArgb(55,IsB?Color.Cyan:Color.Orange));g.FillRectangle(fill,X(other.Start),0,X(other.End)-X(other.Start),Height);}
        using var tint=new SolidBrush(Color.FromArgb(85,IsB?Color.Orange:Color.Cyan));
        g.FillRectangle(tint,X(Range.Start),0,X(Range.End)-X(Range.Start),Height);
        using var wave=new Pen(Color.LightSkyBlue);
        g.DrawLine(Pens.SlateGray,Pad,mid,Width-Pad,mid);
        for(int x=Pad;x<Width-Pad;x++)
        {
            int a=Frame(x),b=Math.Min(first+span,Math.Max(a+1,Frame(x+1)));
            float peak=0;
            for(int f=a;f<b;f+=Math.Max(1,(b-a)/128))
                for(int ch=0;ch<track.Channels;ch++)peak=Math.Max(peak,Math.Abs(track.Samples[f*track.Channels+ch]));
            float h=Math.Min(1,peak*1.8f)*(mid-20);
            g.DrawLine(wave,x,mid-h,x,mid+h);
        }
        using var dash=new Pen(Color.White){DashStyle=DashStyle.Dash};
        g.DrawRectangle(dash,X(old.Start),9,X(old.End)-X(old.Start),Height-19);
        void Edge(int f,Color color,string name,int top)
        {
            int x=X(f);
            if(x<0||x>=Width)return;
            using var pen=new Pen(color,LogicalToDeviceUnits(2));
            g.DrawLine(pen,x,0,x,Height);
            TextRenderer.DrawText(g,name,Font,new Rectangle(x-Pad,top,Pad*2,Font.Height+6),Color.Black,color,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
        }
        Edge(Range.Start,Color.Cyan,"開始",Font.Height+7);
        Edge(Range.End,Color.Orange,"終了",Height-Font.Height-6);
        if(next is int n)Edge(n,Color.Salmon,"次",Height/2);
        Edge(Marker,Color.Gold,"▼",0);
    }
}
