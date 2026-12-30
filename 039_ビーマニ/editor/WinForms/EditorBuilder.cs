namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private sealed partial class ChartAssistPanel
    {
        private async Task BuildChartAsync(Action<BuilderWindow>? inspect=null)
        {
            if(occupied || editor.busy || raw==null)return;
            if(editor.settingsDirty || editor.applied.UseFullMix)
            {
                Report("分離音源を使う設定にして「処理設定を反映」を押してください。",true);
                return;
            }
            StopTrial();
            editor.StopPlayback();
            var state=editor.assist;
            var chart=editor.notes;
            using var dialog=new BuilderWindow(editor,ViewRange);
            editor.RememberWindow(dialog);
            if(inspect!=null)dialog.Shown+=(_,_)=>inspect(dialog);
            if(dialog.ShowDialog(editor)!=DialogResult.OK || dialog.Result is not {} result)return;
            await GuardAsync(async ()=>{
                if(editor.assist!=state || editor.notes!=chart)throw new InvalidOperationException("編集内容が変わりました。再評価してください。");
                await editor.ApplyAssistAsync(result.State,chart:result.Notes,newId:result.NextId);
                Reload();
                Report($"自動譜面作成を反映しました。計{result.Notes.Length}音。Ctrl＋Zで戻せます。");
            });
        }
    }

    private sealed class BuilderWindow : Form
    {
        readonly EditorForm owner;
        readonly AudioTrack raw;
        readonly LoadedStem[] tracks;
        readonly FrameRange view;
        readonly SourceColumn[] parts;
        readonly CheckedListBox targets=new(){Width=284,Height=98,CheckOnClick=true,HorizontalScrollbar=true};
        internal readonly ComboBox level=Choice("かんたん","ふつう","むずかしい"), policy=Choice("楽器・音階を重視","演奏しやすさを重視","KEYバランスを重視");
        internal readonly ComboBox choice=Choice("採用","保留","見送り"),lane=Choice("KEY1","KEY2","KEY3","KEY4","KEY5","SCR"),
            role=Choice(["分類を維持",..DrumMap.Roles]),ab=Choice("A 現在の譜面","B 提案譜面"),scope=Choice("全体","表示中の範囲");
        internal readonly ComboBox filterBy=Choice("概要","すべて","確認が必要","採用予定","保留","見送り","SCRATCH"),
            compare=Choice("変更前／提案後","かんたん／ふつう","ふつう／むずかしい");
        internal readonly CheckBox technical=new(){AutoSize=true,Text="分析詳細"};
        readonly Label totals=Info("",1200);
        readonly ProgressBar progress=new(){Width=160,Height=22,Maximum=9,Visible=false};
        readonly Panel content=new(){Dock=DockStyle.Fill,MinimumSize=new(620,200)};
        readonly Label guidanceCard=new(){Dock=DockStyle.Fill,BackColor=Color.White,Padding=new(24),AutoEllipsis=true};
        readonly Dictionary<int,ChartDraft> alternatives=[];
        FlowLayoutPanel setup=null!,tools=null!,transport=null!,filters=null!;
        readonly Button configure=ButtonFor("作成条件"),run=ButtonFor("▶ 自動作成"),cancel=ButtonFor("中断"),apply=ButtonFor("この譜面を採用"),
            listen=ButtonFor("♪ 試聴"),change=ButtonFor("案を修正"),play=ButtonFor("この譜面を試奏"),stop=ButtonFor("停止・一覧へ");
        internal readonly ListView table=new(){View=View.Details,Dock=DockStyle.Fill,FullRowSelect=true,MultiSelect=false,HideSelection=false};
        internal readonly Label status=Info("",1100),summary=Info("",1200);
        readonly TextBox details=new(){Multiline=true,ReadOnly=true,Dock=DockStyle.Fill,BackColor=Color.White,ScrollBars=ScrollBars.Vertical};
        readonly SplitContainer split=new(){Dock=DockStyle.Fill,Width=1120,SplitterDistance=690};
        readonly CheckBox groupListen=new(){Text="同じ音色も試聴",AutoSize=true,Padding=new(0,6,0,0)};
        readonly Queue<BuilderRow> sequence=new();
        readonly GameBoard board=new(){Dock=DockStyle.Fill,Visible=false};
        readonly AudioOutput output=new();
        readonly System.Windows.Forms.Timer clock=new(){Interval=32};
        readonly HashSet<Keys> held=[];
        Practice? round;
        CancellationTokenSource? work;
        int revision;
        internal ChartDraft? draft,Result;
        bool historical;
        internal Action<int>? CaptureStage;
        static ComboBox Choice(params string[] items)
        {
            var combo=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=156};
            combo.Items.AddRange(items);combo.SelectedIndex=0;
            return combo;
        }
        internal BuilderWindow(EditorForm editor,FrameRange range)
        {
            owner=editor;raw=editor.original!;tracks=editor.stems.ToArray();view=range.Intersect(raw.Extent);
            parts=SourceColumn.Build(tracks.Select(s=>s.Spec),editor.assist,editor.notes,[]);
            Text="自動譜面作成  /  "+editor.song.Text;
            Icon=owner.Icon;
            StartPosition=FormStartPosition.CenterParent;
            AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new(96,96);
            Font=new Font("Yu Gothic UI",10);
            ClientSize=new(1170,700);MinimumSize=new(700,420);
            BackColor=Color.FromArgb(240,245,251);ForeColor=Color.FromArgb(20,48,82);
            var host=new Panel{Dock=DockStyle.Fill,AutoScroll=true};
            Controls.Add(host);
            var root=new TableLayoutPanel{RowCount=7,ColumnCount=1,Padding=new(14),MinimumSize=new(830,460)};
            root.ColumnStyles.Add(new(SizeType.Percent,100));
            for(int i=0;i<7;i++)root.RowStyles.Add(i==4?new(SizeType.Percent,100):new(SizeType.AutoSize));
            host.Controls.Add(root);
            void Fit(){
                int w=Math.Max(LogicalToDeviceUnits(830),host.ClientSize.Width-2);
                int h=Math.Max(LogicalToDeviceUnits(460),host.ClientSize.Height-2);
                root.Size=new(w,h);
                foreach(var row in root.Controls.OfType<FlowLayoutPanel>())row.MaximumSize=new(w-root.Padding.Horizontal,0);
                totals.MaximumSize=status.MaximumSize=new(w-root.Padding.Horizontal-12,0);
            }
            host.Resize+=(_,_)=>Fit();
            Shown+=(_,_)=>{
                if(StartPosition!=FormStartPosition.Manual && WindowState==FormWindowState.Normal)
                {
                    var area=Screen.FromControl(owner).WorkingArea;
                    Size=new(Math.Min(Width,area.Width),Math.Min(Height,area.Height));
                    CenterToParent();
                }
                Fit();
            };
            var saved=editor.assist.Builder;
            foreach(var c in parts)
            {
                var s=tracks.Single(t=>t.Spec.Id==c.Id);
                targets.Items.Add(c.Name+(c.Analyzed?$"　解析済 {c.Count}":"　未解析"),
                    saved?.Options.Sources.Contains(c.Id)??(s.Spec.Active && s.Spec.IncludeInBackground));
            }
            level.SelectedIndex=saved?.Options.Difficulty??1;
            policy.SelectedIndex=saved?.Options.Policy??0;

            targets.Width=272;targets.Height=114;
            policy.Width=184;level.Width=110;
            cancel.Visible=false;run.Enabled=parts.Length>0;
            void Accent(Button b,Color color)
            {
                b.FlatStyle=FlatStyle.Flat;b.BackColor=color;b.ForeColor=Color.White;
                b.Font=new Font(Font,FontStyle.Bold);b.Padding=new(8,3,8,3);
            }
            Accent(run,Color.FromArgb(14,99,196));Accent(apply,Color.FromArgb(4,119,95));
            Control FieldBox(string label,Control item)
            {
                var box=Stack();AddRow(box,Info(label));AddRow(box,item);return box;
            }
            setup=Buttons(FieldBox("対象音源",targets),FieldBox("難易度",level),FieldBox("配置方針",policy),run);
            root.Controls.Add(setup,0,0);
            status.Text=parts.Length==0?"分離音源が未登録です。":"使う音源を選び、「自動作成」を押してください。";
            status.ForeColor=Color.FromArgb(0,82,148);
            root.Controls.Add(Buttons(configure,progress,cancel,status),0,1);
            totals.Font=new Font(Font.FontFamily,12,FontStyle.Bold);
            totals.BackColor=Color.FromArgb(219,236,255);totals.Padding=new(9);
            root.Controls.Add(totals,0,2);
            filters=Buttons(Info("表示"),filterBy,technical);
            root.Controls.Add(filters,0,3);
            root.Controls.Add(content,0,4);
            content.Controls.Add(split);
            foreach(var (title,width) in new[]{("候補",70),("発音 秒",96),("音源",115),("提案",106),("KEY",110)})
                table.Columns.Add(title,width);
            split.Panel1.Controls.Add(table);
            table.Resize+=(_,_)=>{
                int width=table.ClientSize.Width-SystemInformation.VerticalScrollBarWidth-6;
                if(width<=0)return;
                int[] weights=[15,20,19,23,23];
                for(int i=0;i<weights.Length;i++)table.Columns[i].Width=Math.Max(LogicalToDeviceUnits(52),width*weights[i]/100);
            };
            split.Panel2.Controls.Add(details);
            details.BorderStyle=BorderStyle.FixedSingle;
            split.Resize+=(_,_)=>{if(split.Width>400)split.SplitterDistance=split.Width*48/100;};
            content.Controls.Add(board);board.BringToFront();
            content.Controls.Add(guidanceCard);guidanceCard.BringToFront();
            guidanceCard.Font=new Font(Font.FontFamily,12);
            guidanceCard.Text="音源を選ぶ　 →　 提案を確認する　 →　 試奏して決める\n\n初めてなら「ふつう」で始めましょう。\n\nSCRATCHは手動編集で設定します。自動譜面作成ではKEY1～KEY5を使用します。\n\n「この譜面を採用」を押すまで、編集中の譜面は変わりません。";
            summary.Dock=DockStyle.Fill;summary.AutoSize=false;summary.MaximumSize=Size.Empty;
            summary.Font=new Font(Font.FontFamily,11);summary.Padding=new(16);summary.BackColor=Color.White;
            content.Controls.Add(summary);
            board.KeysText=owner.laneKeys.Select(KeyLabel).ToArray();
            choice.Width=lane.Width=94;ab.Width=140;scope.Width=138;compare.Width=155;
            tools=Buttons(listen,groupListen,choice,lane,role,change);
            transport=Buttons(compare,ab,scope,play,stop,apply);
            root.Controls.Add(tools,0,5);root.Controls.Add(transport,0,6);
            ab.SelectedIndex=1;
            configure.Click+=(_,_)=>{setup.Visible=!setup.Visible;Fit();};
            filterBy.SelectedIndexChanged+=(_,_)=>{if(draft!=null)Render();};
            technical.CheckedChanged+=(_,_)=>ShowRow();
            compare.SelectedIndexChanged+=(_,_)=>{
                Stop();
                int index=compare.SelectedIndex;
                ab.Items[0]=index==0?"A 現在の譜面":"A "+level.Items[index-1];
                ab.Items[1]=index==0?"B 提案譜面":"B "+level.Items[index];
                ab.SelectedIndex=1;
                status.Text=index==0?"Aは編集前、Bは現在の案です。":"同じ範囲で比較します。「採用」は作成した案にのみ反映します。";
            };
            Fit();
            table.SelectedIndexChanged+=(_,_)=>ShowRow();
            change.Click+=(_,_)=>Modify();
            run.Click+=async (_,_)=>await Generate();
            cancel.Click+=(_,_)=>work?.Cancel();
            apply.Click+=async (_,_)=>await Confirm();
            play.Click+=async (_,_)=>await Play();
            listen.Click+=async (_,_)=>await Listen();
            stop.Click+=(_,_)=>Stop();
            ab.SelectedIndexChanged+=(_,_)=>Stop();
            scope.SelectedIndexChanged+=(_,_)=>Stop();
            output.Ended+=(error,clipped)=>{if(!IsDisposed){if(error==null && sequence.Count>0){_=NextClip();return;}Stop();status.Text=error?.Message??"試聴を終了しました。";}};
            clock.Tick+=(_,_)=>{try{if(round!=null && output.Frame is int f && output.Started){
                int start=round.Results.Count;
                round.Advance(f);
                for(int i=start;i<round.Results.Count;i++)board.Judgment(round.Results[i].Lane,round.Results[i].Grade);
                board.Frame=f;board.Invalidate();
            }}catch(Exception ex){Stop();status.Text=ex.Message;}};
            KeyPreview=true;
            owner.hints.SetToolTip(groupListen,"選んだ音に続けて同音源・同グループの代表音を最大7音試聴します。");
            owner.hints.SetToolTip(run,"同じ対象音源の再提案では発音候補を再利用します。既存の確定ノートは保持します。");
            KeyDown+=(_,e)=>{
                int key=Array.IndexOf(owner.laneKeys,e.KeyCode)+1;
                if(round==null || key==0)return;
                e.SuppressKeyPress=true;
                if(!held.Add(e.KeyCode)|| !output.Started)return;
                int f;
                try{if(output.Frame is not int at)return;f=at;}
                catch(Exception ex){Stop();status.Text=ex.Message;return;}
                round.Advance(f);int count=round.Results.Count,free=round.FreeCount;
                round.Hit(key,f);board.Flash[key-1]=f+raw.Rate/8;
                if(round.Results.Count>count)board.Judgment(key,round.Results[^1].Grade);
                else if(free!=round.FreeCount)board.Judgment(key,"FREE");
            };
            KeyUp+=(_,e)=>held.Remove(e.KeyCode);
            Deactivate+=(_,_)=>{if(round!=null)Stop();};
            FormClosing+=(_,e)=>{if(work!=null){work.Cancel();e.Cancel=true;}else Stop();};
            FormClosed+=(_,_)=>{clock.Dispose();output.Dispose();};
            if(saved!=null)
            {
                if(saved.Version is 1 or 2 && saved.Signature==ChartBuilder.Signature(editor.assist,editor.notes,tracks,editor.bpm.Value))
                {
                    setup.Visible=false;historical=true;draft=new(editor.assist,editor.notes,editor.nextNoteId,saved);
                    status.Text="保存済みの判断記録です。変更する場合は再解析してください。";Render();
                }
                else status.Text="保存時から候補・設定が変わりました。再評価が必要です。";
            }
            EnableActions();
            void Changed(){
                if(draft==null)return;
                Stop();
                if(Current){status.Text="現在の案と同じ条件です。試奏して確認してください。";return;}
                status.Text="条件を変更しました。「自動作成」で再提案してください。";
            }
            level.SelectedIndexChanged+=(_,_)=>Changed();
            policy.SelectedIndexChanged+=(_,_)=>Changed();

            targets.ItemCheck+=(_,_)=>BeginInvoke(Changed);
        }
        BuilderOptions Options()=>new(targets.CheckedIndices.Cast<int>().Select(i=>parts[i].Id).ToArray(),level.SelectedIndex,policy.SelectedIndex,owner.bpm.Value);
        bool CurrentSources()=>draft!=null && draft.Report.Options.Sources.ToHashSet().SetEquals(Options().Sources);
        bool Current=>draft is {} d && d.Report.Options.Difficulty==level.SelectedIndex && d.Report.Options.Policy==policy.SelectedIndex &&
            d.Report.Options.Sources.ToHashSet().SetEquals(Options().Sources);
        BuilderRow? Row=>table.SelectedItems.Count==1?table.SelectedItems[0].Tag as BuilderRow:null;
        void EnableActions()
        {
            bool idle=work==null && round==null && !preparing;
            if(draft!=null)apply.Text=$"{level.Items[draft.Report.Options.Difficulty]}を採用";
            targets.Enabled=level.Enabled=policy.Enabled=run.Enabled=idle && parts.Length>0;
            change.Enabled=idle && Current && !historical && Row is {Protected:false};
            listen.Enabled=idle && Row!=null;
            apply.Enabled=idle && Current && !historical && draft!.Report.Rows.Length>0;
            play.Enabled=work==null && Current && !preparing;
            cancel.Visible=cancel.Enabled=progress.Visible=work!=null;
            bool has=draft!=null;
            bool list=has && filterBy.SelectedIndex>0;
            technical.Visible=list;
            totals.Visible=filters.Visible=has && round==null;
            configure.Visible=has && idle;
            guidanceCard.Visible=!has;
            transport.Visible=has;tools.Visible=idle && list;
            split.Visible=list && round==null;
            summary.Visible=has && !list && round==null;
            compare.Enabled=ab.Enabled=scope.Enabled=work==null;
            if(round!=null)board.BringToFront();
            if(summary.Visible)summary.BringToFront();
        }
        internal async Task Generate()
        {
            if(!historical && draft?.Report.Rows.Any(r=>r.Manual && !r.Protected)==true && MessageBox.Show(this,
                "未確定の手動修正をリセットして再提案しますか？ 確定済みの編集は維持します。","再提案",MessageBoxButtons.YesNo,
                MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            Stop();
            var options=Options();
            using var cts=new CancellationTokenSource();
            work=cts;progress.Value=1;EnableActions();
            string[] stages=["","音源を確認","未解析音源の発音を解析","全音源の音色・余韻を評価","採用候補を比較","KEY配置を提案","競合・演奏負荷を確認","判断理由を集計"];
            var updates=new Progress<int>(i=>{if(work==cts){progress.Value=i;status.Text=$"STEP {i} / 9　{stages[i]}…";CaptureStage?.Invoke(i);}});
            try
            {
                var state=CurrentSources() && !historical?draft!.State:owner.assist;var notes=owner.notes;int next=owner.nextNoteId;
                var result=await Task.Run(()=>ChartBuilder.Build(raw,tracks,state,notes,next,options,cts.Token,((IProgress<int>)updates).Report));
                cts.Token.ThrowIfCancellationRequested();
                draft=result;historical=false;alternatives.Clear();
                setup.Visible=false;filterBy.SelectedIndex=0;compare.SelectedIndex=0;
                for(int i=0;i<parts.Length;i++){
                    var part=parts[i];
                    targets.Items[i]=part.Name+(options.Sources.Contains(part.Id)?$"　案 {result.Report.Rows.Count(r=>r.Source==part.Id)}件":
                        part.Analyzed?$"　解析済 {part.Count}":"　未解析");
                }
                Render();
                status.Text="結果を確認し、譜面を試奏してください。確定するまで元の譜面は変わりません。";
            }
            catch(OperationCanceledException){status.Text="中断しました。編集内容は変わりません。";}
            catch(Exception ex){status.Text=ex.Message;}
            finally{work=null;EnableActions();}
        }
        static string LabelFor(Proposal p)=>new[]{"採用","保留","見送り"}[(int)p];
        IEnumerable<(int At,int Lane)> PlannedNotes()=>owner.notes.Select(n=>(n.Start,n.Lane)).Concat(
            draft!.Report.Rows.Where(r=>!historical && !r.Protected && r.Choice==Proposal.Take).Select(r=>(r.Frame,r.Lane)));
        int Conflicts()=>PlannedNotes().GroupBy(e=>e).Sum(g=>g.Count()-1);
        internal void Render(int focus=0)
        {
            var rows=draft!.Report.Rows;
            var events=PlannedNotes().ToArray();
            var lines=new List<string>();
            string Counts(IEnumerable<BuilderRow> list)=>string.Join(" / ",Enum.GetValues<Proposal>().Select(p=>list.Count(r=>r.Choice==p)));
            var keys=string.Join("  ",Enumerable.Range(1,6).Select(k=>$"{(k==6?"SCR":"K"+k)} {events.Count(n=>n.Lane==k)/(double)Math.Max(1,events.Length):P0}"));
            summary.Text=$"候補 {rows.Length}　採用 / 保留 / 見送り　{Counts(rows)}　｜　保護 {rows.Count(r=>r.Protected)}　計 {events.Length} 音　{events.Length*raw.Rate/(double)raw.Frames:F2} 音/秒　同時刻 {events.GroupBy(n=>n.At).Count(g=>g.Count()>1)} 組　競合 {Conflicts()} 件\n{keys}"+
                (draft.State.Grid.OriginConfirmed?"　拍位置を使用":"　拍位置は仮設定・拍加点なし");
            foreach(var part in parts.Where(s=>draft.Report.Options.Sources.Contains(s.Id)))
            {
                var group=rows.Where(r=>r.Source==part.Id).ToArray();
                string Top(Proposal p)=>group.Where(r=>r.Choice==p).CountBy(r=>r.Code).OrderByDescending(t=>t.Value).Select(t=>t.Key switch{
                    "rank-ok"=>"強度・音色等の基準を通過","density"=>"密度","chord"=>"同時押し","rank"=>"優先値不足","keep"=>"既存保護",_=>"手動"}).FirstOrDefault()??"—";
                lines.Add($"{part.Label}　{group.Length}件　{Counts(group)}　配置変更 {group.Count(r=>r.Choice==Proposal.Take && r.Before!=r.Lane)}　主な採用理由　{Top(Proposal.Take)}　／　見送り　{Top(Proposal.Skip)}");
            }
            var clashes=events.GroupBy(n=>n).Where(g=>g.Count()>1).Select(g=>g.Key).ToHashSet();
            bool Review(BuilderRow r)=>r.Uncertain || r.Quality!="" || r.Code is "similar" or "fixed" or "busy" or "quiet" ||
                r.Choice==Proposal.Take && clashes.Contains((r.Frame,r.Lane));
            int scr=events.Count(n=>n.Lane==6);
            int manual=historical?0:rows.Count(r=>r.Manual && !r.Protected && r.Choice==Proposal.Take && r.Lane==6);
            int existing=owner.notes.Count(n=>n.Lane==6);
            int chords=events.GroupBy(n=>n.At).Count(g=>g.Count()>1);
            totals.Text=$"{level.Items[draft.Report.Options.Difficulty]}　採用予定 {events.Length}　 保留 {rows.Count(r=>r.Choice==Proposal.Wait)}　 要確認 {rows.Count(Review)}　 KEY変更 {rows.Count(r=>r.Choice==Proposal.Take && r.Before!=r.Lane)}　 SCR {scr}（既存 {existing}・手動追加 {manual}・自動追加 {scr-existing-manual}）　 同時押し {chords}組　 競合 {Conflicts()}";
            summary.Text="音源別の提案　　採用 / 保留 / 見送り\n\n"+string.Join("\n",lines)+
                $"\n\n検出 {rows.Length} 音　保護 {rows.Count(r=>r.Protected)} 音　{events.Length*raw.Rate/(double)raw.Frames:F2} 音/秒\n{keys}\n\n「確認が必要」で音の重なりや推定が難しい候補を確認できます。";
            var visible=rows.Where(r=>filterBy.SelectedIndex switch{
                1=>true,2=>Review(r),3=>r.Choice==Proposal.Take,4=>r.Choice==Proposal.Wait,5=>r.Choice==Proposal.Skip,
                6=>r.ScratchEvidence!=null || r.Lane==6 && r.Choice==Proposal.Take,_=>false}).ToArray();
            var lookup=draft.State.Candidates.ToDictionary(c=>c.Id);
            table.BeginUpdate();table.Items.Clear();
            foreach(var r in visible)
            {
                var c=lookup[r.Id];
                var item=new ListViewItem(new[]{$"#{r.Id}",$"{c.Onset/(double)raw.Rate:F3}",parts.First(p=>p.Id==r.Source).Label,
                    LabelFor(r.Choice)+(r.Protected?" 固定":r.Manual?" 手動":""),$"{KeyName(r.Before)} → {KeyName(r.Lane)}"}){Tag=r,
                    ForeColor=r.Choice==Proposal.Take?Color.Teal:r.Choice==Proposal.Wait?Color.DarkGoldenrod:Color.SlateGray};
                table.Items.Add(item);
                if(r.Id==focus || focus==0 && table.Items.Count==1)item.Selected=true;
            }
            table.EndUpdate();if(table.SelectedItems.Count==0 && table.Items.Count>0)table.Items[0].Selected=true;ShowRow();
            if(table.SelectedItems.Count>0)table.SelectedItems[0].EnsureVisible();
        }
        static string KeyName(int lane)=>lane==6?"SCR":lane==0?"未設定":lane.ToString();
        void ShowRow()
        {
            EnableActions();
            if(Row is not {} r){details.Text="該当する候補はありません。表示を切り替えてください。";return;}
            choice.SelectedIndex=(int)r.Choice;lane.SelectedIndex=r.Lane-1;role.SelectedIndex=0;
            role.Enabled=parts.Single(p=>p.Id==r.Source).Kind==0;
            lane.Enabled=r.Pin==0;
            var opt=draft!.Report.Options;
            var c=draft.State.Candidates.First(x=>x.Id==r.Id);
            string why=r.Code switch{
                "rank-ok"=>r.Strength>.65?"発音が強く、演奏できる間隔もあります。":r.Repeat>.6?"繰り返し現れる音色で、演奏密度にも余裕があります。":"発音と音色の評価が基準を満たし、演奏間隔も確保できます。",
                "rank"=>"今回の難易度では優先度が基準に届きません。",
                "density"=>"この付近はすでに音が密集しています。",
                "chord"=>"同時に押すキーが多くなります。",
                "manual"=>"手動で指定した状態です。",_=>r.Reason};
            string key=r.KeyCode switch{
                "pitch"=>"推定した音の高さに合わせ、低い音から順に配置します。",
                "tone"=>"似た音色を同じキーに集めます。",
                "conflict"=>"同じキーでの同時押しや短い連打を避けます。",
                "travel"=>"近くの音から手が離れすぎないようにします。",
                "balance"=>"各キーの使用回数を考慮します。","manual"=>"手動で指定した配置です。",_=>r.KeyReason};
            if(r.ScratchEvidence!=null && r.KeyCode!="scratch" && !r.Manual)
                key+=" 近接音があるためSCRATCHを見送りました。";
            string tone=r.Tone.Contains(" Hz")?"音高を推定できる音色":r.Tone;
            details.Lines=[$"  {parts.Single(p=>p.Id==r.Source).Name}　 #{r.Id}",$"  発音 {c.Onset/(double)raw.Rate:F3} 秒　{tone}","",
                $"  ■ {LabelFor(r.Choice)}"+(r.Protected?"（保護）":r.Manual?"（手動）":"予定"),"  "+why,"",
                $"  ■ KEY {KeyName(r.Before)} → {KeyName(r.Lane)}"+(r.Choice==Proposal.Take?"":"（参考）"),"  "+key,
                r.Quality==""?"":"  注意　"+r.Quality,r.Uncertain?"  推定が不確かです。音を確認してください。":""];
            if(technical.Checked)details.AppendText($"\r\n分析詳細\r\n{r.Tone}　{r.Reason}\r\n{r.KeyReason}\r\nRMS {r.Rms:F5}　拍 {r.Beat:F2}　優先値 {r.Rank:F3} / 基準 {opt.Floor:F2}\r\n同KEY {opt.GapMs} ms以上　同時 {opt.Chord}音　毎秒 {opt.PerSecond}音"+
                (r.ScratchEvidence==null?"":$"\r\nSCR候補　{r.ScratchEvidence}　差 {r.Contrast:F2}　帯域幅 {r.Breadth:F2}　冒頭 {r.Head:P0}　後半 {r.Tail:P0}"));
        }
        internal void Modify()
        {
            if(Row is not {Protected:false} r || historical)return;
            var tone=role.SelectedIndex>0?role.Text:r.Tone;
            int key=lane.SelectedIndex+1;
            if(key<1)return;
            if(role.SelectedIndex>0 && key==r.Lane && r.Pin==0 && new DrumMap.Voice(r.Id,tone,tone,"手動",0).Lane is >0 and var mapped)key=mapped;
            string Original(string s)=>s.Split("　元の案　").Last();
            var row=r with{Group=role.SelectedIndex>0?tone:r.Group,Choice=(Proposal)choice.SelectedIndex,Tone=tone,Lane=key,Manual=true,Code="manual",Reason="手動指定　元の案　"+Original(r.Reason),
                KeyCode="manual",KeyReason=$"手動設定 KEY{key} を優先　元の案　"+Original(r.KeyReason)};
            var rows=draft!.Report.Rows;
            rows[Array.IndexOf(rows,r)]=row;
            Render(r.Id);
        }
        bool preparing;
        void Stop()
        {
            preparing=false;revision++;sequence.Clear();clock.Stop();output.Stop();held.Clear();round=null;board.Visible=false;split.Visible=true;
            play.Text="この譜面を試奏";EnableActions();
        }
        internal async Task Listen()
        {
            if(Row is not {} row)return;
            Stop();
            sequence.Enqueue(row);
            if(groupListen.Checked)
                foreach(var r in draft!.Report.Rows.Where(r=>r.Id!=row.Id && r.Source==row.Source && r.Group==row.Group).Take(7))
                    sequence.Enqueue(r);
            await NextClip();
        }
        async Task NextClip()
        {
            var row=sequence.Dequeue();
            status.Text=$"試聴中　#{row.Id}　残り {sequence.Count} 音";
            try
            {
                var stem=tracks.Single(s=>s.Spec.Id==row.Source);
                var item=draft!.State.Candidates.Single(c=>c.Id==row.Id);
                var clip=ChartAssist.Preview(stem.Aligned!.Track,item,stem.Spec.Gain*(stem.Spec.Invert?-1:1));
                var data=PreviewAudio.PadClip(clip,.45f,1);
                await output.StartAsync(PreviewMode.Monitor,data,data.Extent,1,preparedClip:true);
            }
            catch(Exception ex){status.Text=ex.Message;}
        }
        ChartDraft Materialize()
        {
            if(Conflicts()>0)throw new InvalidOperationException("同時刻に同じKEYが重なっています。案のKEYを変更するか、保護中の譜面を確認してください。");
            return ChartBuilder.Materialize(draft!,raw,tracks);
        }
        internal async Task Play()
        {
            Stop();int token=revision;
            preparing=true;EnableActions();
            try
            {
                var options=draft!.Report.Options;
                int target=compare.SelectedIndex-1+ab.SelectedIndex;
                bool original=compare.SelectedIndex==0 && ab.SelectedIndex==0;
                var notes=owner.notes;
                if(!original && (compare.SelectedIndex==0 || target==options.Difficulty))
                {
                    if(!historical)notes=Materialize().Notes;
                }
                else if(!original)
                {
                    if(!alternatives.TryGetValue(target,out var other))
                    {
                        status.Text="比較する難易度の譜面を準備しています…";
                        var basis=draft;
                        other=await Task.Run(()=>ChartBuilder.Build(raw,tracks,basis.State,basis.Notes,basis.NextId,options with{Difficulty=target}));
                        if(token!=revision || IsDisposed)return;
                        alternatives[target]=other;
                    }
                    notes=ChartBuilder.Materialize(other,raw,tracks).Notes;
                }
                var levels=owner.applied.Levels;
                var length=owner.gameLength;
                int offset=owner.SectionOffset;
                var range=scope.SelectedIndex==0?raw.Extent:view;
                status.Text="試奏を準備しています…";
                change.Enabled=apply.Enabled=run.Enabled=play.Enabled=targets.Enabled=level.Enabled=policy.Enabled=false;
                var mix=await Task.Run(()=>{
                    var built=Reconstructor.BuildStems(raw,tracks,false,notes,levels);
                    return length?.Render(built,offset)??built;
                });
                if(token!=revision || IsDisposed)return;
                if(length!=null)range=new FrameRange(range.Start+offset-mix.GameOrigin,range.End+offset-mix.GameOrigin).Intersect(mix.Original.Extent);
                if(range.Length<=0)throw new InvalidOperationException("ゲーム範囲内を選択してください。");
                var game=new Practice(mix,range,false,.45f,true);
                preparing=false;round=board.Game=game;board.Frame=game.First;board.ClearJudgments();Array.Clear(board.Flash);
                split.Visible=false;board.Visible=true;board.Focus();play.Text="リトライ";EnableActions();
                status.Text=$"{ab.Text}　{game.Notes.Length} 音　アドリブ ON　｜　"+(game.Notes.Length>0?"停止で案に戻ります":original && notes.Length==0?"変更前は採用ノートがないため原曲だけが流れます。":"選択範囲にノートがありません。");
                if(await output.StartPracticeAsync(game) && token==revision)clock.Start();
            }
            catch(Exception ex){if(token==revision){Stop();status.Text=ex.Message;}}
        }
        internal Task Confirm()
        {
            Stop();
            try
            {
                Result=Materialize();
                status.Text="STEP 9 / 9　編集画面へ反映";
                DialogResult=DialogResult.OK;
            }
            catch(Exception ex){status.Text=ex.Message;}
            return Task.CompletedTask;
        }
        internal async Task<bool> HitFirst()
        {
            var note=round!.Notes[0].Note;
            for(int i=0;i<300 && board.Frame<note.Start;i++)await Task.Delay(20);
            OnKeyDown(new KeyEventArgs(owner.laneKeys[note.Lane-1]));
            return round!=null && round.Results.Any(h=>h.NoteId==note.Id && h.InputFrame!=null);
        }
        internal FrameRange? TrialRange=>round?.Range;
        internal bool Playing=>round!=null && output.Active;
    }
}
