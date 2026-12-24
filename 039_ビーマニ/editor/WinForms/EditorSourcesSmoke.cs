using System.Diagnostics;
using System.Drawing.Imaging;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task SourcesTestAsync(string folder, bool restore)
    {
        string Here(string file) => Path.Combine(folder, file);
        var checks = new List<string>();
        void Check(bool value, string test)
        {
            if (!value) throw new InvalidOperationException(test + " / " + status.Text);
            checks.Add(test);
            File.WriteAllText(Here(restore ? "sources-restore-test.json" : "sources-test.json"), System.Text.Json.JsonSerializer.Serialize(checks));
        }
        var path = Here("four.ralproj.json");
        testProjectPicker = _ => null;
        if (restore)
        {
            var saved = StudyJson.ReadProject(path);
            await OpenProjectFileAsync(path);
            await Task.Delay(300);
            Check(assistOpen && assistPanel!.BySource && !Unsaved && stems.Length == 4 && notes.SequenceEqual(saved.Notes)
                && assist.Candidates.SequenceEqual(saved.ChartAssist!.Candidates), "restore data + source view");
            var state = assistPanel!.CaptureWorkspace();
            Check(state.SourceId == stems.Single(s => s.Spec.Name.Contains("Bass")).Spec.Id && state.Seconds == 7 && !state.AnimateSources &&
                state.First == 44100 && state.SourceOrder![0] == state.SourceId, "order, focus, zoom, scroll, motion off");
            var package = await ExportAsync(folder,true);
            StudyJson.Save(Here("export.json"),new {package.Path, package.Notes, package.Verification});
            Check(package.Notes == notes.Length,"Web package");
            return;
        }
        Size = new(1920,1080);
        var samples = Path.GetFullPath("../../_sample_wav");
        await LoadWavAsync(Path.Combine(samples,"LazySong.wav"),false);
        var files = new[]{"Drums","Bass","Vocals","Other"}.Select(s=>Path.Combine(samples,$"1_LazySong_({s}).wav")).ToArray();
        await RegisterWavsAsync(files[..3]);
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        var panel = assistPanel!;
        panel.StartSourcesTest();
        await RegisterWavsAsync(files[3..]);
        Check(panel.SourceCount == 4,"4 sources after registration");
        var removedFile = FocusedStem!.Spec.Path!;
        await RemoveFocusedStemAsync(folder,f=>f.DialogResult=DialogResult.Yes);
        Check(panel.SourceCount == 3 && files.All(File.Exists),"removed only registration");
        await RegisterWavsAsync([removedFile]);
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        await panel.ExerciseSourcesAsync(folder,Check);
        Check(await SaveProjectFileAsync(path),"save project copy");
        SaveWorkspace();
    }

    private sealed partial class ChartAssistPanel
    {
        internal int SourceCount => columns.Length;
        internal void StartSourcesTest() {sourceView.SelectedIndex=1; animateSources.Checked=false;}

        internal async Task ExerciseSourcesAsync(string folder,Action<bool,string> check)
        {
            string Here(string path) => Path.Combine(folder,path);
            void Check(bool value,string test) => check(value,value ? test : test + " / " + feedback.Text);
            void Click(Point p, Keys keys = Keys.None, MouseButtons button = MouseButtons.Left)
            {
                vertical.BeginGesture(p,button,keys);
                vertical.EndGesture(p);
            }
            void Switch(int i)
            {
                var rect = vertical.SourceRect(i);
                Click(new(rect.Left + rect.Width/2,10));
            }
            async Task Settle()
            {
                for(int n=0; n<70 && vertical.Transitioning; n++) await Task.Delay(15);
                if(vertical.Transitioning) throw new TimeoutException("column animation");
            }
            StartSourcesTest();
            PracticeView();
            SetChartFocus(false);
            Check(columns.Length == 4 && columns.All(c=>!c.Analyzed && c.Count==0),"empty columns before analysis");
            CaptureControl(editor,Here("unanalysed.png"));
            for(int i=0; i<4; i++)
            {
                Switch(i);
                Check(!vertical.Transitioning && editor.FocusedStem?.Spec.Id==columns[i].Id && SelectedSource.Spec.Id==columns[i].Id,
                    $"select {columns[i].Label} without animation");
                editor.wave.Select(raw.Extent);
                UseWaveRange();
                await AnalyzeAsync();
                Check(columns[i].Count>0 && visibleCandidates.Values.All(c=>c.SourceId==columns[i].Id), $"{columns[i].Label} {columns[i].Count}");
            }
            var all = editor.assist.Candidates;
            var ids = columns.Select(c=>c.Id).ToArray();
            var prior = editor.CurrentVersion;
            var metrics = new List<object>();
            void PaintCost(string label)
            {
                var samples=new List<double>();
                for(int run=0;run<3;run++)
                for(int n=0;n<60;n++)
                {
                    var tick=Stopwatch.GetTimestamp();
                    SetVerticalWindow(n*raw.Rate/32);
                    vertical.Update();
                    samples.Add(Stopwatch.GetElapsedTime(tick).TotalMilliseconds);
                }
                metrics.Add(new {label, width=vertical.Width,height=vertical.Height,count=marks.Length,ms=samples.Average(),median=samples.Order().Skip(89).Take(2).Average(),p95=samples.Order().ElementAt(170),max=samples.Max(),samples});
                SetVerticalWindow(0);
            }
            sourceView.SelectedIndex=0;
            PaintCost("single");
            sourceView.SelectedIndex=1;
            PaintCost("four");
            Check(marks.Length==all.Length && marks.All(m=>m.SourceId!=null),"all candidates mapped");
            var spot=marks[0];
            Check(ids.Select(id=>vertical.PointFor(spot with {SourceId=id}).Y).Distinct().Count()==1,"common y");
            var early=marks.First(m=>m.SourceId==ids[0] && m.Frame<verticalSpan);
            Click(vertical.PointFor(early));
            Check(SelectedSource.Spec.Id==ids[0] && Selection().Count==0,"summary activates only");
            animateSources.Checked=true;
            Switch(1);
            await Task.Delay(45);
            Click(vertical.PointFor(early));
            Check(vertical.Transitioning && SelectedSource.Spec.Id==ids[1] && Selection().Count==0,"block chart while transitioning");
            Switch(2); Switch(0);
            await Settle();
            Check(SelectedSource.Spec.Id==ids[0] && editor.CurrentVersion==prior,"retarget without edits");
            var rect=vertical.SourceRect(0);
            double fraction=rect.Width/(double)(vertical.Width-vertical.Gutter);
            Check(Math.Abs(fraction-.6)<.02,$"active width {fraction:P1} ({editor.Width}x{editor.Height})");
            // Find a common phrase instead of assuming every part is present in the intro.
            var phrase = Enumerable.Range(1,72).OrderByDescending(s => ids.Min(id =>
                marks.Count(m=>m.SourceId==id && m.Frame>=raw.Rate*(s+1) && m.Frame<raw.Rate*(s+7)))).First()*raw.Rate;
            SetVerticalWindow(phrase);
            Check(true,$"phrase {phrase/raw.Rate}s");
            for(int i=0;i<4;i++)
            {
                Switch(i);
                await Settle();
                Check(SelectedSource.Spec.Id==ids[i] && editor.FocusedStem?.Spec.Id==ids[i], $"sync {i}");
                var first = marks.Where(m=>m.SourceId==ids[i] && m.Frame>phrase+raw.Rate && m.Frame<phrase+raw.Rate*7)
                    .First(m=>vertical.HitItems(vertical.PointFor(m)).Length==1 &&
                        !editor.notes.Any(n=>n.Start==m.Frame));
                Click(vertical.PointFor(first));
                await AdoptAsync();
                Check(editor.notes.Length==i+1 && editor.notes.Last().SourceId==ids[i],$"adopt {i+1}");
            }
            Switch(1); await Settle();
            var note=editor.notes.Single(n=>n.SourceId==ids[1]);
            VerticalChartView.Item Mark() => marks.Single(m=>m.NoteId==note.Id);
            async Task Drag(Point p, Point q, Keys mods)
            {
                vertical.BeginGesture(p,MouseButtons.Left,mods);
                vertical.MoveGesture(q);
                vertical.EndGesture(q);
                await editor.WaitForWorkAsync();
            }
            await Drag(new(4,vertical.Header+2),new(vertical.Width-2,vertical.Height-1),Keys.None);
            Check(Selection().Count>4 && Selection().All(id=>visibleCandidates[id].SourceId==ids[1]),"box isolated");
            var point=vertical.PointFor(Mark());
            var others=marks.Where(m=>m.SourceId==ids[1] && m.Frame>Mark().Frame &&
                m.Frame<phrase+7*raw.Rate && vertical.HitItems(vertical.PointFor(m)).Length==1).Take(3).ToArray();
            Click(point);
            Click(vertical.PointFor(others[0]), Keys.Control);
            Check(Selection().Count==2,"Ctrl selection");
            Click(vertical.PointFor(others[2]), Keys.Shift);
            Check(Selection().Count>=3 && Selection().All(visibleCandidates.ContainsKey),"Shift isolation");
            Click(point); Click(point,button:MouseButtons.Right);
            Check(noteMenu.Visible && Selection().Count==1,"menu");
            noteMenu.Close();
            await editor.ShortcutAsync(Keys.F11);
            await auditionWork;
            Check(trial.Diagnostics?.Saw("first-nonzero-pcm")==true,"F11 PCM");
            int dest = note.Lane==4 ? 2 : 4;
            await Drag(point,vertical.PointFor(Mark() with {Lane=dest}),Keys.None);
            Check(Mark().Lane==dest && editor.notes.Single(n=>n.Id==note.Id).Cut==note.Cut,"lane");
            await TravelAsync(true);
            Check(Mark().Lane==note.Lane,"undo");
            await TravelAsync(false);
            Check(Mark().Lane==dest,"redo");
            point=vertical.PointFor(Mark());
            await Drag(point,new(point.X,point.Y+10),Keys.Alt);
            Check(Mark().Frame!=note.Start && editor.notes.Single(n=>n.Id==note.Id).Cut==note.Cut,"alt time");
            await TravelAsync(true);
            var pending=visibleCandidates.Values.First(c=>c.Status==CandidateStatus.Pending);
            SelectBox([pending.Id],false);
            await SetStateAsync(CandidateStatus.Excluded);
            Check(visibleCandidates[pending.Id].Status==CandidateStatus.Excluded,"exclude");
            await SetStateAsync(CandidateStatus.Pending);
            Check(visibleCandidates[pending.Id].Status==CandidateStatus.Pending,"pending");
            adoptedFocus.Checked=true;
            Check(marks.Length==4 && visibleCandidates.Count==1 && Selection().Count==0,"adopted filter");
            adoptedFocus.Checked=false;
            SetVerticalWindow(phrase);
            var snapshot=editor.CurrentVersion;
            sourceView.SelectedIndex=0;
            Check(Mark().Lane==dest && marks.Count(m=>m.NoteId!=null)==4,"combined");
            CaptureControl(editor,Here("combined.png"));
            sourceView.SelectedIndex=1;
            for(int i=0;i<4;i++)
            {
                var start=Stopwatch.StartNew();
                int before=vertical.ScenePaints;
                Switch(i); await Settle();
                metrics.Add(new {label=columns[i].Label,ms=start.Elapsed.TotalMilliseconds,animation=vertical.LastTransitionMs,paints=vertical.ScenePaints-before});
                Check(columns[i].Id==SelectedSource.Spec.Id && editor.CurrentVersion==snapshot,columns[i].Label+" stable");
                CaptureControl(editor,Here(columns[i].Label+".png"));
            }
            var frames = new List<Bitmap>();
            void Film()
            {
                var frame = new Bitmap(vertical.Width,vertical.Height);
                vertical.DrawToBitmap(frame,vertical.ClientRectangle);
                frames.Add(frame);
            }
            for (int i=0; i<4; i++)
            {
                Switch(i);
                do { Film(); await Task.Delay(15); } while (vertical.Transitioning && frames.Count<80);
                await Settle();
                Film();
            }
            for (int j=0; j<frames.Count; j++)
            {
                frames[j].Save(Here($"frame-{j:D3}.png"),ImageFormat.Png);
                frames[j].Dispose();
            }
            editor.Size=new(1366,768);
            await Task.Delay(120);
            CaptureControl(editor,Here("four.png"));
            Check(vertical.SourceRect(3).Width>=200 && vertical.Height>=300,$"compact {vertical.Width} x {vertical.Height}");
            SetChartFocus(true);
            await PlayChartAsync(1,raw.Rate*2);
            for(int k=0;k<80 && !editor.output.Started;k++)await Task.Delay(20);
            var track=editor.timelinePreview;
            var frame=editor.output.Frame;
            int glow=0;
            var watch=Stopwatch.StartNew();
            int paints=vertical.ScenePaints;
            for(int i=0;i<4;i++)
            {
                Switch(i);
                for(int k=0;k<12;k++){await Task.Delay(18); glow=Math.Max(glow,vertical.GlowingCandidates);}
            }
            await Settle();
            metrics.Add(new {label="play + follow + switches",ms=watch.Elapsed.TotalMilliseconds,paints=vertical.ScenePaints-paints,glow});
            StudyJson.Save(Here("perf.json"),metrics);
            Check(editor.output.Started && frame<editor.output.Frame && track==editor.timelinePreview && glow>0,"playback continued with glow");
            StopChartPlayback();
            SetChartFocus(false);
            Switch(1); await Settle();
            SetVerticalWindow(phrase);
            SelectBox([Mark().CandidateId!.Value],false);
            var saved=CaptureWorkspace();
            int depth=editor.assistUndo.Count;
            editor.OpenPractice();
            var p=editor.practice!;
            p.area.SelectedIndex=0;
            p.freeKeys.Checked=true;
            Check(p.game.FreeKeys && p.game.Notes.Length==4,"practice all sources + free");
            CaptureControl(editor,Here("practice.png"));
            p.back.PerformClick();
            Check(editor.practice==null && BySource && CaptureWorkspace().SourceId==saved.SourceId &&
                Selection().Count==1 && verticalStart==saved.First && editor.CurrentVersion==snapshot && depth==editor.assistUndo.Count,"back with selection + history");
            animateSources.Checked=false;
            ReorderSource(ids[1],-1);
            secondsView.Value=7;
            SetVerticalWindow(raw.Rate);
        }
    }
}
