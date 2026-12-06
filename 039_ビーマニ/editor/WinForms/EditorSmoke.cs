using System.Drawing.Imaging;
using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task RunSmokeAsync(string directory)
    {
        Directory.CreateDirectory(directory);
        var demo = DemoAudio.Create();
        var rawPath = Path.Combine(directory, "テスト原曲.wav");
        var targetPath = Path.Combine(directory, "打音・方式A.wav");
        var alternativePath = Path.Combine(directory, "打音・方式B.wav");
        var bassPath = Path.Combine(directory, "ベース.wav");
        var size = demo.Original.Rate * demo.Original.Channels * 26;
        AudioTrack Extend(AudioTrack track) => track with { Samples = Enumerable.Range(0, size).Select(i => track.Samples[i % track.Samples.Length]).ToArray() };
        var demoOriginal = Extend(demo.Original);
        var demoTarget = Extend(demo.Target);
        var bass = demoOriginal with { Samples = demoOriginal.Samples.Select((sample, i) => (sample - demoTarget.Samples[i]) * 0.55f).ToArray() };
        WaveFiles.WritePcm16(rawPath, demoOriginal, 1);
        WaveFiles.WritePcm16(targetPath, demoTarget, 1);
        WaveFiles.WritePcm16(alternativePath, demoTarget with { Samples = demoTarget.Samples.Select((sample, i) => sample * 0.8f + bass.Samples[i] * 0.05f).ToArray() }, 1);
        WaveFiles.WritePcm16(bassPath, bass, 1);
        await LoadWavAsync(rawPath, false);
        await RegisterWavsAsync([targetPath, alternativePath, bassPath]);
        var firstId = stems[0].Spec.Id;
        var altId = stems[1].Spec.Id;
        var bassId = stems[2].Spec.Id;
        await SetStemLibraryAsync(stems.Select((item, i) => i switch
        {
            0 => item with { Spec = item.Spec with { Group = "打音", Method = "方式A" } },
            1 => item with { Spec = item.Spec with { Group = "打音", Method = "方式B", Active = false, OffsetMs = 0.125 } },
            _ => item,
        }).ToArray(), firstId);
        wave.Select(new(0, 25 * demoOriginal.Rate));
        if (wave.Selection.Length != 25 * demoOriginal.Rate) throw new InvalidOperationException("25秒の範囲設定に失敗しました。");
        if (!previewOriginal.Enabled || !previewManual.Enabled || !add.Enabled)
            throw new InvalidOperationException("音源読み込み後に操作が有効になっていません。");
        wave.Select(new(120000, 131520));
        wave.Zoom(0.5);
        wave.Zoom(0.5);
        await CommitNoteAsync(1, false);
        if (notes.Length != 1 || notes[0].Start != 120000 || notes[0].Length != 11520)
            throw new InvalidOperationException("選択範囲がノートに反映されませんでした。");
        SelectNoteSource(bassId);
        lanes.SelectedIndex = 1;
        await CommitNoteAsync(2, false);
        if (mix!.Clips.Count != 2 || mix.CrossStemOverlapFrames == 0) throw new InvalidOperationException("別音源の同時ノートが見つかりません。");
        await SetStemLibraryAsync(StemLibrary.Activate(stems, altId), altId);
        if (mix!.Clips.Single(clip => clip.Note.Id == 1).ResolvedSourceId != altId) throw new InvalidOperationException("方式切替がノートに反映されません。");
        await SetStemLibraryAsync(StemLibrary.Activate(stems, firstId), firstId);
        var comparison = mix!.Compare(wave.Selection);
        if (comparison.MaxAbsoluteError > 1e-6) throw new InvalidOperationException("再構成誤差が許容値を超えました。");
        ShowComparison(comparison);
        using (var bitmap = new Bitmap(Width, Height))
        {
            DrawToBitmap(bitmap, new(0, 0, bitmap.Width, bitmap.Height));
            bitmap.Save(Path.Combine(directory, "window.png"), ImageFormat.Png);
        }
        using (var bitmap = new Bitmap(wave.Width, wave.Height))
        {
            wave.DrawToBitmap(bitmap, new(0, 0, bitmap.Width, bitmap.Height));
            foreach (var color in new[] { Color.FromArgb(155, 216, 250), Color.FromArgb(251, 188, 135), Color.FromArgb(140, 208, 167) })
            {
                var found = false;
                for (var y = 0; y < bitmap.Height && !found; y++)
                for (var x = 0; x < bitmap.Width && !found; x++)
                    found = bitmap.GetPixel(x, y).ToArgb() == color.ToArgb();
                if (!found) throw new InvalidOperationException($"波形またはノートの描画色 {color} が見つかりません。");
            }
        }
        var export = await ExportAsync(directory, true);
        if (PlayerPackage.ReadAndValidate(export.Path).Notes.Length != 2) throw new InvalidOperationException("Web曲パッケージ再読込に失敗しました。");
        if (!File.Exists(Path.Combine(export.Path, "chart.json")) || WaveFiles.Read(Path.Combine(export.Path, "auto.wav")).Frames != original!.Frames)
            throw new InvalidOperationException("WAVまたは譜面を書き出せませんでした。");

        var deviceChecks = new Dictionary<string, string>();
        wave.Select(new(96000, 144000));
        foreach (var mode in new[] { PreviewMode.Original, PreviewMode.Background, PreviewMode.Auto, PreviewMode.Manual })
        {
            try
            {
                await StartPlaybackAsync(mode);
                var checkFrame = wave.Selection.Start + original!.FramesFromMs(mode == PreviewMode.Manual ? 370 : 40);
                int? position = null;
                for (var attempt = 0; attempt < 60; attempt++)
                {
                    position = output.Frame;
                    if (position is null || position >= checkFrame) break;
                    await Task.Delay(15);
                }
                if (position is null || position < checkFrame)
                    throw new InvalidOperationException($"出力デバイスの再生位置を確認できません。{status.Text}");
                if (mode == PreviewMode.Manual)
                {
                    previewOriginal.Focus();
                    var keyEvent = Message.Create(Handle, 0x0100, (nint)laneKeys[0], 1);
                    if (!ProcessCmdKey(ref keyEvent, laneKeys[0]) || !manualFeedback.Text.Contains("#1", StringComparison.Ordinal))
                        throw new InvalidOperationException("再生中に手動ノートを発音できませんでした。");
                    var secondKey = Message.Create(Handle, 0x0100, (nint)laneKeys[1], 1);
                    if (!ProcessCmdKey(ref secondKey, laneKeys[1]) || !manualFeedback.Text.Contains("#2", StringComparison.Ordinal))
                        throw new InvalidOperationException("別音源の手動ノートを発音できませんでした。");
                    await Task.Delay(150);
                }
                output.TogglePause();
                if (!output.Paused) throw new InvalidOperationException("一時停止できませんでした。");
                output.TogglePause();
                if (output.Paused) throw new InvalidOperationException("再開できませんでした。");
                deviceChecks[mode.ToString()] = $"OK · 出力位置 {position} · 一時停止／再開{(mode == PreviewMode.Manual ? " · 手動入力" : "")}";
            }
            catch (Exception error) { deviceChecks[mode.ToString()] = error.Message; }
            finally { StopPlayback(); }
        }
        if (!manualInputs.Select(input => input.NoteId).SequenceEqual(new int?[] { 1, 2 }) || manualReached <= 96000)
            throw new InvalidOperationException($"手動ノートの記録がありません。{deviceChecks.GetValueOrDefault(nameof(PreviewMode.Manual))}");
        wave.Select(new(96000, manualReached));
        manualOffset.Value = -25;
        var study = CaptureProject(false);
        var recording = manualInputs.ToArray();
        var takeRange = new FrameRange(manualRange.Start, manualReached);
        var comparisonChoices = BuildChoices(mix, beforeEdit, study, recording, takeRange);
        if (comparisonChoices.Count(choice => choice.Name.StartsWith("D", StringComparison.Ordinal)) != 2
            || comparisonChoices.All(choice => choice.Name != "C オート・変更前"))
            throw new InvalidOperationException("補正前後・編集前の比較音源を作成できませんでした。");
        using (var ab = new CompareDialog(comparisonChoices, study, mix.Compare(study.Range), export, beforeEdit?.Settings, recording, takeRange,
            FocusedStem!.Spec.Name, original!.Name, ArchiveEvaluation))
        {
            ab.Show(this);
            await ab.ExerciseTransportAsync();
            var report = Path.Combine(directory, "example-evaluation.json");
            ab.SaveEvaluation(report, new(4, 3, "未確認", "未確認", "自動テスト用のダミー評価", 4, 3));
            using var saved = JsonDocument.Parse(File.ReadAllText(report));
            if (saved.RootElement.GetProperty("listening").GetProperty("Sound").GetInt32() != 4
                || saved.RootElement.GetProperty("manualInputs").GetArrayLength() != 2)
                throw new InvalidOperationException("評価JSONを再読込できませんでした。");
            using var bitmap = new Bitmap(ab.Width, ab.Height);
            ab.DrawToBitmap(bitmap, new(0, 0, bitmap.Width, bitmap.Height));
            bitmap.Save(Path.Combine(directory, "comparison-window.png"), ImageFormat.Png);
        }
        using (var timingWindow = new TimingDialog(original!, recording, -25))
        {
            timingWindow.Show(this);
            timingWindow.Close();
        }
        using (var variants = await CreateVariantDialogAsync(original!, mix, stems.Single(stem => stem.Spec.Id == firstId), stems.Single(stem => stem.Spec.Id == altId)))
        {
            variants.Show(this);
            await variants.ExerciseTransportAsync();
            var report = Path.Combine(directory, "example-variant-evaluation.json");
            variants.SaveEvaluation(report, new(4, 4, "未確認", "未確認", "自動テスト用の方式比較", 4, 4));
            using var evaluation = JsonDocument.Parse(File.ReadAllText(report));
            if (!evaluation.RootElement.GetProperty("normalizedByRms").GetBoolean()
                || !evaluation.RootElement.GetProperty("auditionChoices").EnumerateArray().Any(item => item.GetString() == "D2 手動"))
                throw new InvalidOperationException("方式比較の条件が揃っていません。");
            using var bitmap = new Bitmap(variants.Width, variants.Height);
            variants.DrawToBitmap(bitmap, new(0, 0, bitmap.Width, bitmap.Height));
            bitmap.Save(Path.Combine(directory, "stem-comparison-window.png"), ImageFormat.Png);
        }
        var projectFile = Path.Combine(directory, "project.json");
        StudyJson.Save(projectFile, StudyJson.RelativePaths(projectFile, CaptureProject()));
        if (StudyJson.ReadProject(projectFile).Stems!.Any(stem => Path.IsPathFullyQualified(stem.Path!)))
            throw new InvalidOperationException("相対パスに変換できませんでした。");
        await RestoreProjectAsync(projectFile);
        if (notes.Length != 2 || notes.Any(note => note.Cut.Start != 120000) || wave.Selection != study.Range || manualOffset.Value != -25
            || stems.Length != 3 || evaluations.Count != 2 || !stems.Single(item => item.Spec.Id == firstId).Spec.Active)
            throw new InvalidOperationException("エディタでプロジェクト設定を復元できませんでした。");
        deviceChecks["Comparison"] = "OK · 3音源、方式切替、同時ノート、同位置切替、シーク、停止・再開、評価JSON、プロジェクト復元";
        File.WriteAllText(Path.Combine(directory, "ui-result.json"), JsonSerializer.Serialize(new { comparison, export, deviceChecks },
            new JsonSerializerOptions { WriteIndented = true }) + "\n");
        if (deviceChecks.Values.Any(value => !value.StartsWith("OK", StringComparison.Ordinal)))
            throw new InvalidOperationException(string.Join("\n", deviceChecks.Where(check => !check.Value.StartsWith("OK", StringComparison.Ordinal))));
    }
}
