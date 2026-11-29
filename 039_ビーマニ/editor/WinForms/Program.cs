namespace RhythmAudioLab.Editor;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        using var window = new EditorForm();
        var exitCode = 0;
        if (args is ["--smoke-test", var directory])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.RunSmokeAsync(directory); }
                catch (Exception error)
                {
                    File.WriteAllText(Path.Combine(directory, "ui-error.txt"), error.ToString());
                    exitCode = 1;
                }
                window.Close();
            };
        }
        Application.Run(window);
        return exitCode;
    }
}
