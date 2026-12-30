namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class AssignmentWindow
    {
        readonly Button acceptAll=ButtonFor("仮割当をすべて採用");
        readonly ComboBox match=ChoiceBox();
        internal bool HasApplied { get; private set; }
        internal string Completion { get; private set; }="リアルタイム割当を反映しました。";

        void ChooseMatch()
        {
            if(updating || !reviewing || focus<0 || match.SelectedIndex<0)return;
            var entry=draft.Entries[focus];
            var target=entry.Alternatives[match.SelectedIndex];
            if(entry.Target==target)return;
            draft.Entries[focus]=entry with {Target=target};
            checks.Remove(focus);
            states=draft.Assess(owner.notes);
            LoadReview(roll.Position);
            ShowChoice(focus,true);
        }

        void LoadReview(int at)
        {
            var union=targets.Concat(draft.Entries.Select(e=>e.Target).OfType<NoteCandidate>())
                .DistinctBy(c=>c.Id).OrderBy(c=>c.Judge).ToArray();
            roll.LoadChart(union,at,rate,true);
            Project();
        }

        Form Confirmation(AssignmentPlan plan)
        {
            var dialog=new Form{Text="仮割当をすべて採用",Icon=Icon,StartPosition=FormStartPosition.CenterParent,
                AutoScaleDimensions=new SizeF(96,96),AutoScaleMode=AutoScaleMode.Dpi,ClientSize=new(690,330),
                MinimumSize=new(500,320),MinimizeBox=false,ShowInTaskbar=false};
            var title=new Label{Dock=DockStyle.Top,Height=48,TextAlign=ContentAlignment.MiddleLeft,
                ForeColor=Color.White,BackColor=Color.FromArgb(22,48,79),
                Text=$"   仮入力 {plan.Items.Length}件   ／   今回反映する変更 {plan.Ready.Length}件   ／   未反映 {plan.Items.Length-plan.Ready.Length}件"};
            var info=new TextBox{Multiline=true,ReadOnly=true,Dock=DockStyle.Fill,BackColor=Color.White,BorderStyle=BorderStyle.None,
                ScrollBars=ScrollBars.Vertical,Text=plan.Summary().ReplaceLineEndings("\r\n"),TabStop=false};
            var panel=new Panel{Dock=DockStyle.Fill,Padding=new(18),BackColor=Color.White};
            panel.Controls.Add(info);
            var ok=ButtonFor($"確認して{plan.Ready.Length}件を採用");
            ok.Enabled=plan.Ready.Length>0;
            ok.DialogResult=DialogResult.OK;
            var cancel=ButtonFor("キャンセル");
            cancel.DialogResult=DialogResult.Cancel;
            var find=ButtonFor("未反映の入力を確認");
            find.Enabled=plan.FirstBlocked>=0;
            find.DialogResult=DialogResult.Retry;
            var buttons=Buttons(ok,find,cancel);
            buttons.Dock=DockStyle.Bottom;
            buttons.Padding=new(8);
            dialog.Controls.AddRange([panel,title,buttons]);
            dialog.CancelButton=cancel;
            dialog.Shown+=(_,_)=>cancel.Focus();
            return dialog;
        }

        async Task AcceptAvailableAsync()
        {
            if(!reviewing || committing)return;
            StopListening();
            var plan=owner.PlanAssignments(draft,checks);
            using var confirm=Confirmation(plan);
            var response=confirm.ShowDialog(this);
            if(response==DialogResult.Retry)ShowChoice(plan.FirstBlocked,true);
            if(response==DialogResult.OK)await ApplyAvailableAsync(plan);
        }

        async Task ApplyAvailableAsync(AssignmentPlan plan)
        {
            var rows=plan.Ready;
            if(rows.Length==0)return;
            var used=rows.Select(r=>r.Target!.Id).ToHashSet();
            var rest=plan.Items.Where(i=>i.Skip!=null && (i.Input.Target==null || !used.Contains(i.Input.Target.Id))).ToArray();
            int alternatives=plan.Items.Length-rows.Length-rest.Length;
            committing=true;
            Enabled=false;
            try
            {
                await owner.CommitAssignmentsAsync(rows);
                HasApplied=true;
                Completion=$"{rows.Length}件を反映。別のKEYを選んだ重複入力 {alternatives}件を取り下げ。";
            }
            catch(Exception ex){statusLine.Text="採用できません。"+ex.Message;return;}
            finally{committing=false;Enabled=true;}
            if(rest.Length==0){done=true;DialogResult=DialogResult.OK;return;}
            // Keep unresolved input, but never offer another take for the just-committed ID.
            var frozen=roll.Position;
            draft.Entries.Clear();
            draft.Entries.AddRange(rest.Select(i=>i.Input));
            checks.Clear();
            focus=-1;
            UpdateTargets();
            roll.UpdatePosition(frozen);
            Review();
            string reasons=string.Join(" ／ ",rest.GroupBy(i=>i.Skip).Select(g=>$"{g.Key} {g.Count()}件"));
            statusLine.Text=$"{Completion} 未反映 {rest.Length}件\n{reasons}";
        }
    }
}
