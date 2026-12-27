namespace RhythmAudioLab.Editor;

// Reflow the surrounding stack only when the required height changes.
// A normal AutoSize label negotiates its size with every parent on each text change.
internal sealed class SourceSummary : Label
{
    internal SourceSummary(string text, int width)
    {
        AutoSize = false;
        Width = width;
        MaximumSize = new(width, 0);
        Padding = new(2,4,2,4);
        UseMnemonic = false;
        Dock = DockStyle.Top;
        Text = text;
    }

    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Fit(); }
    protected override void OnFontChanged(EventArgs e) { base.OnFontChanged(e); Fit(); }
    protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); Fit(); }

    private void Fit()
    {
        if (Width <= Padding.Horizontal || string.IsNullOrEmpty(Text)) return;
        var size = TextRenderer.MeasureText(Text, Font, new(Width - Padding.Horizontal, int.MaxValue),
            TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix | TextFormatFlags.TextBoxControl);
        var height = size.Height + Padding.Vertical;
        if (Height != height) Height = height;
    }
}
