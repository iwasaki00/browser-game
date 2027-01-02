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
            var cuts=ButtonFor("切り出し編集");
            cuts.Click+=(_,_)=>BeginCuts();
            AddRow(sidebar,Buttons(cuts,ActionButton("発音診断",ReviewOnsetsAsync)));
            AddRow(sidebar,ActionButton("発音解析実験LAB",OpenLabAsync));
            AddRow(sidebar,ActionButton("Bass切り出し一括修正",OpenBassBatchAsync));
            AddRow(sidebar, ActionButton("音の長さ・余韻を比較", () => OpenTailAsync()));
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
            AddRow(sidebar, ActionButton("診断A/B/C/Dを保存", SaveAuditionFilesAsync));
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
                : item.Clip.MsFromFrames(item.Clip.Frames) < 100 ? "短い音です。周辺と聴き比べ、次の音まで余裕があれば終端を50～100 ms延ばしてみましょう。" : "";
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
                await Task.Run(() => WriteAuditionFiles(path, note, native, boost, repeats, raw));
                Report($"診断A/B/C/Dを保存しました。{path}");
            }
            catch (Exception error) { Report($"診断ファイルを保存できません。{error.Message}"); }
        }

        private static void WriteAuditionFiles(string path, NoteAudition note, (AudioTrack Track, FrameRange Range, int Offset) native, bool boost, int repeats, AudioTrack original)
        {
            var source = PreviewAudio.Cut(native.Track, native.Range, "元WAVの周辺");
            var final = PreviewAudio.PadClip(note.Clip, note.Gain(boost), repeats);
            Directory.CreateDirectory(path);
            WaveFiles.WritePcm16(Path.Combine(path, "A-source.wav"), source, 1);
            WaveFiles.WritePcm16(Path.Combine(path, "B-key.wav"), note.Clip, 1);
            var devicePath = Path.Combine(path, "C-preview.wav");
            PreviewAudio.WriteDevicePcm(devicePath, final);
            var device = WaveFiles.Read(devicePath);
            int margin = original.FramesFromMs(180);
            int from = Math.Max(0, note.Cut.Start - margin);
            var song = PreviewAudio.Cut(original, new(from, Math.Min(original.Frames, note.Cut.End + margin)), "原曲");
            WaveFiles.WritePcm16(Path.Combine(path, "D-original.wav"), song, 1);
            int Native(int frame) => Math.Clamp(PreviewAudio.MapFrame(frame - native.Offset, note.Source.Rate, native.Track.Rate) - native.Range.Start, 0, source.Frames);
            object Inspect(string file, int start, int end)
            {
                var data = WaveFiles.Read(Path.Combine(path, file));
                return new { pcm16 = PreviewAudio.Measure(data), cut = end > start ? AuditionQuality.Inspect(data, start, end) : null };
            }
            int lead = final.FramesFromMs(90);
            StudyJson.Save(Path.Combine(path, "quality.json"), new
            {
                A = Inspect("A-source.wav", Native(note.Cut.Start), Native(note.Cut.End)),
                B = Inspect("B-key.wav", 0, note.Clip.Frames),
                C = Inspect("C-preview.wav", lead, lead + note.Clip.Frames),
                D = Inspect("D-original.wav", note.Cut.Start - from, note.Cut.End - from),
                finalBeforeConversion = PreviewAudio.Measure(final),
                method = "PCM16再読込。Cの切り抜きは初回。段差0.05以上は確認の目安で、クリックの断定はできません。"
            });
            StudyJson.Save(Path.Combine(path, "preview.json"), new
            {
                sourceName = native.Track.Name, nativeRange = native.Range, projectOffset = native.Offset,
                projectCut = note.Cut, note.Onset, note.PlayAt, note.FadeIn, note.FadeOut, note.SourceLevel, note.ClipLevel,
                gain = note.Gain(boost), repeats, leadFrames = final.FramesFromMs(90),
                A = PreviewAudio.Measure(source), B = PreviewAudio.Measure(note.Clip), C = PreviewAudio.Measure(device),
                phase = "CはWindowsの先行無音を加える前のPCM16です。",
            });
        }

        internal bool BoostEnabled=>auditionBoost.Checked;
        private NoteAudition? PrepareNote(NoteCandidate? item,int? noteId)=>editor.ResolveNote(item,noteId);
    }

    private NoteAudition? ResolveNote(NoteCandidate? item, int? noteId)
    {
        if (noteId is int id && mix?.Clips.FirstOrDefault(clip => clip.Note.Id == id) is { } clip)
        {
            var cut = clip.Note.Cut;
            var input = clip.ResolvedSourceId == StemLibrary.OriginalId ? original
                : stems.FirstOrDefault(loaded => loaded.Spec.Id == clip.ResolvedSourceId)?.Aligned?.Track;
            if (input is not null && cut.Length > 0 && cut.Start >= 0 && cut.End <= input.Frames)
                return new(input, clip.Audio, cut, item?.Onset, clip.Note.FadeIn, clip.Note.FadeOut, clip.Note.PlaybackStart);
            return null;
        }
        if (item is null || item.Cut.Length<=0 || stems.FirstOrDefault(s=>s.Spec.Id==item.SourceId) is not LoadedStem stem || stem.Aligned is not { } aligned
            || item.SourceOffset != aligned.OffsetFrames || item.Cut.Intersect(aligned.Coverage) != item.Cut) return null;
        var sound = ChartAssist.Preview(aligned.Track, item, stem.Spec.Gain * (stem.Spec.Invert ? -1 : 1));
        return new(aligned.Track, sound, item.Cut, item.Onset, item.FadeIn, item.FadeOut, item.Cut.Start);
    }
}
