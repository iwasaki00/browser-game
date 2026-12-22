namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    // Keep the checked state readable even while the transport locks this button.
    private sealed class FreeSwitch : CheckBox
    {
        public FreeSwitch()
        {
            Appearance=Appearance.Button;
            AutoSize=true;
            MinimumSize=new(174,32);
            TextAlign=ContentAlignment.MiddleCenter;
            FlatStyle=FlatStyle.Flat;
            Font=new Font(SystemFonts.MessageBoxFont!,FontStyle.Bold);
            DoubleBuffered=true;
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(BackColor);
            TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,ForeColor,
                TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine);
            if(Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(e.Graphics,Rectangle.Inflate(ClientRectangle,-3,-3),ForeColor,BackColor);
        }
    }

    private sealed partial class PlayPanel
    {
        internal readonly Button missToggle=ButtonFor("");
        internal readonly Label points=Number(26), combo=Number(19), best=Number(19);
        private readonly Label round=Info(""), grades=Info(""), timing=Info(""), lanes=Info("");
        private bool expanded;
        private int listed;

        private static Label Number(float size) => new()
        {
            AutoSize=true, Font=new Font("Segoe UI",size,FontStyle.Bold),
            ForeColor=Color.FromArgb(19,74,130), Margin=Padding.Empty
        };

        private Control BuildStats()
        {
            var scroll=new Panel{Dock=DockStyle.Fill,AutoScroll=true,BackColor=Color.White};
            var stack=new TableLayoutPanel{AutoSize=true,Dock=DockStyle.Top,ColumnCount=1,Padding=new(10)};
            stack.ColumnStyles.Add(new(SizeType.Percent,100));
            scroll.Controls.Add(stack);
            var top=new TableLayoutPanel{Dock=DockStyle.Top,AutoSize=true,ColumnCount=2,BackColor=Color.FromArgb(235,244,255),Padding=new(7)};
            for(int i=0;i<2;i++)top.ColumnStyles.Add(new(SizeType.Percent,50));
            var title=Info("SCORE");
            top.Controls.Add(title,0,0); top.SetColumnSpan(title,2);
            top.Controls.Add(points,0,1); top.SetColumnSpan(points,2);
            top.Controls.Add(Info("COMBO"),0,2);
            top.Controls.Add(Info("最大COMBO"),1,2);
            top.Controls.Add(combo,0,3);
            top.Controls.Add(best,1,3);
            foreach(var label in new[]{round,grades,timing,lanes})
            {
                label.MaximumSize=Size.Empty;
                label.Margin=new(3,1,0,1);
            }
            missToggle.Dock=DockStyle.Top;
            missToggle.TextAlign=ContentAlignment.MiddleLeft;
            missToggle.Click+=(_,_)=>ShowMisses(!expanded);
            misses.MinimumSize=new(0,103);
            misses.HorizontalScrollbar=true;
            foreach(var control in new Control[]{round,top,grades,timing,lanes,missToggle,misses,Buttons(jump,log)})
                stack.Controls.Add(control);
            return scroll;
        }

        private void ShowMisses(bool open)
        {
            expanded=open;
            if(open) AppendMisses();
            misses.Visible=jump.Visible=open;
            UpdateMissTitle();
        }

        private void AppendMisses()
        {
            for(int i=listed;i<game.Results.Count;i++)
            {
                var hit=game.Results[i];
                if(hit.Grade=="MISS")
                    misses.Items.Add(new MissRow(hit.NoteId,$"{hit.JudgeFrame/(double)game.Rate:F3} 秒　{LaneName(hit.Lane-1)}　#{hit.NoteId}"));
            }
            listed=game.Results.Count;
        }

        private void UpdateMissTitle() => missToggle.Text=$"{(expanded?"▼":"▶")}  MISSしたノート   {game.Counts["MISS"]} 件";

        private void UpdateStats(string state)
        {
            round.Text=$"{(game.Auto?"オート":"手動")}    /    {state}    ·    {game.Notes.Length} ノート";
            points.Text=game.Score.ToString("N0");
            combo.Text=game.Combo.ToString();
            best.Text=game.MaxCombo.ToString();
            var c=game.Counts;
            grades.Text=$"PERFECT  {c["PERFECT"]}　 GREAT  {c["GREAT"]}\nGOOD  {c["GOOD"]}　 BAD  {c["BAD"]}　 MISS  {c["MISS"]}";
            timing.Text=$"早押し {game.Results.Count(h=>h.DeltaMs<0)}　 遅押し {game.Results.Count(h=>h.DeltaMs>0)}"+
                (game.FreeKeys?$"\n♪ FREE　{game.FreeCount} 回（採点対象外）":"");
            string Lane(int i)=>$"{LaneName(i-1)}  {game.Results.Count(h=>h.Lane==i && h.Grade!="MISS")} / {game.Notes.Count(n=>n.Note.Lane==i)}";
            lanes.Text="発音 / 対象\n"+string.Join("\n",Enumerable.Range(1,3).Select(i=>Lane(i)+"　　 "+Lane(i+3)));
            UpdateMissTitle();
        }
    }

    internal sealed partial class GameBoard
    {
        private readonly (string? Grade,long Time)[] marks=new (string?,long)[6];
        internal void Judgment(int lane,string grade)=>marks[lane-1]=(grade,Environment.TickCount64);
        internal void ClearJudgments()=>Array.Clear(marks);
        internal string? VisibleGrade(int lane) => Environment.TickCount64-marks[lane-1].Time<420 ? marks[lane-1].Grade : null;

        private void DrawJudgments(Graphics g,int left,int w,int line)
        {
            long now=Environment.TickCount64;
            for(int i=0;i<marks.Length;i++)
            {
                var (grade,time)=marks[i];
                if(grade==null || now-time>=420) continue;
                var color=grade switch
                {
                    "FREE"=>Color.FromArgb(104,70,166),
                    "BAD" or "MISS"=>Color.FromArgb(151,53,65),
                    _=>Color.FromArgb(12,100,109)
                };
                int alpha=(int)Math.Min(255,(420-(now-time))*255/280);
                var tag=new Rectangle(left+i*w+2,line+4,w-4,Font.Height+3);
                using var fill=new SolidBrush(Color.FromArgb(alpha,color));
                using var ink=new SolidBrush(Color.FromArgb(alpha,Color.White));
                g.FillRectangle(fill,tag);
                var text=grade=="FREE"?"♪ FREE":grade;
                var size=g.MeasureString(text,Font);
                float scale=Math.Min(1,tag.Width/size.Width);
                var save=g.Save();
                g.TranslateTransform(tag.Left+tag.Width/2f,tag.Top+tag.Height/2f);
                g.ScaleTransform(scale,scale);
                g.DrawString(text,Font,ink,-size.Width/2,-size.Height/2);
                g.Restore(save);
            }
        }
    }
}
