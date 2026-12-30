using System.Drawing.Drawing2D;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    // One canvas, one time transform, two projections of the same candidate IDs.
    private sealed class AssignmentRoll : Control
    {
        public readonly bool[] Held = new bool[6];
        readonly Dictionary<int, AssignmentDraft.Entry> proposed = [];
        readonly Dictionary<int, string> flags = [];
        readonly HashSet<int> accepted = [];
        readonly List<(Rectangle Bounds, int Id, bool Right)> hits = [];
        NoteCandidate[] notes = [];
        int at, rate = 1, percent = 70;
        int? selected, pulse;
        long litAt;
        bool reviewing;
        public event Action<int[],bool>? Pick;
        public event Action? Replay;
        public NoteCandidate FindNote(int id)=>notes.First(n=>n.Id==id);
        public event Action<int>? ScrollTime;
        public int Position => at;
        public int Line => TopEdge + (int)Math.Round((BottomEdge-TopEdge)*percent/100d);
        int ScalePx(int px) => LogicalToDeviceUnits(px);
        int TopEdge => ScalePx(39);
        int BottomEdge => Math.Max(TopEdge+1, Height-ScalePx(59));
        int TimeY(int frame) => Line - (int)Math.Round((frame-(double)at)*(BottomEdge-TopEdge)/(rate*3.5));
        public AssignmentRoll()
        {
            DoubleBuffered=true;
            ResizeRedraw=true;
            BackColor=Color.FromArgb(10,21,36);
            AccessibleName="変更前と仮割当後の同期譜面";
        }
        public void Release(){Array.Clear(Held);Invalidate();}
        public void Light(int index,bool value){Held[index]=value;Invalidate();}
        public void UpdatePosition(int frame){at=frame;Invalidate();}
        public void SetHeight(int value){percent=Math.Clamp(value,45,90);Invalidate();}
        public void LoadChart(NoteCandidate[] items,int start,int hz,bool review)
        {
            notes=items;
            rate=hz;
            reviewing=review;
            pulse=selected=null;
            hits.Clear();
            UpdatePosition(start);
        }

        public void Project(AssignmentDraft draft,Dictionary<AssignmentDraft.Entry,string> states,
            HashSet<int> checkedRows,int? focus,int? flash=null)
        {
            proposed.Clear();
            flags.Clear();
            accepted.Clear();
            selected=focus;
            if(flash!=null){pulse=flash;litAt=Environment.TickCount64;}
            for(int i=0;i<draft.Entries.Count;i++)
            {
                var e=draft.Entries[i];
                if(e.Target is not {} t)continue;
                string state=states[e];
                flags[t.Id]=state;
                if(checkedRows.Contains(i))
                {
                    accepted.Add(t.Id);
                    proposed[t.Id]=e;
                }
                else if(!e.Ambiguous && !state.StartsWith("競合")) proposed[t.Id]=e;
            }
            Invalidate();
        }

        internal int PreviewLane(NoteCandidate c)=>proposed.TryGetValue(c.Id,out var e)?e.Lane:c.Lane;
        internal Rectangle Bar(int id,bool right)=>hits.First(h=>h.Id==id && h.Right==right).Bounds;
        internal void Wheel(int delta)=>OnMouseWheel(new MouseEventArgs(MouseButtons.None,0,0,0,delta));
        protected override void OnMouseWheel(MouseEventArgs e)
        {
            if(reviewing)
            {
                if(e is HandledMouseEventArgs wheel) wheel.Handled=true;
                ScrollTime?.Invoke(-e.Delta);
            }
            else base.OnMouseWheel(e);
        }
        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            Focus();
            if(e.Button==MouseButtons.Left && e.Y>=TopEdge && e.Y<BottomEdge) HitTestNotes(e.Location,e.Clicks>1);
        }
        internal void HitTestNotes(Point p,bool twice=false)
        {
            var ids=hits.Where(h=>Rectangle.Inflate(h.Bounds,0,ScalePx(3)).Contains(p))
                .OrderBy(h=>Math.Abs(h.Bounds.Top+h.Bounds.Height/2-p.Y)).Select(h=>h.Id).Distinct().ToArray();
            if(ids.Length==0)return;
            if(twice && selected is int id && ids.Contains(id))Replay?.Invoke();
            else Pick?.Invoke(ids,p.X>=Width/2);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            hits.Clear();
            int side=Width/2, gutter=ScalePx(62), top=TopEdge, bottom=BottomEdge;
            int unit=Math.Max(1,(side-gutter-ScalePx(6))/6), line=Line;
            int flash=(int)Math.Clamp(450-(Environment.TickCount64-litAt),0,450);
            using var blue=new SolidBrush(Color.FromArgb(52,145,255));
            using var shade=new SolidBrush(Color.FromArgb(18,34,54));
            using var scratch=new SolidBrush(Color.FromArgb(45,32,32));
            using var accent=new SolidBrush(Color.FromArgb(13,67,81));
            using var grid=new Pen(Color.FromArgb(48,69,91));
            using var timing=new Pen(Color.FromArgb(72,234,250),ScalePx(2));
            using var glow=new Pen(Color.FromArgb(flash*155/450,75,246,255),ScalePx(8));
            using var outline=new Pen(Color.White,ScalePx(2));
            using var pin=new Pen(Color.Cyan,ScalePx(2)){DashStyle=DashStyle.Dash};
            using var title=new Font(Font,FontStyle.Bold);
            void Label(string text,Rectangle bounds,Color color,bool bold=false)
                => TextRenderer.DrawText(g,text,bold?title:Font,bounds,color,TextFormatFlags.HorizontalCenter |
                    TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.PreserveGraphicsClipping);
            for(int pane=0;pane<2;pane++)
            {
                int x=pane*side;
                g.FillRectangle(pane==0?shade:accent,x,0,side-2,top);
                Label(pane==0?"変更前   /   ORIGINAL":"仮割当後   /   PREVIEW",new(x,0,side,top),pane==0?Color.White:Color.Aquamarine,true);
                for(int i=0;i<6;i++)
                {
                    int left=x+gutter+i*unit;
                    bool black=i is 1 or 3;
                    if(!black)g.FillRectangle(i==5?scratch:shade,left,top,unit,bottom-top);
                    g.DrawLine(grid,left,top,left,bottom);
                    var key=new Rectangle(left+2,bottom+ScalePx(5),unit-4,ScalePx(black?41:50));
                    g.FillRectangle(Held[i]?Brushes.Cyan:i==5?Brushes.Orange:black?blue:Brushes.Ivory,key);
                    var ink=black&&!Held[i]?Color.White:BackColor;
                    Label(i==5?"Space":KeyLabel(DefaultLaneKeys[i]),new(key.X,key.Y,key.Width,key.Height/2),ink,true);
                    Label(i==5?"SCR":LaneName(i),new(key.X,key.Y+key.Height/2,key.Width,key.Height/2),ink);
                }
            }

            var saved=g.Save();
            g.SetClip(new Rectangle(0,top,Width,bottom-top),CombineMode.Intersect);
            int step=bottom-top<ScalePx(230)?rate:rate/2;
            for(int t=Math.Max(0,at/step-8)*step;t<=at+4*rate;t+=step)
            {
                int y=TimeY(t);
                for(int p=0;p<2;p++)
                {
                    g.DrawLine(grid,p*side+gutter,y,(p+1)*side-4,y);
                    if(Math.Abs(y-line)>ScalePx(20))
                        Label($"{t/(double)rate:F1}s",new(p*side,y-ScalePx(10),gutter,ScalePx(20)),Color.LightSteelBlue);
                }
            }
            for(int p=0;p<2;p++)
            {
                g.DrawLine(timing,p*side+gutter,line,(p+1)*side-4,line);
                Label($"{at/(double)rate:F3}",new(p*side,line-ScalePx(10),gutter,ScalePx(20)),Color.Cyan,true);
            }
            foreach(var c in notes)
            {
                int y=TimeY(c.Judge);
                if(y<top-ScalePx(10))break;
                if(y>bottom+ScalePx(10))continue;
                bool changed=proposed.TryGetValue(c.Id,out var proposal);
                var state=flags.GetValueOrDefault(c.Id);
                bool conflict=state?.StartsWith("競合")==true;
                bool check=state?.StartsWith("要確認")==true;
                for(int p=0;p<2;p++)
                {
                    bool right=p==1;
                    int lane=right?PreviewLane(c):c.Lane;
                    bool black=lane is 2 or 4;
                    int left=p*side+(lane==0?0:gutter+(lane-1)*unit);
                    int width=lane==0?gutter:unit;
                    int inset=black?width/6:ScalePx(6);
                    var bar=new Rectangle(left+inset,y-ScalePx(5),width-2*inset,ScalePx(10));
                    if(bar.Bottom>=top && bar.Top<bottom)hits.Add((bar,c.Id,right));
                    var color=c.Status==CandidateStatus.Excluded ? Color.Silver:Color.Empty;
                    if(right && state!=null)
                    {
                        color=conflict?Color.FromArgb(255,90,100):check?Color.Gold:
                            changed && proposal!.Lane!=c.Lane?Color.Cyan:Color.SpringGreen;
                        if(pulse==c.Id && flash>0 && !reviewing && !conflict && !check)g.DrawRectangle(glow,Rectangle.Inflate(bar,3,3));
                    }
                    g.FillRectangle(c.Status==CandidateStatus.Excluded && !(right&&accepted.Contains(c.Id)) ? Brushes.Gray :
                        lane switch{2 or 4=>blue,6=>Brushes.Orange,0=>Brushes.SlateGray,_=>Brushes.Ivory},bar);
                    if(!color.IsEmpty)
                    {
                        outline.Color=color;
                        g.DrawRectangle(outline,Rectangle.Inflate(bar,2,2));
                    }
                    if(right && state!=null)
                    {
                        string marker=accepted.Contains(c.Id)?"✓":conflict?"!":check?"?":proposal!.Lane!=c.Lane?"→":"";
                        if(c.Status==CandidateStatus.Pending && !conflict && !check)marker+="+";
                        Label(marker,new(left,y-ScalePx(29),width,ScalePx(20)),conflict||check?color:Color.SpringGreen,true);
                    }
                    if(selected==c.Id)g.DrawRectangle(pin,Rectangle.Inflate(bar,ScalePx(5),ScalePx(6)));
                }
            }
            g.Restore(saved);
        }
    }
}
