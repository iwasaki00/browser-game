namespace RhythmAudioLab.Editor;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Length >= 5 && args[0] == "--quality-test")
            return TestQuality(args[1], args[2], args[3..]);
        if (args is ["--web-replay-test", var replayDirectory, var package, var log])
            return TestWebReplay(replayDirectory, package, log);
        if (args is [var taskName and ("--batch-test" or "--lab-test" or "--recovery-test" or "--onset-test" or "--adoption-test" or "--split-test" or "--clip-test" or "--assign-test" or "--speed-test" or "--switch-test" or "--lifecycle-test" or "--polish-test" or "--safe-test" or "--builder-test" or "--drum-test" or "--focus-test" or "--free-restore-test" or "--length-test" or "--sources-test" or "--sources-restore-test" or "--free-test" or "--practice-test" or "--practice-long" or "--files-test" or "--files-restart-test" or "--menu-test" or "--tail-test" or "--arrange-test" or "--arrange-restore-test" or "--real-test" or "--real-restore-test"), var folder])
        {
            Directory.CreateDirectory(folder);
            using var qa = new EditorForm(true, Path.Combine(folder, "ui-settings.json"));
            int result = 0;
            qa.Shown += async (_, _) =>
            {
                try
                {
                    if(taskName=="--batch-test")await qa.BatchTestAsync(folder);
                    else if(taskName=="--lab-test")await qa.LabTestAsync(folder);
                    else if(taskName=="--recovery-test")await qa.RecoveryTestAsync(folder);
                    else if(taskName=="--onset-test")await qa.OnsetTestAsync(folder);
                    else if(taskName=="--adoption-test")await qa.AdoptionTestAsync(folder);
                    else if(taskName is "--split-test" or "--clip-test") await qa.ClipTestAsync(folder,taskName=="--split-test");
                    else if(taskName=="--assign-test") await qa.AssignmentTestAsync(folder);
                    else if(taskName=="--speed-test") await qa.SpeedTestAsync(folder);
                    else if(taskName=="--switch-test") await qa.SwitchTestAsync(folder);
                    else if(taskName=="--lifecycle-test") await qa.LifecycleTestAsync(folder);
                    else if(taskName=="--polish-test") await qa.PolishTestAsync(folder);
                    else if(taskName=="--safe-test") await qa.SafeTestAsync(folder);
                    else if(taskName=="--builder-test") await qa.BuilderTestAsync(folder);
                    else if(taskName=="--drum-test") await qa.DrumTestAsync(folder);
                    else if(taskName=="--focus-test") await qa.FocusTestAsync(folder);
                    else if(taskName=="--free-restore-test") await qa.FreeRestoreAsync(folder);
                    else if(taskName=="--length-test") await qa.LengthTestAsync(folder);
                    else if(taskName.StartsWith("--sources-")) await qa.SourcesTestAsync(folder,taskName=="--sources-restore-test");
                    else if(taskName=="--free-test") await qa.FreeTestAsync(folder);
                    else if(taskName.StartsWith("--practice-")) await qa.PracticeTestAsync(folder,taskName=="--practice-long");
                    else if (taskName.StartsWith("--files-", StringComparison.Ordinal)) await qa.ProjectFilesTestAsync(folder, taskName == "--files-restart-test");
                    else if (taskName=="--menu-test") await qa.TestNoteMenuAsync(folder);
                    else if (taskName=="--tail-test") await qa.TailTestAsync(folder);
                    else if (taskName.StartsWith("--real-", StringComparison.Ordinal)) await qa.RealTestAsync(folder, taskName == "--real-restore-test");
                    else await qa.ArrangementTestAsync(folder, taskName == "--arrange-restore-test");
                }
                catch (Exception e) { File.WriteAllText(Path.Combine(folder, "arrange-error.txt"), e.ToString()); result = 1; }
                qa.Close();
            };
            Application.Run(qa);
            return result;
        }
        if (args is [var workspaceTest and ("--workspace-test" or "--workspace-restore-test"), var workspaceDirectory])
        {
            Directory.CreateDirectory(workspaceDirectory);
            var restoring = workspaceTest == "--workspace-restore-test";
            using var workspaceWindow = new EditorForm(true, Path.Combine(workspaceDirectory, "ui-settings.json"));
            var workspaceExit = 0;
            workspaceWindow.Shown += async (_, _) =>
            {
                try { await workspaceWindow.RunWorkspaceSmokeAsync(workspaceDirectory, restoring); }
                catch (Exception error) { File.WriteAllText(Path.Combine(workspaceDirectory, "workspace-error.txt"), error.ToString()); workspaceExit = 1; }
                workspaceWindow.Close();
            };
            Application.Run(workspaceWindow);
            return workspaceExit;
        }
        using var window = new EditorForm(useLocalViewPreferences: args.Length == 0);
        var exitCode = 0;
        if (args is ["--adopted-focus-test", var focusDirectory])
        {
            Directory.CreateDirectory(focusDirectory);
            window.Shown += async (_, _) =>
            {
                try { await window.RunAdoptedFocusSmokeAsync(focusDirectory); }
                catch (Exception error) { File.WriteAllText(Path.Combine(focusDirectory, "focus-error.txt"), error.ToString()); exitCode = 1; }
                window.Close();
            };
        }
        if (args is [var audioOption and ("--audio-start-probe" or "--audio-start-probe-legacy-first"), var audioDirectory])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.RunAudioProbeAsync(audioDirectory, audioOption == "--audio-start-probe-legacy-first"); }
                catch (Exception error) { File.WriteAllText(Path.Combine(audioDirectory, "audio-start-error.txt"), error.ToString()); exitCode = 1; }
                window.Close();
            };
        }
        if (args is ["--tutorial-finish", var lessonDirectory, var lessonLog])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.CompleteTutorialSmokeAsync(lessonDirectory, lessonLog); }
                catch (Exception error) { File.WriteAllText(Path.Combine(lessonDirectory, "tutorial-finish-error.txt"), error.ToString()); exitCode = 1; }
                window.Close();
            };
        }
        if (args is ["--tutorial-test", var tutorialDirectory])
        {
            window.Shown += async (_, _) =>
            {
                Directory.CreateDirectory(tutorialDirectory);
                try { await window.RunTutorialSmokeAsync(tutorialDirectory); }
                catch (Exception error) { File.WriteAllText(Path.Combine(tutorialDirectory, "tutorial-error.txt"), error.ToString()); exitCode = 1; }
                window.Close();
            };
        }
        if (args is ["--full-test", var fullDirectory])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.RunFullSongSmokeAsync(fullDirectory); }
                catch (Exception error) { File.WriteAllText(Path.Combine(fullDirectory, "full-error.txt"), error.ToString()); exitCode = 1; }
                window.Close();
            };
        }
        if (args is ["--section-test", var sectionDirectory])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.RunSectionsSmokeAsync(sectionDirectory); }
                catch (Exception error)
                {
                    File.WriteAllText(Path.Combine(sectionDirectory, "section-error.txt"), error.ToString());
                    exitCode = 1;
                }
                window.Close();
            };
        }
        if (args is ["--workflow-test", var workflowDirectory])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.RunStemWorkflowSmokeAsync(workflowDirectory); }
                catch (Exception error)
                {
                    File.WriteAllText(Path.Combine(workflowDirectory, "workflow-error.txt"), error.ToString());
                    exitCode = 1;
                }
                window.Close();
            };
        }
        if (args is ["--vertical-test", var verticalDirectory])
        {
            window.Shown += async (_, _) =>
            {
                Directory.CreateDirectory(verticalDirectory);
                try { await window.RunVerticalSmokeAsync(verticalDirectory); }
                catch (Exception error)
                {
                    File.WriteAllText(Path.Combine(verticalDirectory, "vertical-error.txt"), error.ToString());
                    exitCode = 1;
                }
                window.Close();
            };
        }
        if (args is ["--assist-test", var assistDirectory])
        {
            window.Shown += async (_, _) =>
            {
                try { await window.RunAssistSmokeAsync(assistDirectory); }
                catch (Exception error)
                {
                    File.WriteAllText(Path.Combine(assistDirectory, "assist-error.txt"), error.ToString());
                    exitCode = 1;
                }
                window.Close();
            };
        }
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

    private static int TestWebReplay(string directory, string package, string log)
    {
        var code = 0;
        try
        {
            Directory.CreateDirectory(directory);
            var result = WebReplay.Read(log, package);
            using var dialog = new WebReplayDialog(result);
            dialog.Shown += async (_, _) =>
            {
                try { await dialog.RunSmokeAsync(directory); }
                catch (Exception error) { SaveError(error); }
                finally { dialog.Close(); }
            };
            Application.Run(dialog);
        }
        catch (Exception error) { SaveError(error); }
        return code;

        void SaveError(Exception error)
        {
            code = 1;
            File.WriteAllText(Path.Combine(directory, "winforms-error.txt"), error.ToString());
        }
    }

    private static int TestQuality(string output, string package, string[] logs)
    {
        var code = 0;
        using var window = new QualityLabDialog(TakeQuality.Read(package, logs));
        window.Shown += async (_, _) =>
        {
            try { await window.CaptureTestAsync(output); }
            catch (Exception error) { code = 1; File.WriteAllText(output + ".error.txt", error.ToString()); }
            finally { window.Close(); }
        };
        Application.Run(window);
        return code;
    }
}
