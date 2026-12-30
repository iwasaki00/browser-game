namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class AssignmentWindow
    {
        readonly TrackBar heightSlider=new(){Minimum=45,Maximum=90,SmallChange=1,LargeChange=5,TickFrequency=5,Width=158,AutoSize=false,Height=32};
        readonly ComboBox wheelMode=ChoiceBox();
        readonly Label heightLabel=Caption("");
        readonly Button reviewAgain=ButtonFor("仮割当を確認");
        readonly Button pause=ButtonFor("一時停止"),resumeSetup=ButtonFor("割当画面へ戻る");
        readonly FlowLayoutPanel navigation=Buttons();
        readonly CheckBox include=new(){Text="採用する",AutoSize=true,Margin=new(10,7,10,2)};
        readonly VScrollBar scrub=new(){Dock=DockStyle.Right,Visible=false};
        readonly HashSet<int> checks=[];
        Dictionary<AssignmentDraft.Entry,string> states=[];
        int focus=-1;
        bool reviewing,updating;
        void BuildComparison()
        {
            heightSlider.Value=Math.Clamp(owner.workspaceSettings.AssignmentLine,45,90);
            void SetLine()
            {
                heightLabel.Text=$"タイミング線の高さ  {heightSlider.Value}%";
                roll.SetHeight(heightSlider.Value);
                owner.workspaceSettings=owner.workspaceSettings with {AssignmentLine=heightSlider.Value};
            }
            SetLine();
            heightSlider.ValueChanged+=(_,_)=>SetLine();
            heightSlider.AccessibleName="タイミング線の高さ";
            pause.Click+=(_,_)=>{
                if(!recording || !audio.Active)return;
                StopListening();
                audio.TogglePause();
                SetListeningMode(audio.Paused);
                statusLine.Text=audio.Paused?"一時停止中　クリックで選択、ダブルクリックで試聴":"割当記録中";
                roll.Release();
                pause.Text=audio.Paused?"再開":"一時停止";
                roll.Focus();
            };
            var strip=Buttons(heightLabel,heightSlider,Caption("水色 → KEY変更　 緑 + 新規採用　 黄 ? 要確認　 赤 ! 競合　 灰 除外"));
            strip.Dock=DockStyle.Top;
            strip.BackColor=Color.FromArgb(228,239,249);
            var previous=ButtonFor("‹ 前の入力");
            var next=ButtonFor("次の入力 ›");
            previous.Click+=(_,_)=>Navigate(-1);
            next.Click+=(_,_)=>Navigate(1);
            include.CheckedChanged+=(_,_)=>{if(!updating && focus>=0)SetChoice(focus,include.Checked);};
            wheelMode.Width=164;
            wheelMode.AccessibleName="ホイールのスクロール方向";
            wheelMode.Items.AddRange(["標準  ↓ 曲末方向","反転  ↓ 曲頭方向"]);
            wheelMode.SelectedIndex=owner.workspaceSettings.ReverseAssignmentWheel?1:0;
            wheelMode.SelectedIndexChanged+=(_,_)=>{
                owner.workspaceSettings=owner.workspaceSettings with {ReverseAssignmentWheel=wheelMode.SelectedIndex==1};
                roll.Focus();
            };
            match.Width=152;
            match.AccessibleName="近接候補の選択";
            match.SelectedIndexChanged+=(_,_)=>ChooseMatch();
            navigation.Controls.AddRange([previous,next,include,match,Caption("ホイールのスクロール方向"),wheelMode]);
            navigation.Dock=DockStyle.Bottom;
            resumeSetup.Click+=(_,_)=>Idle();
            reviewAgain.Click+=(_,_)=>Review();
            BindAudition();
            roll.ScrollTime+=delta=>MoveTo(roll.Position+(wheelMode.SelectedIndex==1?-1:1)*(int)(delta*(long)rate/480));
            scrub.Scroll+=(_,e)=>MoveTo(e.NewValue);
            var view=new Panel{Dock=DockStyle.Fill,AutoScroll=true};
            roll.Dock=DockStyle.None;
            view.Controls.Add(roll);
            void ResizeRoll()
            {
                int width=Math.Max(Math.Max(LogicalToDeviceUnits(650),roll.Font.Height*36),view.ClientSize.Width);
                roll.Size=new(width,Math.Max(LogicalToDeviceUnits(164),view.ClientSize.Height));
            }
            view.ClientSizeChanged+=(_,_)=>ResizeRoll();
            Shown+=(_,_)=>ResizeRoll();
            actions.Controls.AddRange([start,pause,stop,listen,silence,reviewAgain,all,acceptAll,apply,discard,again,resumeSetup,back]);
            var header=new Label{Text="  割当  A S D F G / Space　｜　停止・一時停止中はクリックで選択、ダブルクリックで試聴　｜　採用はチェック",
                Dock=DockStyle.Top,Height=36,TextAlign=ContentAlignment.MiddleLeft,BackColor=Color.FromArgb(22,48,79),ForeColor=Color.White};
            Controls.AddRange([view,scrub,statusLine,navigation,actions,strip,setup,header]);
        }
        void MoveTo(int frame)
        {
            int time=Math.Clamp(frame,0,owner.original!.Frames);
            roll.UpdatePosition(time);
            scrub.Value=time;
        }
        void Navigate(int direction)
        {
            int n=draft.Entries.Count;
            if(n>0) ShowChoice(focus<0?(direction==1?0:n-1):(focus+direction+n)%n,true);
        }
        void SetChoice(int i,bool value)
        {
            if(draft.Entries[i].Target is not {} c)return;
            checks.RemoveWhere(j=>draft.Entries[j].Target?.Id==c.Id);
            if(value)checks.Add(i);
            ShowChoice(i,false);
        }
        void ShowChoice(int i,bool move)
        {
            focus=i;
            var e=draft.Entries[i];
            var t=e.Target;
            if(move)MoveTo(t?.Judge??e.Input);
            updating=true;
            match.Items.Clear();
            match.Visible=e.Ambiguous;
            foreach(var alt in e.Alternatives)match.Items.Add($"#{alt.Id}  {alt.Judge/(double)rate:F3}秒  {(alt.Lane>0?LaneName(alt.Lane-1):"未配置")}");
            match.SelectedIndex=Array.FindIndex(e.Alternatives,c=>c.Id==t?.Id);
            include.Enabled=t!=null;
            include.Checked=checks.Contains(i);
            updating=false;
            SelectSound(t,e);
            if(t==null)statusLine.Text=$"入力 {i+1}/{draft.Entries.Count}　{e.Input/(double)rate:F3}秒　{LaneName(e.Lane-1)}　対応候補なし・試聴不可";
            Project();
        }
        void Project(int? flash=null)
        {
            roll.Project(draft,states,checks,selectedNote?.Id,flash);
        }
        void Review(string? error=null)
        {
            timer.Stop();
            int frozen=roll.Position;
            try { if(audio.Active && audio.Frame is int frame)frozen=frame; }
            catch(Exception ex){error=ex.Message;}
            audio.Stop();
            roll.Release();
            recording=false;
            reviewing=true;
            reviewAgain.Visible=setup.Visible=pause.Visible=stop.Visible=false;
            start.Visible=back.Visible=resumeSetup.Visible=scrub.Visible=true;
            start.Text="保持して再演奏";
            again.Visible=discard.Visible=apply.Visible=acceptAll.Visible=all.Visible=draft.Entries.Count>0;
            navigation.Visible=true;
            states=draft.Assess(owner.notes);
            focus=-1;
            checks.Clear();
            updating=true;
            match.Visible=include.Checked=include.Enabled=false;
            updating=false;
            // Include earlier takes even if the current pass targets another source or region.
            SetListeningMode(true);
            LoadReview(frozen);
            scrub.Maximum=owner.original!.Frames+rate-1;
            scrub.LargeChange=rate;
            scrub.SmallChange=rate/10;
            MoveTo(frozen);
            roll.Focus();
            statusLine.Text=error??$"{owner.PlanAssignments(draft,checks).Overview}　選択 0件\nクリックで選択、ダブルクリックで試聴。重なった入力はクリックで順に表示し、「採用する」で選びます。";
        }
        AssignmentDraft.Entry[] Picks(bool automatic)=>draft.Entries.Where((e,i)=>
            automatic?states[e]=="採用候補":checks.Contains(i) && e.Target!=null).ToArray();
    }
}
