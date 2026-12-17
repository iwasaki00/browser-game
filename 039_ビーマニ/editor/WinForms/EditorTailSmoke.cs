namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    internal async Task TailTestAsync(string directory)
    {
        Size=new(1366,768);
        var prior=Path.GetFullPath(Path.Combine(directory,"../v938c/real.json"));
        testProjectPicker=save=>save?null:prior;
        await ShortcutAsync(Keys.Control|Keys.O);
        if (Unsaved || original==null || notes.Length!=144 || assist.Candidates.Length!=239 || stems.Length!=1)
            throw new InvalidOperationException("保存済みの検証譜面を復元できません。"+status.Text);
        var stem=stems.Single();
        var run=assist.Runs.Single();
        var fresh=await Task.Run(()=>ChartAssist.Detect(stem.Aligned!,stem.Spec.Id,run.Options,run.Grid!,run.Bpm!.Value));
        if(!fresh.Select(x=>x.Onset).SequenceEqual(assist.Candidates.Select(x=>x.Onset)))
            throw new InvalidOperationException("解析結果が異なります。");
        ShowAssistPanel(stemId:stem.Spec.Id,vertical:true);
        var chart=notes;
        var state=assist;
        var tempo=bpm.Value;
        var originalMix=mix!;
        var item=state.Candidates.Single(c=>c.Id==8);
        var preview=await assistPanel!.TestTailDialogAsync(directory);
        var updated=notes.Single(n=>n.Id==item.ChartNoteId);
        var actual=mix!.Clips.Single(x=>x.Note.Id==updated.Id);
        var diff=mix.Compare(original.Extent);
        var before=originalMix.Compare(original.Extent);
        if (!actual.Audio.Samples.SequenceEqual(preview.Samples) ||
            updated.Length!=item.Cut.Length+original.FramesFromMs(50) || originalMix.Background.Samples.SequenceEqual(mix.Background.Samples) ||
            diff.MaxAbsoluteError>1e-6 || diff.AutoOver>0 || bpm.Value!=tempo || assist.Grid!=state.Grid ||
            !notes.Select(n=>n.Lane).SequenceEqual(chart.Select(n=>n.Lane))) throw new InvalidOperationException("採用後の波形または配置が一致しません。"+diff);
        var result=notes;
        await ShortcutAsync(Keys.Control|Keys.Z);
        if (!notes.SequenceEqual(chart) || !assist.Candidates.SequenceEqual(state.Candidates) ||
            !mix!.Background.Samples.SequenceEqual(originalMix.Background.Samples)) throw new InvalidOperationException("余韻の取り消しに失敗しました。");
        await ShortcutAsync(Keys.Control|Keys.Y);
        if(!notes.SequenceEqual(result) || !mix!.Clips.Single(c=>c.Note.Id==updated.Id).Audio.Samples.SequenceEqual(preview.Samples))
            throw new InvalidOperationException("やり直しに失敗しました。");
        testProjectPicker=save=>save?Path.Combine(directory,"real.json"):null;
        await ShortcutAsync(Keys.Control|Keys.Shift|Keys.S);
        if (Unsaved || !File.Exists(Path.Combine(directory,"real.json"))) throw new InvalidOperationException("別名保存 "+status.Text);
        CaptureControl(this,Path.Combine(directory,"after.png"));
        StudyJson.Save(Path.Combine(directory,"change.json"),new { before,diff,updated,tempo,assist.Grid,notes=notes.Length,detected=fresh.Length });
    }

    private sealed partial class ChartAssistPanel
    {
        internal async Task<AudioTrack> TestTailDialogAsync(string directory)
        {
            Exception? problem=null;
            AudioTrack? chosen=null;
            SetAdoptedFocus(false);
            filter.SelectedIndex=0;
            SelectCandidate(8);
            var saved=editor.notes;
            var prior=editor.assist;
            await OpenTailAsync(async window=>
            {
                try
                {
                    var bank=window.Bank;
                    if(bank.Checks.Length!=239) throw new InvalidOperationException("確認対象件数");
                    StudyJson.Save(Path.Combine(directory,"checks.json"),bank.Checks);
                    window.Review.Checked=true;
                    if(window.Current?.Check.Item.Id!=8 || window.List.Items.Count!=bank.Checks.Count(x=>x.Review))
                        throw new InvalidOperationException("短音の選択または要確認一覧");
                    window.Reason.SelectedIndex=1;
                    if(window.List.Items.Count!=bank.Checks.Count(x=>x.SuggestedEnd>x.Item.Cut.End)) throw new InvalidOperationException("余韻絞り込み");
                    window.SetLength(4);
                    CaptureControl(window,Path.Combine(directory,"review.png"));
                    window.Review.Checked=false;
                    window.SetLength(2);
                    window.Boost.Checked=true;
                    window.Three.Checked=false;
                    CaptureControl(window,Path.Combine(directory,"comparison.png"));
                    using(var image=new Bitmap(window.Plot.Width,window.Plot.Height))
                    {
                        window.Plot.DrawToBitmap(image,window.Plot.ClientRectangle);
                        image.Save(Path.Combine(directory,"wave.png"),System.Drawing.Imaging.ImageFormat.Png);
                    }
                    await window.PlayAsync(0);
                    var first=window.Output.Diagnostics;
                    await window.PlayAsync(1);
                    if(first?.Saw("stop")!=true || ReferenceEquals(first,window.Output.Diagnostics))
                        throw new InvalidOperationException("試聴の切り替え");
                    window.Stop();
                    var records=new List<object>();
                    foreach(var id in new[]{1,8,120,207})
                    {
                        var check=bank.Checks.Single(x=>x.Item.Id==id);
                        for(int i=0;i<window.List.Items.Count;i++)
                            if(window.List.Items[i]!.ToString()!.StartsWith($"#{id} ")) { window.List.SelectedIndex=i; break; }
                        if(window.Current?.Check.Item.Id!=id) throw new InvalidOperationException("一覧からの移動");
                        foreach(var (index,label) in new[]{(0,"base"),(1,"plus25"),(2,"plus50"),(3,"plus100"),(4,"auto")})
                        {
                            window.SetLength(index);
                            var view=window.Current!;
                            var key=view.Tracks[2];
                            var final=view.Padded(2,true,1);
                            var file=$"note-{id}-{label}.wav";
                            PreviewAudio.WriteDevicePcm(Path.Combine(directory,file),final);
                            if (id==8 && index is 0 or 2 or 3)
                                PreviewAudio.WriteDevicePcm(Path.Combine(directory,$"unboosted-{label}.wav"),view.Padded(2,false,3));
                            var device=WaveFiles.Read(Path.Combine(directory,file));
                            int lead=final.FramesFromMs(90);
                            object? loop=null;
                            if(index==0 || id==8 && index is 2 or 3)
                            {
                                async Task Play()
                                {
                                    await window.PlayAsync(2);
                                    await WaitForProbeEndAsync(window.Output);
                                }
                                try { loop=await TailLoopback.MeasureAsync(device,Play); }
                                catch(Exception error) { loop=new { error=error.Message }; await Play(); }
                                if(window.Output.Diagnostics?.Saw("first-nonzero-pcm")!=true)
                                    throw new InvalidOperationException("試聴PCMを確認できません。");
                            }
                            records.Add(new { id,label,file,view.Proposal.Cut,gain=view.Gain(true),key=PreviewAudio.Measure(key),
                                pcm=PreviewAudio.Measure(device),boundary=AuditionQuality.Inspect(device,lead,lead+key.Frames),loop });
                        }
                    }
                    StudyJson.Save(Path.Combine(directory,"variants.json"),records);
                    if(editor.assist!=prior || editor.notes!=saved) throw new InvalidOperationException("試聴で実データが変更されました。");
                    window.List.SelectedIndex=7;
                    window.SetLength(2);
                    chosen=window.Current!.Tracks[2];
                    if(window.Current.Check.Item.Id!=8 || !window.Apply.Enabled || bank.Overlaps(window.Current.Proposal))
                        throw new InvalidOperationException("採用対象が不正です。");
                    window.Apply.PerformClick();
                }
                catch(Exception error) { problem=error; window.DialogResult=DialogResult.Cancel; }
            });
            if(problem!=null) throw problem;
            return chosen ?? throw new InvalidOperationException("比較画面を開けません。"+feedback.Text);
        }
    }
}
