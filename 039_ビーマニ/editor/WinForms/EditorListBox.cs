namespace RhythmAudioLab.Editor;

// These lists are display-only: the model owns the selection and no Text binding is used.
// Control.OnHandleDestroyed asks for Text while the native list is being torn down.
// Do not resolve a native index against the managed Items collection in this interval.
internal sealed class EditorListBox : ListBox
{
    private bool releasing;

    [System.Diagnostics.CodeAnalysis.AllowNull]
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public override string Text
    {
        get => releasing ? string.Empty : base.Text;
        set => base.Text = value;
    }

    protected override void OnHandleDestroyed(EventArgs e)
    {
        releasing = true;
        try { base.OnHandleDestroyed(e); }
        finally { releasing = false; }
    }
}
