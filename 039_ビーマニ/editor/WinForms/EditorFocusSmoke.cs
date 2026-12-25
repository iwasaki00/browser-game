namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task FocusTestAsync(string folder)
    {
        string Here(string name)=>Path.Combine(folder,name);
        var checks = new List<string>();
        void Check(bool ok,string name)
        {
            if (!ok) throw new InvalidOperationException(name+" / "+status.Text);
            checks.Add(name);
            StudyJson.Save(Here("focus-checks.json"),checks);
        }
        testProjectPicker=_=>null;
        Size=new(1920,1080);
        var copy=Here("input.ralproj.json");
        File.Copy(Here("../v941b/LazySong.ralproj.json"),copy);
        await OpenProjectFileAsync(copy);
        Check(notes.Length==144 && assist.Candidates.Length==239,"Other 239 / adopted 144");
        await RegisterWavsAsync([Path.GetFullPath("../../_sample_wav/1_LazySong_(Drums).wav")]);
        ShowAssistPanel(stemId:stems.Single(s=>s.Spec.Name.Contains("Drums")).Spec.Id,vertical:true);
        await assistPanel!.ExerciseFocusAsync(folder,Check);
        var path=Here("result.ralproj.json");
        var saved=assist.Candidates;
        var chart=notes;
        Check(await SaveProjectFileAsync(path),"save copy");
        await OpenProjectFileAsync(path);
        Check(saved.SequenceEqual(assist.Candidates) && chart.SequenceEqual(notes),"reopen all candidates + chart");
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task ExerciseFocusAsync(string folder, Action<bool,string> check)
        {
            StartSourcesTest();
            PracticeView();
            SetChartFocus(false);
            SetAdoptedFocus(false);
            var drums=columns.Single(c=>c.Label=="Drums").Id;
            var other=columns.Single(c=>c.Label=="Other").Id;
            void Header(string id,MouseButtons button)
            {
                var r=vertical.SourceRect(Array.FindIndex(columns,c=>c.Id==id));
                var p=new Point(r.Left+r.Width/2,10);
                vertical.BeginGesture(p,button,Keys.None);
                vertical.EndGesture(p);
            }
            Header(other,MouseButtons.Left);
            Header(drums,MouseButtons.Left);
            editor.wave.Select(raw.Extent);
            UseWaveRange();
            await AnalyzeAsync();
            check(visibleCandidates.Count==281 && visibleCandidates.Values.All(c=>c.SourceId==drums && c.Status==CandidateStatus.Pending),
                $"Drums pending {visibleCandidates.Count} / "+feedback.Text);
            var prior=editor.assist.Candidates;
            var priorChart=editor.notes;
            for(int k=0;k<12;k++)
            {
                Header(drums,MouseButtons.Right);
                var menu=vertical.ColumnMenu;
                if(!menu.Visible || menu.IsDisposed) throw new Exception("menu unavailable");
                var command=menu.Items[k%2==0?2:1];
                if(k%2==0)
                {
                    // Dispatch a real ToolStrip mouse click through the dropdown's handlers.
                    var box=command.Bounds;
                    foreach(var method in new[]{"OnMouseDown","OnMouseUp"})
                        typeof(ContextMenuStrip).GetMethod(method,System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic)!
                            .Invoke(menu,[new MouseEventArgs(MouseButtons.Left,1,box.Left+box.Width/2,box.Top+box.Height/2,0)]);
                }
                else
                {
                    menu.Close(ToolStripDropDownCloseReason.ItemClicked);
                    command.PerformClick();
                }
                await Task.Delay(25);
                if(columns[1-k%2].Id!=drums || SelectedSource.Spec.Id!=drums || editor.FocusedStem?.Spec.Id!=drums)
                    throw new Exception("menu / source sync "+k);
            }
            check(editor.assist.Candidates.SequenceEqual(prior),"12 alternating header moves, no edits");
            animateSources.Checked=true;
            Header(other,MouseButtons.Left);
            await Task.Delay(300);
            check(visibleCandidates.Count==239 && editor.FocusedStem?.Spec.Id==other,"Other focus");
            bool adoptedDefault=false;
            await ArrangeAsync(dialog=>{
                adoptedDefault=dialog.Controls[0].Controls.Cast<Control>().SelectMany(c=>c.Controls.Cast<Control>())
                    .OfType<ComboBox>().Any(c=>c.Text=="採用済みのみ");
                dialog.DialogResult=DialogResult.Cancel;
            });
            check(adoptedDefault && editor.assist.Candidates.SequenceEqual(prior),"Other adopted default + cancel");
            Header(drums,MouseButtons.Left);
            for(int i=0;i<100 && vertical.Transitioning;i++)await Task.Delay(15);
            SetVerticalWindow(raw.Rate*10);
            var available=marks.Where(m=>m.SourceId==drums && m.Frame>11*raw.Rate && m.Frame<16*raw.Rate &&
                !editor.notes.Any(n=>n.Start==m.Frame) && vertical.HitItems(vertical.PointFor(m)).Length==1).Take(2).ToArray();
            var id=available.First().CandidateId!.Value;
            VerticalChartView.Item Mark()=>marks.Single(m=>m.CandidateId==id);
            async Task Drag(Keys keys)
            {
                var m=Mark();
                var p=vertical.PointFor(m);
                var q=keys==Keys.Alt ? new Point(p.X,p.Y+10) : vertical.PointFor(m with {Lane=m.Lane==1?3:1});
                vertical.BeginGesture(p,MouseButtons.Left,keys);
                vertical.MoveGesture(q);
                vertical.EndGesture(q);
                await editor.WaitForWorkAsync();
            }
            await Drag(Keys.None);
            check(editor.assist.Candidates.SequenceEqual(prior),"pending drag protected after transition");
            SelectBox([id],false);
            await AdoptAsync();
            var note=Mark();
            SelectBox(available.Select(m=>m.CandidateId!.Value).ToArray(),false);
            check(Selection().Count==2,"multi select");
            await Drag(Keys.None);
            check(Mark().Lane!=note.Lane && Mark().Frame==note.Frame,"adopted lane drag");
            await Drag(Keys.Alt);
            check(Mark().Frame!=note.Frame,"Alt drag");
            await TravelAsync(true);
            await TravelAsync(false);
            check(Mark().Frame!=note.Frame,"time undo and redo");
            for(int i=0;i<3;i++)await TravelAsync(true);
            check(editor.assist.Candidates.SequenceEqual(prior),"undo all drag edits");
            ClearSourceSelection();
            Reload();
            Report("");
            CaptureControl(editor,Path.Combine(folder,"drums.png"));
            Exception? failure=null;
            await ArrangeAsync(dialog=>{
                try
                {
                    var controls=dialog.Controls[0].Controls.Cast<Control>().SelectMany(c=>c.Controls.Cast<Control>()).ToArray();
                    check(controls.OfType<ComboBox>().Any(c=>c.Text=="保留のみ") &&
                        controls.Any(c=>c.Text.Contains("Drums") && c.Text.Contains("候補281件")),"Drums pending default");
                    CaptureControl(dialog,Path.Combine(folder,"proposal.png"));
                    var accept=controls.OfType<Button>().First(c=>c.Text=="この配置を採用");
                    check(accept.Enabled,"proposal enabled");
                    accept.PerformClick();
                }
                catch(Exception ex){failure=ex;dialog.DialogResult=DialogResult.Cancel;}
            });
            if(failure!=null)throw failure;
            var changed=prior.Zip(editor.assist.Candidates).Where(p=>p.First!=p.Second).ToArray();
            check(changed.Length>0 && changed.All(p=>p.First.SourceId==drums && p.First with { Lane=p.Second.Lane }==p.Second)
                && priorChart.SequenceEqual(editor.notes),$"changed Drums lanes {changed.Length}, Other 144 preserved");
            await TravelAsync(true);
            check(prior.SequenceEqual(editor.assist.Candidates),"undo proposal");
            await TravelAsync(false);
            sourceView.SelectedIndex=0;
            check(marks.Any(m=>m.SourceId==drums) && marks.Any(m=>m.SourceId==other),"combined chart after redo");
        }
    }
}
