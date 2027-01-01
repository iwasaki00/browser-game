namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        internal bool Cutting=>cutHost!=null;
        SplitContainer? cutHost;
        bool cutBusy, syncingCut;
        readonly Dictionary<int,NoteCandidate> drafts=[];
        readonly Dictionary<int,NoteCandidate> originals=[];
        readonly Dictionary<int,int?> following=[];
        readonly List<Control> suspended=[];
        NoteCandidate? current;
        NoteCandidate[] order=[];
        ClipWave clipWave=null!;
        NumericUpDown fromCut=null!,toCut=null!;
        ComboBox fadeChoice=null!;
        Label cutTitle=null!,cutDetails=null!,cutWarn=null!,cutCount=null!,cutStatus=null!;
        Button trim=null!,commit=null!;
        CheckBox hearOnRelease=null!;
        const int GapMs=10;
        int? NextOnset=>current==null?null:added.Select(Value).Where(n=>n.SourceId==current.SourceId && n.Onset>current.Onset).Select(n=>(int?)n.Onset).Append(following.GetValueOrDefault(current.Id)).Min();
        NoteCandidate Draft=>drafts.GetValueOrDefault(current!.Id,current);
        string Sec(int frame)=>$"{frame/(double)raw.Rate:F3}";
        string CutText(NoteCandidate n)=>$"{Sec(n.Cut.Start)} ～ {Sec(n.Cut.End)} 秒";
        string IdText(NoteCandidate n)=>n.Id>0?$"候補 #{n.Id}":$"ノート #{-n.Id}";

        void BeginCuts()
        {
            if(Cutting || occupied || editor.busy)return;
            if(editor.settingsDirty || editor.applied.UseFullMix || editor.mix==null)
            {Report("分離音源を登録し、ノート割り当て先に設定して処理設定を反映してください。",true);return;}
            StopChartPlayback();
            originals.Clear();following.Clear();
            var clips=editor.mix.Clips.Where(c=>c.HasAssignedAudio).ToDictionary(c=>c.Note.Id);
            var sources=editor.AssistSources();
            foreach(var n in editor.assist.Candidates)
            {
                if(!sources.TryGetValue(n.SourceId,out var src) || n.SourceOffset!=src.OffsetFrames)continue;
                var item=n;
                if(n.ChartNoteId is int id)
                {
                    if(!clips.TryGetValue(id,out var clip)||clip.ResolvedSourceId!=n.SourceId || clip.Note.SourceId!=n.SourceId)continue;
                    item=n with {Cut=clip.Note.Cut,FadeIn=clip.Note.FadeIn,FadeOut=clip.Note.FadeOut};
                }
                if(item.Cut.Intersect(src.Coverage)==item.Cut)originals[n.Id]=item;
            }
            foreach(var mark in marks.Where(m=>m.CandidateId==null && m.NoteId.HasValue))
            {
                if(!clips.TryGetValue(mark.NoteId!.Value,out var clip) || clip.Note.SourceId is not {} sid ||
                    !sources.TryGetValue(sid,out var src) || clip.ResolvedSourceId!=sid || editor.assist.Candidates.Any(n=>n.ChartNoteId==mark.NoteId))continue;
                var n=clip.Note;
                originals[-n.Id]=new(-n.Id,sid,src.OffsetFrames,0,n.Start,n.Cut,0,n.Lane,n.Start,n.FadeIn,n.FadeOut,false,false,CandidateStatus.Adopted,true,n.Id);
            }
            foreach(var group in editor.assist.Candidates.Concat(originals.Values.Where(n=>n.Id<0)).GroupBy(n=>n.SourceId))
            {
                int? later=null;
                foreach(var chord in group.GroupBy(n=>n.Onset).OrderByDescending(g=>g.Key))
                {
                    foreach(var n in chord)following[n.Id]=later;
                    later=chord.Key;
                }
            }
            order=marks.Select(m=>originals.GetValueOrDefault(m.CandidateId??-m.NoteId.GetValueOrDefault())).OfType<NoteCandidate>().ToArray();

            nextClip=editor.assist.Candidates.Select(n=>n.Id).Concat(editor.assist.History.SelectMany(h=>h.CandidateIds)).DefaultIfEmpty().Max()+1;
            if(source.SelectedItem is LoadedStem selected && sources.TryGetValue(selected.Spec.Id,out var target) && !order.Any(n=>n.SourceId==selected.Spec.Id))
            {
                int start=Math.Clamp(verticalStart,target.Coverage.Start,target.Coverage.End-1);
                originals[0]=new(0,selected.Spec.Id,target.OffsetFrames,0,start,new(start,Math.Min(start+raw.Rate,target.Coverage.End)),0,0,start,0,0,false,false);
                order=[originals[0],..order];
            }
            if(order.Length==0){Report("有効な分離音源を選んでください。",true);return;}
            cutHost=new(){Dock=DockStyle.Fill,SplitterWidth=8,BackColor=Color.SteelBlue};
            editor.Controls.Add(cutHost);
            cutHost.BringToFront();
            chartSurface.Dock=DockStyle.Fill;
            cutHost.Panel1.Controls.Add(chartSurface);
            foreach(Control c in editor.Controls)if(c!=cutHost && c.Visible){suspended.Add(c);c.Visible=false;}
            BuildCuts(cutHost.Panel2);
            bool? stacked=null;
            void Arrange()
            {
                if(cutHost==null)return;
                if(cutHost.Width<120 || cutHost.Height<120)return;
                bool small=cutHost.Width<LogicalToDeviceUnits(880);
                if(stacked==small)return;
                stacked=small;
                cutHost.Panel1MinSize=cutHost.Panel2MinSize=0;
                cutHost.Orientation=small?Orientation.Horizontal:Orientation.Vertical;
                int size=small?cutHost.Height:cutHost.Width;
                cutHost.SplitterDistance=(int)(size*(small ? .38 : .54));
                cutHost.Panel1MinSize=Math.Min(size/4,LogicalToDeviceUnits(280));
                cutHost.Panel2MinSize=Math.Min(size/3,LogicalToDeviceUnits(small?200:390));
            }
            cutHost.Resize+=(_,_)=>Arrange();
            Arrange();
            vertical.InlinePick=PickCut;
            vertical.ClipChanges=drafts;
            ChooseCut(order[0].Id==0?order[0]:order.FirstOrDefault(n=>n.Id==(focusedId??-standaloneNote))??order.FirstOrDefault(n=>n.SourceId==(source.SelectedItem as LoadedStem)?.Spec.Id)??order[0]);
        }

        void BuildCuts(Control host)
        {
            host.BackColor=Color.FromArgb(242,247,252);
            var scroll=new Panel{Dock=DockStyle.Fill,AutoScroll=true,Padding=new(12)};
            host.Controls.Add(scroll);
            var body=new TableLayoutPanel{Dock=DockStyle.Top,AutoSize=true,ColumnCount=1,RowCount=0};
            body.ColumnStyles.Add(new(SizeType.Percent,100));
            scroll.Controls.Add(body);
            Label TextLine(Color color)=>new(){AutoSize=true,ForeColor=color,Margin=new(4,6,4,4)};
            var navy=Color.FromArgb(21,53,84);
            void Row(Control c)
            {
                body.RowStyles.Add(c is Panel and not FlowLayoutPanel ? new RowStyle(SizeType.Absolute,LogicalToDeviceUnits(204)) : new RowStyle(SizeType.AutoSize));
                body.Controls.Add(c,0,body.RowCount++);
            }
            Button B(string title,Action click){var b=ButtonFor(title);b.MinimumSize=new(LogicalToDeviceUnits(42),LogicalToDeviceUnits(34));b.Click+=(_,_)=>click();return b;}
            cutTitle=TextLine(navy);cutCount=TextLine(Color.SaddleBrown);
            cutDetails=TextLine(navy);cutWarn=TextLine(Color.Firebrick);cutStatus=TextLine(navy);
            var heading=new Label{Text="   音の切り出し編集     /     CLIP EDITOR",BackColor=navy,ForeColor=Color.White,TextAlign=ContentAlignment.MiddleLeft,Dock=DockStyle.Fill};
            body.RowStyles.Add(new RowStyle(SizeType.Absolute,LogicalToDeviceUnits(40)));
            body.Controls.Add(heading,0,body.RowCount++);
            Row(Buttons(B("編集を終了",async()=>await EndCutsAsync()),cutCount));
            Row(cutTitle);
            clipWave=new();
            var box=new Panel{Dock=DockStyle.Top,MinimumSize=new(0,LogicalToDeviceUnits(188)),Height=LogicalToDeviceUnits(188)};
            box.Controls.Add(clipWave);Row(box);
            clipWave.Changed+=SetDraft;
            clipWave.Released+=async()=>{if(hearOnRelease.Checked)await HearCutAsync(true);};
            Row(Buttons(B("前のノート",()=>StepCut(-1)),B("次のノート",()=>StepCut(1)),B("−",()=>clipWave.Zoom(1.5)),B("＋",()=>clipWave.Zoom(.66)),B("◀",()=>clipWave.Pan(-1)),B("▶",()=>clipWave.Pan(1)),B("全体",()=>ChooseCut(current!))));

            NumericUpDown SecondsBox(bool start)
            {
                var num=new NumericUpDown{Width=LogicalToDeviceUnits(111),DecimalPlaces=3,Increment=.001m,Maximum=1000000};
                num.ValueChanged+=(_,_)=>{
                    if(syncingCut)return;
                    int f=(int)Math.Clamp(Math.Round(num.Value*raw.Rate),0,raw.Frames);
                    var r=Draft.Cut;
                    SetDraft(start?new(f,r.End):new(r.Start,f));
                };
                return num;
            }
            fromCut=SecondsBox(true);toCut=SecondsBox(false);
            Label L(string s){var l=TextLine(navy);l.Text=s;return l;}
            marker=new(){Width=LogicalToDeviceUnits(104),DecimalPlaces=3,Increment=.001m,Maximum=1000000};
            marker.ValueChanged+=(_,_)=>{if(!syncingCut)MoveMarker((int)Math.Min(raw.Frames,Math.Round(marker.Value*raw.Rate)));};
            pointer=L("波形をクリック");
            clipWave.Positioned+=MoveMarker;
            clipWave.HoverFrame+=f=>pointer.Text=$"{Sec(f)} 秒 / {Ms(f)} ms";
            Row(Buttons(L("▼ 位置 秒"),marker,pointer));
            split=B("この位置で2ノートに分割",()=>RequestNew(true));
            Row(Buttons(split,B("この位置にノートを追加",()=>RequestNew(false))));
            partInfo=L("");Row(partInfo);
            partA=B("音A",()=>ChooseCut(originals[PairFor(current!.Id)!.A]));
            partB=B("音B",()=>ChooseCut(originals[PairFor(current!.Id)!.B]));
            keyBox=new(){Width=LogicalToDeviceUnits(135),DropDownStyle=ComboBoxStyle.DropDownList};
            keyBox.Items.AddRange(Enumerable.Range(0,7).Select(LaneText).ToArray());
            judgeBox=new(){Width=LogicalToDeviceUnits(100),DecimalPlaces=3,Increment=.001m,Maximum=1000000};
            judgeBox.ValueChanged+=(_,_)=>AssignNew();
            keyBox.SelectedIndexChanged+=(_,_)=>AssignNew();
            keyBox.SelectionChangeCommitted+=(_,_)=>BeginInvoke(()=>clipWave.Focus());
            Row(Buttons(partA,partB,L("判定 秒"),judgeBox,keyBox));
            takeClip=B("音Bを採用",()=>DecideClip(true));
            holdClip=B("保留",()=>DecideClip(false));
            cancelClip=B("追加を取り消す",CancelCurrent);
            decisionRow=Buttons(takeClip,holdClip,cancelClip);
            Row(decisionRow);
            Row(Buttons(L("開始 秒"),fromCut,L("終了 秒"),toCut,L("▲▼ で 1 ms 調整")));
            fadeChoice=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=LogicalToDeviceUnits(125)};
            fadeChoice.Items.AddRange(["既存値を維持","自動（14ms）","短め（4ms）","長め（35ms）"]);
            fadeChoice.SelectedIndexChanged+=(_,_)=>{if(!syncingCut)SetDraft(Draft.Cut);};
            trim=B("次の発音直前まで短縮",()=>SetDraft(new(Draft.Cut.Start,NextOnset!.Value-raw.FramesFromMs(GapMs))));
            riseBox=new(){Width=LogicalToDeviceUnits(84),DecimalPlaces=2,Increment=.5m,Maximum=10000000};
            riseBox.ValueChanged+=(_,_)=>AdjustRise();
            Row(Buttons(L("入 ms"),riseBox,L("終端フェード"),fadeChoice,trim));
            Row(cutWarn);
            hearOnRelease=new(){AutoSize=true,Text="ドラッグ終了後に自動試聴"};
            beforeSound=B("変更前を試聴",async()=>await HearCutAsync(false));
            Row(Buttons(beforeSound,B("選択音を試聴 F11",ListenDraft),B("停止",()=>{StopTrial();cutStatus.Text="停止しました。";}),hearOnRelease));
            Row(Buttons(B("この変更・分割を取り消す",CancelCurrent),B("未反映の変更をすべて破棄",()=>{if(MessageBox.Show(editor,$"仮変更 {drafts.Count}件を破棄しますか？","切り出し編集",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes)DiscardCuts();})));
            commit=B("変更をまとめて反映",async()=>await EndCutsAsync(true));
            commit.BackColor=Color.FromArgb(175,237,208);
            Row(Buttons(commit,cutStatus));Row(cutDetails);
            void Fit()
            {
                int w=Math.Max(280,scroll.ClientSize.Width-scroll.Padding.Horizontal-16);
                foreach(Control c in body.Controls)if(c is FlowLayoutPanel or Label)c.MaximumSize=new(w,0);
            }
            scroll.Resize+=(_,_)=>Fit();Fit();
        }

        void PickCut(VerticalChartView.Item[] hits)
        {
            var options=hits.Select(m=>originals.GetValueOrDefault(m.CandidateId??-m.NoteId.GetValueOrDefault())).OfType<NoteCandidate>().ToArray();
            if(options.Length==0){cutStatus.Text="このノートの分離音源を確認してください。";return;}
            ChooseCut(options[(Array.IndexOf(options,current)+1)%options.Length]);
        }
        void StepCut(int d)=>ChooseCut(order[Math.Clamp(Array.IndexOf(order,current)+d,0,order.Length-1)]);
        void ChooseCut(NoteCandidate n)
        {
            StopTrial();current=n;
            var stem=editor.stems.Single(s=>s.Spec.Id==n.SourceId);
            cutTitle.Text=$"{IdText(n)}　{stem.Spec.Name}　判定 {Sec(n.Judge)} 秒　{CandidateStatusText(n.Status)}";
            cutStatus.Text="境界をドラッグ • 空白で移動 • ホイールで拡大縮小";
            var pair=PairFor(n.Id);
            clipWave.LoadClip(stem.Aligned,pair?.Before.Cut??n.Cut,Draft.Cut,NextOnset);
            MoveMarker(pair!=null?Value(pair.B).Onset:added.Contains(n.Id)?n.Onset:NextOnset is int at && at<Draft.Cut.End?at:Draft.Cut.Start+Draft.Cut.Length/2);
            if(pair!=null)clipWave.FitPair(new(Math.Min(pair.Before.Cut.Start,Math.Min(Value(pair.A).Cut.Start,Value(pair.B).Cut.Start)),Math.Max(pair.Before.Cut.End,Math.Max(Value(pair.A).Cut.End,Value(pair.B).Cut.End))));
            clipWave.Focus();
            if(Draft.Judge<verticalStart || Draft.Judge>=verticalStart+verticalSpan)SetVerticalWindow(Draft.Judge-verticalSpan/3);
            vertical.SetSelection(new HashSet<int>{n.Id},suggestions,n,NextOnset);
            ShowCut();
        }
        void ShowCut()
        {
            var n=Draft;
            syncingCut=true;
            fromCut.Value=Math.Round(n.Cut.Start/(decimal)raw.Rate,3);
            toCut.Value=Math.Round(n.Cut.End/(decimal)raw.Rate,3);
            fadeChoice.SelectedIndex=fadeModes.GetValueOrDefault(n.Id);
            ShowParts();
            syncingCut=false;
            clipWave.SetCut(n.Cut);
            cutCount.Text=CountsText;
            commit.Enabled=drafts.Count>0;
            cutDetails.Text=$"基準範囲 {CutText(PairFor(n.Id)?.Before??current!)}\n調整後 {CutText(n)}　長さ {Ms(n.Cut.Length)} ms\nフェード　入 {Ms(n.FadeIn)} / 出 {Ms(n.FadeOut)} ms　{fadeChoice.Text}";
            trim.Enabled=NextOnset is int next && next-raw.FramesFromMs(GapMs)<n.Cut.End && next-raw.FramesFromMs(GapMs)>n.Cut.Start;
            cutWarn.ForeColor=NextOnset is int pos && pos>=n.Cut.Start && pos<n.Cut.End?Color.Firebrick:Color.SlateGray;
            cutWarn.Text=NextOnset is int at?$"次の発音 {Sec(at)} 秒"+(at>=n.Cut.Start && at<n.Cut.End?"　次の音を含む可能性があります。":""):"次の発音候補はありません。";
            vertical.SetSelection(new HashSet<int>{n.Id},suggestions,n,NextOnset);
        }
        readonly Dictionary<int,int> fadeModes=[];
        void SetDraft(FrameRange range)
        {
            StopTrial();
            var n=current!;
            if(n.Id==0){ShowCut();cutStatus.Text="先にノートを追加してください。";return;}
            int mode=fadeChoice.SelectedIndex;
            int fade=mode==0?n.FadeOut:Math.Min(Math.Max(0,range.Length-Draft.FadeIn),raw.FramesFromMs(new[]{0,14,4,35}[mode]));
            var coverage=editor.stems.Single(s=>s.Spec.Id==n.SourceId).Aligned!.Coverage;
            if(range.Length<(added.Contains(n.Id)||PairFor(n.Id)!=null?raw.FramesFromMs(10):1) || range.Intersect(coverage)!=range || Math.Abs((long)range.Start-Draft.Judge)>raw.Rate || range.Length<Draft.FadeIn+fade)
            {
                cutStatus.Text="音源内で開始と判定の差を1秒以内にし、フェード分の長さを確保してください。";
                ShowCut();return;
            }
            fadeModes[n.Id]=mode;
            var changed=Draft with {Cut=range,FadeOut=fade,Overlap=NextOnset is int at && at>=range.Start && at<range.End};
            if(!takeClips.Contains(n.Id)&&!added.Contains(n.Id)&&PairFor(n.Id)==null&&changed.Lane==n.Lane&&n.Cut==range && n.FadeOut==fade && n.FadeIn==Draft.FadeIn)drafts.Remove(n.Id);
            else drafts[n.Id]=changed;
            cutStatus.Text="仮編集中 • オレンジ枠は未反映";
            ShowCut();
        }
    }
}
