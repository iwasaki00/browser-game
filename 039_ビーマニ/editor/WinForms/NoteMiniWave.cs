using System.Drawing.Drawing2D;

namespace RhythmAudioLab.Editor;

internal sealed class NoteMiniWave : Control
{
    private NoteAudition? note;

    internal NoteMiniWave()
    {
        Height = 106;
        Dock = DockStyle.Fill;
        BackColor = Color.FromArgb(16, 25, 35);
        DoubleBuffered = ResizeRedraw = true;
        AccessibleName = "選んだ音の波形。水色はフェード後、水色の縦線は切り抜き範囲、黄色は検出した発音位置です";
    }

    internal void ShowNote(NoteAudition? value) { note = value; Invalidate(); }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        if (note is not { } item || Width < 16 || Height < 30) return;
        var g = e.Graphics;
        var margin = Math.Max(1, item.Clip.Rate * 20 / 1000);
        var start = Math.Max(0, item.Cut.Start - margin);
        var end = Math.Min(item.Source.Frames, item.Cut.End + margin);
        var body = new Rectangle(5, 17, Width - 10, Height - 36);
        int X(int frame) => body.Left + (int)Math.Round((frame - start) * (double)body.Width / (end - start));
        int Frame(int x) => start + (int)((x - body.Left) * (long)(end - start) / body.Width);
        var middle = body.Top + body.Height / 2;
        using var cut = new SolidBrush(Color.FromArgb(31, 76, 92));
        g.FillRectangle(cut, X(item.Cut.Start), body.Top, Math.Max(1, X(item.Cut.End) - X(item.Cut.Start)), body.Height);
        using var fades = new HatchBrush(HatchStyle.ForwardDiagonal, Color.FromArgb(55, 215, 199, 152), Color.Transparent);
        foreach (var region in new[] { new FrameRange(item.Cut.Start, item.Cut.Start + item.FadeIn), new(item.Cut.End - item.FadeOut, item.Cut.End) })
            if (region.Length > 0) g.FillRectangle(fades, X(region.Start), body.Top, Math.Max(1, X(region.End) - X(region.Start)), body.Height);
        g.DrawLine(Pens.DimGray, body.Left, middle, body.Right, middle);
        var peak = Math.Max(item.SourceLevel.Peak, item.ClipLevel.Peak);
        var amplitude = Math.Max(.0000001f, peak) * 1.05f;
        using var sourcePen = new Pen(Color.FromArgb(109, 129, 154));
        using var clipPen = new Pen(Color.FromArgb(130, 224, 246));
        for (var x = body.Left; x < body.Right; x++)
        {
            var from = Frame(x);
            var to = Math.Min(end, Math.Max(from + 1, Frame(x + 1)));
            DrawEnvelope(item.Source, from, to, sourcePen, x, 0);
            var clipRange = new FrameRange(from, to).Intersect(item.Cut);
            if (clipRange.Length > 0) DrawEnvelope(item.Clip, clipRange.Start, clipRange.End, clipPen, x, item.Cut.Start);
        }
        g.DrawLine(Pens.LightSkyBlue, X(item.Cut.Start), body.Top, X(item.Cut.Start), body.Bottom);
        g.DrawLine(Pens.LightSkyBlue, X(item.Cut.End), body.Top, X(item.Cut.End), body.Bottom);
        if (item.Onset is int onset && onset >= start && onset <= end)
            g.DrawLine(Pens.Gold, X(onset), body.Top, X(onset), body.Bottom);
        TextRenderer.DrawText(g, "原音  /  フェード後", Font, new Point(5, 0), Color.LightSkyBlue);
        TextRenderer.DrawText(g, $"{item.Clip.MsFromFrames(item.Clip.Frames):0.###} ms　表示は自動拡大", Font,
            new Point(5, Height - 17), Color.LightGray);

        void DrawEnvelope(AudioTrack audio, int from, int to, Pen pen, int x, int offset)
        {
            float lo = 0, hi = 0;
            for (var i = (from - offset) * audio.Channels; i < (to - offset) * audio.Channels; i++)
            {
                lo = Math.Min(lo, audio.Samples[i]);
                hi = Math.Max(hi, audio.Samples[i]);
            }
            var height = body.Height / 2f;
            g.DrawLine(pen, x, middle - Math.Clamp(hi / amplitude, -1, 1) * height,
                x, middle - Math.Clamp(lo / amplitude, -1, 1) * height);
        }
    }
}
