namespace RhythmAudioLab.Editor;

internal sealed class WaveTimeline : Control
{
    private AudioTrack? original;
    private Band[] bands = [];
    private int firstStem;
    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<AudioTrack, WavePeaks> Peaks = new();
    private IReadOnlyList<ChartNote> notes = [];
    private IReadOnlyList<NoteCandidate> candidates = [];
    private BeatGrid? beatGrid;
    private decimal tempo = 120;
    private int? candidateFocus;
    private bool tutorialConfirmation;
    private int viewStart, viewLength;
    private int? dragStart, playhead, noteId;
    private const int LabelWidth = 124;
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

    [System.ComponentModel.Browsable(false)]
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    internal bool TutorialConfirmation
    {
        get => tutorialConfirmation;
        set { if (tutorialConfirmation != value) { tutorialConfirmation = value; Invalidate(); } }
    }

    public FrameRange Selection { get; private set; }
    public int ViewStart => viewStart;
    internal (FrameRange Selection, int Start, int Length, int Stem) View => (Selection, viewStart, viewLength, firstStem);
    public int ScrollLimit => (original?.Frames ?? 0) - viewLength;
    internal WavePeaks? PeaksFor(string? id) => bands.FirstOrDefault(band => band.Id == id)?.Peaks ?? bands.FirstOrDefault()?.Peaks;
    public event Action? RangeChanged;
    public event Action<int>? NotePicked;
    public event Action<int>? CandidatePicked;
    public event Action? ViewChanged;

    internal sealed record Band(string Id, string Label, WavePeaks Peaks, bool Invert = false);

    internal static Band[] BuildBands(AudioTrack track, IReadOnlyList<LoadedStem> stems)
    {
        var raw = Peaks.GetValue(track, audio => new(audio));
        return [new(StemLibrary.OriginalId, "原曲", raw),
            .. stems.Select(stem => new Band(stem.Spec.Id, $"{(stem.Spec.Active ? "●" : "○")} {stem.Spec.Name}",
                Peaks.GetValue(stem.Aligned!.Track, audio => new(audio)), stem.Spec.Invert))];
    }

    public void SetAudio(AudioTrack track, Band[] display, IReadOnlyList<ChartNote> chart, bool reset)
    {
        original = track;
        bands = display;
        firstStem = Math.Clamp(firstStem, 0, Math.Max(0, bands.Length - 4));
        notes = chart;
        if (reset)
        {
            Selection = track.Extent;
            Fit();
            RangeChanged?.Invoke();
        }
        Invalidate();
    }

    internal void ClearAudio()
    {
        original = null;
        bands = [];
        notes = [];
        firstStem = viewLength = viewStart = 0;
        Selection = default;
        dragStart = playhead = noteId = null;
        NotifyView();
    }

    internal void RestoreView((FrameRange Selection, int Start, int Length, int Stem) view)
    {
        (Selection, viewStart, viewLength, firstStem) = view;
        NotifyView();
    }

    public void RevealStem(string? id)
    {
        var index = Array.FindIndex(bands, band => band.Id == id) - 1;
        if (index < 0) return;
        if (index < firstStem) firstStem = index;
        if (index >= firstStem + 3) firstStem = index - 2;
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
    internal void ShowAssist(IReadOnlyList<NoteCandidate> items, BeatGrid? grid, decimal bpm, int? focus = null)
    {
        candidates = items;
        beatGrid = grid;
        tempo = bpm;
        candidateFocus = focus;
        Invalidate();
    }
    public void SetPlayhead(int? frame)
    {
        if (playhead == frame) return;
        InvalidateCursor(playhead);
        playhead = frame;
        InvalidateCursor(playhead);
    }

    private void InvalidateCursor(int? frame)
    {
        if (frame is int value && value >= viewStart && value <= viewStart + viewLength)
            Invalidate(new Rectangle(X(value) - 2, 0, 5, Height));
    }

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
    private int VisibleBands => Math.Max(1, Math.Min(4, bands.Length));
    private int WaveHeight => Math.Max(18, (Height - AxisHeight) * 55 / (100 * VisibleBands));
    private int LanesTop => AxisHeight + WaveHeight * VisibleBands;
    private int LaneHeight => Math.Max(8, (Height - LanesTop - 3) / 6);
    private int X(int frame) => LabelWidth + (int)((frame - (long)viewStart) * PlotWidth / Math.Max(1, viewLength));
    private int FrameAt(int x) => viewStart + (int)(Math.Clamp(x - LabelWidth, 0, PlotWidth) * (long)viewLength / PlotWidth);

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (original is null || e.Button != MouseButtons.Left || e.X < LabelWidth) return;
        if (CandidatePicked is not null && e.Y >= AxisHeight && e.Y < LanesTop)
        {
            var index = (e.Y - AxisHeight) / WaveHeight;
            var band = index == 0 ? bands[0] : bands[firstStem + index];
            var item = candidates.Where(candidate => candidate.SourceId == band.Id && Math.Abs(X(candidate.Onset) - e.X) <= 8)
                .MinBy(candidate => Math.Abs(X(candidate.Onset) - e.X));
            if (item is not null) { CandidatePicked.Invoke(item.Id); return; }
        }
        if (e.Y >= LanesTop)
        {
            var lane = (e.Y - LanesTop) / LaneHeight + 1;
            var candidate = notes.Where(n => n.Lane == lane && (Math.Abs(X(n.PlaybackStart) - e.X) < 8 || e.X >= X(n.Cut.Start) && e.X <= X(n.Cut.End)))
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
            DrawTutorialConfirmation(g);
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
        DrawWave(g, bands[0], AxisHeight, RawColor, grid);
        for (var i = 1; i < VisibleBands; i++)
            DrawWave(g, bands[firstStem + i], AxisHeight + WaveHeight * i, TargetColor, grid);
        for (var lane = 1; lane <= 6; lane++)
        {
            var y = LanesTop + (lane - 1) * LaneHeight;
            g.DrawLine(grid, 0, y, Width, y);
            TextRenderer.DrawText(g, lane == 6 ? "SCRATCH" : $"KEY{lane}", Font, new Point(6, y), Color.LightGray);
        }
        if (beatGrid is { Visible: true } beat)
        {
            var period = beat.Step(original.Rate, tempo);
            var thin = Math.Max(1, Math.Ceiling(viewLength / (period * Math.Max(1, PlotWidth / 7))));
            var stride = thin * period;
            var first = Math.Ceiling((viewStart - beat.Origin) / stride);
            using var beatPen = new Pen(Color.FromArgb(106, 115, 150)) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dot };
            for (var n = first; beat.Origin + n * stride <= viewEnd; n++)
            {
                var x = X((int)Math.Round(beat.Origin + n * stride));
                g.DrawLine(beatPen, x, AxisHeight, x, Height);
            }
        }
        var state = g.Save();
        g.SetClip(new Rectangle(LabelWidth, LanesTop, PlotWidth, Math.Max(1, Height - LanesTop)));
        using var bar = new SolidBrush(Color.FromArgb(66, 147, 118));
        using var active = new SolidBrush(Color.FromArgb(140, 208, 167));
        using var marker = new Pen(Color.FromArgb(200, 243, 212), 2);
        using var judgment = new Pen(Color.FromArgb(170, 220, 255)) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dot };
        foreach (var note in notes)
        {
            var y = LanesTop + (note.Lane - 1) * LaneHeight;
            var left = X(note.Cut.Start);
            if (note.Cut.End > viewStart && note.Cut.Start < viewEnd)
                g.FillRectangle(note.Id == noteId ? active : bar, left, y + 3, Math.Max(3, X(note.Cut.End) - left), Math.Max(3, LaneHeight - 6));
            if (note.PlaybackStart >= viewStart && note.PlaybackStart <= viewEnd)
                g.DrawLine(marker, X(note.PlaybackStart), y + 1, X(note.PlaybackStart), y + LaneHeight - 1);
            if (note.Start != note.PlaybackStart && note.Start >= viewStart && note.Start <= viewEnd)
                g.DrawLine(judgment, X(note.Start), y + 1, X(note.Start), y + LaneHeight - 1);
        }
        g.Restore(state);
        DrawCandidates(g, viewEnd);
        if (playhead is int frame && frame >= viewStart && frame <= viewEnd)
        {
            using var cursor = new Pen(Color.FromArgb(252, 212, 114), 2);
            g.DrawLine(cursor, X(frame), 0, X(frame), Height);
        }
        DrawTutorialConfirmation(g);
    }

    private void DrawTutorialConfirmation(Graphics graphics)
    {
        if (!tutorialConfirmation || Width < 6 || Height < 6) return;
        var inset = Math.Max(2, LogicalToDeviceUnits(2));
        if (Width <= inset * 2 || Height <= inset * 2) return;
        using var pen = new Pen(Color.DeepSkyBlue, inset * 2);
        graphics.DrawRectangle(pen, inset, inset, Width - 2 * inset - 1, Height - 2 * inset - 1);
    }

    private void DrawCandidates(Graphics g, int viewEnd)
    {
        using var pending = new Pen(Color.Gold);
        using var adopted = new Pen(Color.MediumSpringGreen);
        using var excluded = new Pen(Color.SlateGray);
        using var focus = new Pen(Color.White, 2);
        using var grid = new Pen(Color.DeepSkyBlue, 2);
        foreach (var item in candidates)
        {
            var pen = item.Id == candidateFocus ? focus : item.Status switch
            {
                CandidateStatus.Adopted => adopted, CandidateStatus.Excluded => excluded, _ => pending,
            };
            if (item.Onset >= viewStart && item.Onset <= viewEnd)
            {
                for (var i = 1; i < VisibleBands; i++)
                {
                    if (bands[firstStem + i].Id != item.SourceId) continue;
                    var top = AxisHeight + i * WaveHeight;
                    var at = X(item.Onset);
                    g.DrawLine(pen, at, top, at, top + WaveHeight - 1);
                    g.DrawLine(pen, at - 3, top + 4, at + 3, top + 4);
                }
            }
            if (item.Lane > 0 && item.Judge >= viewStart && item.Judge <= viewEnd && item.Status == CandidateStatus.Pending)
            {
                var y = LanesTop + (item.Lane - 1) * LaneHeight;
                g.DrawLine(item.Judge == item.Onset ? pen : grid, X(item.Judge), y + 2, X(item.Judge), y + LaneHeight - 2);
            }
        }
        if (candidateFocus is not int id || candidates.FirstOrDefault(item => item.Id == id) is not { } chosen) return;
        var band = Array.FindIndex(bands, item => item.Id == chosen.SourceId) - firstStem;
        if (band < 1 || band >= VisibleBands) return;
        var next = candidates.Where(item => item.SourceId == chosen.SourceId && item.Onset > chosen.Onset).Select(item => (int?)item.Onset).Min();
        var y0 = AxisHeight + band * WaveHeight;
        foreach (var (frame, label, pen) in new[] { ((int?)chosen.Onset, "発音", focus), ((int?)chosen.Cut.End, "切抜き終端", pending), (next, "次の発音", grid) })
        {
            if (frame is not int sample || sample < viewStart || sample > viewEnd) continue;
            var x = X(sample);
            g.DrawLine(pen, x, y0, x, y0 + WaveHeight - 1);
            TextRenderer.DrawText(g, label, Font, new Point(x + 3, y0 + WaveHeight / 2), pen.Color);
        }
    }

    private void DrawWave(Graphics g, Band band, int top, Color color, Pen grid)
    {
        TextRenderer.DrawText(g, band.Label, Font, new Rectangle(5, top + 4, LabelWidth - 6, WaveHeight - 4), color, TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
        var center = top + WaveHeight / 2;
        g.DrawLine(grid, LabelWidth, center, Width, center);
        var zoom = WaveHeight * 0.42f;
        using var signal = new Pen(color);
        var clip = g.ClipBounds;
        var first = Math.Max(0, (int)Math.Floor(clip.Left) - LabelWidth);
        var last = Math.Min(PlotWidth, (int)Math.Ceiling(clip.Right) - LabelWidth);
        for (var x = first; x < last; x++)
        {
            var start = viewStart + (int)(x * (long)viewLength / PlotWidth);
            var finish = viewStart + (int)((x + 1) * (long)viewLength / PlotWidth);
            var (low, high) = band.Peaks.Get(start, Math.Max(start + 1, finish));
            if (band.Invert) (low, high) = (-high, -low);
            g.DrawLine(signal, LabelWidth + x, center - Math.Clamp(high, -1, 1) * zoom,
                LabelWidth + x, center - Math.Clamp(low, -1, 1) * zoom + 1);
        }
    }

    internal sealed class WavePeaks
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
