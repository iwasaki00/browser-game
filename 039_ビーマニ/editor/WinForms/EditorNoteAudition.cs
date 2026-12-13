namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private readonly NoteMiniWave miniature = new();
        private readonly CheckBox auditionBoost = new() { Text = "試聴だけ音量補正", AutoSize = true, Checked = true };
        private readonly CheckBox threeRepeats = new() { Text = "3回再生", AutoSize = true };
        private readonly Label auditionLevels = Info("", 267), auditionDevice = Info("", 267);
        private readonly Label miniatureLegend = Info("黄＝発音　水色＝切り抜き　斜線＝フェード", 267);
        private Button notePlay = null!;
        private NoteAudition? preparedNote;
        private int? standaloneNote;

        private void BuildNoteAudition(TableLayoutPanel sidebar)
        {
            AddRow(sidebar, miniature);
            AddRow(sidebar, miniatureLegend);
            AddRow(sidebar, auditionLevels);
            AddRow(sidebar, auditionBoost);
            auditionBoost.CheckedChanged += (_, _) => UpdateAuditionLevels();
            var stop = ButtonFor("停止");
            stop.Click += (_, _) => StopChartPlayback();
            notePlay = ActionButton("試聴", PlayVerticalRangeAsync);
            AddRow(sidebar, Buttons(previewMode, notePlay, stop));
            AddRow(sidebar, Buttons(loop, threeRepeats, ButtonForDiagnostics()));
            AddRow(sidebar, ActionButton("診断A/B/Cを保存", SaveAuditionFilesAsync));
            AddRow(sidebar, auditionDevice);
            UpdateAuditionLevels();
        }

        private Button ButtonForDiagnostics()
        {
            var show = ButtonFor("試聴ログを保存");
            show.Click += (_, _) => editor.SavePlaybackDiagnostics(trial.Diagnostics ?? editor.output.Diagnostics);
            return show;
        }

        private void RefreshNoteAudition(NoteCandidate? candidate)
        {
            preparedNote = PrepareNote(candidate, candidate?.ChartNoteId ?? standaloneNote);
            miniature.ShowNote(preparedNote);
            auditionDevice.Text = "";
            UpdateAuditionLevels();
        }

        private void UpdateAuditionLevels()
        {
            miniature.Visible = miniatureLegend.Visible = auditionLevels.Visible = auditionBoost.Visible = preparedNote is not null;
            if (preparedNote is not { } item) { auditionLevels.Text = ""; return; }
            var peak = SignalLevel.Db(item.ClipLevel.Peak);
            var rms = SignalLevel.Db(item.ClipLevel.Rms);
            var gain = item.Gain(auditionBoost.Checked);
            var signal = item.ClipLevel.Peak == 0 ? item.SourceLevel.Peak == 0 ? "音声が検出されません（切り抜き範囲）"
                : "処理後は無音です。フェード・音量・音源設定を確認してください。"
                : item.ClipLevel.Peak * gain < 1f / 32767 ? "PCM16で信号を表せないほど小さい音です。"
                : item.Clip.MsFromFrames(item.Clip.Frames) < 25 ? "短い音です。3回再生か、周辺の音源を試してください。" : "";
            auditionLevels.Text = $"ピーク {peak} / RMS {rms}\n原音ピーク {SignalLevel.Db(item.SourceLevel.Peak)}\n"
                + $"切り抜き {item.Source.MsFromFrames(item.Cut.Start) / 1000:F3}–{item.Source.MsFromFrames(item.Cut.End) / 1000:F3} 秒"
                + $"（{item.Clip.MsFromFrames(item.Clip.Frames):0.###} ms）\n"
                + $"試聴ゲイン {20 * Math.Log10(gain):+0.0;-0.0;0.0} dB 倍率 {gain:0.##}×"
                + (signal.Length > 0 ? "\n" + signal : "");
        }

        private (AudioTrack Track, FrameRange Range, int Offset) NativeContext(NoteAudition item)
        {
            var stem = editor.stems.FirstOrDefault(value => ReferenceEquals(value.Aligned?.Track, item.Source));
            var track = stem?.Raw ?? item.Source;
            var offset = stem?.RawTimelineOffset ?? 0;
            var margin = item.Source.FramesFromMs(180);
            var from = Math.Clamp(PreviewAudio.MapFrame(item.Cut.Start - margin - offset, item.Source.Rate, track.Rate), 0, track.Frames);
            var end = Math.Clamp(PreviewAudio.MapFrame(item.Cut.End + margin - offset, item.Source.Rate, track.Rate), from, track.Frames);
            return (track, new(from, end), offset);
        }

        private async Task SaveAuditionFilesAsync()
        {
            if (preparedNote is not { } note) { Report("先に譜面から音を1件選んでください。"); return; }
            using var dialog = new FolderBrowserDialog { Description = "診断WAV・JSONの保存先" };
            if (dialog.ShowDialog(editor) != DialogResult.OK) return;
            var path = Path.Combine(dialog.SelectedPath, $"preview-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid():N}"[..32]);
            var native = NativeContext(note);
            var boost = auditionBoost.Checked;
            var repeats = threeRepeats.Checked ? 3 : 1;
            try
            {
                await Task.Run(() => WriteAuditionFiles(path, note, native, boost, repeats));
                Report($"診断A/B/Cを保存しました。{path}");
            }
            catch (Exception error) { Report($"診断ファイルを保存できません。{error.Message}"); }
        }

        private static void WriteAuditionFiles(string path, NoteAudition note, (AudioTrack Track, FrameRange Range, int Offset) native, bool boost, int repeats)
        {
            var source = PreviewAudio.Cut(native.Track, native.Range, "元WAVの周辺");
            var final = PreviewAudio.PadClip(note.Clip, note.Gain(boost), repeats);
            Directory.CreateDirectory(path);
            WaveFiles.WritePcm16(Path.Combine(path, "A-source.wav"), source, 1);
            WaveFiles.WritePcm16(Path.Combine(path, "B-key.wav"), note.Clip, 1);
            var devicePath = Path.Combine(path, "C-preview.wav");
            PreviewAudio.WriteDevicePcm(devicePath, final);
            var device = WaveFiles.Read(devicePath);
            StudyJson.Save(Path.Combine(path, "preview.json"), new
            {
                sourceName = native.Track.Name, nativeRange = native.Range, projectOffset = native.Offset,
                projectCut = note.Cut, note.Onset, note.PlayAt, note.FadeIn, note.FadeOut, note.SourceLevel, note.ClipLevel,
                gain = note.Gain(boost), repeats, leadFrames = final.FramesFromMs(90),
                A = PreviewAudio.Measure(source), B = PreviewAudio.Measure(note.Clip), C = PreviewAudio.Measure(device),
                phase = "CはWindowsの先行無音を加える前のPCM16です。",
            });
        }

        private NoteAudition? PrepareNote(NoteCandidate? item, int? noteId)
        {
            if (noteId is int id && editor.mix?.Clips.FirstOrDefault(clip => clip.Note.Id == id) is { } clip)
            {
                var cut = clip.Note.Cut;
                var input = clip.ResolvedSourceId == StemLibrary.OriginalId ? editor.original
                    : editor.stems.FirstOrDefault(loaded => loaded.Spec.Id == clip.ResolvedSourceId)?.Aligned?.Track;
                if (input is not null && cut.Start >= 0 && cut.End <= input.Frames)
                    return new(input, clip.Audio, cut, item?.Onset, clip.Note.FadeIn, clip.Note.FadeOut, clip.Note.PlaybackStart);
                return null;
            }
            if (item is null || source.SelectedItem is not LoadedStem stem || stem.Aligned is not { } aligned
                || item.SourceOffset != aligned.OffsetFrames || item.Cut.Intersect(aligned.Coverage) != item.Cut) return null;
            var sound = ChartAssist.Preview(aligned.Track, item, stem.Spec.Gain * (stem.Spec.Invert ? -1 : 1));
            return new(aligned.Track, sound, item.Cut, item.Onset, item.FadeIn, item.FadeOut, item.Cut.Start);
        }
    }
}
