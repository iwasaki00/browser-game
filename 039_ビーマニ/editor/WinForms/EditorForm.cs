namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm : Form
{
    private readonly AudioOutput output = new();
    private readonly System.Windows.Forms.Timer clock = new() { Interval = 30 };
    private readonly HashSet<Keys> heldKeys = [];
    private static readonly Keys[] LaneKeys = [Keys.A, Keys.S, Keys.D, Keys.J, Keys.K, Keys.Space];
    private AudioTrack? original, source;
    private AlignedTarget? target;
    private Reconstruction? mix;
    private ChartNote[] notes = [];
    private AppliedSettings applied = new(false, 0, new());
    private bool sourceIsDemo, busy, refreshingList, selectingNote, settingsDirty;
    private int nextNoteId = 1;
    private ChartNote? selectedNote;

    private sealed record AppliedSettings(bool UseFullMix, double OffsetMs, TrackLevels Levels);

    public EditorForm()
    {
        BuildLayout();
        BindActions();
        SynchronizeButtons();
    }

    private void BindActions()
    {
        wave.RangeChanged += OnRangeChanged;
        wave.ViewChanged += () =>
        {
            scroll.Maximum = Math.Max(0, wave.ScrollLimit);
            scroll.Value = wave.ViewStart;
            scroll.Enabled = wave.ScrollLimit > 0;
        };
        scroll.Scroll += (_, args) => wave.Pan(args.NewValue);
        wave.NotePicked += id => SelectList(id);
        noteList.SelectedIndexChanged += (_, _) => { if (!refreshingList) SelectNote(noteList.SelectedItem as NoteRow); };
        add.Click += async (_, _) => await StoreNoteAsync(false);
        update.Click += async (_, _) => await StoreNoteAsync(true);
        delete.Click += async (_, _) => await DeleteNoteAsync();
        applyLevels.Click += async (_, _) => await ApplySettingsAsync();
        compare.Click += async (_, _) => await WorkAsync("選択範囲を測定しています。", async () =>
        {
            var range = wave.Selection;
            var result = await Task.Run(() => mix!.Compare(range));
            ShowComparison(result);
            SetStatus("選択範囲の比較が完了しました。測定はPCMサンプルに基づきます。");
        });
        export.Click += async (_, _) => await ChooseExportAsync();
        previewOriginal.Click += (_, _) => Play(PreviewMode.Original);
        previewBed.Click += (_, _) => Play(PreviewMode.Background);
        previewAuto.Click += (_, _) => Play(PreviewMode.Auto);
        previewManual.Click += (_, _) => Play(PreviewMode.Manual);
        previewMonitor.Click += (_, _) => Play(PreviewMode.Monitor);
        pause.Click += (_, _) =>
        {
            try { output.TogglePause(); SynchronizeButtons(); }
            catch (Exception error) { StopPlayback(); SetStatus(error.Message, true); }
        };
        stop.Click += (_, _) =>
        {
            var clipped = StopPlayback();
            SetStatus($"停止しました。{ClipWarning(clipped)}");
        };
        for (var i = 0; i < pads.Length; i++)
        {
            var lane = i + 1;
            pads[i].MouseDown += (_, args) => { if (args.Button == MouseButtons.Left) Hit(lane); };
        }

        clock.Tick += (_, _) =>
        {
            try { wave.SetPlayhead(output.Frame); }
            catch (Exception error) { StopPlayback(); SetStatus(error.Message, true); }
        };
        output.Ended += (error, clipped) =>
        {
            if (IsDisposed) return;
            clock.Stop();
            wave.SetPlayhead(null);
            SynchronizeButtons();
            SetStatus(error is null ? $"試聴終了。{ClipWarning(clipped)}" : $"再生エラー　{error.Message}", error is not null);
        };
        KeyDown += (_, args) =>
        {
            if (!output.Active || output.Mode != PreviewMode.Manual || args.Modifiers != Keys.None || EditingInput()) return;
            var index = Array.IndexOf(LaneKeys, args.KeyCode);
            if (index < 0) return;
            args.SuppressKeyPress = true;
            if (heldKeys.Add(args.KeyCode)) Hit(index + 1);
        };
        KeyUp += (_, args) => heldKeys.Remove(args.KeyCode);
        Deactivate += (_, _) => heldKeys.Clear();
        FormClosing += (_, args) => { if (busy) args.Cancel = true; };
        FormClosed += (_, _) => { clock.Dispose(); output.Dispose(); };

        foreach (var input in new[] { originalGain, sourceGain, removal, alignMs }) input.ValueChanged += (_, _) => MarkSettingsDirty();
        sourceKind.SelectedIndexChanged += (_, _) => MarkSettingsDirty();
    }

    private bool EditingInput()
    {
        Control? focused = ActiveControl;
        while (focused is ContainerControl { ActiveControl: { } child }) focused = child;
        return focused is TextBoxBase or NumericUpDown or ComboBox;
    }

    private void MarkSettingsDirty()
    {
        if (busy) return;
        settingsDirty = true;
        SynchronizeButtons();
        SetStatus("処理設定を反映すると、再構成に変更が適用されます。トラック試聴では現在の音量を使用します。");
    }

    private AppliedSettings ReadSettings() => new(sourceKind.SelectedIndex == 1, (double)alignMs.Value,
        new(Gain(originalGain), Gain(sourceGain), Gain(removal)));

    private static float Gain(NumericUpDown control) => (float)(control.Value / 100);

    private async Task WorkAsync(string working, Func<Task> action)
    {
        if (busy) return;
        busy = true;
        StopPlayback();
        workArea.Enabled = false;
        SetStatus(working);
        try { await action(); }
        catch (Exception error) { SetStatus(error.Message, true); }
        finally
        {
            busy = false;
            workArea.Enabled = true;
            SynchronizeButtons();
        }
    }

    private async Task ChooseWavAsync(bool isSource)
    {
        using var picker = new OpenFileDialog { Title = isSource ? "分離済み音源を選択" : "原曲を選択", Filter = "WAV ファイル (*.wav)|*.wav", CheckFileExists = true };
        if (picker.ShowDialog(this) == DialogResult.OK)
            await WorkAsync("WAVを読み込んでいます。", () => LoadWavAsync(picker.FileName, isSource));
    }

    private async Task LoadWavAsync(string path, bool isSource)
    {
        var track = await Task.Run(() => WaveFiles.Read(path));
        if (isSource && original is null)
        {
            source = track;
            sourceIsDemo = false;
            sourceInfo.Text = TrackInfo(track);
            SetStatus("分離音源を読み込みました。次に原曲WAVを開いてください。");
            return;
        }
        var reset = !isSource;
        var selectedSource = isSource ? track : sourceIsDemo ? null : source;
        await InstallProjectAsync(isSource ? original! : track, selectedSource, reset ? [] : notes, ReadSettings(), reset);
        sourceIsDemo = false;
        if (reset) song.Text = Path.GetFileNameWithoutExtension(path);
        SetStatus($"{track.Name} を読み込みました。{MissingWarning()}");
    }

    private Task UseDemoAsync() => WorkAsync("デモを準備しています。", async () =>
    {
        var demo = await Task.Run(DemoAudio.Create);
        await InstallProjectAsync(demo.Original, demo.Target, demo.Notes, new(false, 0, new()), true);
        sourceIsDemo = true;
        song.Text = "RHYTHM AUDIO LAB デモ";
        bpm.Value = 120;
        sourceKind.SelectedIndex = 0;
        alignMs.Value = 0;
        originalGain.Value = sourceGain.Value = removal.Value = 100;
        settingsDirty = false;
        SetStatus("デモを読み込みました。2.5秒付近でノートの重なりを確認できます。");
    });

    private async Task InstallProjectAsync(AudioTrack nextOriginal, AudioTrack? nextSource, ChartNote[] nextNotes,
        AppliedSettings settings, bool reset, int? selectId = null)
    {
        var canReuse = original == nextOriginal && source == nextSource && applied.UseFullMix == settings.UseFullMix && applied.OffsetMs == settings.OffsetMs;
        var currentTarget = target;
        var result = await Task.Run(() =>
        {
            var offset = nextOriginal.FramesFromMs(settings.OffsetMs);
            var aligned = canReuse ? currentTarget : settings.UseFullMix ? new(nextOriginal, nextOriginal.Extent, 0)
                : nextSource is null ? null : Alignment.Fit(nextOriginal, nextSource, offset);
            return (Aligned: aligned, Mix: Reconstructor.Build(nextOriginal, aligned, nextNotes, settings.Levels));
        });
        (original, source, notes, applied, target, mix) = (nextOriginal, nextSource, nextNotes, settings, result.Aligned, result.Mix);
        if (reset) nextNoteId = notes.Length == 0 ? 1 : notes.Max(note => note.Id) + 1;
        settingsDirty = ReadSettings() != applied;
        originalInfo.Text = TrackInfo(original);
        sourceInfo.Text = source is null ? "未読み込み" : TrackInfo(source);
        alignmentInfo.Text = AlignmentText();
        wave.SetAudio(original, target, notes, reset);
        RefillNotes(selectId);
        metrics.Text = "選択範囲を測定できます。";
    }

    private string AlignmentText()
    {
        if (target is null) return "分離済みWAVを開くか、原曲の切り抜きを選んでください。";
        if (applied.UseFullMix) return "原曲の切り抜き中。対象音を外すと、同じ区間の他の楽器も欠けます。";
        var mapping = source!.Channels == original!.Channels ? "" : source.Channels == 1 ? " / モノラルを左右へ複製" : " / 左右平均でモノラル化";
        var onset = target.Track.FirstSignal() is int frame ? $"{original.MsFromFrames(frame):F2} ms" : "検出なし";
        return $"補正後 {target.Track.Rate:N0} Hz / {target.Track.Channels} ch{mapping}\n位置補正 {original.MsFromFrames(target.OffsetFrames):F3} ms\n原曲と重なる長さ {original.MsFromFrames(target.Coverage.Length) / 1000:F3} 秒\n補正後の最初の信号 {onset}";
    }

    private static string TrackInfo(AudioTrack track)
    {
        var first = track.FirstSignal() is int frame ? $"{track.MsFromFrames(frame):F2} ms" : "検出なし";
        return $"{track.Name}\n{track.Format}\n最初の信号 {first}";
    }

    private Task ApplySettingsAsync() => WorkAsync("再構成しています。", async () =>
    {
        if (original is null) return;
        await InstallProjectAsync(original, source, notes, ReadSettings(), false, selectedNote?.Id);
        SetStatus($"処理設定を反映しました。{MissingWarning()}");
    });

    private string MissingWarning() => mix is { MissingTargetFrames: > 0 } && original is not null
        ? $"対象音のないノート範囲 {original.MsFromFrames(mix.MissingTargetFrames):F2} ms は無音として扱います。" : "";

    private void SetRangeFromFields()
    {
        if (original is null) return;
        try { wave.Select(new(original.FramesFromMs((double)rangeFrom.Value), original.FramesFromMs((double)rangeTo.Value)), true); }
        catch (ArgumentException error) { SetStatus(error.Message, true); }
    }

    private void OnRangeChanged()
    {
        if (original is null) return;
        var range = wave.Selection;
        SetNumber(rangeFrom, original.MsFromFrames(range.Start));
        SetNumber(rangeTo, original.MsFromFrames(range.End));
        selectionInfo.Text = $"選択  {original.MsFromFrames(range.Start) / 1000:F3} ～ {original.MsFromFrames(range.End) / 1000:F3} 秒  ·  {range.Length:N0} フレーム";
        metrics.Text = "選択範囲を測定できます。";
        if (!selectingNote)
        {
            noteList.ClearSelected();
            SetNumber(noteStart, original.MsFromFrames(range.Start));
            SetNumber(noteLength, original.MsFromFrames(range.Length));
        }
        SynchronizeButtons();
    }

    private static void SetNumber(NumericUpDown control, double value) =>
        control.Value = Math.Clamp((decimal)value, control.Minimum, control.Maximum);

    private sealed record NoteRow(ChartNote Note, string Text)
    {
        public override string ToString() => Text;
    }

    private void RefillNotes(int? id)
    {
        refreshingList = true;
        noteList.BeginUpdate();
        noteList.Items.Clear();
        foreach (var note in notes.OrderBy(note => note.Start).ThenBy(note => note.Id))
            noteList.Items.Add(new NoteRow(note, $"#{note.Id:D3} · L{note.Lane} · {original!.MsFromFrames(note.PlaybackStart) / 1000:F3}s"));
        noteList.EndUpdate();
        refreshingList = false;
        if (id is int value) SelectList(value);
        else SelectNote(null);
    }

    private void SelectList(int id)
    {
        for (var i = 0; i < noteList.Items.Count; i++)
            if (noteList.Items[i] is NoteRow row && row.Note.Id == id) { noteList.SelectedIndex = i; break; }
    }

    private void SelectNote(NoteRow? row)
    {
        selectedNote = row?.Note;
        wave.FocusNote(selectedNote?.Id);
        if (selectedNote is { } note && original is not null)
        {
            selectingNote = true;
            wave.Select(note.Cut, true);
            selectingNote = false;
            lanes.SelectedIndex = note.Lane - 1;
            SetNumber(noteStart, original.MsFromFrames(note.Start));
            SetNumber(noteLength, original.MsFromFrames(note.Length));
            SetNumber(fadeIn, original.MsFromFrames(note.FadeIn));
            SetNumber(fadeOut, original.MsFromFrames(note.FadeOut));
            SetNumber(noteGain, note.Gain * 100);
            SetNumber(timing, original.MsFromFrames(note.TimingOffset));
        }
        SynchronizeButtons();
    }

    private async Task StoreNoteAsync(bool replace)
    {
        await WorkAsync("ノートを反映しています。", async () =>
        {
            var id = replace ? selectedNote!.Id : nextNoteId;
            await CommitNoteAsync(id, replace);
            SetStatus($"ノート #{id} を{(replace ? "更新" : "追加")}しました。{MissingWarning()}");
        });
    }

    private async Task CommitNoteAsync(int id, bool replace)
    {
        int Frames(NumericUpDown field) => original!.FramesFromMs((double)field.Value);
        var note = new ChartNote(id, lanes.SelectedIndex + 1, Frames(noteStart), Math.Max(1, Frames(noteLength)),
            Frames(fadeIn), Frames(fadeOut), Gain(noteGain), Frames(timing));
        note.Cut.Validate(original!.Frames);
        var next = replace ? notes.Select(item => item.Id == id ? note : item).ToArray() : [.. notes, note];
        await InstallProjectAsync(original, source, next, applied, false, id);
        if (!replace) nextNoteId++;
    }

    private Task DeleteNoteAsync() => WorkAsync("ノートを削除しています。", async () =>
    {
        var next = notes.Where(note => note.Id != selectedNote!.Id).ToArray();
        await InstallProjectAsync(original!, source, next, applied, false);
        SetStatus("選択したノートを削除しました。");
    });

    private void ShowComparison(Comparison result)
    {
        metrics.Text = $"最大絶対誤差　{result.MaxAbsoluteError:E3}\nRMS誤差　{result.RmsError:E3}\n"
            + $"ピーク　原曲 {result.OriginalPeak:F4} ／ 背景 {result.BackgroundPeak:F4} ／ オート {result.AutoPeak:F4}\n"
            + $"オートの±1超　{result.AutoOver:N0} / {result.Samples:N0} サンプル\n切り抜き端点ピーク（全ノート） {mix!.ClipEdgePeak:E3}";
    }

    private async Task ChooseExportAsync()
    {
        using var picker = new FolderBrowserDialog { Description = "出力サブフォルダを作成する場所を選択", UseDescriptionForTitle = true };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await WorkAsync("WAVと譜面データを書き出しています。", async () =>
        {
            var package = await ExportAsync(picker.SelectedPath);
            SetStatus($"出力先　{package.Path}\n共通ゲイン {package.Gain:P1} ／ ノート {package.Notes} 件 ／ 曲外で省略 {package.OmittedNotes} 件");
        });
    }

    private Task<ExportResult> ExportAsync(string path)
    {
        var title = song.Text.Trim();
        var tempo = bpm.Value;
        return Task.Run(() => ChartExport.Write(path, title.Length == 0 ? "無題" : title, tempo, mix!));
    }

    private void Play(PreviewMode mode)
    {
        try { StartPlayback(mode); }
        catch (Exception error) { StopPlayback(); SetStatus($"再生できません。{error.Message}", true); }
    }

    private void StartPlayback(PreviewMode mode)
    {
        if (mix is null) return;
        var track = mode switch
        {
            PreviewMode.Original => mix.Original,
            PreviewMode.Auto => mix.Auto,
            PreviewMode.Monitor => MonitorTrack(),
            _ => mix.Background,
        };
        var selection = wave.Selection;
        output.Start(mode, track, selection, Gain(previewGain), mode == PreviewMode.Manual ? mix.Clips : null);
        heldKeys.Clear();
        clock.Start();
        SynchronizeButtons();
        var label = mode switch
        {
            PreviewMode.Original => "原曲", PreviewMode.Auto => "オート再構成", PreviewMode.Monitor => "トラック試聴",
            PreviewMode.Manual => "手動再演奏", _ => "背景音源",
        };
        SetStatus($"{label} を再生中。{MissingWarning()}");
        if (mode == PreviewMode.Manual) manualFeedback.Text = "再生線がノートに近づいたら A / S / D / J / K / Space を押します。";
    }

    private AudioTrack MonitorTrack()
    {
        var aligned = target?.Track;
        var hasSolo = originalSolo.Checked || (aligned is not null && sourceSolo.Checked);
        var a = originalMute.Checked || hasSolo && !originalSolo.Checked ? 0 : Gain(originalGain);
        var b = aligned is null || sourceMute.Checked || hasSolo && !sourceSolo.Checked ? 0 : Gain(sourceGain);
        return original! with { Samples = MonitorSamples(original!.Samples, aligned?.Samples, a, b) };
    }

    private static float[] MonitorSamples(float[] original, float[]? target, float a, float b)
    {
        if (target is null || b == 0) return Reconstructor.Scale(original, a);
        if (a == 0) return Reconstructor.Scale(target, b);
        var data = new float[original.Length];
        for (var i = 0; i < data.Length; i++) data[i] = original[i] * a + target[i] * b;
        return data;
    }

    private void Hit(int lane)
    {
        if (!output.Active || output.Mode != PreviewMode.Manual || output.Paused) return;
        try
        {
            var hit = output.Hit(lane);
            manualFeedback.Text = hit is { } input
                ? $"ノート #{input.Id} · 入力差 {original!.MsFromFrames(input.Error):+0.0;-0.0;0.0} ms · 出力待ち推定 {original.MsFromFrames(input.QueueDelay):F1} ms"
                : $"レーン {lane} · ±180 msに未演奏ノートがありません。";
        }
        catch (Exception error) { StopPlayback(); SetStatus(error.Message, true); }
    }

    private long StopPlayback()
    {
        clock.Stop();
        var clipped = output.Stop();
        wave.SetPlayhead(null);
        SynchronizeButtons();
        return clipped;
    }

    private static string ClipWarning(long samples) => samples == 0 ? "" : $" 出力用に {samples:N0} サンプルを ±1 に制限しました。試聴音量を下げてください。";

    private void SynchronizeButtons()
    {
        var ready = !busy && mix is not null;
        var reconstruct = ready && !settingsDirty && target is not null;
        previewOriginal.Enabled = previewMonitor.Enabled = ready;
        previewBed.Enabled = previewAuto.Enabled = previewManual.Enabled = compare.Enabled = export.Enabled = reconstruct;
        add.Enabled = reconstruct && notes.Length < Reconstructor.MaxNotes && wave.Selection.Length > 0;
        update.Enabled = reconstruct && selectedNote is not null;
        delete.Enabled = ready && selectedNote is not null;
        applyLevels.Enabled = ready && settingsDirty;
        pause.Enabled = stop.Enabled = !busy && output.Active;
        pause.Text = output.Paused ? "再開" : "一時停止";
        foreach (var pad in pads) pad.Enabled = output.Active && output.Mode == PreviewMode.Manual && !output.Paused;
    }

    private void SetStatus(string message, bool error = false)
    {
        status.Text = message;
        status.ForeColor = error ? Color.Firebrick : SystemColors.ControlText;
    }
}
