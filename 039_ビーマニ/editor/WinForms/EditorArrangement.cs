namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private readonly Button arrange = ButtonFor("譜面の配置を提案");

        private Dictionary<int, Attack> Attacks(AssistState state)
        {
            var tracks = editor.stems.Where(x => x.Aligned != null).ToDictionary(x => x.Spec.Id, x => x.Aligned!.Track);
            return state.Candidates.Where(x => tracks.ContainsKey(x.SourceId))
                .ToDictionary(x => x.Id, x => Attack.Measure(tracks[x.SourceId], x.Onset));
        }

        private async Task ArrangeAsync(Action<Form>? observe = null)
        {
            if (occupied || editor.busy || raw is null) return;
            editor.StopPlayback();
            StopTrial();
            var state = editor.assist;
            var chart = editor.notes;
            var ids = Selection();
            var attacks = Attacks(state);
            using var dialog = new Form
            {
                Text = "譜面の配置を提案  |  拍の設定とレーンを確認（時刻は保持）",
                ClientSize = new(980, 710),
                MinimumSize = new(820, 600),
                StartPosition = FormStartPosition.CenterParent,
                AutoScaleMode = AutoScaleMode.Dpi,
                BackColor = Color.AliceBlue
            };
            var root = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new(10), ColumnCount = 1, RowCount = 6 };
            for (var i = 0; i < 6; i++) root.RowStyles.Add(new(i == 3 ? SizeType.Percent : SizeType.AutoSize, i == 3 ? 100 : 0));
            dialog.Controls.Add(root);
            var scope = Choice();
            scope.Items.AddRange(["保留のみ", "採用済みのみ", "採用＋保留", "選択のみ"]);
            scope.SelectedIndex = 0;
            var style = Choice();
            style.Items.AddRange(["リズム重視", "演奏しやすさ重視", "バランス重視", "繰り返し優先", "分散優先", "両立型（推奨）"]);
            style.SelectedIndex = (int)ArrangementStyle.Hybrid;
            style.Width = 156;
            var unit = Choice();
            unit.Items.AddRange(["1小節", "2小節", "4小節", "8小節"]);
            unit.SelectedIndex = 1;
            unit.Width = 84;
            var scratch = new CheckBox { Text = "SCRも使う", AutoSize = true };
            var manual = new CheckBox { Text = "手動編集済みも含める", AutoSize = true };
            var speed = Number(1, 999, editor.bpm.Value, 2);
            var first = Number(-180000, 180000, (decimal)state.Grid.Origin * 1000 / raw.Rate, 3);
            first.Minimum = -(first.Maximum = (decimal)raw.Frames * 1000 / raw.Rate);
            speed.Dock = first.Dock = DockStyle.None;
            var confirmed = new CheckBox { Text = "第1拍を確認済み", AutoSize = true, Checked = state.Grid.OriginConfirmed };
            root.Controls.Add(Buttons(Info("対象"), scope, style, unit, scratch, manual, confirmed), 0, 0);
            var meter = Choice();
            meter.Width = 76;
            meter.Items.AddRange(["4/4", "3/4", "6/8"]);
            meter.SelectedIndex = (int)state.Grid.Meter;
            decimal normalTempo = speed.Value;
            var switchTempo = ButtonFor("半分で比較");
            speed.Width = 82;
            first.Width = 102;
            root.Controls.Add(Buttons(Info("BPM"), speed, switchTempo, Info("第1拍 (ms)"), first,
                Info("拍子"), meter, Info($"全音源 0 ～ {raw.Frames / (double)raw.Rate:F2} 秒（除外を除く）", 340)), 0, 1);
            var estimate = ButtonFor("原曲から推定");
            var tap = ButtonFor("タップ BPM");
            var listen = ButtonFor("原曲を聴く");
            var mark = ButtonFor("ここを第1拍に");
            var clickTrack = new CheckBox { Text = "拍音", AutoSize = true };
            var assistText = Info("太線は小節、細線は拍。BPMは4分音符基準。", 400);
            assistText.MinimumSize = new(0, Font.Height * 2 + 8);
            root.Controls.Add(Buttons(estimate, tap, listen, mark, clickTrack, assistText), 0, 2);
            using var player = new AudioOutput();
            using var timer = new System.Windows.Forms.Timer { Interval = 40 };
            var taps = new List<double>();
            var panel = new Panel { Dock = DockStyle.Fill };
            var scroll = new VScrollBar { Dock = DockStyle.Right };
            var plot = new ArrangementPlot { Dock = DockStyle.Fill };
            panel.Controls.Add(plot);
            panel.Controls.Add(scroll);
            root.Controls.Add(panel, 0, 3);
            var summary = Info("", 940);
            root.Controls.Add(summary, 0, 4);
            var accept = ButtonFor("この配置を採用");
            var variant = ButtonFor("別の提案を見る");
            var cancel = ButtonFor("キャンセル");
            cancel.DialogResult = DialogResult.Cancel;
            dialog.CancelButton = cancel;
            accept.BackColor = Color.Honeydew;
            accept.DialogResult = DialogResult.OK;
            root.Controls.Add(Buttons(accept, variant, cancel), 0, 5);
            int seed = 0;
            ArrangementPlan plan = null!;
            void RefreshPlan()
            {
                var settings = new ArrangementOptions(speed.Value, (int)Math.Round(first.Value * raw.Rate / 1000),
                    (style.SelectedIndex >= 3 ? new[] { 4, 8, 16, 32 } : new[] { 1, 4, 8, 16 })[unit.SelectedIndex], (ArrangementScope)scope.SelectedIndex,
                    (ArrangementStyle)style.SelectedIndex, scratch.Checked, manual.Checked, seed, (Meter)meter.SelectedIndex, confirmed.Checked);
                plan = BeatArrangement.Preview(state, chart, raw.Rate, settings, ids, standaloneNote, attacks);
                var active = plan.Rows.Where(r => r.Eligible).ToArray();
                string Totals(bool after) => string.Join("  /  ", Enumerable.Range(1, 6)
                    .Select(k => active.Count(r => (after ? r.After : r.Before) == k)));
                var adopted = plan.Adopted;
                var measured = adopted.Total == 0 ? plan.All : adopted;
                string distribution = $"{(adopted.Total == 0 ? "全候補" : "採用")} {measured.Total} 件　KEY1～5 / SCR　{string.Join(" / ", measured.Counts)}";
                if (measured.Counts.Take(5).Sum() > 0) distribution += $"　最多 KEY{measured.BusiestKey}（{measured.MaxShare:P1}）　KEY1 {measured.Key1Share:P1}";
                summary.Text = $"案 {seed + 1}　移動 {plan.Moved} 件　変更なし {plan.Rows.Length - plan.Moved} 件（手動保護 {adopted.ManualProtected} 件）　対象 {active.Length} 件　{(confirmed.Checked ? "第1拍確認済み" : "第1拍は仮設定")}\n"
                    + distribution + "\n" + $"対象の KEY1～5 / SCR　{Totals(false)}　→　{Totals(true)}\n" + plan.Density
                    + (plan.Conflicts > 0 ? "　競合あり。対象や同時押しを見直してください。" : active.Length == 0 ? "　対象がありません。条件を変更してください。" : "");
                summary.Text += $"　競合 {plan.Conflicts} 件\n{plan.Pattern.Summary}\n{plan.Pattern.Trend}　{plan.Pattern.Example}";
                summary.ForeColor = plan.Conflicts > 0 ? Color.Firebrick : Color.MidnightBlue;
                accept.Enabled = plan.Conflicts == 0 && (plan.Moved > 0 || speed.Value != editor.bpm.Value || settings.Origin != state.Grid.Origin || settings.Meter != state.Grid.Meter || settings.OriginConfirmed != state.Grid.OriginConfirmed);
                plot.ShowPlan(plan, raw.Rate, scroll.Value);
            }
            scroll.Maximum = Math.Max(0, (int)Math.Ceiling(raw.Frames * 100d / raw.Rate) - 1);
            scroll.LargeChange = Math.Min(600, scroll.Maximum + 1);
            scroll.SmallChange = 40;
            scroll.ValueChanged += (_, _) => plot.ShowPlan(plan, raw.Rate, scroll.Value);
            plot.MouseWheel += (_, e) => scroll.Value = Math.Clamp(scroll.Value - e.Delta, 0, scroll.Maximum - scroll.LargeChange + 1);
            variant.Click += (_, _) => { seed = (seed + 1) % 5; RefreshPlan(); };
            style.SelectedIndexChanged += (_, _) =>
            {
                var priorUnit = unit.Text;
                unit.Items.Clear();
                if (style.SelectedIndex >= 3) unit.Items.AddRange(["1小節", "2小節", "4小節", "8小節"]);
                else unit.Items.AddRange(["1拍", "1小節", "2小節", "4小節"]);
                unit.SelectedIndex = unit.Items.Contains(priorUnit) ? unit.Items.IndexOf(priorUnit) : 1;
            };
            foreach (var field in new[] { scope, meter, unit }) field.SelectedIndexChanged += (_, _) => { if (unit.SelectedIndex >= 0) RefreshPlan(); };
            estimate.Click += async (_, _) =>
            {
                estimate.Enabled = false;
                try
                {
                    assistText.Text = "原曲の周期を調べています…";
                    var guess = await Task.Run(() => BeatTools.Analyze(raw));
                    if (dialog.IsDisposed || !dialog.Visible) return;
                    if (guess == null) { assistText.Text = "周期が不明です。タップで指定してください。"; return; }
                    confirmed.Checked = false;
                    normalTempo = guess.Bpm;
                    switchTempo.Text = "半分で比較";
                    speed.Value = guess.Bpm;
                    first.Value = guess.Origin * 1000m / raw.Rate;
                    assistText.Text = $"推定 {guess.Bpm}（半分 {Math.Round(guess.Bpm / 2, 2, MidpointRounding.AwayFromZero):F2}・倍 {guess.Bpm * 2:F1}）{(guess.Weak ? "信頼度低" : "周期あり")}\n先頭の拍は仮位置です。耳で確認してください。";
                    scroll.Value = 0;
                }
                catch (Exception ex) { if (!dialog.IsDisposed) assistText.Text = ex.Message; }
                finally { if (!dialog.IsDisposed) estimate.Enabled = true; }
            };
            tap.Click += (_, _) =>
            {
                double now = System.Diagnostics.Stopwatch.GetTimestamp() / (double)System.Diagnostics.Stopwatch.Frequency;
                if (taps.Count > 0 && now - taps[^1] > 2.2) taps.Clear();
                taps.Add(now);
                if (taps.Count > 8) taps.RemoveAt(0);
                var value = BeatTools.Tap(taps, (Meter)meter.SelectedIndex);
                if (value.HasValue) speed.Value = value.Value;
                assistText.Text = value.HasValue ? $"タップ {taps.Count} 回　約 {value} BPM" : $"タップ {taps.Count} 回　一定の間隔で4～8回押してください。";
            };
            meter.SelectedIndexChanged += (_, _) => { taps.Clear(); assistText.Text = meter.SelectedIndex == 2 ? "6/8 は付点4分音符で2回ずつタップします。" : "1拍ごとにタップしてください。"; };
            void EndListen()
            {
                timer.Stop();
                player.Stop();
                listen.Text = "原曲を聴く";
                plot.CursorFrame = null;
                plot.Invalidate();
            }
            timer.Tick += (_, _) =>
            {
                try
                {
                    if (player.Frame is not int frame || frame >= raw.Frames) { EndListen(); return; }
                    plot.CursorFrame = frame;
                    if (frame * 100L / raw.Rate >= scroll.Value + 600)
                        scroll.Value = Math.Min(scroll.Maximum - scroll.LargeChange + 1, (int)(frame * 100L / raw.Rate));
                    plot.Invalidate();
                }
                catch (Exception ex) { EndListen(); assistText.Text = ex.Message; }
            };
            int auditionStart = 0;
            listen.Click += async (_, _) =>
            {
                if (timer.Enabled) { EndListen(); return; }
                listen.Enabled = false;
                try
                {
                    auditionStart = scroll.Value;
                    int from = (int)(scroll.Value * (long)raw.Rate / 100);
                    var settings = plan.Options;
                    var preview = clickTrack.Checked ? await Task.Run(() => BeatTools.WithClicks(raw, settings)) : raw;
                    if (dialog.IsDisposed || !dialog.Visible || settings != plan.Options) return;
                    if (await player.StartAsync(PreviewMode.Original, preview, new(from, raw.Frames), .45f) && !dialog.IsDisposed && dialog.Visible)
                    { listen.Text = "原曲を停止"; timer.Start(); }
                }
                catch (Exception ex) { if (!dialog.IsDisposed) assistText.Text = ex.Message; }
                finally { if (!dialog.IsDisposed) listen.Enabled = true; }
            };
            mark.Click += (_, _) =>
            {
                int? frame;
                try { frame = player.Frame ?? markedFrame; }
                catch (Exception ex) { EndListen(); assistText.Text = ex.Message; return; }
                if (frame == null) { assistText.Text = "原曲を聴きながら押すか、縦譜面の目盛りで開始位置を指定してください。"; return; }
                confirmed.Checked = false;
                first.Value = Math.Clamp(frame.Value * 1000m / raw.Rate, first.Minimum, first.Maximum);
                assistText.Text = "第1拍を仮設定しました。採用時に反映します。";
            };
            void ResetClickTrack()
            {
                if (timer.Enabled && clickTrack.Checked) EndListen();
            }
            meter.SelectedIndexChanged += (_, _) => { confirmed.Checked = false; ResetClickTrack(); };
            bool switching = false;
            switchTempo.Click += (_, _) =>
            {
                if (!listen.Enabled || !estimate.Enabled) return;
                var again = timer.Enabled;
                if (again) { EndListen(); scroll.Value = auditionStart; }
                switching = true;
                try
                {
                    bool half = speed.Value == normalTempo;
                    speed.Value = half ? Math.Max(1m, Math.Round(normalTempo / 2, 2, MidpointRounding.AwayFromZero)) : normalTempo;
                    switchTempo.Text = half ? "元のBPMに戻す" : "半分で比較";
                    assistText.Text = $"比較中　{normalTempo:F2} / {Math.Round(normalTempo/2,2,MidpointRounding.AwayFromZero):F2} BPM　拍音で確認してください。";
                }
                finally { switching = false; }
                clickTrack.Checked = true;
                if (again) listen.PerformClick();
            };
            switchTempo.AutoSize = false;
            switchTempo.Size = new(122,30);
            speed.ValueChanged += (_, _) => { if (!switching) { normalTempo = speed.Value; switchTempo.Text = "半分で比較"; } };
            confirmed.CheckedChanged += (_, _) => RefreshPlan();
            clickTrack.CheckedChanged += (_, _) => { if (timer.Enabled) EndListen(); };
            dialog.FormClosed += (_, _) => EndListen();
            foreach (var field in new[] { manual, scratch }) field.CheckedChanged += (_, _) => RefreshPlan();
            foreach (var field in new[] { speed, first }) field.ValueChanged += (_, _) => { confirmed.Checked = false; ResetClickTrack(); RefreshPlan(); };
            RefreshPlan();
            var focus = plan.Rows.FirstOrDefault(x => x.Before != x.After)?.Frame ?? verticalStart;
            scroll.Value = (int)Math.Clamp(focus * 100L / raw.Rate - 60, 0, scroll.Maximum - scroll.LargeChange + 1);
            if (observe != null) dialog.Shown += (_, _) => observe(dialog);
            if (dialog.ShowDialog(editor) != DialogResult.OK || !accept.Enabled) return;
            await GuardAsync(async () =>
            {
                if (editor.assist != state || editor.notes != chart) throw new InvalidOperationException("編集内容が変わりました。もう一度提案を開いてください。");
                var result = plan.Apply(state, chart);
                await editor.ApplyAssistAsync(result.State, plan.Options.Bpm, result.Notes == chart ? null : result.Notes);
                ReadGrid();
                Reload(focusedId);
                Report($"{plan.Moved}件のレーンを変更しました。Ctrl＋Zでまとめて戻せます。");
            });
        }
    }

    private sealed class ArrangementPlot : Control
    {
        internal int? CursorFrame;
        private ArrangementPlan? plan;
        private int rate, start;
        public ArrangementPlot() { DoubleBuffered = true; BackColor = Color.FromArgb(15, 27, 43); }
        public void ShowPlan(ArrangementPlan value, int sampleRate, int centiseconds)
        {
            plan = value; rate = sampleRate; start = (int)((long)rate * centiseconds / 100); Invalidate();
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            if (plan is null) return;
            var g = e.Graphics;
            int header = Font.Height * 3, span = rate * 6;
            int Y(double sample) => header + (int)((sample - start) * (Height - header) / span);
            var step = rate * 60d / (double)plan.Options.Bpm * plan.Options.Meter.Pulse();
            int pulses = plan.Options.Meter.Pulses();
            var origin = plan.Options.Origin;
            using var gridPen = new Pen(Color.FromArgb(54, 75, 96));
            for (int side = 0; side < 2; side++)
            {
                int x = side * Width / 2, lane = (Width / 2 - LogicalToDeviceUnits(76)) / 6, left = x + LogicalToDeviceUnits(70);
                g.DrawString(side == 0 ? "現在の配置" : "提案  /  オレンジ枠が移動する音", Font, Brushes.White, x + 8, 3);
                for (int k = 0; k < 6; k++)
                {
                    g.DrawString(k == 5 ? "SCR" : $"KEY{k + 1}", Font, k == 5 ? Brushes.Orange : Brushes.LightCyan, left + k * lane, Font.Height + 5);
                    g.DrawLine(gridPen, left + k * lane, header, left + k * lane, Height);
                }
                for (int i = (int)Math.Ceiling((start - origin) / step); origin + i * step < start + span; i++)
                {
                    var y = Y(origin + i * step);
                    g.DrawLine(i % pulses == 0 ? Pens.SteelBlue : gridPen, left, y, left + 6 * lane, y);
                    if (i % pulses == 0) g.DrawString($"{i / pulses + 1} 小節", Font, Brushes.LightSteelBlue, x + 2, y);
                }
                if (CursorFrame is int frame && frame >= start && frame < start + span) g.DrawLine(Pens.Cyan, left, Y(frame), left + 6 * lane, Y(frame));
                using var border = new Pen(Color.Orange, 2);
                foreach (var row in plan.Rows.Where(r => r.Frame >= start && r.Frame < start + span))
                {
                    var key = side == 0 ? row.Before : row.After;
                    if (key == 0) continue;
                    var box = new Rectangle(left + (key - 1) * lane + 3, Y(row.Frame), lane - 6, LogicalToDeviceUnits(7));
                    g.FillRectangle(!row.Eligible ? Brushes.SlateGray : row.NoteId.HasValue ? Brushes.Turquoise : Brushes.Khaki, box);
                    if (row.Before != row.After) g.DrawRectangle(border, box);
                }
            }
        }
    }
}
