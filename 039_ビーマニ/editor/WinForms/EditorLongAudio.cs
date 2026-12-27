namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private Action<Form>? inspectImport;
    private bool ConfirmLongAudio(IEnumerable<string> paths)
    {
        var rows = new List<string>();
        foreach (string path in paths.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var h = WaveFiles.Inspect(path);
            if (!WaveFiles.RecommendedLimitExceeded(h)) continue;
            rows.Add($"{Path.GetFileName(path)}\r\n{h.Frames/(double)h.Rate:N3} 秒　{h.Rate:N0} Hz　{h.Channels} ch　PCM 約 {h.Frames*h.Channels*4d/1048576:N1} MiB");
        }
        if (rows.Count == 0) return false;
        using var dialog = new Form { Text="長時間WAVの読み込み", StartPosition=FormStartPosition.CenterParent,
            ClientSize=new(590,320), AutoScaleMode=AutoScaleMode.Dpi, MinimizeBox=false, MaximizeBox=false };
        var cancel=ButtonFor("キャンセル");
        cancel.DialogResult=DialogResult.Cancel;
        var proceed=ButtonFor("続けて読み込む");
        proceed.DialogResult=DialogResult.OK;
        var actions=new FlowLayoutPanel { Dock=DockStyle.Bottom, AutoSize=true, FlowDirection=FlowDirection.RightToLeft, Padding=new(8) };
        actions.Controls.AddRange([cancel,proceed]);
        dialog.Controls.Add(new TextBox { Multiline=true,ReadOnly=true,Dock=DockStyle.Fill,ScrollBars=ScrollBars.Vertical,
            Text=string.Join("\r\n\r\n",rows),TabStop=false });
        dialog.Controls.Add(new Label { Dock=DockStyle.Top, Height=115, Padding=new(14,10,14,0),
            Text="このWAVは180秒、または推奨サンプル数（1,800万）を超えています。\n長い音源は読み込み・波形表示・発音解析に時間がかかり、メモリ使用量が増える場合があります。下記は音声単体の目安です。\nこのまま読み込みますか？" });
        dialog.Controls.Add(actions);
        dialog.CancelButton=dialog.AcceptButton=cancel;
        dialog.Shown+=(_,_)=>{cancel.Focus();inspectImport?.Invoke(dialog);};
        if(dialog.ShowDialog(ActiveForm??this)!=DialogResult.OK) throw new OperationCanceledException("読み込みをキャンセルしました。");
        return true;
    }

    private Task ImportAudioAsync(IEnumerable<string> paths, Func<CancellationToken,IProgress<string>?,Task> read)
        => ConfirmLongAudio(paths)
            ? WithSectionProgressAsync("WAVを読み込んでいます", (progress, token)=>read(token,progress))
            : read(default,null);
}
