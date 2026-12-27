using System.Diagnostics;
using System.Globalization;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    // Active only in --switch-test. Times are elapsed milliseconds on the UI thread.
    private SwitchProbe? switchProbe;
    private sealed class SwitchProbe
    {
        internal readonly Stopwatch Clock = Stopwatch.StartNew();
        internal readonly Dictionary<string,double> Times = [];
        internal int Layouts, Hits, Analysis, Mixes;
        internal void Mark(string name) => Times[name] = Clock.Elapsed.TotalMilliseconds;
    }

    internal async Task SwitchTestAsync(string folder)
    {
        Size = new(1366,768);
        testProjectPicker = _ => null;
        await OpenProjectFileAsync(Path.Combine(folder,"input.ralproj.json"));
        if (stems.Length != 4 || assist.Candidates.Length != 904) throw new InvalidDataException(status.Text);
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        await assistPanel!.MeasureChanges(folder);
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task MeasureChanges(string folder)
        {
            var before = editor.CurrentVersion;
            var path = Path.Combine(folder,"switch.csv");
            string[] keys = ["listStart","listEnd","chartBuilt","waveStart","waveEnd","chartSet","window","infoStart","infoEnd","chartEnd","selectionEnd","stemSync","info","reveal","buttons","ready","paintStart","paintComplete"];
            File.WriteAllText(path, "view,round,stem," + string.Join(",",keys) + ",layouts,chartHits,analysis,mixes,workingMiB\n");
            void Count(object? s,LayoutEventArgs e) { if(editor.switchProbe is {} p) p.Layouts++; }
            void Observe(Control c) { c.Layout += Count; foreach(Control child in c.Controls) Observe(child); }
            Observe(editor);
            foreach (var bySource in new[]{true,false})
            {
                sourceView.SelectedIndex = bySource ? 1 : 0;
                animateSources.Checked = true;
                source.SelectedIndex = Array.FindIndex(loadedStems,s=>s.Spec.Name.Contains("Other"));
                SetVerticalWindow(raw.Rate);
                var span=verticalSpan;
                await Task.Delay(350);
                for(int round=1;round<=6;round++)
                foreach(var name in new[]{"Drums","Bass","Vocals","Other"})
                {
                    var i=Array.FindIndex(loadedStems,s=>s.Spec.Name.Contains(name));
                    var id=loadedStems[i].Spec.Id;
                    var painted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                    void PaintStart(object? sender,PaintEventArgs e)
                    {
                        vertical.Paint -= PaintStart;
                        editor.switchProbe!.Mark("paintStart");
                        vertical.BeginInvoke(()=>painted.TrySetResult());
                    }
                    vertical.Paint += PaintStart;
                    var probe = editor.switchProbe = new SwitchProbe();
                    if(bySource) editor.stemPicker.SelectedIndex = i;
                    else source.SelectedIndex = i;
                    probe.Mark("ready");
                    await painted.Task.WaitAsync(TimeSpan.FromSeconds(8));
                    probe.Mark("paintComplete");
                    editor.switchProbe=null;
                    if(SelectedSource.Spec.Id!=id || bySource && editor.FocusedStem?.Spec.Id!=id ||
                       visibleCandidates.Values.Any(c=>c.SourceId!=id) || visibleCandidates.Count!=editor.assist.Candidates.Count(c=>c.SourceId==id)
                       || verticalStart!=raw.Rate || span!=verticalSpan || before!=editor.CurrentVersion ||
                       marks.Any(m=>m.NoteId is int n && editor.notes.Single(x=>x.Id==n).Lane!=m.Lane))
                        throw new InvalidOperationException($"切替不一致 {name} {visibleCandidates.Count} {verticalStart} {verticalSpan} {span}");
                    var times=string.Join(",",keys.Select(k=>probe.Times.TryGetValue(k,out var t)?t.ToString("F3",CultureInfo.InvariantCulture):""));
                    File.AppendAllText(path,$"{(bySource?"multi":"combined")},{round},{name},{times},{probe.Layouts},{probe.Hits},{probe.Analysis},{probe.Mixes},{Environment.WorkingSet/1048576}\n");
                    await Task.Delay(250);
                    if(bySource && round==2 && name=="Drums") CaptureControl(editor,Path.Combine(folder,"switched.png"));
                }
            }
            // Rapid repeated changes via column headers, including while the 200ms animation is active.
            sourceView.SelectedIndex = 1;
            foreach(var stem in loadedStems)
            {
                ChooseColumn(stem.Spec.Id);
                var item=marks.First(m=>m.SourceId==stem.Spec.Id && m.CandidateId!=null);
                SelectVertical(item,Keys.None);
                if(Selected?.Id!=item.CandidateId || Selection().Count!=1 ||
                   editor.FocusedStem?.Spec.Id!=stem.Spec.Id || editor.CurrentVersion!=before)
                    throw new InvalidOperationException("列切替時に別の音源が選択されました。");
            }
        }
    }
}
