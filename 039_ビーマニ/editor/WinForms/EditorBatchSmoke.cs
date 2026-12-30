namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class AssignmentWindow
    {
        internal async Task ExerciseAll(string folder,List<string> log)
        {
            void Check(bool ok,string message){if(!ok)throw new Exception(message+" "+statusLine.Text);}
            void Shot(Form f,string id){f.Refresh(); CaptureControl(f,Path.Combine(folder,id+".png"));}
            draft.Begin(false);
            var initial=owner.notes.ToArray();
            void Record(int frame,int lane)=>draft.Add(targets,frame,lane,rate,100,0,Speed,sourceName,range,false);
            for(int i=0;i<4;i++) Record(targets[i].Judge,targets[i].Lane%6+1);
            Record((targets[4].Judge+targets[5].Judge)/2,3);
            for(int i=6;i<8;i++){Record(targets[i].Judge,1); Record(targets[i].Judge,2);}
            for(int i=0;i<25;i++)Record(rate/8+i,2);
            roll.UpdatePosition(targets[6].Judge);
            Review();
            Check(draft.Entries.Count==34 && Picks(true).Length==0 && acceptAll.Enabled,"34 safe 0");
            Shot(this,"zero-safe");
            var plan=owner.PlanAssignments(draft,checks);
            log.Add(plan.Overview);
            Check(plan.Ready.Length==4,"four existing edits");
            ShowChoice(4,true);
            Check(match.Visible && match.Items.Count==2,"near options");
            match.SelectedIndex=1;
            include.Checked=true;
            Check(draft.Entries[4].Target!.Id==targets[5].Id,"near selection");
            ShowChoice(5,true);
            include.Checked=true;
            ShowChoice(6,true);
            include.Checked=true;
            Check(!checks.Contains(5) && checks.Contains(6),"resolve duplicate");
            Shot(this,"resolved");
            plan=owner.PlanAssignments(draft,checks);
            Check(plan.Ready.Length==6 && Picks(true).Length==0,"chosen 6");
            log.Add(plan.Summary());
            async Task Respond(bool approve)
            {
                bool clicked=false;
                using var answer=new System.Windows.Forms.Timer{Interval=160};
                answer.Tick+=(_,_)=>{
                    var form=Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Modal && f.Owner==this && f.Text==acceptAll.Text);
                    if(form==null)return;
                    answer.Stop();
                    if(approve)Shot(form,"confirmation");
                    var result=approve?DialogResult.OK:DialogResult.Cancel;
                    var action=form.Controls.OfType<FlowLayoutPanel>().SelectMany(p=>p.Controls.OfType<Button>())
                        .FirstOrDefault(b=>b.DialogResult==result);
                    clicked=action?.Enabled==true;
                    if(clicked)action!.PerformClick();
                    else form.Close();
                };
                answer.Start();
                await AcceptAvailableAsync();
                Check(clicked,"confirmation response");
            }
            await Respond(false);
            Check(owner.notes.SequenceEqual(initial) && draft.Entries.Count==34 && checks.Count==2,"cancel");
            await Respond(true);
            log.Add("Modal confirmation: cancel preserves chart, draft and checks; OK applies selection");
            Check(HasApplied && owner.notes.Length==initial.Length+1 && draft.Entries.Count==27,"partial");
            Check(owner.notes.Single(n=>n.Start==targets[6].Judge).Lane==2,"winner");
            Check(owner.notes.Single(n=>n.Start==targets[5].Judge).Lane==3,"near");
            Check(owner.PlanAssignments(draft,checks).Ready.Length==0 && acceptAll.Enabled,"unresolved only");
            Shot(this,"remaining");
            log.Add(statusLine.Text);
            log.Add("34 synthetic, 0 safe, 4 edited + 1 near + 1 winner applied; 1 superseded, 27 retained");
        }
    }
}
