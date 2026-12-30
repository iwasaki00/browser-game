namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        internal async Task OpenTailAsync(Action<TailDialog>? observe=null)
        {
            if (source.SelectedItem is not LoadedStem stem || editor.mix is not { } mix)
            { Report("分離音源を選び、候補を解析してください。"); return; }
            var state=editor.assist;
            var notes=editor.notes;
            var original=raw;
            var levels=editor.applied.Levels;
            var visible=visibleCandidates.Keys.ToHashSet();
            int? selected=focusedId;
            if (selected is int focusId && visibleCandidates.TryGetValue(focusId,out var focused) &&
                editor.stems.FirstOrDefault(s=>s.Spec.Id==focused.SourceId) is { } actual)
                stem=actual;
            TailBank? bank=null;
            await GuardAsync(async () =>
            {
                Report("選択音源の余韻を調べています…");
                bank=await Task.Run(()=>new TailBank(original,stem,mix,levels,state.Candidates));
            });
            if (bank is null || IsDisposed) return;
            if (selected is int id && visible.Contains(id) && !bank.Checks.Any(x=>x.Item.Id==id))
            { Report("この候補の切り抜きと現在の音源が一致しません。使用中の音源・位置補正を確認してください。"); return; }
            if (!bank.Checks.Any(x=>visible.Contains(x.Item.Id)))
            { Report("比較できる候補がありません。絞り込み・使用中の分離音源・位置補正を確認してください。"); return; }
            using var dialog=new TailDialog(bank,visible,selected,auditionBoost.Checked,threeRepeats.Checked,SelectCandidate);
            editor.RememberWindow(dialog);
            if (observe!=null) dialog.Shown+=(_,_)=>observe(dialog);
            if (dialog.ShowDialog(editor)!=DialogResult.OK || dialog.Current is not { } view) return;
            await GuardAsync(async () =>
            {
                if (editor.assist!=state || editor.notes!=notes || editor.mix!=mix)
                    throw new InvalidOperationException("譜面が変わりました。比較を開き直してください。");
                var next=TailAnalysis.Apply(state,notes,view.Proposal,stem.Aligned!);
                await editor.ApplyAssistAsync(next.State,chart:next.Notes==notes ? null : next.Notes);
                Reload(view.Proposal.Id);
                SelectCandidate(view.Proposal.Id);
                Report($"候補 #{view.Proposal.Id} の切り抜きを更新しました。Ctrl＋Zで戻せます。");
            });
            if (VerticalMode) vertical.Focus(); else rows.Focus();
        }
    }
}

internal sealed class TailDialog : Form
{
    internal void ToggleOutputHelp()
    {
        OutputText.Visible = !OutputText.Visible;
        OutputHelp.Text = OutputText.Visible ? "説明を閉じる" : "短い音が聞こえないとき";
        if (OutputText.Visible) ((ScrollableControl)OutputText.Parent!.Parent!).ScrollControlIntoView(OutputText);
    }

    internal readonly LinkLabel OutputHelp = new() { Text="短い音が聞こえないとき",AutoSize=true,Anchor=AnchorStyles.Left };
    internal readonly Label OutputText = new() { AutoSize=true,MaximumSize=new(590,0),Visible=false,
        BackColor=Color.AliceBlue,Padding=new(8),Text=NoteHelp.Output+"\n接続環境による一例です。原因は未確定で、音声データの破損を示すものではありません。" };
    internal readonly TailBank Bank;
    internal readonly TailWave Plot=new() { Dock=DockStyle.Fill };
    internal readonly ListBox List=new() { Dock=DockStyle.Fill, IntegralHeight=false, HorizontalScrollbar=true };
    internal readonly ComboBox Reason=new() { Dock=DockStyle.Top,DropDownStyle=ComboBoxStyle.DropDownList };
    internal readonly CheckBox Review=new() { Text="要確認だけ表示",AutoSize=true };
    internal readonly CheckBox Boost=new() { Text="共通の音量補正",AutoSize=true };
    internal readonly CheckBox Three=new() { Text="3回再生",AutoSize=true };
    internal readonly Button Apply=new() { Text="この切り抜きを採用",AutoSize=true,BackColor=Color.Honeydew };
    internal readonly AudioOutput Output=new();
    internal TailComparison? Current { get; private set; }
    private readonly TailCheck[] checks;
    private readonly Action<int> focus;
    private readonly ComboBox length=new() { DropDownStyle=ComboBoxStyle.DropDownList,Width=132 };
    private readonly NumericUpDown shift=new() { Minimum=-20, Maximum=20,Width=62 };
    private readonly NumericUpDown fade=new() { Minimum=-100, Maximum=100,Increment=5,Width=62 };
    private readonly Label title=Line(), info=Line(), notice=Line(), playing=Line();
    private readonly ToolTip tips=new();
    private bool busy;
    private TailCheck? selected;
    private static Label Line() => new() { AutoSize=true,ForeColor=Color.FromArgb(28,53,83),Margin=new(4,5,4,5) };
    private static Label Caption(string text) { var label=Line(); label.Text=text; return label; }
    private static FlowLayoutPanel Row(params Control[] fields)
    {
        var row=new FlowLayoutPanel { AutoSize=true,Dock=DockStyle.Top,Margin=Padding.Empty };
        row.Controls.AddRange(fields);
        return row;
    }
    private sealed record Entry(TailCheck Check,string Title)
    {
        public override string ToString()=>Title;
    }

    internal TailDialog(TailBank bank,HashSet<int> visible,int? initial,bool boost,bool three,Action<int> focus)
    {
        Bank=bank;
        this.focus=focus;
        checks=bank.Checks.Where(x=>visible.Contains(x.Item.Id)).ToArray();
        Text="音の長さ・余韻を比較　｜　"+bank.Name;
        AutoScaleMode=AutoScaleMode.Dpi;
        StartPosition=FormStartPosition.CenterParent;
        ClientSize=new(1060,650);
        MinimumSize=new(840,585);
        BackColor=Color.FromArgb(242,247,253);
        var root=new TableLayoutPanel { Dock=DockStyle.Fill,Padding=new(12),ColumnCount=2,RowCount=1 };
        root.ColumnStyles.Add(new(SizeType.Percent,28));
        root.ColumnStyles.Add(new(SizeType.Percent,72));
        Controls.Add(root);
        var left=new TableLayoutPanel { Dock=DockStyle.Fill,RowCount=4,ColumnCount=1 };
        left.RowStyles.Add(new(SizeType.AutoSize));
        left.RowStyles.Add(new(SizeType.AutoSize));
        left.RowStyles.Add(new(SizeType.AutoSize));
        left.RowStyles.Add(new(SizeType.Percent,100));
        root.Controls.Add(left,0,0);
        int count=checks.Count(x=>x.Review);
        left.Controls.Add(Caption($"表示対象 {checks.Length} 件　要確認 {count} 件"+(bank.Skipped>0 ? $"\n音源・補正が異なる {bank.Skipped} 件を除外" : "")),0,0);
        left.Controls.Add(Review,0,1);
        Reason.Items.AddRange(["すべての理由",$"余韻の切断疑い（{checks.Count(x=>x.SuggestedEnd>x.Item.Cut.End)}件）","次の発音・採用音と重複","音量・ゲイン","境界の段差"]);
        Reason.SelectedIndex=0;
        left.Controls.Add(Reason,0,2);
        left.Controls.Add(List,0,3);
        List.ItemHeight=Font.Height+6;
        List.DrawMode=DrawMode.OwnerDrawFixed;
        List.DrawItem+=(_,e)=>
        {
            if(e.Index<0) return;
            e.DrawBackground();
            TextRenderer.DrawText(e.Graphics,List.Items[e.Index]!.ToString(),Font,e.Bounds,e.ForeColor,
                TextFormatFlags.Left|TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);
            e.DrawFocusRectangle();
        };
        var right=new TableLayoutPanel { Dock=DockStyle.Fill,RowCount=9,ColumnCount=1,AutoScroll=true,Padding=new(8,0,0,0) };
        root.Controls.Add(right,1,0);
        for(int i=0;i<9;i++) right.RowStyles.Add(new(i==1?SizeType.Percent:SizeType.AutoSize,i==1?100:0));
        title.Font=new Font(Font,FontStyle.Bold);
        right.Controls.Add(title,0,0);
        Plot.MinimumSize=new(360,182);
        right.Controls.Add(Plot,0,1);
        right.Controls.Add(info,0,2);
        length.Items.AddRange(["現在のまま","＋25 ms","＋50 ms","＋100 ms","自動提案"]);
        right.Controls.Add(Row(Caption("終端"),length,Caption("開始 ±ms"),shift,Caption("フェードアウト ±ms"),fade),0,3);
        notice.ForeColor=Color.SaddleBrown;
        right.Controls.Add(notice,0,4);
        Boost.Checked=boost;
        Three.Checked=three;
        right.Controls.Add(Row(Boost,Three,Caption("補正は試聴時のみ。音量を下げてからお試しください。")),0,5);
        var sounds=Row();
        foreach(var (name,index) in new[]{("分離音の周辺",0),("現在の音",1),("提案の音",2),("原曲の周辺",3),("停止",-1)})
        {
            var button=new Button { Text=name,AutoSize=true,BackColor=index==2?Color.LightCyan:Color.White };
            button.Click+=async (_,_)=> { if(index<0) Stop(); else await PlayAsync(index); };
            sounds.Controls.Add(button);
        }
        right.Controls.Add(sounds,0,6);
        right.Controls.Add(playing,0,7);
        var close=new Button { Text="変更せず閉じる",AutoSize=true,DialogResult=DialogResult.Cancel };
        CancelButton=close;
        var help = new TableLayoutPanel { Dock=DockStyle.Top, AutoSize=true, ColumnCount=1, RowCount=2 };
        help.Controls.Add(Row(Apply,close,OutputHelp),0,0);
        help.Controls.Add(OutputText,0,1);
        right.Controls.Add(help,0,8);
        tips.SetToolTip(OutputHelp, NoteHelp.Output);
        OutputHelp.LinkClicked += (_,_) => ToggleOutputHelp();
        tips.SetToolTip(Apply,"切り抜きの変更のみを反映します。保留・除外を採用ノートに変更しません。");
        tips.SetToolTip(length,"自動提案は余韻が続く間だけ、次の発音の5ms手前まで最大100ms延長します。");
        tips.SetToolTip(Boost,"現在のキー音に合わせ、4種類に同じ倍率を適用します。ピークが高いときは抑えます。");
        tips.SetToolTip(info,"終端前10msと直後20msの分離音を測定。直後には次の音が含まれる場合があります。残存率は次の音を避けた推定値です。");
        Review.CheckedChanged+=(_,_)=>
        {
            if(!Review.Checked && Reason.SelectedIndex!=0) Reason.SelectedIndex=0;
            else Fill(selected?.Item.Id);
        };
        Reason.SelectedIndexChanged+=(_,_)=>
        {
            if(Reason.SelectedIndex!=0 && !Review.Checked) Review.Checked=true;
            else Fill(selected?.Item.Id);
        };
        List.SelectedIndexChanged+=(_,_)=>Choose();
        length.SelectedIndexChanged+=(_,_)=>RefreshSound();
        shift.ValueChanged+=(_,_)=>RefreshSound();
        fade.ValueChanged+=(_,_)=>RefreshSound();
        Boost.CheckedChanged+=(_,_)=>RefreshSound();
        Three.CheckedChanged+=(_,_)=>Stop();
        Output.Ended+=(error,_)=> { if(!IsDisposed) playing.Text=error?.Message ?? "試聴終了"; };
        Apply.Click+=(_,_)=>
        {
            if(Current is not { } view || !Apply.Enabled) return;
            if ((view.Check.Crosses(view.Proposal.Cut.End) || Bank.Overlaps(view.Proposal)) &&
                MessageBox.Show(this,"次の発音または採用した音と重なります。この切り抜きに変更しますか？","重なりを確認",
                    MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
            DialogResult=DialogResult.OK;
        };
        FormClosing+=(_,_)=>Stop();
        Fill(initial);
    }

    private void Fill(int? id)
    {
        busy=true;
        List.BeginUpdate();
        List.Items.Clear();
        bool Matches(TailCheck x)=>Reason.SelectedIndex switch
        {
            1=>x.SuggestedEnd>x.Item.Cut.End,
            2=>x.Reasons.Any(r=>r.Contains("重複")),
            3=>x.Reasons.Any(r=>r.Contains("音量") || r.Contains("補正") || r=="無音"),
            4=>x.Reasons.Contains("境界の段差"),
            _=>!Review.Checked || x.Review
        };
        foreach(var c in checks.Where(Matches))
        {
            string reason=c.Review ? string.Join("・",c.Reasons) : "―";
            List.Items.Add(new Entry(c,$"#{c.Item.Id}   {c.Item.Onset/(double)Bank.Source.Rate:F2}秒   {reason}"));
            if(c.Item.Id==id) List.SelectedIndex=List.Items.Count-1;
        }
        if(List.SelectedIndex<0 && List.Items.Count>0) List.SelectedIndex=0;
        List.EndUpdate();
        busy=false;
        Choose();
    }

    private void Choose()
    {
        if (busy) return;
        selected=(List.SelectedItem as Entry)?.Check;
        busy=true;
        length.SelectedIndex=4;
        shift.Value=fade.Value=0;
        busy=false;
        if(selected!=null) focus(selected.Item.Id);
        RefreshSound();
    }

    internal void SetLength(int index) => length.SelectedIndex=index;
    private void RefreshSound()
    {
        if (busy) return;
        Stop();
        Current=null;
        Apply.Enabled=false;
        info.Text=notice.Text="";
        title.Text="該当する音はありません。";
        try
        {
            if (selected is not { } c) return;
            var track=Bank.Source;
            var item=c.Item;
            double Ms(int frames)=>track.MsFromFrames(frames);
            title.Text=$"#{item.Id}　発音 {Ms(item.Onset)/1000:F3}秒　{(c.Review ? "要確認　"+string.Join("・",c.Reasons) : "注意点なし・試聴して確認してください")}";
            int? extra=length.SelectedIndex switch { 0=>0,1=>25,2=>50,3=>100,_=>null };
            var view=new TailComparison(Bank,c,extra,(int)shift.Value,(int)fade.Value);
            var proposed=view.Proposal;
            Current=view;
            Apply.Enabled=item.Cut!=proposed.Cut || item.FadeOut!=proposed.FadeOut;
            string gap=c.Next is int next ? $"{Ms(next-item.Cut.End):F0} ms" : "なし";
            info.Text=$"現在 {Ms(item.Cut.Length):F1} ms　→　提案 {Ms(proposed.Cut.Length):F1} ms　　現在の終端から次の発音まで {gap}\n"
                +$"終端前 {SignalLevel.Db(c.EndRms)}　直後 {SignalLevel.Db(c.AfterRms)}　残存エネルギー {c.ExtraEnergy:P1}　共通倍率 {view.Gain(Boost.Checked):F2}×";
            notice.Text=c.Crosses(proposed.Cut.End) ? "次の発音が入ります。終端を短くするか、聴き比べてください。"
                : Bank.Overlaps(proposed) ? "採用音と重なります。適用時に重なる区間の音量を再計算します。"
                : !Apply.Enabled ? "現在の切り抜きと同じです。別の長さを選んで比較できます。"
                : "「この切り抜きを採用」で反映します。Ctrl＋Zで戻せます。";
        }
        catch(Exception e) { notice.Text=e.Message; }
        finally { Plot.UpdateView(Bank,Current); }
    }

    internal void Stop() { Output.Stop(); playing.Text="停止中"; }
    internal async Task PlayAsync(int index)
    {
        Stop();
        if (Current is not { } view) return;
        try
        {
            var clip=view.Padded(index,Boost.Checked,Three.Checked ? 3 : 1);
            playing.Text="音声を準備しています…";
            if (await Output.StartAsync(PreviewMode.Monitor,clip,clip.Extent,1,preparedClip:true))
                playing.Text="試聴中　"+new[]{"分離音の周辺","現在の音","提案の音","原曲の周辺"}[index];
        }
        catch(Exception e) { if(!IsDisposed) playing.Text=e.Message; }
    }

    protected override void Dispose(bool disposing)
    {
        if(disposing) { Output.Dispose(); tips.Dispose(); }
        base.Dispose(disposing);
    }
}
