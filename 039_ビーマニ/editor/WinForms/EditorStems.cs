namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly ComboBox stemPicker = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill, Width = 120 };
    private readonly ComboBox noteSource = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly Button editStem = ButtonFor("音源設定"), activateStem = ButtonFor("採用"), compareStems = ButtonFor("方式を比較"), removeStem = ButtonFor("登録解除");
    private readonly Button history = ButtonFor("評価・測定履歴"), listeningHelp = ButtonFor("試聴の手順");
    private LoadedStem? FocusedStem => stemPicker.SelectedItem as LoadedStem;
    private sealed record StemChoice(string? Id, string Label) { public override string ToString() => Label; }

    private void BindStemActions()
    {
        stemPicker.SelectedIndexChanged += (_, _) =>
        {
            var stem = FocusedStem;
            sourceInfo.Text = stem is null ? "未登録" : $"{stem.Spec.Group} / {stem.Spec.Method}\n{(stem.Spec.Active ? "採用中" : "比較候補")} · {TrackInfo(stem.Raw)}";
            alignmentResult.Text = "選択範囲から補正の候補を求めます。";
            alignmentInfo.Text = AlignmentText();
            wave.RevealStem(stem?.Spec.Id);
            if (selectedNote is null) SelectNoteSource(stem?.Spec.Id);
            SynchronizeButtons();
        };
        editStem.Click += async (_, _) => await EditStemAsync();
        activateStem.Click += async (_, _) =>
        {
            if (FocusedStem is not { } chosen || chosen.Spec.Active) return;
            await WorkAsync("採用音源を切り替えています。", async () =>
            {
                await SetStemLibraryAsync(StemLibrary.Activate(stems, chosen.Spec.Id), chosen.Spec.Id);
                SetStatus($"{chosen.Spec.Name} を採用。背景・ノート音を再生成しました。{MissingWarning()}");
            });
        };
        removeStem.Click += async (_, _) =>
        {
            if (FocusedStem is not { } chosen) return;
            if (notes.Any(note => note.SourceId == chosen.Spec.Id)) { SetStatus("この音源を参照するノートの割り当てを変更してから登録解除してください。", true); return; }
            await WorkAsync("登録を解除しています。", async () =>
            {
                await SetStemLibraryAsync(EnsureActive(stems.Where(stem => stem.Spec.Id != chosen.Spec.Id).ToArray()), null);
                SetStatus($"{chosen.Spec.Name} の登録を解除しました。WAVファイルは保持されています。");
            });
        };
        compareStems.Click += async (_, _) => await CompareStemVariantsAsync();
        history.Click += (_, _) => ShowStudyHistory();
        listeningHelp.Click += (_, _) => MessageBox.Show(this,
            "1. 原曲WAVと分離済みWAVを追加します。\n2. 範囲指定欄で20〜30秒を選びます。\n"
            + "3. 特徴的な音を波形上で短く選び、右の元の音源とレーンを選んで「範囲から追加」を数回使います。\n"
            + "4. 比較したい区間を選び、背景を聴いて他楽器の欠損・混入を確認します。\n5. オート再構成でアタックや余韻を確認します。\n"
            + "6. 手動再演奏を区間の最後まで流し、早押し・遅押し・同時押しも試します。\n"
            + "7. A/B/C/D 比較で背景と手動の自然さを別々に記録し、プロジェクトを保存します。\n\n"
            + "同じ楽器の候補には音源設定で同じグループ名を付け、「方式を比較」を使います。", "実楽曲での試聴の手順");
    }

    private void RefreshStemControls(string? focus)
    {
        stemPicker.BeginUpdate();
        stemPicker.Items.Clear();
        stemPicker.Items.AddRange(stems);
        stemPicker.EndUpdate();
        var index = Array.FindIndex(stems, item => item.Spec.Id == focus);
        stemPicker.SelectedIndex = index >= 0 ? index : stems.Length > 0 ? 0 : -1;

        var noteId = selectedNote?.SourceId ?? FocusedStem?.Spec.Id;
        noteSource.Items.Clear();
        noteSource.Items.Add(new StemChoice(null, "既定の採用音源"));
        noteSource.Items.Add(new StemChoice(StemLibrary.OriginalId, "原曲を切り抜く"));
        foreach (var item in stems) noteSource.Items.Add(new StemChoice(item.Spec.Id, $"{item.Spec.Name} [{item.Spec.Group}]"));
        SelectNoteSource(noteId);
    }

    private void SelectNoteSource(string? id)
    {
        for (var i = 0; i < noteSource.Items.Count; i++)
            if (noteSource.Items[i] is StemChoice choice && choice.Id == id) { noteSource.SelectedIndex = i; return; }
        if (noteSource.Items.Count > 0) noteSource.SelectedIndex = 0;
    }

    private static LoadedStem[] EnsureActive(LoadedStem[] items)
    {
        var selected = items.GroupBy(item => item.Spec.Group, StringComparer.OrdinalIgnoreCase)
            .Select(group => (group.FirstOrDefault(item => item.Spec.Active) ?? group.First()).Spec.Id).ToHashSet();
        return items.Select(item => item with { Spec = item.Spec with { Active = selected.Contains(item.Spec.Id) } }).ToArray();
    }

    private async Task RegisterWavsAsync(string[] paths)
    {
        var current = stems;
        if (current.Length + paths.Length > StemLibrary.MaxStems) throw new InvalidDataException($"分離音源は{StemLibrary.MaxStems}件までです。");
        var next = await Task.Run(() =>
        {
            var list = current.ToList();
            foreach (var path in paths)
            {
                var group = Path.GetFileNameWithoutExtension(path);
                var display = group;
                for (var suffix = 2; list.Any(item => string.Equals(item.Spec.Group, group, StringComparison.OrdinalIgnoreCase)); suffix++)
                    group = $"{display} {suffix}";
                list.Add(new(new(Guid.NewGuid().ToString("N"), group, display, "未設定", Path.GetFullPath(path)), WaveFiles.Read(path)));
                if (list.Sum(item => (long)item.Raw.Samples.Length) > 128_000_000)
                    throw new InvalidDataException("登録した音源がメモリ上限を超えます。短いWAVを使用してください。");
            }
            return list.ToArray();
        });
        await SetStemLibraryAsync(next, next.LastOrDefault()?.Spec.Id);
        SetStatus($"分離音源を{paths.Length}件登録しました。{MissingWarning()}");
    }

    private async Task SetStemLibraryAsync(LoadedStem[] next, string? focus)
    {
        if (original is null)
        {
            StemLibrary.Validate(next.Select(stem => stem.Spec).ToArray());
            stems = next;
            RefreshStemControls(focus);
        }
        else
        {
            if (sectionProject is { } sections)
            {
                var raw = original;
                var start = sections.Find(sections.Active).Start;
                next = await Task.Run(() => next.Select(item => item.Aligned?.OffsetFrames == raw.FramesFromMs(item.Spec.OffsetMs) ? item
                    : sectionCache.LoadStem(raw, start, item.Spec, item.Spec.Demo ? DemoAudio.Create().Target : null)).ToArray());
            }
            await InstallProjectAsync(original, next, notes, applied, false, selectedNote?.Id, focus);
        }
    }

    private async Task EditStemAsync()
    {
        if (FocusedStem is not { } stem) return;
        using var picker = new StemSettingsDialog(stem.Spec);
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        var spec = picker.Result;
        await WorkAsync("音源設定を適用しています。", async () =>
        {
            var moved = !string.Equals(spec.Group, stem.Spec.Group, StringComparison.OrdinalIgnoreCase);
            var hasDestination = stems.Any(item => item.Spec.Id != spec.Id && string.Equals(item.Spec.Group, spec.Group, StringComparison.OrdinalIgnoreCase));
            var next = stems.Select(item => item.Spec.Id == spec.Id ? item with { Spec = spec with { Active = !moved ? item.Spec.Active : !hasDestination } } : item).ToArray();
            await SetStemLibraryAsync(EnsureActive(next), spec.Id);
            SetStatus($"{spec.Name} の設定を適用しました。{MissingWarning()}");
        });
    }

    private sealed class StemSettingsDialog : Form
    {
        private readonly TextBox name = new() { Dock = DockStyle.Fill, MaxLength = 120 }, group = new() { Dock = DockStyle.Fill, MaxLength = 120 }, method = new() { Dock = DockStyle.Fill, MaxLength = 160 };
        private readonly NumericUpDown gain = Number(0, 200, 100, 2), offset = Number(-180000, 180000, 0, 3);
        private readonly CheckBox mute = new() { Text = "ミュート（試聴）", AutoSize = true }, solo = new() { Text = "ソロ（試聴）", AutoSize = true };
        private readonly CheckBox include = new() { Text = "背景の減算・ノート再演奏に使用", AutoSize = true }, invert = new() { Text = "極性を反転", AutoSize = true };
        private readonly ComboBox category = new() { Dock = DockStyle.Fill, MaxLength = 80 };
        private readonly StemSpec originalSpec;
        public StemSpec Result => originalSpec with { Name = name.Text.Trim(), Group = group.Text.Trim(), Method = method.Text.Trim(), Gain = Gain(gain),
            OffsetMs = (double)offset.Value, Mute = mute.Checked, Solo = solo.Checked, IncludeInBackground = include.Checked, Invert = invert.Checked,
            Category = category.Text.Trim() };

        public StemSettingsDialog(StemSpec spec)
        {
            originalSpec = spec;
            Text = "分離音源の設定";
            ClientSize = new(510, 365);
            StartPosition = FormStartPosition.CenterParent;
            name.Text = spec.Name; group.Text = spec.Group; method.Text = spec.Method;
            category.Items.AddRange(StemWorkflow.Categories);
            category.Text = spec.Category;
            SetNumber(gain, spec.Gain * 100); SetNumber(offset, spec.OffsetMs);
            mute.Checked = spec.Mute; solo.Checked = spec.Solo; include.Checked = spec.IncludeInBackground; invert.Checked = spec.Invert;
            var layout = Stack();
            layout.Padding = new(10);
            AddRow(layout, Field("名前", name)); AddRow(layout, Field("楽器・グループ名", group)); AddRow(layout, Field("分離方式", method));
            AddRow(layout, Field("分類・解析プリセット", category));
            AddRow(layout, Info("同じグループの音源は、採用した1件をノートと背景の生成に使用します。", 460));
            AddRow(layout, Field("音量 (%)", gain)); AddRow(layout, Field("位置補正 (ms)", offset));
            AddRow(layout, Buttons(mute, solo, invert)); AddRow(layout, include);
            var ok = ButtonFor("適用");
            var cancel = ButtonFor("キャンセル"); cancel.DialogResult = DialogResult.Cancel;
            ok.Click += (_, _) =>
            {
                if (string.IsNullOrWhiteSpace(Result.Name) || string.IsNullOrWhiteSpace(Result.Group)) { MessageBox.Show(this, "名前とグループ名を入力してください。"); return; }
                DialogResult = DialogResult.OK;
            };
            AcceptButton = ok; CancelButton = cancel;
            AddRow(layout, Buttons(ok, cancel));
            Controls.Add(layout);
        }
    }
}
