namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private readonly ComboBox stemPicker = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill, Width = 120 };
    private readonly ComboBox noteSource = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly Button editStem = ButtonFor("音源設定"), activateStem = ButtonFor("採用"), compareStems = ButtonFor("方式を比較"), removeStem = ButtonFor("登録音源を削除");
    private readonly Button history = ButtonFor("評価・測定履歴"), listeningHelp = ButtonFor("試聴の手順");
    private LoadedStem? FocusedStem => stemPicker.SelectedItem as LoadedStem;
    private sealed record StemChoice(string? Id, string Label) { public override string ToString() => Label; }

    private bool updatingStems;
    private void BindStemActions()
    {
        stemPicker.SelectedIndexChanged += (_, _) => { if (!updatingStems) StemSelectionChanged(); };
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
            + "7. 「音の抜き出し・復元を比較」で背景と手動の自然さを別々に記録し、プロジェクトを保存します。\n\n"
            + "同じ楽器の候補には音源設定で同じグループ名を付け、「方式を比較」を使います。", "実楽曲での試聴の手順");
    }

    private sealed record LibraryState(LoadedStem[] Tracks, SectionProject? Sections, StemWorkflowState Workflow,string? Focus);
    private LibraryState CaptureLibrary()=>new(stems,sectionProject,workflow,FocusedStem?.Spec.Id);

    private async Task ApplyLibraryAsync(AssistEdit edit, LibraryState next, CancellationToken token = default, IProgress<string>? progress = null, bool adding = false)
    {
        var prior=CaptureLibrary();
        var previous=AssistSnapshot();
        async Task Install(AssistEdit value,LibraryState library, bool rollback = false)
        {
            var cancellation = rollback ? CancellationToken.None : token;
            cancellation.ThrowIfCancellationRequested();
            if(original is null)
            {
                StemLibrary.Validate(library.Tracks.Select(s => s.Spec).ToArray());
                stems=library.Tracks;
                RefreshStemControls(library.Focus);
            }
            else
                await InstallProjectAsync(original,library.Tracks,value.Notes,applied,false,
                    focusId:library.Focus,recordAssistUndo:false,libraryEdit:true,token:cancellation,progress:progress);
            sectionProject=library.Sections;
            workflow=adding && !rollback && original != null
                ? StemWorkflow.RecordConversions(library.Workflow,original,stems) : library.Workflow;
            assist=value.State;
            RefreshAssist();
            assistPanel?.RestoreSelection(value);
            if(sectionProject!=null) sectionCache.RetainMedia(sectionProject);
        }
        try { await Install(edit,next); }
        catch
        {
            if(!ReferenceEquals(stems,prior.Tracks)) await Install(previous,prior,true);
            throw;
        }
    }

    private async Task RemoveFocusedStemAsync(string? replacement = null, Action<Form>? inspectDialog = null)
    {
        if (busy || assistPanel?.Busy==true || FocusedStem is not { } chosen) return;
        var id = chosen.Spec.Id;
        var state = original is null ? null : CaptureProject();
        var current = state is null ? null : sectionProject?.Capture(state);
        StemRemoval.Impact[] impacts = current is not null
            ? current.Sections.Select(item => StemRemoval.Inspect(item.State, id, item.Name)).ToArray()
            : state is null ? [new("編集中", chosen.Spec, 0, 0, null)] : [StemRemoval.Inspect(state, id, "編集中")];
        using var confirm = new StemRemovalDialog(chosen.Spec, impacts, Unsaved);
        if (inspectDialog is not null) confirm.Shown += (_, _) => inspectDialog(confirm);
        var answer=confirm.ShowDialog(this);
        if(answer is not (DialogResult.Yes or DialogResult.Retry)) return;
        if(answer==DialogResult.Retry && inspectDialog==null)
        {
            using var picker=new OpenFileDialog{Title="差し替える分離WAV", Filter="WAV (*.wav)|*.wav"};
            if(picker.ShowDialog(this)!=DialogResult.OK)return;
            replacement=picker.FileName;
        }
        await WorkAsync("音源と参照を確認しています。",async () =>
        {
            var prior=AssistSnapshot() with{Library=CaptureLibrary()};
            var next=prior with{Selected=[],Focus=null,Standalone=null,Library=null};
            if(answer==DialogResult.Yes)
            {
                var updated=current==null?null:StemRemoval.Remove(current,id,true);
                var retained=state==null?null:StemRemoval.Remove(state,id,true);
                var specs=retained?.Stems??StemRemoval.Remaining(stems.Select(s=>s.Spec).ToArray(),id);
                var tracks=specs.Select(spec=>stems.Single(s=>s.Spec.Id==spec.Id) with{Spec=spec}).ToArray();
                next=next with {State=retained?.ChartAssist??AssistState.Empty,Notes=retained?.Notes??[]};
                await ApplyLibraryAsync(next,new(tracks,updated,retained?.Workflow??workflow,tracks.FirstOrDefault(s=>s.Spec.Active)?.Spec.Id));
            }
            else
            {
                var path=Path.GetFullPath(replacement!);
                if(string.Equals(path,originalPath,StringComparison.OrdinalIgnoreCase) ||
                    stems.Any(s=>string.Equals(s.Spec.Path,path,StringComparison.OrdinalIgnoreCase)))
                    throw new InvalidDataException("原曲・登録済みWAV以外を選択してください。");
                await ImportAudioAsync([path],async (token,progress)=>
                {
                    var updated=current==null?null:current with{Media=current.Media.Select(m=>m.Id==id?m with{Path=path,Demo=false}:m).ToArray()};
                    var spec=chosen.Spec with{Path=path,Demo=false,Name=Path.GetFileNameWithoutExtension(path)};
                    var track=await Task.Run(()=>
                    {
                        var wav=WaveFiles.Read(path,token,progress);
                        var old=current==null?chosen.Raw:WaveFiles.Read(chosen.Spec.Path!,token,progress);
                        if(wav.Rate!=old.Rate || wav.Channels!=old.Channels || wav.Frames!=old.Frames ||
                           !wav.Samples.AsSpan().SequenceEqual(old.Samples))
                            throw new InvalidDataException("長さ・時刻基準または音声が異なります。誤った分類や切り抜きの引継ぎを防ぐため、別音源として登録し再解析してください。");
                        // Identical PCM allows all undo entries to share immutable audio buffers.
                        if(updated!=null)
                        {
                            var slice=new SectionAudioCache().LoadStem(original!,updated.Find(updated.Active).Start,spec,token:token);
                            if(!slice.Raw.Samples.AsSpan().SequenceEqual(chosen.Raw.Samples))
                                throw new InvalidDataException("登録後に音声が変わっています。元のWAVを確認してください。");
                        }
                        if(current!=null)
                            foreach(var section in current.Sections)
                                StemRemoval.ValidateCuts(section.State,id,section.Start,wav);
                        else if(state!=null) StemRemoval.ValidateCuts(state,id,0,wav);
                        return chosen with{Spec=spec,Raw=chosen.Raw with{Name=wav.Name}};
                    },token);
                    if(updated!=null) updated=updated with{Sections=updated.Sections.Select(s=>s with{State=s.State with{
                        Stems=s.State.Stems!.Select(x=>x.Id==id?x with{Name=spec.Name,Demo=false}:x).ToArray()}}).ToArray()};
                    token.ThrowIfCancellationRequested();
                    var tracks=stems.Select(s=>s.Spec.Id==id?track:s).ToArray();
                    await ApplyLibraryAsync(next,new(tracks,updated,workflow,id));
                });
            }
            RememberAssist(prior);
            SetStatus($"{chosen.Spec.Name} の登録を変更しました。元WAVは残っています。Ctrl＋Zで元に戻せます。");
        },saveDraft:false);
    }

    private sealed class StemRemovalDialog : Form
    {
        internal StemRemovalDialog(StemSpec spec, StemRemoval.Impact[] impacts, bool dirty)
        {
            Text="登録音源の変更を確認";
            AutoScaleMode=AutoScaleMode.Dpi;
            StartPosition=FormStartPosition.CenterParent;
            ClientSize=new(625,365);
            FormBorderStyle=FormBorderStyle.FixedDialog;
            MaximizeBox=MinimizeBox=ShowInTaskbar=false;
            var cancel=ButtonFor("キャンセル");
            cancel.DialogResult=DialogResult.Cancel;
            var replace=ButtonFor("別WAVへ差し替える");
            replace.Enabled=!spec.Demo;
            replace.DialogResult=DialogResult.Retry;
            var remove=ButtonFor(impacts.Any(i=>i.Notes+i.Candidates>0)?"音源と関連ノートを削除":"登録を解除");
            remove.ForeColor=Color.DarkRed;
            remove.DialogResult=DialogResult.Yes;
            var actions=new FlowLayoutPanel{Dock=DockStyle.Bottom,AutoSize=true,Padding=new(8),FlowDirection=FlowDirection.RightToLeft};
            actions.Controls.AddRange([cancel,remove,replace]);
            var rows=impacts.Select(i=>$"{i.Section}　候補 {i.Candidates}　採用 {i.Notes}　保留 {i.Pending}　除外 {i.Excluded}　キー音 {i.Keys}"+
                (i.Shared>0?$"（共有参照 {i.Shared} 件を含む）":"")+(i.NextActive==null?"":$"　次の採用音源 {i.NextActive}"));
            Controls.Add(new TextBox{Multiline=true,ReadOnly=true,Dock=DockStyle.Fill,ScrollBars=ScrollBars.Vertical,TabStop=false,
                Text=$"{spec.Name}　{Path.GetFileName(spec.Path)}\r\n\r\n"+string.Join("\r\n",rows)});
            Controls.Add(new Label{Dock=DockStyle.Top,Height=84,Padding=new(12,10,12,0),
                Text=$"対象の候補 {impacts.Sum(i=>i.Candidates)} 件 ／ 関連ノート {impacts.Sum(i=>i.Notes)} 件"+(dirty?"　【未保存の編集あり】":"")+
                "\n削除すると関連ノート・候補・音色分類・KEY固定・配置提案も解除されます。\n元のWAVファイルは削除されません。"});
            Controls.Add(new Label{Dock=DockStyle.Bottom,Height=64,Padding=new(10,6,10,0),
                Text="差し替えは、長さ・レート・チャンネルと全サンプルが一致するWAVのみです。\n異なる音は新しい音源として追加してください。変更はCtrl＋Zで戻せます。"});
            Controls.Add(actions);
            AcceptButton=CancelButton=cancel;
            Shown+=(_,_)=>cancel.Focus();
        }
    }

    private void StemSelectionChanged()
    {
        var stem = FocusedStem;
        if (assistOpen && assistPanel!.BySource && stem != null) assistPanel.ChooseColumn(stem.Spec.Id);
        else if (timelinePreview is { Mode: PreviewMode.Stem }) StopPlayback();
        switchProbe?.Mark("stemSync");
        if (assistPanel?.BySource != true || !assistOpen) assistPanel?.RefreshStemTarget();
        sourceInfo.Text = stem is null ? "未登録" : $"{stem.Spec.Group} / {stem.Spec.Method}\n{(stem.Spec.Active ? "採用中" : "比較候補")} · {TrackInfo(stem.Raw)}";
        alignmentResult.Text = "選択範囲から補正の候補を求めます。";
        alignmentInfo.Text = AlignmentText();
        switchProbe?.Mark("info");
        wave.RevealStem(stem?.Spec.Id);
        switchProbe?.Mark("reveal");
        if (selectedNote is null) SelectNoteSource(stem?.Spec.Id);
        SynchronizeButtons();
        switchProbe?.Mark("buttons");
    }

    private void RefreshStemControls(string? focus)
    {
        updatingStems = true;
        stemPicker.BeginUpdate();
        noteSource.BeginUpdate();
        try
        {
            stemPicker.SelectedIndex = -1;
            stemPicker.Items.Clear();
            stemPicker.Items.AddRange(stems);
            var index = Array.FindIndex(stems, item => item.Spec.Id == focus);
            stemPicker.SelectedIndex = index >= 0 ? index : stems.Length > 0 ? 0 : -1;
            noteSource.SelectedIndex = -1;
            noteSource.Items.Clear();
            noteSource.Items.Add(new StemChoice(null, "既定の採用音源"));
            noteSource.Items.Add(new StemChoice(StemLibrary.OriginalId, "原曲を切り抜く"));
            foreach (var item in stems) noteSource.Items.Add(new StemChoice(item.Spec.Id, $"{item.Spec.Name} [{item.Spec.Group}]"));
            SelectNoteSource(selectedNote?.SourceId ?? FocusedStem?.Spec.Id);
        }
        finally
        {
            noteSource.EndUpdate();
            stemPicker.EndUpdate();
            updatingStems = false;
        }
        StemSelectionChanged();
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
        await ImportAudioAsync(paths, async (token,progress) =>
        {
            var next = await Task.Run(() =>
            {
                var list = current.ToList();
                foreach (var path in paths)
                {
                    var group = Path.GetFileNameWithoutExtension(path);
                    var display = group;
                    for (var suffix = 2; list.Any(item => string.Equals(item.Spec.Group, group, StringComparison.OrdinalIgnoreCase)); suffix++)
                        group = $"{display} {suffix}";
                    list.Add(new(new(Guid.NewGuid().ToString("N"), group, display, "未設定", Path.GetFullPath(path)), WaveFiles.Read(path,token,progress)));
                    if (list.Sum(item => (long)item.Raw.Samples.Length) > 128_000_000)
                        throw new InvalidDataException("登録した音源がメモリ上限を超えます。短いWAVを使用してください。");
                }
                return list.ToArray();
            });
            await CommitAddedStemsAsync(next, sectionProject, token, progress);
        });
        SetStatus($"分離音源を{paths.Length}件登録しました。{MissingWarning()}");
    }

    private async Task CommitAddedStemsAsync(LoadedStem[] next, SectionProject? sections, CancellationToken token, IProgress<string>? progress)
    {
        var prior = CaptureLibrary();
        var snapshot = AssistSnapshot();
        var focus = assistOpen && assistPanel!.BySource ? prior.Focus : next.LastOrDefault()?.Spec.Id;
        await ApplyLibraryAsync(snapshot, prior with { Tracks=next, Sections=sections, Focus=focus },
            token, progress, adding:true);
        RememberAssist(snapshot with { Library=prior });
    }

    private async Task SetStemLibraryAsync(LoadedStem[] next, string? focus, CancellationToken token=default, IProgress<string>? progress=null)
    {
        if (original is null)
        {
            token.ThrowIfCancellationRequested();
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
            await InstallProjectAsync(original, next, notes, applied, false, selectedNote?.Id, focus,token:token,progress:progress);
        }
    }

    private async Task EditStemAsync()
    {
        if (FocusedStem is not { } stem) return;
        using var picker = new StemSettingsDialog(stem.Spec);
        RememberWindow(picker);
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
