namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly ComboBox stemPicker = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill, Width = 120 };
    private readonly ComboBox noteSource = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly Button editStem = ButtonFor("音源設定"), activateStem = ButtonFor("採用"), compareStems = ButtonFor("方式を比較"), removeStem = ButtonFor("登録音源を削除");
    private readonly Button history = ButtonFor("評価・測定履歴"), listeningHelp = ButtonFor("試聴の手順");
    private LoadedStem? FocusedStem => stemPicker.SelectedItem as LoadedStem;
    private sealed record StemChoice(string? Id, string Label) { public override string ToString() => Label; }

    private void BindStemActions()
    {
        stemPicker.SelectedIndexChanged += (_, _) =>
        {
            var stem = FocusedStem;
            if (assistOpen && assistPanel!.BySource && stem != null) assistPanel.ChooseColumn(stem.Spec.Id);
            else if (timelinePreview is { Mode: PreviewMode.Stem }) StopPlayback();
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
        removeStem.Click += async (_, _) => await RemoveFocusedStemAsync();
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

    private async Task RemoveFocusedStemAsync(string? backupFolder = null, Action<Form>? inspectDialog = null)
    {
        if (busy || FocusedStem is not { } chosen) return;
        var id = chosen.Spec.Id;
        var state = original is null ? null : CaptureProject();
        var current = state is null ? null : sectionProject?.Capture(state);
        StemRemoval.Impact[] impacts = current is not null
            ? current.Sections.Select(item => StemRemoval.Inspect(item.State, id, item.Name)).ToArray()
            : state is null ? [new("編集中", chosen.Spec, 0, 0, null)] : [StemRemoval.Inspect(state, id, "編集中")];
        var blocked = impacts.Any(item => item.Notes > 0);
        using var confirm = new StemRemovalDialog(chosen.Spec.Name, impacts, blocked, state is not null);
        if (inspectDialog is not null) confirm.Shown += (_, _) => inspectDialog(confirm);
        if (confirm.ShowDialog(this) != DialogResult.Yes || blocked) return;
        await WorkAsync("登録を解除しています。", async () =>
        {
            var updated = current is null ? null : StemRemoval.Remove(current, id);
            var retained = state is null ? null : StemRemoval.Remove(state, id);
            var specs = retained?.Stems ?? StemRemoval.Remaining(stems.Select(item => item.Spec).ToArray(), id);
            var byId = specs.ToDictionary(item => item.Id);
            var next = stems.Where(item => byId.ContainsKey(item.Spec.Id)).Select(item => item with { Spec = byId[item.Spec.Id] }).ToArray();
            string? backup = null;
            if (state is not null)
            {
                var directory = backupFolder ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RhythmAudioLab", "Backups");
                backup = Path.Combine(directory, $"before-stem-removal-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid():N}.json");
                await Task.Run(() =>
                {
                    Directory.CreateDirectory(directory);
                    if (current is not null) current.Save(backup);
                    else StudyJson.Save(backup, StudyJson.RelativePaths(backup, state));
                });
            }
            await SetStemLibraryAsync(next, null);
            if (retained is not null)
            {
                assist = retained.ChartAssist ?? AssistState.Empty;
                workflow = retained.Workflow ?? StemWorkflowState.Empty;
                sectionProject = updated;
                if (updated is not null) sectionCache.RetainMedia(updated);
                RefreshAssist();
            }
            SetStatus($"{chosen.Spec.Name} の登録を削除しました。元のWAVは残っています。"
                + (backup is null ? "" : $" 復元用の編集設定を保存しました。{backup}"));
        });
    }

    private sealed class StemRemovalDialog : Form
    {
        internal StemRemovalDialog(string name, StemRemoval.Impact[] impacts, bool blocked, bool backup)
        {
            Text = blocked ? "登録音源を削除できません" : "登録音源の削除を確認";
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterParent;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = ShowInTaskbar = false;
            ClientSize = new(540, 306);
            var intro = new Label { Dock = DockStyle.Top, Height = 51, Padding = new(12, 8, 12, 0),
                AutoEllipsis = true, Text = blocked
                    ? $"分離音源「{name}」を参照するノートがあります。"
                    : $"分離音源「{name}」のプロジェクト登録を削除します。\n元のWAVファイルはそのまま残ります。" };
            var details = new TextBox { Dock = DockStyle.Fill, ReadOnly = true, Multiline = true, ScrollBars = ScrollBars.Vertical,
                Text = string.Join(Environment.NewLine, impacts.Where(item => item.Stem is not null || item.Candidates > 0 || item.Notes > 0)
                    .Select(item => $"{item.Section}　候補 {item.Candidates}件 ／ 参照ノート {item.Notes}件"
                        + (item.Stem is { } stem ? $"　{stem.Group}（{(stem.Active ? "採用中" : "比較用")}・背景生成{(stem.IncludeInBackground ? "対象" : "対象外")}）" : "")
                        + (item.NextActive is { } next ? $"　次の採用音源「{next}」" : ""))) };
            var footer = new TableLayoutPanel { Dock = DockStyle.Bottom, Height = 96, ColumnCount = 1, RowCount = 2, Padding = new(10, 6, 10, 6) };
            var hint = new Label { Dock = DockStyle.Fill, Text = blocked
                ? "参照ノートの元音源を編集するか、関連ノートを整理してから、もう一度お試しください。"
                : "関連する候補と切り抜き設定も登録から外れます。" + (backup ? " 解除前の編集設定は復元用に保存します。" : "") };
            var close = ButtonFor(blocked ? "閉じる" : "キャンセル");
            var remove = ButtonFor("登録を削除");
            close.DialogResult = DialogResult.No;
            remove.DialogResult = DialogResult.Yes;
            AcceptButton = CancelButton = close;
            footer.Controls.Add(hint, 0, 0);
            footer.Controls.Add(blocked ? Buttons(close) : Buttons(close, remove), 0, 1);
            Controls.Add(details);
            Controls.Add(footer);
            Controls.Add(intro);
        }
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
