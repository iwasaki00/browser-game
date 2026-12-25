namespace RhythmAudioLab.Editor;

internal sealed class LengthWave : Control
{
    private readonly int total, rate, origin;
    private readonly double bar;
    internal GameLength Range=new(0,1);
    internal float[]? Peaks;
    private int? cursor;
    private bool? drag;
    internal event Action<bool,int>? DragFrame;
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    internal int? CursorFrame {set{if(cursor!=value){RefreshLine(cursor);cursor=value;RefreshLine(cursor);}}}
    public LengthWave(int frames,int rate,int origin,double bar)
    {
        total=frames;this.rate=rate;this.origin=origin;this.bar=bar;
        DoubleBuffered=true;ResizeRedraw=true;Dock=DockStyle.Fill;
        BackColor=Color.FromArgb(16,25,40);
    }
    private int Pad=>LogicalToDeviceUnits(18);
    private int Span=>Math.Max(1,Width-2*Pad);
    internal int Zoom {get;private set;}=1;
    internal int First {get;private set;}
    internal int Window=>Math.Max(1,(int)Math.Ceiling(total/(double)Zoom));
    internal event Action? ViewChanged;
    internal int X(double frame)=>Pad+(int)Math.Round((frame-First)*Span/Window);
    internal int FrameAt(int x)=>First+(int)Math.Round(Math.Clamp((x-Pad)/(double)Span,0,1)*Window);
    private void RefreshLine(int? frame)
    {
        if(frame is int f) Invalidate(new Rectangle(X(f)-2,0,5,Height));
    }
    internal void ScrollTo(int frame)
    {
        First=Math.Clamp(frame,0,total-Window);
        ViewChanged?.Invoke();
        Invalidate();
    }
    internal void Magnify(int factor,int? x=null)
    {
        if(drag!=null)return;
        double position=x.HasValue?Math.Clamp((x.Value-Pad)/(double)Span,0,1):.5;
        double anchor=x==null && cursor.HasValue?cursor.Value:First+position*Window;
        Zoom=Math.Clamp(factor,1,16);
        ScrollTo((int)Math.Round(anchor-position*Window));
    }
    protected override void OnMouseWheel(MouseEventArgs e)
    {
        if(!ModifierKeys.HasFlag(Keys.Control)){base.OnMouseWheel(e);return;}
        Magnify(e.Delta>0?Zoom*2:Zoom/2,e.X);
        if(e is HandledMouseEventArgs handled)handled.Handled=true;
    }
    private bool Near(int x)=>Math.Min(Math.Abs(x-X(Range.Start)),Math.Abs(x-X(Range.End)))<=Pad;
    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if(e.Button!=MouseButtons.Left || !Near(e.X))return;
        drag=e.X<(X(Range.Start)+X(Range.End))/2;
        Capture=true;
    }
    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        Cursor=drag!=null||Near(e.X)?Cursors.SizeWE:Cursors.Default;
        if(drag is not bool left || !Capture)return;
        int at=FrameAt(e.X);
        DragFrame?.Invoke(left,left?Math.Min(Math.Max(0,Range.End-1),at):Math.Max(Math.Min(total,Range.Start+1),at));
    }
    protected override void OnMouseCaptureChanged(EventArgs e){if(!Capture)drag=null;base.OnMouseCaptureChanged(e);}
    protected override void OnMouseUp(MouseEventArgs e){drag=null;Capture=false;base.OnMouseUp(e);}
    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        if(Height<4*Pad)return;
        var g=e.Graphics;
        int top=2*Pad,bottom=Height-2*Pad,mid=(top+bottom)/2,h=(bottom-top)/2;
        int a=X(Range.Start), b=X(Range.End);
        using var region=new SolidBrush(Color.FromArgb(25,53,79));
        g.FillRectangle(region,a,top,Math.Max(0,b-a),bottom-top);
        using var grid=new Pen(Color.FromArgb(62,83,105));
        double step=bar*Math.Max(1,Math.Ceiling(12d*Window/Span/bar));
        for(double frame=origin+Math.Ceiling((First-origin)/step)*step;frame<=First+Window;frame+=step)
            g.DrawLine(grid,X(frame),top,X(frame),bottom);
        g.DrawLine(grid,Pad,mid,Width-Pad,mid);
        using var wave=new Pen(Color.FromArgb(118,206,246));
        using var dim=new Pen(Color.FromArgb(77,99,127));
        using var fade=new Pen(Color.FromArgb(255,209,104),2);
        using var fill=new Pen(Color.FromArgb(40,255,200,80));
        int prior=mid;
        for(int i=Math.Max(0,e.ClipRectangle.Left-Pad-2);i<=Math.Min(Span,e.ClipRectangle.Right-Pad);i++)
        {
            int x=i+Pad,frame=Math.Min(total-1,FrameAt(x));
            if(Peaks is {} peaks)
            {
                float peak=0;
                int last=(int)((long)FrameAt(x+1)*peaks.Length/total);
                for(int j=(int)((long)frame*peaks.Length/total);j<=last && j<peaks.Length;j++)peak=Math.Max(peak,peaks[j]);
                int d=(int)(Math.Min(1,peak)*h);
                g.DrawLine(x>=a && x<=b?wave:dim,x,mid-d,x,mid+d);
            }
            if(x<a || x>b)continue;
            int y=mid-(int)(h*Range.Gain(Math.Clamp(frame,Range.Start,Math.Max(Range.Start,Range.End-1))));
            if(y>top)g.DrawLine(fill,x,top,x,bottom);
            if(x>a && i>0){g.DrawLine(fade,x-1,prior,x,y);g.DrawLine(fade,x-1,2*mid-prior,x,2*mid-y);}
            prior=y;
        }
        int ticks=Math.Max(1,Span/LogicalToDeviceUnits(90));
        for(int i=0;i<=ticks;i++)
        {
            double f=First+Window*(double)i/ticks;
            TextRenderer.DrawText(g,$"{f/rate:F2}s",Font,new Point(Math.Clamp(X(f)-Pad,0,Math.Max(0,Width-4*Pad)),bottom+6),Color.LightSteelBlue);
        }
        Edge(a,Color.Aquamarine,"開始",true);Edge(b,Color.LightSalmon,"終了",false);
        if(cursor is int frameAt)g.DrawLine(Pens.White,X(frameAt),top,X(frameAt),bottom);
        if(Peaks==null) TextRenderer.DrawText(g,"波形を準備中…",Font,ClientRectangle,Color.White,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
        void Edge(int x,Color color,string name,bool left)
        {
            if(x<Pad || x>Width-Pad)return;
            using var pen=new Pen(color,3);
            g.DrawLine(pen,x,top-6,x,bottom);
            TextRenderer.DrawText(g,name,Font,new Point(Math.Clamp(x+(left?-2*Pad:2),0,Math.Max(0,Width-2*Pad-4)),5),color);
        }
    }
}
