namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task ComparisonTestAsync(string folder)
    {
        StopPlayback();
        var current = mix ?? throw new InvalidOperationException("比較用の音源がありません。");
        var raw = current.Original;
        var clip = current.Clips.First(c => Reconstructor.Peak(c.Audio) > .001f);
        int start = Math.Clamp(clip.Note.Start - raw.Rate / 4, 0, raw.Frames - raw.Rate * 2);
        var span = new FrameRange(start, start + raw.Rate * 2);
        var state = CaptureProject(false) with { Range = span, ManualOffsetMs = 20 };
        var checks = new List<string>();
        void Check(bool ok, string message)
        {
            if (!ok) throw new InvalidOperationException(message);
            checks.Add(message);
            StudyJson.Save(Path.Combine(folder, "compare-checks.json"), checks);
        }
        static IEnumerable<Control> Walk(Control root) =>
            root.Controls.Cast<Control>().SelectMany(c => Walk(c).Prepend(c));

        Check(openCompare.Text == "音の抜き出し・復元を比較", "比較ボタン名");
        foreach (bool hasTake in new[] { false, true })
        {
            var note = clip.Note;
            ManualInput[] inputs = hasTake ? [new(note.Lane, 0, note.Start, note.Start, note.Id, note.Start, note.Start)] : [];
            var take = hasTake ? span : default;
            var baseline = hasTake ? new EditSnapshot(current.Background, current.Auto, state) : null;
            var choices = BuildChoices(current, baseline, state, inputs, take);
            using var dialog = new CompareDialog(choices, state, current.Compare(span), null, baseline?.Settings, inputs,
                take, FocusedStem?.Spec.Name ?? "未登録", raw.Name, simple: !hasTake);
            dialog.Show(this);
            await Task.Delay(100);
            var controls = Walk(dialog).Where(c => c.Visible).ToArray();
            var buttons = controls.OfType<Button>().Select(c => c.Text).ToArray();
            Check(new[] { "A 原曲", "B 背景のみ", "C オート再構成" }.All(buttons.Contains), "ABCの切り替え");
            Check(controls.Any(c => c.Text.Contains("この区間を手動再演奏すると比較できます")) == !hasTake, "D案内 " + !hasTake);
            if (hasTake)
            {
                Check(new[] { "D 手動・補正前", "D 手動・補正後", "B 背景・変更前", "C オート・変更前", "比較の数値", "評価を記録" }.All(buttons.Contains), "詳細比較と記録");
                Check(!choices[3].Track.Samples.SequenceEqual(choices[4].Track.Samples), "補正前後のPCM差");
            }
            else Check(buttons.All(n => !n.StartsWith("D ")), "未記録の手動演奏を再生不可");
            // Verify the samples after the 15 ms switch blend against the same timeline.
            var reader = new ComparePlayback(choices, span, start, 0, true, false, state.PreviewGain);
            var gains = ComparePlayback.MatchLevels(choices, span, false, state.PreviewGain);
            int frames = raw.Rate / 10;
            var samples = new float[frames * raw.Channels];
            for (int i = 0; i < choices.Count; i++)
            {
                reader.Switch(i);
                int offset = (start + i * frames) * raw.Channels;
                var data = choices[i].Track.Samples;
                if (reader.Read(samples, 0, samples.Length) != samples.Length)
                    throw new InvalidOperationException("比較PCMの長さが不足しています。");
                for (int j = samples.Length / 2; j < samples.Length; j++)
                    if (Math.Abs(samples[j] - data[offset + j] * gains[i]) > 1e-6f)
                        throw new InvalidOperationException("切り替え後の位置またはゲイン不一致 " + choices[i].Name);
            }
            Check(reader.PositionAt((long)choices.Count * frames) == start + choices.Count * frames,
                $"同一区間の試聴PCMと音量を照合 {choices.Count}種類");
            dialog.Refresh();
            CaptureControl(dialog, Path.Combine(folder, hasTake ? "compare-abcd.png" : "compare-abc.png"));
            await dialog.ExerciseTransportAsync(alsoAuto: true, alsoManual: hasTake);
            Check(dialog.TutorialCompared && dialog.TutorialManualHeard == hasTake, "試聴切替・シーク・一時停止・再開 " + (hasTake ? "ABCD" : "ABC"));
            dialog.Close();
        }
    }
}
