namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    async Task ExerciseRestoreAsync(string folder,List<string> log)
    {
        void Check(bool ok,string what){if(!ok)throw new Exception("restore: "+what);}
        var path=Path.Combine(folder,"legacy-ui.json");
        File.WriteAllText(path,"{\"Version\":2,\"Chart\":{\"Seconds\":4},\"AssignmentLine\":55}");
        var old=WorkspaceSettings.Read(path);
        Check(old is {AssignmentLine:55,Chart:{Speed:1,PreservePitch:true},IncludeAdopted:true,Windows:null},"legacy");
        var missing=new WindowPlacement(-90000,-90000,5000,4000,96,false);
        var area=WorkingArea(missing);
        Check(area==Screen.PrimaryScreen!.WorkingArea && missing.SafeBounds(area,new Size(700,520),144)==area,"fallback");
        Check((missing with {Width=500,Height=400}).SafeBounds(new Rectangle(0,0,1400,900),Size.Empty,144).Size==new Size(750,600),"DPI");
        var prefs=WorkspaceSettings.Read(UiSettingsFile);
        Check(prefs is {AssignmentSpeed:.4,AssignmentLine:60,ReverseAssignmentWheel:true},"assignment preferences");
        workspaceSettings=prefs;
        assistPanel!.ApplyWorkspace(assistPanel.CaptureWorkspace() with {Speed=.30, PreservePitch=false},false);
        var originalBounds=Bounds;
        using(var a=new AssignmentWindow(this,stems[0],original!.Extent,1,true,false,.12f))
        {
            a.Show(this);
            a.Bounds=new(area.X+20,area.Y+20,880,600);
            a.TestPreferences(true);
            a.WindowState=FormWindowState.Maximized;
            await Task.Delay(80);
            a.WindowState=FormWindowState.Minimized;
            await Task.Delay(80);
            a.Close();
        }
        prefs=WorkspaceSettings.Read(UiSettingsFile);
        Check(prefs.Windows!["AssignmentWindow"] is {Width:880,Height:600,Maximized:true},"child minimized "+prefs.Windows!["AssignmentWindow"]);
        Check(prefs.Chart is {Speed:.3,PreservePitch:false},"chart controls");
        workspaceSettings=prefs;
        using(var b=new AssignmentWindow(this,stems[0],original!.Extent,1,true,false,.12f))
        {
            b.Show(this);
            await Task.Delay(80);
            Check(b.WindowState==FormWindowState.Maximized,"maximized child");
            b.WindowState=FormWindowState.Normal;
            await Task.Delay(80);
            Check(b.Bounds==new Rectangle(area.X+20,area.Y+20,880,600),"child bounds "+b.Bounds);
            b.TestPreferences(false);
            b.Close();
        }
        Check(Bounds==originalBounds,"independent");
        WindowState=FormWindowState.Maximized;
        await Task.Delay(80);
        WindowState=FormWindowState.Minimized;
        await Task.Delay(80);
        SaveWorkspace();
        WindowState=FormWindowState.Normal;
        using(var reopened=new EditorForm(true,UiSettingsFile))
        {
            reopened.Show();
            await Task.Delay(100);
            Check(reopened.WindowState==FormWindowState.Maximized,"main max");
            reopened.WindowState=FormWindowState.Normal;
            await Task.Delay(80);
            Check(reopened.Bounds==originalBounds,"main normal "+reopened.Bounds+" vs "+originalBounds);
            reopened.Close();
        }
        log.Add("Legacy JSON, offscreen and 144dpi geometry, separate main & assignment maximize/minimize/restore, chart and assignment speeds/pitch, wheel and height OK");
    }
    private sealed partial class AssignmentWindow
    {
        internal void TestPreferences(bool change)
        {
            if(Speed!=(change ? .40 : .30) || wheelMode.SelectedIndex!=1 || heightSlider.Value!=60 || (!change && pitch.Checked))
                throw new Exception("assignment settings");
            if(change){speed.SelectedIndex=Array.IndexOf(EditingStream.Rates,.30);pitch.Checked=false;}
        }
    }
}
