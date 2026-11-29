namespace RhythmAudioLab.Editor;

internal sealed class WaveTimeline : Control
{
    private AudioTrack? original;
    private WavePeaks? rawPeaks, targetPeaks;
    private IReadOnlyList<ChartNote> notes = [];
    private int viewStart, viewLength;
    private int? dragStart, playhead, noteId;
    private const int LabelWidth = 76;
    private const int AxisHeight = 28;
    private static readonly Color RawColor = Color.FromArgb(155, 216, 250);
    private static readonly Color TargetColor = Color.FromArgb(251, 188, 135);

    public WaveTimeline()
    {
        DoubleBuffered = true;
        ResizeRedraw = true;
        BackColor = Color.FromArgb(21, 29, 39);
        ForeColor = Color.White;
        TabStop = false;
        AccessibleName = "原曲・対象音の波形とノートのタイムライン";
    }

    public FrameRange Selection { get; private set; }
    public int ViewStart => viewStart;
    public int ScrollLimit => (original?.Frames ?? 0) - viewLength;
    public event Action? RangeChanged;
    public event Action<int>? NotePicked;
    public event Action? ViewChanged;

    public void SetAudio(AudioTrack track, AlignedTarget? target, IReadOnlyList<ChartNote> chart, bool reset)
    {
        if (original != track)
        {
            original = track;
            rawPeaks = new(track);
        }
        if (target?.Track != targetPeaks?.Track) targetPeaks = target is null ? null : new(target.Track);
        notes = chart;
        if (reset)
        {
            Selection = track.Extent;
            Fit();
            RangeChanged?.Invoke();
        }
        Invalidate();
    }

    public void Select(FrameRange selection, bool ensureVisible = false)
    {
        if (original is null) return;
        selection.Validate(original.Frames);
        Selection = selection;
        if (ensureVisible && (selection.Start < viewStart || selection.Start >= viewStart + viewLength))
            Pan(selection.Start - viewLength / 4);
        RangeChanged?.Invoke();
        Invalidate();
    }

    public void FocusNote(int? id) { noteId = id; Invalidate(); }
    public void SetPlayhead(int? frame) { if (playhead != frame) { playhead = frame; Invalidate(); } }

    public void Fit()
    {
        if (original is null) return;
        viewStart = 0;
        viewLength = original.Frames;
        NotifyView();
    }

    public void Zoom(double multiplier)
    {
        if (original is null) return;
        var focus = Selection.Length < viewLength ? Selection.Start + Selection.Length / 2 : viewStart + viewLength / 2;
        viewLength = Math.Clamp((int)Math.Round(viewLength * multiplier), Math.Min(original.Frames, original.Rate / 20), original.Frames);
        Pan(focus - viewLength / 2);
    }

    public void Pan(int start)
    {
        viewStart = Math.Clamp(start, 0, ScrollLimit);
        NotifyView();
    }

    private void NotifyView() { ViewChanged?.Invoke(); Invalidate(); }
    private int PlotWidth => Math.Max(1, Width - LabelWidth - 6);
    private int WaveHeight => Math.Max(18, (Height - AxisHeight) * 27 / 100);
    private int LanesTop => AxisHeight + WaveHeight * 2;
    private int LaneHeight => Math.Max(8, (Height - LanesTop - 3) / 6);
    private int X(int frame) => LabelWidth + (int)((frame - (long)viewStart) * PlotWidth / Math.Max(1, viewLength));
    private int FrameAt(int x) => viewStart + (int)(Math.Clamp(x - LabelWidth, 0, PlotWidth) * (long)viewLength / PlotWidth);

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (original is null || e.Button != MouseButtons.Left || e.X < LabelWidth) return;
        if (e.Y >= LanesTop)
        {
            var lane = (e.Y - LanesTop) / LaneHeight + 1;
            var candidate = notes.Where(n => n.Lane == lane && (Math.Abs(X(n.PlaybackStart) - e.X) < 8 || e.X >= X(n.Start) && e.X <= X(n.Cut.End)))
                .MinBy(n => Math.Abs(X(n.PlaybackStart) - e.X));
            if (candidate is not null) { NotePicked?.Invoke(candidate.Id); return; }
        }
        dragStart = Math.Min(FrameAt(e.X), original.Frames - 1);
        Capture = true;
        DragTo(e.X);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        if (dragStart is not null) DragTo(e.X);
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (dragStart is null) return;
        DragTo(e.X);
        dragStart = null;
        Capture = false;
        RangeChanged?.Invoke();
    }

    protected override void OnMouseCaptureChanged(EventArgs e)
    {
        base.OnMouseCaptureChanged(e);
        if (!Capture && dragStart is not null) { dragStart = null; RangeChanged?.Invoke(); }
    }

    private void DragTo(int x)
    {
        var start = dragStart!.Value;
        var frame = FrameAt(x);
        Selection = new(Math.Min(start, frame), Math.Max(start + (frame == start ? 1 : 0), frame));
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        if (original is null)
        {
            TextRenderer.DrawText(g, "原曲WAVまたはデモを読み込むと、ここに波形が表示されます。", Font, ClientRectangle, Color.LightGray,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            return;
        }
        var viewEnd = viewStart + viewLength;
        using var grid = new Pen(Color.FromArgb(56, 71, 91));
        using var selected = new SolidBrush(Color.FromArgb(58, 77, 106));
        var shade = Selection.Intersect(new(viewStart, viewEnd));
        if (shade.Length > 0) g.FillRectangle(selected, X(shade.Start), AxisHeight, Math.Max(1, X(shade.End) - X(shade.Start)), Height - AxisHeight);
        var seconds = viewLength / (double)original.Rate;
        var wanted = seconds / Math.Max(2, PlotWidth / 90);
        var power = Math.Pow(10, Math.Floor(Math.Log10(wanted)));
        var step = (wanted / power <= 2 ? 2 : wanted / power <= 5 ? 5 : 10) * power;
        for (var time = Math.Ceiling(viewStart / (double)original.Rate / step) * step; time <= viewEnd / (double)original.Rate; time += step)
        {
            var x = X((int)Math.Round(time * original.Rate));
            g.DrawLine(grid, x, AxisHeight - 5, x, Height);
            TextRenderer.DrawText(g, $"{time:F3}s", Font, new Point(x + 2, 4), Color.LightGray);
        }
        DrawWave(g, rawPeaks, AxisHeight, "原曲", RawColor, grid);
        DrawWave(g, targetPeaks, AxisHeight + WaveHeight, "対象音", TargetColor, grid);
        for (var lane = 1; lane <= 6; lane++)
        {
            var y = LanesTop + (lane - 1) * LaneHeight;
            g.DrawLine(grid, 0, y, Width, y);
            TextRenderer.DrawText(g, lane == 6 ? "SCR" : $"鍵 {lane}", Font, new Point(6, y), Color.LightGray);
        }
        var state = g.Save();
        g.SetClip(new Rectangle(LabelWidth, LanesTop, PlotWidth, Math.Max(1, Height - LanesTop)));
        using var bar = new SolidBrush(Color.FromArgb(66, 147, 118));
        using var active = new SolidBrush(Color.FromArgb(140, 208, 167));
        using var marker = new Pen(Color.FromArgb(200, 243, 212), 2);
        foreach (var note in notes)
        {
            var y = LanesTop + (note.Lane - 1) * LaneHeight;
            var left = X(note.Start);
            if (note.Cut.End > viewStart && note.Start < viewEnd)
                g.FillRectangle(note.Id == noteId ? active : bar, left, y + 3, Math.Max(3, X(note.Cut.End) - left), Math.Max(3, LaneHeight - 6));
            if (note.PlaybackStart >= viewStart && note.PlaybackStart <= viewEnd)
                g.DrawLine(marker, X(note.PlaybackStart), y + 1, X(note.PlaybackStart), y + LaneHeight - 1);
        }
        g.Restore(state);
        if (playhead is int frame && frame >= viewStart && frame <= viewEnd)
        {
            using var cursor = new Pen(Color.FromArgb(252, 212, 114), 2);
            g.DrawLine(cursor, X(frame), 0, X(frame), Height);
        }
    }

    private void DrawWave(Graphics g, WavePeaks? peaks, int top, string label, Color color, Pen grid)
    {
        TextRenderer.DrawText(g, label, Font, new Point(6, top + 4), color);
        var center = top + WaveHeight / 2;
        g.DrawLine(grid, LabelWidth, center, Width, center);
        if (peaks is null) return;
        var zoom = WaveHeight * 0.42f;
        using var signal = new Pen(color);
        for (var x = 0; x < PlotWidth; x++)
        {
            var start = viewStart + (int)(x * (long)viewLength / PlotWidth);
            var finish = viewStart + (int)((x + 1) * (long)viewLength / PlotWidth);
            var (low, high) = peaks.Get(start, Math.Max(start + 1, finish));
            g.DrawLine(signal, LabelWidth + x, center - Math.Clamp(high, -1, 1) * zoom,
                LabelWidth + x, center - Math.Clamp(low, -1, 1) * zoom + 1);
        }
    }

    private sealed class WavePeaks
    {
        private const int Block = 256;
        private readonly (float Low, float High)[] blocks;
        public AudioTrack Track { get; }

        public WavePeaks(AudioTrack track)
        {
            Track = track;
            blocks = new (float, float)[(track.Frames + Block - 1) / Block];
            for (var i = 0; i < blocks.Length; i++) blocks[i] = Scan(i * Block, Math.Min(track.Frames, (i + 1) * Block));
        }

        public (float Low, float High) Get(int start, int end)
        {
            var middle = Math.Min(end, (start + Block - 1) / Block * Block);
            var (low, high) = Scan(start, middle);
            while (middle + Block <= end)
            {
                var block = blocks[middle / Block];
                low = Math.Min(low, block.Low);
                high = Math.Max(high, block.High);
                middle += Block;
            }
            var tail = Scan(middle, end);
            return (Math.Min(low, tail.Low), Math.Max(high, tail.High));
        }

        private (float Low, float High) Scan(int start, int end)
        {
            float low = 0, high = 0;
            for (var i = start * Track.Channels; i < end * Track.Channels; i++)
            {
                low = Math.Min(low, Track.Samples[i]);
                high = Math.Max(high, Track.Samples[i]);
            }
            return (low, high);
        }
    }
}
