using System.Drawing.Imaging;
using System.Text.Json;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task RunSmokeAsync(string directory)
    {
        Directory.CreateDirectory(directory);
        var demo = DemoAudio.Create();
        var rawPath = Path.Combine(directory, "input-original.wav");
        var targetPath = Path.Combine(directory, "input-target.wav");
        WaveFiles.WritePcm16(rawPath, demo.Original, 1);
        WaveFiles.WritePcm16(targetPath, demo.Target, 1);
        await LoadWavAsync(rawPath, false);
        await LoadWavAsync(targetPath, true);
        if (!previewOriginal.Enabled || !previewManual.Enabled || !add.Enabled)
            throw new InvalidOperationException("音源読み込み後に操作が有効になっていません。");
        wave.Select(new(120000, 131520));
        wave.Zoom(0.5);
        await CommitNoteAsync(1, false);
        if (notes.Length != 1 || notes[0].Start != 120000 || notes[0].Length != 11520)
            throw new InvalidOperationException("選択範囲がノートに反映されませんでした。");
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
        var export = await ExportAsync(directory);
        if (!File.Exists(Path.Combine(export.Path, "chart.json")) || WaveFiles.Read(Path.Combine(export.Path, "auto.wav")).Frames != original!.Frames)
            throw new InvalidOperationException("WAVまたは譜面を書き出せませんでした。");

        var deviceChecks = new Dictionary<string, string>();
        wave.Select(new(96000, 144000));
        foreach (var mode in new[] { PreviewMode.Original, PreviewMode.Background, PreviewMode.Auto, PreviewMode.Manual })
        {
            try
            {
                StartPlayback(mode);
                await Task.Delay(140);
                var position = output.Frame;
                deviceChecks[mode.ToString()] = position > wave.Selection.Start ? $"出力デバイスの再生位置が進行 ({position})" : $"出力デバイスの再生位置を確認できず ({position}) · {status.Text}";
            }
            catch (Exception error) { deviceChecks[mode.ToString()] = error.Message; }
            finally { StopPlayback(); }
        }
        File.WriteAllText(Path.Combine(directory, "ui-result.json"), JsonSerializer.Serialize(new { comparison, export, deviceChecks },
            new JsonSerializerOptions { WriteIndented = true }) + "\n");
    }
}
