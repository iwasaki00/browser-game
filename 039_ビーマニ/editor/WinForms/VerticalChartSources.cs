using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class VerticalChartView
{
    private SourceColumn[] parts = [];
    private Dictionary<string, int> sourceIndex = [];
    private int active;
    private double[] weights = [], initial = [], target = [];
    private readonly Stopwatch transition = new();
    private readonly System.Windows.Forms.Timer sourceTimer = new() { Interval = 15 };
    private readonly ToolTip columnTips = new();
    private string? hoverId;
    private int SourceHeader => SplitSources ? LogicalToDeviceUnits(34) : 0;
    private bool SplitSources => parts.Length > 0;
    internal bool Transitioning => sourceTimer.Enabled;
    internal double LastTransitionMs { get; private set; }
    internal event Action<string>? ActivateSource;
    internal event Action<string, int>? MoveSource;
    internal event Action? ShowCombined;
    private static readonly Color[] Accents = [Color.FromArgb(255,171,93), Color.FromArgb(192,162,255),
        Color.FromArgb(110,229,170), Color.FromArgb(106,212,255), Color.FromArgb(239,164,204), Color.Silver];

    internal void SetSources(SourceColumn[] next, string? selectedId, bool animate)
    {
        var index = Math.Max(0, Array.FindIndex(next, c => c.Id == selectedId));
        var same = parts.Select(p => p.Id).SequenceEqual(next.Select(p => p.Id));
        bool switching = same && index != active;
        if (switching || !same) CancelGesture();
        parts = next;
        active = index;
        sourceIndex = parts.Select((p,i) => (p.Id,i)).ToDictionary(x => x.Id, x => x.i);
        hoverId = null;
        columnTips.SetToolTip(this, null);
        if (!same || !animate || !SplitSources) ResizeSources();
        else if (switching)
        {
            initial = weights.ToArray();
            target = TargetWidths();
            transition.Restart();
            sourceTimer.Tick -= Animate;
            sourceTimer.Tick += Animate;
            sourceTimer.Start();
        }
        RefreshDenseGroups();
    }

    private double[] TargetWidths() => SourceColumn.Weights(parts.Length, active, (Width - Gutter) * 96d / DeviceDpi);

    private void ResizeSources()
    {
        sourceTimer.Stop();
        weights = TargetWidths();
    }

    private void Animate(object? sender, EventArgs args)
    {
        var f = SourceColumn.Ease(transition.Elapsed.TotalMilliseconds);
        for (var i = 0; i < weights.Length; i++) weights[i] = initial[i] + (target[i] - initial[i]) * f;
        if (f >= 1) { LastTransitionMs = transition.Elapsed.TotalMilliseconds; sourceTimer.Stop(); }
        // Animation changes x only. Group membership depends on time, zoom and active source.
        for(int i=0;i<denseGroups.Length;i++)
        {
            var group=denseGroups[i];
            var first=BoundsOf(group.Items[0]);
            int width=Math.Min(first.Width,LogicalToDeviceUnits(37));
            denseGroups[i]=group with {Badge=new(first.Right-width,group.Badge.Y,width,RowHeight)};
        }
        InvalidateScene();
    }

    private bool Editable(Item mark) => !SplitSources || Index(mark) == active;
    private int Index(Item mark) => sourceIndex.GetValueOrDefault(mark.SourceId ?? "", parts.Length - 1);

    internal Rectangle SourceRect(int index)
    {
        var width = Math.Max(1, Width - Gutter);
        if (!SplitSources) return new(Gutter, 0, width, Height);
        double x = 0;
        for (int i = 0; i < index; i++) x += weights[i];
        return Rectangle.FromLTRB(Gutter + (int)Math.Round(x * width), 0,
            Gutter + (int)Math.Round((x + weights[index]) * width), Height);
    }

    private Rectangle Column(int lane)
    {
        var r = SourceRect(active);
        return Rectangle.FromLTRB(r.Left + (lane - 1) * r.Width / 6, Header, r.Left + lane * r.Width / 6, Height);
    }

    private Rectangle SummaryBounds(Item item)
    {
        var rect = SourceRect(Index(item));
        int w = Math.Clamp(rect.Width / 4, 5, Math.Max(5, rect.Width - 4));
        int x = rect.X + 2 + (rect.Width - w - 4) * Math.Clamp(item.Lane - 1, 0, 5) / 5;
        return new(x, Y(item.Frame) - 3, w, 6);
    }

    private static void DrawSummary(Graphics g, Rectangle rect, Color color, CandidateStatus status)
    {
        if (status == CandidateStatus.Adopted)
        {
            using var brush = new SolidBrush(color);
            g.FillRectangle(brush, rect);
        }
        else
        {
            using var pen = new Pen(color);
            if (status == CandidateStatus.Excluded) pen.DashStyle = System.Drawing.Drawing2D.DashStyle.Dash;
            g.DrawRectangle(pen, rect);
        }
    }

    private void DrawSources(Graphics g)
    {
        const TextFormatFlags style = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter |
            TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine;
        for (int i=0; i<parts.Length; i++)
        {
            var p = parts[i];
            var rect = SourceRect(i);
            var accent = Accents[p.Kind];
            using var head = new SolidBrush(Color.FromArgb(i == active ? 57 : 20, accent));
            using var rule = new SolidBrush(accent);
            using var edge = new Pen(Color.FromArgb(106, accent));
            g.DrawLine(edge, rect.Left, 0, rect.Left, Height);
            g.FillRectangle(head, rect.Left, 0, rect.Width, SourceHeader);
            g.FillRectangle(rule, rect.Left, 0, rect.Width, i == active ? 4 : 2);
            string name = p.Kind == 5 && rect.Width < LogicalToDeviceUnits(100) ? "原曲等" :
                rect.Width < LogicalToDeviceUnits(42) ? $"{i+1}" :
                i == active && rect.Width > LogicalToDeviceUnits(200) && p.Name != p.Label ? $"{p.Label}   /   {p.Name}" : p.Label;
            if (i == active && p.Kind != 5)
                name = $"{p.Label}　{p.Count}件　{ActiveCounts}";
            TextRenderer.DrawText(g, name, Font, new Rectangle(rect.X, 2, rect.Width, SourceHeader - 2), accent, style);
            if (i != active && p.Kind != 5)
                TextRenderer.DrawText(g, p.Count > 0 ? $"{p.Count}" : p.Analyzed ? "0" : "未解析", Font,
                    new Rectangle(rect.X, SourceHeader, rect.Width, Header - SourceHeader), Excluded, style);
            if (p.Count != 0 || p.Kind == 5 || items.Any(m => Index(m) == i)) continue;
            var info = p.Analyzed ? "候補なし" : "発音解析が必要";
            if (i == active) info += p.Analyzed ? "" : "　左の「発音を解析」へ";
            if (i == active)
                TextRenderer.DrawText(g, info, Font, new Rectangle(rect.X,Header+16,rect.Width,40), Excluded, style);
            else if (rect.Width >= Font.Height)
                for (int j=0; j<info.Length; j++)
                    TextRenderer.DrawText(g, info[j].ToString(), Font, new Rectangle(rect.X,Header+14+j*Font.Height,rect.Width,Font.Height), Excluded, style);
        }
    }

    private int SourceAt(Point p) => Array.FindIndex(parts, s => SourceRect(sourceIndex[s.Id]).Contains(p));
    private void SourceHint(Point location)
    {
        if (!SplitSources || Capture || Transitioning) return;
        var index = SourceAt(location);
        var part = index < 0 || index == active && location.Y >= Header ? null : parts[index];
        if (part?.Id == hoverId) return;
        hoverId = part?.Id;
        columnTips.SetToolTip(this, part == null ? null : part.Kind == 5 ? "統合譜面で原曲・未分類ノートを編集" :
            $"{part.Name}　{part.Count}件\nクリックで編集、見出しの右クリックで列を移動");
    }

    // A menu item click can still be dispatching when Closed fires.
    internal readonly ContextMenuStrip ColumnMenu = new();
    private string menuTarget = "";
    internal string ActiveCounts = "";
    internal static Color SourceTint(int kind) => ControlPaint.LightLight(Accents[kind]);

    private bool SourceGesture(Point location, MouseButtons button)
    {
        int i = SourceAt(location);
        if (i < 0) return Transitioning;
        var part = parts[i];
        if (location.Y < SourceHeader && button == MouseButtons.Right && part.Kind != 5)
        {
            if (ColumnMenu.Items.Count == 0)
            {
                ColumnMenu.Items.Add("音源").Enabled = false;
                ColumnMenu.Items.Add("左へ移動", null, (_,_) => MoveSource?.Invoke(menuTarget,-1));
                ColumnMenu.Items.Add("右へ移動", null, (_,_) => MoveSource?.Invoke(menuTarget,1));
            }
            menuTarget = part.Id;
            ColumnMenu.Items[0].Text = part.Name;
            ColumnMenu.Items[1].Enabled = i > 0;
            ColumnMenu.Items[2].Enabled = i+1 < parts.Length && parts[i+1].Kind != 5;
            ColumnMenu.Show(this, location);
            return true;
        }
        if (Transitioning && location.Y >= SourceHeader) return true;
        if (i == active) return location.Y < Header;
        if (button == MouseButtons.Left)
        {
            Focus();
            if (part.Kind == 5) ShowCombined?.Invoke();
            else ActivateSource?.Invoke(part.Id);
        }
        return true;
    }
}
