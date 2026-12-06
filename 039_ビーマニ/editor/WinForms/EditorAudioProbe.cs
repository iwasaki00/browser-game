using System.Buffers.Binary;
using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private static readonly int[] ProbeOffsets = [0, 20, 50, 100, 250, 500];
    private static readonly int[] ProbeFrequencies = [421, 631, 907, 1231, 1741, 2381];

    internal async Task RunAudioProbeAsync(string directory, bool legacyFirst)
    {
        const int rate = 48000;
        var samples = new float[rate * 3 / 4 * 2];
        for (int marker = 0; marker < ProbeOffsets.Length; marker++)
        {
            var pulse = ProbePulse(marker, rate);
            for (int i = 0; i < pulse.Length; i++)
            {
                var at = (ProbeOffsets[marker] * rate / 1000 + i) * 2;
                samples[at] = samples[at + 1] = pulse[i];
            }
        }
        var file = Path.Combine(directory, "audio-start-fixture.wav");
        WaveFiles.WritePcm16(file, new("曲頭検証", rate, 2, samples), 1);
        var raw = WaveFiles.Read(file);
        var layer = raw with { Samples = raw.Samples.Select(sample => sample * .2f).ToArray() };
        var stemFile = Path.Combine(directory, "audio-start-stem.wav");
        WaveFiles.WritePcm16(stemFile, layer, 1);
        var chart = ProbeOffsets.Select((ms, i) => new ChartNote(i + 1, i + 1, ms * rate / 1000, 576, 0, 0, 1, SourceId: "pulse")).ToArray();
        await InstallProjectAsync(raw, [new(new("pulse", "検証", "検証音", "合成", stemFile), WaveFiles.Read(stemFile))], chart, new(false, new()), true);
        originalPath = file;
        SelectList(chart[^1].Id);
        if (wave.Selection.Start != rate / 2 || AuditionRange.Start != 0)
            throw new InvalidOperationException("ノート選択が試聴の開始位置を書き換えました。");

        var results = new List<object>();
        async Task CaptureLegacyAsync()
        {
            for (var i = 1; i <= 2; i++)
                results.Add(await CaptureProbeAsync($"legacy-60ms-{i}", async () =>
            {
                using var player = new WaveOutEvent { DesiredLatency = 60, NumberOfBuffers = 3 };
                var done = new TaskCompletionSource();
                player.PlaybackStopped += (_, e) => { if (e.Exception is { } error) done.TrySetException(error); else done.TrySetResult(); };
                player.Init(new PreviewLeadIn(new PreviewProvider(raw, raw.Extent, .75f, edgeFade: 96, preserveSongStart: true), 2880).ToWaveProvider16());
                player.Play();
                await done.Task.WaitAsync(TimeSpan.FromSeconds(4));
                return null;
            }));
        }
        if (legacyFirst) await CaptureLegacyAsync();

        foreach (var (mode, label) in new[] { (PreviewMode.Original, "first"), (PreviewMode.Original, "repeat"),
                     (PreviewMode.Background, "background"), (PreviewMode.Auto, "auto"), (PreviewMode.Manual, "manual") })
            results.Add(await CaptureProbeAsync(label, async () =>
            {
                await StartPlaybackAsync(mode);
                await WaitForProbeEndAsync(output);
                return output.Diagnostics!.Snapshot();
            }));

        var mixForProbe = mix!;
        Audition[] options = [new("A", mixForProbe.Original), new("B", mixForProbe.Background), new("C", mixForProbe.Auto), new("D", mixForProbe.Background)];
        for (var i = 0; i < options.Length; i++)
        {
            var index = i;
            results.Add(await CaptureProbeAsync($"compare-{options[index].Name}", async () =>
            {
                using var player = new AudioOutput();
                await player.StartComparisonAsync(new ComparePlayback(options, raw.Extent, 0, index, false, false, .75f));
                await WaitForProbeEndAsync(player);
                return player.Diagnostics!.Snapshot();
            }));
        }

        await StartPlaybackAsync(PreviewMode.Manual);
        for (var attempt = 0; !output.Started && attempt < 100; attempt++) { _ = output.Frame; await Task.Delay(5); }
        var hit = output.Hit(1, 0, 0);
        if (hit is not { NoteId: 1, ReferenceFrame: 0, LiveFrame: not null } || hit.DeviceFrame > rate / 10)
            throw new InvalidOperationException("曲頭ノートの判定に先行無音が含まれています。");
        output.TogglePause();
        await Task.Delay(25);
        var paused = output.Frame;
        await Task.Delay(65);
        if (paused != output.Frame) throw new InvalidOperationException("一時停止中に出力位置が動きました。");
        output.TogglePause();
        await Task.Delay(100);
        if (output.Frame <= paused) throw new InvalidOperationException("再開後の位置が進みません。");
        StopPlayback();
        var transport = output.Diagnostics!.Snapshot();
        results.Add(await CaptureProbeAsync("after-stop", async () =>
        {
            await StartPlaybackAsync(PreviewMode.Original);
            await WaitForProbeEndAsync(output);
            return output.Diagnostics!.Snapshot();
        }));

        await StartTutorialInEditorAsync(Path.Combine(directory, "tutorial"), 0, true);
        await LoadTutorialDemoAsync();
        var demoFirstSignal = original!.FirstSignal();
        var tutorial = new List<object>();
        foreach (var mode in new[] { PreviewMode.Original, PreviewMode.Background, PreviewMode.Auto })
        {
            wave.Select(new(0, rate));
            await StartPlaybackAsync(mode);
            await WaitForProbeEndAsync(output);
            tutorial.Add(output.Diagnostics!.Snapshot());
        }
        LeaveTutorial();
        if (!legacyFirst) await CaptureLegacyAsync();
        StudyJson.Save(Path.Combine(directory, "audio-start-result.json"), new { legacyFirst, results, transport, hit, demoFirstSignal, tutorial });
    }

    private static async Task WaitForProbeEndAsync(AudioOutput player)
    {
        if (!player.Active) throw new InvalidOperationException("試聴を開始できませんでした。");
        for (var attempt = 0; player.Active && attempt < 320; attempt++) { _ = player.Frame; await Task.Delay(10); }
        if (player.Active) throw new TimeoutException("試聴の終了を確認できません。");
    }

    private static async Task<object> CaptureProbeAsync(string name, Func<Task<object?>> play)
    {
        using var buffer = new MemoryStream();
        using var capture = new WasapiLoopbackCapture();
        var done = new TaskCompletionSource();
        capture.DataAvailable += (_, e) => buffer.Write(e.Buffer, 0, e.BytesRecorded);
        capture.RecordingStopped += (_, e) => { if (e.Exception is { } error) done.TrySetException(error); else done.TrySetResult(); };
        capture.StartRecording();
        object? output;
        try { output = await play(); }
        finally { capture.StopRecording(); await done.Task.WaitAsync(TimeSpan.FromSeconds(4)); }
        var format = capture.WaveFormat;
        // The loopback mix stays in memory. Only results for the synthetic tones are saved.
        return new { name, sampleRate = format.SampleRate, format = format.ToString(),
            capturedFrames = buffer.Length / format.BlockAlign, markers = MeasureProbe(buffer.ToArray(), format), output };
    }

    private static float[] ProbePulse(int marker, int rate) => Enumerable.Range(0, rate / 100)
        .Select(i => (float)(.5 * Math.Cos(Math.Tau * ProbeFrequencies[marker] * i / rate)
            * Math.Clamp((rate / 100d - i) / (rate / 300d), 0, 1))).ToArray();

    private static object[] MeasureProbe(byte[] pcm, WaveFormat format)
    {
        int rate = format.SampleRate;
        var decoded = new float[pcm.Length / format.BlockAlign];
        for (var i = 0; i < decoded.Length; i++)
        {
            var frame = pcm.AsSpan(i * format.BlockAlign);
            decoded[i] = format.BitsPerSample switch
            {
                16 => BinaryPrimitives.ReadInt16LittleEndian(frame) / 32768f,
                32 when format.Encoding == WaveFormatEncoding.Pcm => BinaryPrimitives.ReadInt32LittleEndian(frame) / 2147483648f,
                32 => BinaryPrimitives.ReadSingleLittleEndian(frame),
                _ => throw new InvalidOperationException($"未対応の測定フォーマットです。{format}")
            };
        }
        (int Frame, double Gain) Locate(int index, int from, int to)
        {
            var template = ProbePulse(index, rate);
            var energy = template.Sum(v => v * v);
            var best = (Frame: -1, Gain: 0d);
            for (var at = Math.Max(0, from); at <= Math.Min(to, decoded.Length - template.Length); at++)
            {
                double sum = 0;
                for (var i = 0; i < template.Length; i++) sum += template[i] * decoded[at + i];
                var gain = sum / energy;
                if (gain > best.Gain) best = (at, gain);
            }
            return best;
        }
        var tail = Locate(5, 0, decoded.Length);
        return ProbeOffsets.Select((ms, index) =>
        {
            var expected = tail.Frame + (ms - 500) * rate / 1000;
            var actual = Locate(index, expected - rate / 500, expected + rate / 500);
            var found = tail.Gain >= .005 && actual.Gain >= tail.Gain * .3;
            return (object)new { ms, found, relativeErrorMs = found ? (actual.Frame - expected) * 1000d / rate : (double?)null, gain = actual.Gain };
        }).ToArray();
    }
}
