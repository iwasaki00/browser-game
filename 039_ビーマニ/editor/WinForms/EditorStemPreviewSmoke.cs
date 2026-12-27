namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal Task StemPreviewTestAsync(string folder) => assistPanel!.ExerciseStemPreviewAsync(folder);

    private sealed partial class ChartAssistPanel
    {
        internal async Task ExerciseStemPreviewAsync(string folder)
        {
            var before = CaptureWorkspace();
            var mix = editor.mix!;
            var rate = mix.Original.Rate;
            var checks = new List<string>();
            var measurements = new List<object>();
            var loops = 0;
            void Ended(Exception? error, long _) { if (error is null) loops++; }
            void Check(bool ok, string message)
            {
                if (!ok) throw new InvalidOperationException($"{message} / {editor.status.Text} / {chartPlaying.Text}");
                checks.Add(message);
            }
            async Task WaitForAudio(Func<bool> ready, string test)
            {
                for (var i = 0; i < 250 && !ready(); i++) await Task.Delay(20);
                Check(ready(), test);
            }
            async Task<float[]> MeasureAsync(string label, string? id, int start)
            {
                await WaitForAudio(() => editor.output.Started && editor.timelinePreview is { Mode: PreviewMode.Adopted } request &&
                    request.AdoptedSourceId == id && request.Range.Start == start && chartPlaying.Text.StartsWith("再生中"), label + " playback");
                var preview = editor.timelinePreview!;
                var clips = mix.Clips.Where(c => id == null || c.Note.SourceId == id).ToArray();
                var samples = preview.Track.Samples;
                CaptureControl(editor, Path.Combine(folder, $"stem-{label}.png"));
                var metrics = await Task.Run(() =>
                {
                    // Independent reference, including zero samples between notes and overlapping clips.
                    var expected = new float[mix.Original.Samples.Length];
                    foreach (var clip in clips)
                    {
                        var offset = clip.Note.PlaybackStart * mix.Original.Channels;
                        for (var i = Math.Max(0, -offset); i < clip.Audio.Samples.Length && offset + i < expected.Length; i++)
                            expected[offset + i] += clip.Audio.Samples[i];
                    }
                    return new { label, notes = clips.Length, start, frames = preview.Track.Frames,
                        nonzero = samples.Count(n => n != 0), exact = expected.AsSpan().SequenceEqual(samples) };
                });
                Check(metrics.exact && metrics.nonzero > 0 && preview.Track.Rate == rate, label + " PCM and timing");
                measurements.Add(metrics);
                return samples;
            }

            try
            {
                StartSourcesTest();
                SetAdoptedFocus(false);
                filter.SelectedIndex = 0;
                RevealWorkspaceControl(playStemAdopted);
                leftScroll.AutoScrollPosition = Point.Empty;
                var drums = columns.Single(c => c.Label == "Drums").Id;
                var other = columns.Single(c => c.Label == "Other").Id;
                ChooseColumn(drums);
                byBars.Checked = false;
                secondsView.Value = 1;
                followMode.SelectedIndex = (int)TimelineFollow.Smooth;
                chartLoop.Checked = true;
                var first = Math.Max(0, mix.Clips.Where(c => c.Note.SourceId == drums).Min(c => c.Playback.Start) - rate / 4);
                SetVerticalWindow(first);
                MarkStart(null);
                editor.output.Ended += Ended;
                playStemAdopted.PerformClick();
                var drumPcm = await MeasureAsync("drums", drums, first);
                await WaitForAudio(() => loops > 0 && editor.output.Started && editor.timelinePreview is { Loop: true } replay &&
                    replay.AdoptedSourceId == drums && replay.Range == new FrameRange(first, first + rate), "Drums loop");
                editor.output.Ended -= Ended;
                ChooseColumn(other);
                Check(!editor.output.Active && editor.timelinePreview is null && editor.candidatePlayback is null &&
                    vertical.GlowingCandidates == 0 && editor.FocusedStem?.Spec.Id == other, "column switch stops previous preview and glow");
                chartLoop.Checked = false;
                secondsView.Value = 8;
                var at = Math.Max(0, mix.Clips.Where(c => c.Note.SourceId == other).Min(c => c.Playback.Start) - rate / 4);
                MarkStart(at);
                await PlayMarkedAsync();
                var otherPcm = await MeasureAsync("other", other, at);
                Check(!drumPcm.AsSpan().SequenceEqual(otherPcm), "Drums and Other differ");
                playAdopted.PerformClick();
                var all = await MeasureAsync("all", null, at);
                Check(!all.AsSpan().SequenceEqual(drumPcm) && !all.AsSpan().SequenceEqual(otherPcm), "all sources differ from solos");
                stopChart.PerformClick();
                Check(!editor.output.Active && editor.timelinePreview is null && editor.mix == mix, "stop and unchanged project mix");
                await PlayChartAsync(1);
                await WaitForAudio(() => editor.output.Started && editor.timelinePreview?.Mode == PreviewMode.Stem, "selected WAV");
                ChooseColumn(drums);
                Check(!editor.output.Active && editor.timelinePreview == null, "switch stops selected WAV");
                ChooseColumn(other);
                var chart = editor.notes;
                SelectBox(visibleCandidates.Values.Where(c => c.Status == CandidateStatus.Adopted).Select(c => c.Id).ToArray(), false);
                await SetStateAsync(CandidateStatus.Pending);
                await PlayChartAsync(4);
                Check(!editor.output.Active && editor.status.Text.Contains("採用ノートがありません") && editor.notes.Length > 0,
                    "empty solo explains why, without falling back to other stems");
                await TravelAsync(true);
                Check(editor.notes.SequenceEqual(chart), "undo restores the whole stem");
                StudyJson.Save(Path.Combine(folder, "stem-playback.json"), new { rate, loops, measurements, checks });
            }
            finally
            {
                editor.output.Ended -= Ended;
                editor.StopPlayback();
                chartLoop.Checked = false;
                ApplyWorkspace(before, true);
            }
        }
    }
}
