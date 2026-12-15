namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private readonly Button arrange = ButtonFor("譜面の配置を提案");

        private async Task ArrangeAsync(Action<Form>? observe = null)
        {
            if (occupied || editor.busy || raw is null) return;
            editor.StopPlayback();
            StopTrial();
            var state = editor.assist;
            var chart = editor.notes;
            var ids = Selection();
            using var dialog = new Form { Text = "譜面の配置を提案  |  レーンだけを変更", ClientSize = new(980,690),
                MinimumSize = new(790,540), StartPosition = FormStartPosition.CenterParent, AutoScaleMode = AutoScaleMode.Dpi,
                BackColor = Color.AliceBlue };
            var root = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new(10), ColumnCount = 1, RowCount = 6 };
            for (var i=0;i<6;i++) root.RowStyles.Add(new(i==3 ? SizeType.Percent : SizeType.AutoSize, i==3 ? 100 : 0));
            dialog.Controls.Add(root);
            var scope = Choice();
            scope.Items.AddRange(["保留のみ","採用済みのみ","採用＋保留","選択のみ"]);
            scope.SelectedIndex = 0;
            var style = Choice();
            style.Items.AddRange(["リズム重視","演奏しやすさ重視","バランス重視"]);
            style.SelectedIndex = 2;
            style.Width = 150;
            var unit = Choice();
            unit.Items.AddRange(["1拍","1小節","2小節","4小節"]);
            unit.SelectedIndex = 1;
            unit.Width = 84;
            var scratch = new CheckBox { Text="SCRも使う",AutoSize=true };
            var manual = new CheckBox { Text="手動編集済みも含める",AutoSize=true };
            var speed = Number(1,999,editor.bpm.Value,2);
            var first = Number(-180000,180000,(decimal)state.Grid.Origin * 1000/raw.Rate,3);
            first.Minimum = -(first.Maximum = (decimal)raw.Frames*1000/raw.Rate);
            speed.Dock = first.Dock = DockStyle.None;
            root.Controls.Add(Buttons(Info("対象"),scope,style,unit,scratch,manual),0,0);
            root.Controls.Add(Buttons(Info("BPM"),speed,Info("第1拍 (ms)"),first,
                Info($"4拍子  /  編集区間全体  0 ～ {raw.Frames/(double)raw.Rate:F2} 秒  /  全音源（除外を除く）",490)),0,1);
            root.Controls.Add(Info("BPM・第1拍は手動設定です。太線が小節、細線が拍です。変更した設定も採用時に反映します。判定時刻は動きません。",940),0,2);
            var panel = new Panel { Dock=DockStyle.Fill };
            var scroll = new VScrollBar { Dock=DockStyle.Right };
            var plot = new ArrangementPlot { Dock=DockStyle.Fill };
            panel.Controls.Add(plot);
            panel.Controls.Add(scroll);
            root.Controls.Add(panel,0,3);
            var summary = Info("",940);
            root.Controls.Add(summary,0,4);
            var accept = ButtonFor("この配置を採用");
            var variant = ButtonFor("別の提案を見る");
            var cancel = ButtonFor("キャンセル");
            cancel.DialogResult = DialogResult.Cancel;
            dialog.CancelButton = cancel;
            accept.BackColor = Color.Honeydew;
            accept.DialogResult = DialogResult.OK;
            root.Controls.Add(Buttons(accept,variant,cancel),0,5);
            int seed = 0;
            ArrangementPlan plan = null!;
            void RefreshPlan()
            {
                var settings = new ArrangementOptions(speed.Value,(int)Math.Round(first.Value*raw.Rate/1000),
                    new[]{1,4,8,16}[unit.SelectedIndex],(ArrangementScope)scope.SelectedIndex,
                    (ArrangementStyle)style.SelectedIndex,scratch.Checked,manual.Checked,seed);
                plan = BeatArrangement.Preview(state,chart,raw.Rate,settings,ids,standaloneNote);
                var active = plan.Rows.Where(r=>r.Eligible).ToArray();
                string Totals(bool after) => string.Join("  /  ",Enumerable.Range(1,6)
                    .Select(k=>active.Count(r=>(after?r.After:r.Before)==k)));
                var protectedCount = plan.Rows.Count(r=>r.Reason.EndsWith("保護"));
                summary.Text = $"案 {seed+1}　移動 {plan.Moved} 件　変更なし {plan.Rows.Length-plan.Moved} 件（手動・SCR保護 {protectedCount} 件）　対象 {active.Length} 件\n"
                    + $"対象の KEY1～5 / SCR　{Totals(false)}　→　{Totals(true)}\n" + plan.Density
                    + (plan.Conflicts>0 ? "　競合あり。対象や同時押しを見直してください。" : active.Length==0 ? "　対象がありません。条件を変更してください。" : "");
                summary.ForeColor = plan.Conflicts>0 ? Color.Firebrick : Color.MidnightBlue;
                accept.Enabled = plan.Conflicts==0 && active.Length>0 && (plan.Moved>0 || speed.Value!=editor.bpm.Value || settings.Origin!=state.Grid.Origin);
                plot.ShowPlan(plan,raw.Rate,scroll.Value);
            }
            scroll.Maximum = Math.Max(0,(int)Math.Ceiling(raw.Frames*100d/raw.Rate)-1);
            scroll.LargeChange = Math.Min(600,scroll.Maximum+1);
            scroll.SmallChange = 40;
            scroll.ValueChanged += (_,_)=>plot.ShowPlan(plan,raw.Rate,scroll.Value);
            plot.MouseWheel += (_,e)=>scroll.Value=Math.Clamp(scroll.Value-e.Delta,0,scroll.Maximum-scroll.LargeChange+1);
            variant.Click += (_,_)=>{ seed=(seed+1)%5; RefreshPlan(); };
            foreach(var field in new[]{scope,style,unit}) field.SelectedIndexChanged += (_,_)=>RefreshPlan();
            foreach(var field in new[]{manual,scratch}) field.CheckedChanged += (_,_)=>RefreshPlan();
            foreach(var field in new[]{speed,first}) field.ValueChanged += (_,_)=>RefreshPlan();
            RefreshPlan();
            var focus = plan.Rows.FirstOrDefault(x=>x.Before!=x.After)?.Frame ?? verticalStart;
            scroll.Value = (int)Math.Clamp(focus*100L/raw.Rate-60,0,scroll.Maximum-scroll.LargeChange+1);
            if (observe != null) dialog.Shown += (_,_)=>observe(dialog);
            if(dialog.ShowDialog(editor)!=DialogResult.OK || !accept.Enabled) return;
            await GuardAsync(async () =>
            {
                if(editor.assist!=state || editor.notes!=chart) throw new InvalidOperationException("編集内容が変わりました。もう一度提案を開いてください。");
                var result = plan.Apply(state,chart);
                await editor.ApplyAssistAsync(result.State,plan.Options.Bpm,result.Notes==chart ? null : result.Notes);
                ReadGrid();
                Reload(focusedId);
                Report($"{plan.Moved}件のレーンを変更しました。Ctrl＋Zでまとめて戻せます。");
            });
        }
    }

    private sealed class ArrangementPlot : Control
    {
        private ArrangementPlan? plan;
        private int rate, start;
        public ArrangementPlot() { DoubleBuffered=true; BackColor=Color.FromArgb(15,27,43); }
        public void ShowPlan(ArrangementPlan value,int sampleRate,int centiseconds)
        {
            plan=value; rate=sampleRate; start=(int)((long)rate*centiseconds/100); Invalidate();
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            if(plan is null) return;
            var g=e.Graphics;
            int header=Font.Height*3, span=rate*6;
            int Y(double sample)=>header+(int)((sample-start)*(Height-header)/span);
            var step=rate*60d/(double)plan.Options.Bpm;
            var origin=plan.Options.Origin;
            using var gridPen=new Pen(Color.FromArgb(54,75,96));
            for(int side=0;side<2;side++)
            {
                int x=side*Width/2, lane=(Width/2-LogicalToDeviceUnits(76))/6, left=x+LogicalToDeviceUnits(70);
                g.DrawString(side==0?"現在の配置":"提案  /  オレンジ枠が移動する音",Font,Brushes.White,x+8,3);
                for(int k=0;k<6;k++)
                {
                    g.DrawString(k==5?"SCR":$"KEY{k+1}",Font,k==5?Brushes.Orange:Brushes.LightCyan,left+k*lane,Font.Height+5);
                    g.DrawLine(gridPen,left+k*lane,header,left+k*lane,Height);
                }
                for(int i=(int)Math.Ceiling((start-origin)/step);origin+i*step<start+span;i++)
                {
                    var y=Y(origin+i*step);
                    g.DrawLine(i%4==0?Pens.SteelBlue:gridPen,left,y,left+6*lane,y);
                    if(i%4==0) g.DrawString($"{i/4+1} 小節",Font,Brushes.LightSteelBlue,x+2,y);
                }
                using var border=new Pen(Color.Orange,2);
                foreach(var row in plan.Rows.Where(r=>r.Frame>=start && r.Frame<start+span))
                {
                    var key=side==0?row.Before:row.After;
                    if(key==0) continue;
                    var box=new Rectangle(left+(key-1)*lane+3,Y(row.Frame),lane-6,LogicalToDeviceUnits(7));
                    g.FillRectangle(!row.Eligible?Brushes.SlateGray:row.NoteId.HasValue?Brushes.Turquoise:Brushes.Khaki,box);
                    if(row.Before!=row.After) g.DrawRectangle(border,box);
                }
            }
        }
    }
}
