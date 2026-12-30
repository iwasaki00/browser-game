namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    static Rectangle WorkingArea(WindowPlacement saved)
    {
        var rect = new Rectangle(Math.Clamp(saved.X,-100000,100000), Math.Clamp(saved.Y,-100000,100000),
            Math.Clamp(saved.Width,1,20000),Math.Clamp(saved.Height,1,20000));
        var screen = Screen.FromRectangle(rect);
        return screen.WorkingArea.IntersectsWith(rect) ? screen.WorkingArea : Screen.PrimaryScreen!.WorkingArea;
    }

    static void RestoreWindow(Form form, WindowPlacement? saved)
    {
        if(saved != null)
        {
            form.StartPosition=FormStartPosition.Manual;
            form.Bounds=saved.SafeBounds(WorkingArea(saved),form.MinimumSize,form.DeviceDpi);
        }
        // At Load the handle is on the target monitor and DPI scaling has run.
        form.Load+=(_,_)=>{
            var area=saved==null?Screen.FromControl(form).WorkingArea:WorkingArea(saved);
            form.MinimumSize=new(Math.Min(form.MinimumSize.Width,area.Width),Math.Min(form.MinimumSize.Height,area.Height));
            var placement=saved??CaptureWindow(form,false);
            form.Bounds=placement.SafeBounds(area,form.MinimumSize,form.DeviceDpi);
            if(placement.Maximized && form.MaximizeBox)form.WindowState=FormWindowState.Maximized;
        };
    }

    static WindowPlacement CaptureWindow(Form form,bool lastMax)
    {
        var b=form.WindowState==FormWindowState.Normal?form.Bounds:form.RestoreBounds;
        return new(b.X,b.Y,b.Width,b.Height,form.DeviceDpi,
            form.WindowState==FormWindowState.Minimized?lastMax:form.WindowState==FormWindowState.Maximized);
    }

    void RememberWindow(Form form,string? key=null)
    {
        if(!useLocalViewPreferences)return;
        key??=form.GetType().Name;
        var saved=workspaceSettings.Windows?.GetValueOrDefault(key);
        bool maximized=false;
        form.Resize+=(_,_)=>{
            if(form.WindowState!=FormWindowState.Minimized)maximized=form.WindowState==FormWindowState.Maximized;
        };
        RestoreWindow(form,saved);
        form.FormClosed+=(_,_)=>{
            var windows=workspaceSettings.Windows??new();
            windows[key]=CaptureWindow(form,maximized);
            workspaceSettings=workspaceSettings with { Windows=windows };
            SaveWorkspace();
        };
    }
}
