namespace RhythmAudioLab.Editor;

internal sealed partial class VerticalChartView : Control
{
    internal sealed record Item(int Frame, int Lane, int? CandidateId, int? NoteId, CandidateStatus State, string? SourceId = null);
    private static readonly Color Background = Color.FromArgb(16, 25, 35);
    private static readonly Color[] LaneColors = [Color.FromArgb(16, 25, 35), Color.FromArgb(23, 33, 48), Color.FromArgb(40, 36, 33)];
    private static readonly Color Adopted = Color.FromArgb(142, 220, 255);
    private static readonly Color Pending = Color.FromArgb(250, 218, 141);
    private static readonly Color Excluded = Color.FromArgb(171, 183, 200);
    private static readonly Color Scratch = Color.FromArgb(255, 203, 135);
    private string[] keys = ["A", "S", "D", "F", "G", "Space"];
    private readonly long[] flashUntil = new long[6];
    private Item[] items = [];
    private Dictionary<int, Item> candidateMarks = [];
    private Dictionary<int, Item> noteMarks = [];
    private readonly List<(Item Mark, int Alpha)> candidatePulses = [];
    private IReadOnlySet<int> selected = new HashSet<int>(), suggested = new HashSet<int>();
    private NoteCandidate? candidate;
    private int rate, frames, start, span;
    private int? playhead, startMarker, nextOnset, dropLane, dropFrame;
    private decimal bpm = 120;
    private BeatGrid grid = new();
    private WaveTimeline.WavePeaks? peaks;
    private Point? dragStart;
    private Point dragEnd;
    private Item? dragItem;
    private Item[] hitItems = [];
    private DenseGroup[] denseGroups = [];
    private sealed record DenseGroup(Rectangle Badge, Item[] Items);
    private Keys modifiers;
    private bool dragging, contextGesture;
    private readonly System.Windows.Forms.Timer edgeScroll = new() { Interval = 45 };
    internal event Action<Item[], Point>? MenuRequested;
    internal FrameRange? GameWindow;
    private Bitmap? scene;
    private bool sceneDirty = true;
    internal int ScenePaints { get; private set; }
    internal int GlowingCandidates => candidatePulses.Count;

    internal event Action<int>? ScrollRequested;
    internal event Action<int>? StartRequested;
    internal event Action<Item, Keys>? Picked;
    internal event Action<Item[], Keys>? DensePicked;
    internal event Action? EmptyPicked;
    internal event Action<int[], bool>? BoxSelected;
    internal event Action<Item, int>? LaneMoved;
    internal event Action<Item, int>? JudgeMoved;
    internal int LastDrawn { get; private set; }
    internal int Gutter => LogicalToDeviceUnits(SplitSources && Width < LogicalToDeviceUnits(680) ? 76 : 102);
    internal int Header => LogicalToDeviceUnits(29) + SourceHeader;
    private int RowHeight => LogicalToDeviceUnits(12);
    private int BodyHeight => Math.Max(1, Height - Header);

    internal VerticalChartView()
    {
        DoubleBuffered = true;
        edgeScroll.Tick += (_, _) =>
        {
            // Only scroll after the pointer has left the lane area during a box drag.
            if (!Capture || dragStart is not Point origin || !dragging || hitItems.Length != 0) return;
            var direction = dragEnd.Y < 0 ? -1 : dragEnd.Y >= Height ? 1 : 0;
            if (direction == 0) return;
            var first = start;
            ScrollRequested?.Invoke(start + direction * Math.Max(1, span / 40));
            dragStart = new(origin.X, origin.Y + (int)Math.Round((first - start) * (double)BodyHeight / span));
        };
        Disposed += (_, _) => edgeScroll.Dispose();
        ResizeRedraw = true;
        TabStop = true;
        Dock = DockStyle.Fill;
        BackColor = Background;
        AccessibleName = "縦型譜面。上から下へ時間が進みます";
    }

    internal void SetSourcePeaks(WaveTimeline.WavePeaks? envelope)
    {
        peaks = envelope;
        candidatePulses.Clear();
        InvalidateScene();
    }

    internal void SetChart(Item[] sorted, WaveTimeline.WavePeaks? envelope, int sampleRate, int length, BeatGrid beat, decimal tempo)
    {
        items = sorted;
        if (Capture) Capture = false;
        candidateMarks = sorted.Where(item => item.CandidateId.HasValue).ToDictionary(item => item.CandidateId!.Value);
        noteMarks = sorted.Where(item => item.NoteId.HasValue).DistinctBy(item => item.NoteId).ToDictionary(item => item.NoteId!.Value);
        candidatePulses.Clear();
        peaks = envelope;
        rate = sampleRate;
        frames = length;
        grid = beat;
        bpm = tempo;
        RefreshDenseGroups();
    }

    internal void SetWindow(int first, int count)
    {
        if (start == first && span == count) return;
        start = first; span = count; RefreshDenseGroups();
    }

    internal void SetStartMarker(int? frame)
    {
        InvalidateMarker(startMarker);
        startMarker = frame;
        InvalidateMarker(frame);
    }

    private void InvalidateMarker(int? frame)
    {
        if (frame is int value && value >= start && value < start + span)
            Invalidate(new Rectangle(0, Y(value) - 16, Width, 35));
    }

    internal void SetCandidatePulses(IEnumerable<CandidatePlayback.Pulse> pulses)
    {
        foreach (var (mark, _) in candidatePulses) Invalidate(PulseBounds(mark));
        candidatePulses.Clear();
        foreach (var pulse in pulses)
        {
            if (!(pulse.IsChartNote ? noteMarks : candidateMarks).TryGetValue(pulse.Id, out var mark)) continue;
            var bounds = PulseBounds(mark);
            if (bounds.IsEmpty) continue;
            candidatePulses.Add((mark, (int)(240 * pulse.Intensity)));
            Invalidate(bounds);
        }
    }

    private Rectangle PulseBounds(Item mark) => mark.Frame < start || mark.Frame > start + span ? Rectangle.Empty
        : Rectangle.Intersect(Rectangle.Inflate(BoundsOf(mark), 7, 7), new(0, Header, Width, BodyHeight));
    internal void SetPlayhead(int? frame)
    {
        var now = Environment.TickCount64;
        for (var i = 0; i < flashUntil.Length; i++)
            if (flashUntil[i] != 0 && (frame is null || flashUntil[i] <= now)) { flashUntil[i] = 0; Invalidate(Column(i + 1)); }
        if (playhead == frame) return;
        InvalidateLine(playhead);
        playhead = frame;
        InvalidateLine(frame);
    }

    private void InvalidateLine(int? frame)
    {
        if (frame is int value && value >= start && value <= start + span)
            Invalidate(new Rectangle(0, Y(value) - 3, Width, 7));
    }

    private void InvalidateScene() { sceneDirty = true; Invalidate(); }
    internal void SetKeys(string[] labels) { keys = labels; InvalidateScene(); }
    internal void FlashLane(int lane) { flashUntil[lane - 1] = Environment.TickCount64 + 130; Invalidate(); }

    internal void SetSelection(IReadOnlySet<int> ids, IReadOnlySet<int> suggestions, NoteCandidate? focus, int? next)
    {
        selected = ids;
        suggested = suggestions;
        candidate = focus;
        nextOnset = next;
        InvalidateScene();
    }

    private int Y(int frame) => Header + (int)Math.Round((frame - (double)start) * BodyHeight / Math.Max(1, span));
    private int At(int y) => start + (int)Math.Round((y - Header) * (double)span / BodyHeight);
    private int Lane(Point p)
    {
        for (int i = 1; i <= 6; i++) if (Column(i).Contains(p)) return i;
        return 0;
    }
    private Rectangle BoundsOf(Item item)
    {
        if (SplitSources && !Editable(item)) return SummaryBounds(item);
        var column = item.Lane == 0 && SplitSources ? Column(1) : item.Lane == 0 ? new Rectangle(Gutter / 2, Header, Gutter / 2, BodyHeight) : Column(item.Lane);
        if (item.Lane == 0 && SplitSources) column.Width = Math.Max(4, column.Width / 3);
        var inset = Math.Max(2, column.Width * 9 / 100);
        return new(column.X + inset, Y(item.Frame) - RowHeight / 2, Math.Max(1, column.Width - 2 * inset), RowHeight);
    }

    private IEnumerable<Item> Displayed(int first, int last)
    {
        var low = 0;
        var high = items.Length;
        while (low < high)
        {
            var middle = (low + high) / 2;
            if (items[middle].Frame < first) low = middle + 1;
            else high = middle;
        }
        for (var i = low; i < items.Length && items[i].Frame <= last; i++) yield return items[i];
    }

    internal Point PointFor(Item item)
    {
        var area = BoundsOf(item);
        return new(area.Left + area.Width / 2, Y(item.Frame));
    }

    protected override void OnResize(EventArgs e) { base.OnResize(e); ResizeSources(); RefreshDenseGroups(); }

    private void RefreshDenseGroups()
    {
        var groups = new List<DenseGroup>();
        if (span > 0 && Width > Gutter && Height > Header)
        {
            var displayed = Displayed(At(Header - RowHeight), At(Height + RowHeight));
            foreach (var lane in displayed.Where(Editable).GroupBy(item => item.Lane))
            {
                var members = new List<Item>();
                foreach (var item in lane)
                {
                    if (members.Count > 0 && Y(item.Frame) - Y(members[0].Frame) >= RowHeight) Flush();
                    members.Add(item);
                }
                Flush();

                void Flush()
                {
                    if (members.Count > 1)
                    {
                        var first = BoundsOf(members[0]);
                        var width = Math.Min(first.Width, LogicalToDeviceUnits(37));
                        var badge = new Rectangle(first.Right - width, Math.Max(Header, first.Top), width, RowHeight);
                        groups.Add(new(badge, members.ToArray()));
                    }
                    members.Clear();
                }
            }
        }
        denseGroups = groups.ToArray();
        InvalidateScene();
    }

    internal Item[] HitItems(Point point)
    {
        var badge = denseGroups.FirstOrDefault(group => group.Badge.Contains(point));
        var nearby = Displayed(At(point.Y - RowHeight), At(point.Y + RowHeight)).Where(item => Editable(item) && BoundsOf(item).Contains(point));
        return (badge is null ? nearby : nearby.Concat(badge.Items)).Distinct().OrderBy(item => item.Frame)
            .ThenBy(item => item.CandidateId).ThenBy(item => item.NoteId).ToArray();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        if (Width <= 0 || Height <= 0) return;
        if (scene?.Size != ClientSize)
        {
            scene?.Dispose();
            scene = new Bitmap(Width, Height,System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
            sceneDirty = true;
        }
        if (sceneDirty)
        {
            using var graphics = Graphics.FromImage(scene!);
            graphics.Clear(BackColor);
            PaintScene(graphics);
            sceneDirty = false;
            ScenePaints++;
        }
        var area = Rectangle.Intersect(e.ClipRectangle, ClientRectangle);
        if (area.Width > 0 && area.Height > 0)
        {
            var mode=e.Graphics.CompositingMode;
            e.Graphics.CompositingMode=System.Drawing.Drawing2D.CompositingMode.SourceCopy;
            e.Graphics.DrawImageUnscaled(scene!,0,0); // The paint DC clips the update region.
            e.Graphics.CompositingMode=mode;
        }
        var now = Environment.TickCount64;
        for (var i = 0; i < flashUntil.Length; i++)
            if (flashUntil[i] > now)
            {
                using var flash = new SolidBrush(Color.FromArgb(55, i == 5 ? Scratch : Adopted));
                e.Graphics.FillRectangle(flash, Column(i + 1));
            }
        if (startMarker is int marker && marker >= start && marker < start + span && rate > 0)
        {
            var y = Y(marker);
            using var orange = new Pen(Color.Orange) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dash };
            e.Graphics.DrawLine(orange, 0, y, Width, y);
            e.Graphics.FillPolygon(Brushes.Orange, [new Point(2, y - 5), new Point(12, y), new Point(2, y + 5)]);
            TextRenderer.DrawText(e.Graphics, $"{marker / (double)rate:F3} 秒", Font,
                new Point(14, Math.Clamp(y + 10, Header, Math.Max(Header, Height - Font.Height))), Color.Orange, Background,
                TextFormatFlags.NoPadding | TextFormatFlags.PreserveGraphicsClipping);
        }
        if (playhead is int frame && frame >= start && frame <= start + span)
            {
                using var glow = new Pen(Color.FromArgb(82,40,221,255), 5);
                e.Graphics.DrawLine(glow,0,Y(frame),Width,Y(frame));
                e.Graphics.DrawLine(Pens.LightCyan,0,Y(frame),Width,Y(frame));
            }
        if (candidatePulses.Count > 0)
        {
            var state = e.Graphics.Save();
            e.Graphics.SetClip(new Rectangle(0, Header, Width, BodyHeight), System.Drawing.Drawing2D.CombineMode.Intersect);
            using var halo = new Pen(Color.Cyan, 4);
            using var outline = new Pen(Color.Cyan, 2);
            foreach (var (mark, alpha) in candidatePulses)
            {
                if (!PulseBounds(mark).IntersectsWith(area)) continue;
                var edge = Rectangle.Inflate(BoundsOf(mark), 3, 3);
                halo.Color = Color.FromArgb(alpha / 3, 38, 191, 255);
                outline.Color = Color.FromArgb(alpha, 133, 246, 255);
                e.Graphics.DrawRectangle(halo, edge);
                e.Graphics.DrawRectangle(outline, edge);
            }
            e.Graphics.Restore(state);
        }
    }

    protected override void OnPaintBackground(PaintEventArgs e) { }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { scene?.Dispose(); sourceTimer.Dispose(); columnTips.Dispose(); ColumnMenu.Dispose(); }
        base.Dispose(disposing);
    }

    private void PaintScene(Graphics g)
    {
        LastDrawn = 0;
        using var divider = new Pen(Color.FromArgb(54, 71, 87));
        for (var lane = 1; lane <= 6; lane++)
        {
            var column = Column(lane);
            using var brush = new SolidBrush(LaneColors[lane == 6 ? 2 : (lane - 1) % 2]);
            g.FillRectangle(brush, column);
            if (dropLane == lane)
            {
                using var flash = new SolidBrush(Color.FromArgb(55, lane == 6 ? Scratch : Adopted));
                g.FillRectangle(flash, column);
            }
            g.DrawLine(divider, column.Left, Header, column.Left, Height);
            var label = column.Width < LogicalToDeviceUnits(64) ? lane == 6 ? "SCR" : $"K{lane}" : $"{(lane == 6 ? "SCR" : $"KEY{lane}")} · {keys[lane - 1]}";
            TextRenderer.DrawText(g, label, Font, new Rectangle(column.X, SourceHeader, column.Width, Header - SourceHeader), lane == 6 ? Scratch : Adopted,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
        }
        if (SplitSources) DrawSources(g);
        TextRenderer.DrawText(g, "時刻 / 小節", Font, new Point(4, Header / 4), Excluded);
        g.DrawLine(divider, 0, Header - 1, Width, Header - 1);
        if (frames == 0 || span == 0) return;

        g.SetClip(new Rectangle(0, Header, Width, BodyHeight));
        DrawAxis(g, divider);
        if (SplitSources && candidate != null)
        {
            using var guide = new Pen(Color.FromArgb(152, 130, 235, 250)) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dot };
            g.DrawLine(guide, Gutter, Y(candidate.Judge), Width, Y(candidate.Judge));
        }
        Item? focused = null;
        foreach (var item in Displayed(At(Header - RowHeight), At(Height + RowHeight)))
        {
            LastDrawn++;
            if (candidate is { } active && item.CandidateId == active.Id) focused = item;
            else DrawItem(item, false);
        }
        if (focused is not null) DrawItem(focused, true);
        foreach (var group in denseGroups)
        {
            g.FillRectangle(Brushes.DarkSlateGray, group.Badge);
            g.DrawRectangle(Pens.MediumTurquoise, group.Badge);
            TextRenderer.DrawText(g, $"×{group.Items.Length}", Font, group.Badge, Color.White,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
        }
        if(GameWindow is {} game)
        {
            using var shade=new SolidBrush(Color.FromArgb(142,6,12,22));
            int first=Y(Math.Clamp(game.Start,start,start+span)),last=Y(Math.Clamp(game.End,start,start+span));
            g.FillRectangle(shade,0,Header,Width,Math.Max(0,first-Header));
            g.FillRectangle(shade,0,last,Width,Math.Max(0,Height-last));
            MarkEdge(game.Start,"開始",Color.Aquamarine);
            MarkEdge(game.End,"終了",Color.LightSalmon);
            void MarkEdge(int at,string label, Color color)
            {
                if(at<start || at>start+span) return;
                int y=Math.Min(Height-2,Y(at));
                using var pen=new Pen(color,2);
                g.DrawLine(pen,Gutter,y,Width,y);
                TextRenderer.DrawText(g,label,Font,new Point(2,Math.Clamp(y,Header,Math.Max(Header,Height-Font.Height))),color,Background);
            }
        }
        if (candidate is { } focus)
        {
            Mark(focus.Onset, Adopted, Gutter - 41);
            Mark(focus.Cut.End, Pending, Gutter - 30);
            if (nextOnset is int next) Mark(next, Excluded, Gutter - 19);
        }
        if (dropFrame is int judge) g.DrawLine(Pens.Orange, Gutter, Y(judge), Width, Y(judge));
        if (dragging && hitItems.Length == 0 && dragStart is Point origin)
        {
            var box = Box(origin, dragEnd);
            using var tint = new SolidBrush(Color.FromArgb(58, 64, 193, 255));
            g.FillRectangle(tint, box);
            g.DrawRectangle(Pens.LightCyan, box);
        }
        g.ResetClip();

        void DrawItem(Item item, bool active)
        {
            var bounds = BoundsOf(item);
            var color = item.State == CandidateStatus.Adopted ? item.Lane == 6 ? Scratch : Adopted
                : item.State == CandidateStatus.Excluded ? Color.FromArgb(140, Excluded) : Pending;
            if (!Editable(item))
            {
                DrawSummary(g, bounds, color, item.State);
                return;
            }
            if (item.State == CandidateStatus.Adopted)
            {
                using var fill = new SolidBrush(color);
                g.FillRectangle(fill, Rectangle.Inflate(bounds, 0, -2));
            }
            else
            {
                using var edge = new Pen(color) { DashStyle = item.State == CandidateStatus.Excluded
                    ? System.Drawing.Drawing2D.DashStyle.Dash : System.Drawing.Drawing2D.DashStyle.Solid };
                g.DrawRectangle(edge, bounds);
            }
            if (item.State == CandidateStatus.Pending && item.CandidateId is int id && suggested.Contains(id))
            {
                using var dot = new SolidBrush(Pending);
                g.FillEllipse(dot, bounds.Left + 4, bounds.Top + (bounds.Height - 4) / 2, 4, 4);
            }
            if (active)
            {
                using var edge = new Pen(Color.Aqua, 2);
                g.DrawRectangle(edge, Rectangle.Inflate(bounds, 1, 1));
            }
            if(ClipChanges?.TryGetValue(item.CandidateId??-item.NoteId.GetValueOrDefault(),out var draft)==true)
            {
                using var ring=new Pen(NewClips?.Contains(draft.Id)==true?Color.SpringGreen:Color.Orange,2);
                g.DrawRectangle(ring,Rectangle.Inflate(bounds,3,3));
                if(draft.Overlap)g.FillEllipse(Brushes.Red,bounds.Right-5,bounds.Top-5,10,10);
            }
            if (!active && item.CandidateId is int selectedId && selected.Contains(selectedId))
            {
                using var border = new Pen(Color.White, 2);
                g.DrawRectangle(border, Rectangle.Inflate(bounds, 1, 1));
            }
        }

        void Mark(int frame, Color color, int x)
        {
            if (frame < start || frame > start + span) return;
            using var marker = new Pen(color) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dot };
            var y = Y(frame);
            g.DrawLine(marker, x, y, Gutter, y);
            using var dot = new SolidBrush(color);
            g.FillEllipse(dot, x - 2, y - 2, 5, 5);
        }
    }

    private (int Start,int Span,int Height,int Header,int Frames,WaveTimeline.WavePeaks? Peaks) waveKey;
    private (int Left,int Right)[] waveRows=[];
    private void DrawAxis(Graphics graphics, Pen divider)
    {
        var beat = 60d * rate / (double)bpm * grid.Meter.Pulse();
        int pulses = grid.Meter.Pulses();
        var stride = beat * BodyHeight / span < 14 ? pulses : 1;
        var step = beat * stride;
        var origin = grid.Visible ? grid.Origin : 0;
        if (!grid.Visible) step = rate;
        var first = (int)Math.Ceiling((start - origin) / step);
        for (var index = first; origin + index * step < start + span; index++)
        {
            var frame = (int)Math.Round(origin + index * step);
            var y = Y(frame);
            var bar = grid.Visible && index * stride >= 0 && index * stride % pulses == 0;
            graphics.DrawLine(divider, bar ? 0 : Gutter, y, Width, y);
            var label = bar ? $"{frame / (double)rate:F1}s  {index * stride / pulses + 1}小節" : $"{frame / (double)rate:F1}s";
            TextRenderer.DrawText(graphics, label, Font, new Point(3, y), Excluded);
        }
        if (peaks is null) return;
        using var waveform = new Pen(Color.FromArgb(89, 159, 185));
        var middle = Gutter - LogicalToDeviceUnits(13);
        var key=(start,span,Height,Header,frames,peaks);
        if(waveKey!=key)
        {
            int rows=(BodyHeight+2)/3;
            if(waveRows.Length!=rows) waveRows=new (int,int)[rows];
            for(int i=0;i<rows;i++)
            {
                int y=Header+i*3;
                var from=Math.Clamp(At(y),0,frames);
                var (low,high)=peaks.Get(from,Math.Clamp(At(y+3),from,frames));
                waveRows[i]=((int)Math.Round(Math.Clamp(low,-1,1)*11),(int)Math.Round(Math.Clamp(high,-1,1)*11));
            }
            waveKey=key;
        }
        for(int i=0;i<waveRows.Length;i++)
        {
            var row=waveRows[i];
            graphics.DrawLine(waveform,middle+row.Left,Header+i*3,middle+row.Right,Header+i*3);
        }
    }

    protected override void OnMouseWheel(MouseEventArgs e) => ScrollByWheel(e.Delta);

    internal void ScrollByWheel(int delta)
    {
        if (span != 0 && !Capture) ScrollRequested?.Invoke(start - (int)((long)delta * span / (120 * 8)));
    }

    protected override void OnMouseDown(MouseEventArgs e) => BeginGesture(e.Location, e.Button, ModifierKeys);

    internal Action<Item[]>? InlinePick;
    internal Dictionary<int,NoteCandidate>? ClipChanges;
    internal HashSet<int>? NewClips;
    internal void PreviewMarks(Item[] sorted){items=sorted;InvalidateScene();}
    internal void BeginGesture(Point location, MouseButtons button, Keys keys)
    {
        if(InlinePick!=null){if(button==MouseButtons.Left && location.Y>=Header && span>0 && HitItems(location) is {Length:>0} found)InlinePick(found);return;}
        if (SplitSources && SourceGesture(location, button)) return;
        if (button is not (MouseButtons.Left or MouseButtons.Right) || location.Y < Header || span == 0 || dragStart.HasValue) return;
        contextGesture = button == MouseButtons.Right;
        Focus();
        Capture = true;
        dragStart = dragEnd = location;
        modifiers = keys;
        dragging = false;
        hitItems = HitItems(location);
        dragItem = hitItems.Length == 1 ? hitItems[0] : null;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        SourceHint(e.Location);
        MoveGesture(e.Location);
    }

    internal void MoveGesture(Point location)
    {
        if (contextGesture || dragStart is not Point origin) return;
        if (!dragging && Math.Abs(location.X - origin.X) < SystemInformation.DragSize.Width && Math.Abs(location.Y - origin.Y) < SystemInformation.DragSize.Height) return;
        dragging = true;
        dragEnd = location;
        edgeScroll.Enabled = hitItems.Length == 0 && (location.Y < 0 || location.Y >= Height);
        dropLane = dragItem?.NoteId is not null && modifiers == Keys.None && ClientRectangle.Contains(location) ? Lane(location) : null;
        dropFrame = dragItem?.NoteId is not null && modifiers == Keys.Alt && ClientRectangle.Contains(location) && (!SplitSources || Lane(location) > 0)
            ? Math.Clamp(At(location.Y), 0, frames - 1) : null;
        InvalidateScene();
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (e.Button == (contextGesture ? MouseButtons.Right : MouseButtons.Left)) EndGesture(e.Location);
    }

    internal bool CancelGesture()
    {
        if (dragStart is null) return false;
        ResetGesture();
        Capture = false;
        return true;
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData) =>
        keyData == Keys.Escape && CancelGesture() || base.ProcessCmdKey(ref msg, keyData);

    internal void EndGesture(Point location)
    {
        if (dragStart is not Point origin) return;
        var item = dragItem;
        var hits = hitItems;
        var wasDragging = dragging;
        var context = contextGesture;
        var target = dropLane;
        var judge = dropFrame;
        ResetGesture();
        Capture = false;
        if (context)
        {
            if (hits.Length > 0 && ClientRectangle.Contains(location)) MenuRequested?.Invoke(hits, location);
            return;
        }
        if (!wasDragging && hits.Length > 1 && ClientRectangle.Contains(location)) DensePicked?.Invoke(hits, modifiers);
        else if (!wasDragging && item is not null && ClientRectangle.Contains(location)) Picked?.Invoke(item, modifiers);
        else if (!wasDragging && modifiers == Keys.None && origin.X < Gutter && location.X < Gutter && location.Y >= Header && ClientRectangle.Contains(location))
            StartRequested?.Invoke(TimelineViewport.SampleAt((location.Y - Header) / (double)BodyHeight, start, span, frames));
        else if (!wasDragging && modifiers == Keys.None && ClientRectangle.Contains(location)) EmptyPicked?.Invoke();
        else if (wasDragging && item?.NoteId is not null && target is > 0 && item.Lane != target) LaneMoved?.Invoke(item, target.Value);
        else if (wasDragging && item?.NoteId is not null && judge is int sample && sample != item.Frame) JudgeMoved?.Invoke(item, sample);
        else if (wasDragging && hits.Length == 0)
        {
            var region = Box(origin, location);
            BoxSelected?.Invoke(Displayed(At(region.Top - RowHeight), At(region.Bottom + RowHeight))
                .Where(mark => Editable(mark) && mark.CandidateId.HasValue && region.IntersectsWith(BoundsOf(mark))).Select(mark => mark.CandidateId!.Value).ToArray(),
                modifiers.HasFlag(Keys.Control));
        }
    }

    protected override void OnMouseCaptureChanged(EventArgs e) { if (!Capture) ResetGesture(); base.OnMouseCaptureChanged(e); }

    private void ResetGesture() { edgeScroll.Stop(); contextGesture = false; dragStart = null; dragItem = null; hitItems = []; dragging = false; dropLane = dropFrame = null; InvalidateScene(); }
    private static Rectangle Box(Point a, Point b) => Rectangle.FromLTRB(Math.Min(a.X, b.X), Math.Min(a.Y, b.Y), Math.Max(a.X, b.X) + 1, Math.Max(a.Y, b.Y) + 1);
}
