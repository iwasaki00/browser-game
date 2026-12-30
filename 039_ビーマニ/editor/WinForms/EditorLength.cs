using NAudio.Wave;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    private GameLength? gameLength;
    private readonly Button lengthButton=ButtonFor("ゲーム用の曲尺を調整");
    private int SectionOffset=>sectionProject is {} p ? checked((int)p.Find(p.Active).Start) : 0;

    private void SetLength(GameLength? length)
    {
        if(gameLength==length) return;
        gameLength=length;
        if(sectionProject!=null) sectionProject=sectionProject with {GameLength=length};
        lastExport=null;
        lastPcm16=null;
    }

    private void ApplyLength(GameLength? length)
    {
        if(gameLength==length) return;
        RememberAssist();
        SetLength(length);
        RefreshAssist();
        SetStatus(length==null?"曲全体・フェードなしに戻しました。":$"ゲーム使用時間 {length.Frames/(double)original!.Rate:F3} 秒。テストプレイとWeb出力に反映します。");
    }

    private void OpenLength()
    {
        if(busy || original==null || assistPanel?.Busy==true)return;
        StopPlayback();
        assistPanel?.StopTrial();
        using var dialog=new LengthDialog(this);
        RememberWindow(dialog);
        if(dialog.ShowDialog(this)==DialogResult.OK) ApplyLength(dialog.Value);
    }

    private sealed class LengthDialog : Form
    {
        internal readonly NumericUpDown from,to,attack,release;
        internal readonly ComboBox curve=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=145};
        internal readonly CheckBox head=new(){Text="フェードイン",AutoSize=true},tail=new(){Text="フェードアウト",AutoSize=true};
        private readonly Button apply=ButtonFor("この曲尺を使用"), before=ButtonFor("原曲を試聴"), after=ButtonFor("▶ 調整後を試聴");
        internal readonly ComboBox region=new(){DropDownStyle=ComboBoxStyle.DropDownList,Width=140};
        private readonly Label summary=Heading(""), info=Info("",970);
        internal readonly LengthWave wave;
        internal readonly Button pause=ButtonFor("一時停止");
        internal readonly Label time=Heading("");
        private bool adjusted;
        private int playbackEnd;
        private string Stamp(int frame)
        {
            long ms=(long)Math.Round(frame*1000d/rate);
            return $"{ms/60000:00}:{ms/1000%60:00}.{ms%1000:000}";
        }
        private void ShowFrame(int at)
        {
            wave.CursorFrame=at;
            time.Text=adjusted ? $"調整後 {Stamp(at-wave.Range.Start)} / {Stamp(wave.Range.Frames)}　原曲位置 {Stamp(at)}"
                : $"原曲 {Stamp(at)} / {Stamp(total)}";
        }
        internal GameLength? Value;
        private readonly int rate,total,channels;
        private readonly (int Judge,int Cut,int Play,int Length,int Lane)[] events;
        private readonly AudioOutput player=new();
        private readonly System.Windows.Forms.Timer clock=new(){Interval=33};
        private readonly CancellationTokenSource cancel=new();
        private readonly Func<int,int,AudioTrack> read;
        private readonly float gain;
        internal bool Ready=>wave.Peaks!=null;
        internal bool Started=>player.Started;

        internal LengthDialog(EditorForm editor)
        {
            Icon=LabIcon.Current;
            Text="ゲーム用の曲尺を調整";
            StartPosition=FormStartPosition.CenterParent;
            AutoScaleMode=AutoScaleMode.Dpi;
            ClientSize=new(990,575);
            MinimumSize=new(690,490);
            BackColor=Color.FromArgb(245,248,252);
            ForeColor=Color.FromArgb(27,49,77);
            var section=editor.sectionProject?.Capture(editor.CaptureProject());
            var raw=editor.original!;
            rate=raw.Rate;
            channels=raw.Channels;
            total=checked((int)(section?.Original.Frames??raw.Frames));
            gain=Gain(editor.previewGain);
            events=section==null?editor.notes.Select(n=>(n.Start,n.Cut.Start,n.PlaybackStart,n.Length,n.Lane)).ToArray()
                :section.Sections.SelectMany(s=>s.State.Notes.Select(n=>((int)s.Start+n.Start,(int)s.Start+n.Cut.Start,(int)s.Start+n.PlaybackStart,n.Length,n.Lane))).ToArray();
            if(section?.DemoOriginal==true)raw=DemoAudio.Create().Original;
            var token=cancel.Token;
            read=section?.OriginalPath is string path ? (at,size)=>WaveFiles.ReadFrames(path,at,size,token)
                :(at,size)=>raw with {Samples=raw.Samples.AsSpan(at*channels,size*channels).ToArray()};
            var grid=editor.assist.Grid;
            wave=new(total,rate,editor.SectionOffset+grid.Origin,60d*rate/(double)editor.bpm.Value*grid.Meter.Pulse()*grid.Meter.Pulses());
            var saved=editor.gameLength??new(0,total);
            decimal Sec(int frame)=>frame/(decimal)rate;
            NumericUpDown Time(int frames)=>new(){Minimum=0,Maximum=Sec(total),Value=Sec(frames),DecimalPlaces=5,Increment=.01m,Width=112};
            from=Time(saved.Start);to=Time(saved.End);
            attack=Time(saved.FadeIn);release=Time(saved.FadeOut);
            head.Checked=saved.FadeIn>0;tail.Checked=saved.FadeOut>0;
            curve.Items.AddRange(["直線","緩やかなカーブ","急なカーブ"]);
            curve.SelectedIndex=(int)saved.Curve;
            region.Items.AddRange(["使用範囲全体","開始付近 5 秒","終了付近 5 秒","原曲全体"]);region.SelectedIndex=0;
            var layout=new TableLayoutPanel{Dock=DockStyle.Fill,Padding=new(16),ColumnCount=1,RowCount=7};
            layout.ColumnStyles.Add(new(SizeType.Percent,100));
            for(int i=0;i<7;i++)layout.RowStyles.Add(i==1?new(SizeType.Percent,100):new(SizeType.AutoSize));
            Controls.Add(layout);
            layout.Controls.Add(Buttons(Heading($"原曲  {Sec(total):F3} 秒"),summary),0,0);
            var scope=new Panel{Dock=DockStyle.Fill};
            var bar=new HScrollBar{Dock=DockStyle.Bottom,Maximum=total-1,SmallChange=Math.Max(1,rate/4)};
            scope.Controls.Add(wave);
            scope.Controls.Add(bar);
            layout.Controls.Add(scope,0,1);
            var plus=ButtonFor("＋");
            var minus=ButtonFor("－");
            var all=ButtonFor("全体表示");
            var factor=Info("1倍");
            plus.Click+=(_,_)=>wave.Magnify(wave.Zoom*2);
            minus.Click+=(_,_)=>wave.Magnify(wave.Zoom/2);
            all.Click+=(_,_)=>wave.Magnify(1);
            bar.Scroll+=(_,e)=>wave.ScrollTo(e.NewValue);
            wave.ViewChanged+=()=>{
                bar.Value=wave.First;
                bar.LargeChange=wave.Window;
                bar.Enabled=minus.Enabled=wave.Zoom>1;
                plus.Enabled=wave.Zoom<16;
                factor.Text=$"{wave.Zoom}倍";
            };
            wave.Magnify(1);
            var reset=ButtonFor("曲全体に戻す");
            layout.Controls.Add(Buttons(Info("開始（秒）"),from,Info("終了（秒）"),to,reset,Info("波形の両端のマーカーをドラッグできます。",360)),0,2);
            layout.Controls.Add(Buttons(head,attack,tail,release,Info("秒　／　カーブ"),curve),0,3);
            layout.Controls.Add(info,0,4);
            var stop=ButtonFor("■ 停止");
            var back=ButtonFor("キャンセル");back.DialogResult=DialogResult.Cancel;
            layout.Controls.Add(Buttons(region,before,after,pause,stop,apply,back),0,5);
            layout.Controls.Add(Buttons(minus,factor,plus,all,Info("Ctrl＋ホイールで拡大・縮小"),time),0,6);
            CancelButton=back;
            apply.BackColor=Color.Honeydew;apply.DialogResult=DialogResult.OK;
            foreach(var n in new[]{from,to,attack,release})n.ValueChanged+=(_,_)=>UpdateRange();
            head.CheckedChanged+=(_,_)=>{if(head.Checked && attack.Value==0)attack.Value=Math.Min(.5m,Sec(total));UpdateRange();};
            tail.CheckedChanged+=(_,_)=>{if(tail.Checked && release.Value==0)release.Value=Math.Min(3,Sec(total));UpdateRange();};
            curve.SelectedIndexChanged+=(_,_)=>UpdateRange();
            wave.DragFrame+=(left,frame)=>{if(left)from.Value=Sec(frame);else to.Value=Sec(frame);};
            reset.Click+=(_,_)=>{from.Value=0;to.Value=Sec(total);head.Checked=tail.Checked=false;curve.SelectedIndex=0;};
            before.Click+=async (_,_)=>await Listen(false);
            after.Click+=async (_,_)=>await Listen(true);
            region.SelectedIndexChanged+=(_,_)=>UpdateRange();
            stop.Click+=(_,_)=>Stop();
            pause.Click+=(_,_)=>{
                try{
                    player.TogglePause();
                    pause.Text=player.Paused?"再開":"一時停止";
                    clock.Enabled=!player.Paused;
                    if(player.Frame is int at)ShowFrame(at);
                }catch(Exception ex){Stop();info.Text=ex.Message;}
            };
            clock.Tick+=(_,_)=>{try{if(player.Frame is int at)ShowFrame(at);}catch(Exception ex){Stop();info.Text=ex.Message;}};
            player.Ended+=(error,_)=>{Stop();if(error!=null)info.Text=error.Message;else ShowFrame(playbackEnd);};
            Shown+=async (_,_)=>{
                try
                {
                    var peaks=await Task.Run(()=>{
                        var result=new float[Math.Min(total,65536)];
                        for(int at=0;at<total;at+=rate*4)
                        {
                            token.ThrowIfCancellationRequested();
                            var block=read(at,Math.Min(rate*4,total-at));
                            for(int i=0;i<block.Frames;i++)
                            {
                                int k=(int)((long)(at+i)*result.Length/total);
                                for(int c=0;c<channels;c++) result[k]=Math.Max(result[k],Math.Abs(block.Samples[i*channels+c]));
                            }
                        }
                        return result;
                    });
                    if(!token.IsCancellationRequested){wave.Peaks=peaks;wave.Invalidate();}
                }
                catch(Exception ex){if(!token.IsCancellationRequested)info.Text=ex.Message;}
            };
            UpdateRange();
        }

        private void UpdateRange()
        {
            Stop();
            int Frames(NumericUpDown n)=>(int)Math.Round(n.Value*rate);
            attack.Enabled=head.Checked;release.Enabled=tail.Checked;
            var length=new GameLength(Frames(from),Frames(to),head.Checked?Frames(attack):0,tail.Checked?Frames(release):0,(FadeCurve)curve.SelectedIndex);
            wave.Range=length;wave.Invalidate();
            summary.Text=$"ゲーム使用時間   {Math.Max(0,length.Frames)/(double)rate:F3} 秒";
            try
            {
                Value=length.Checked(total);
                var kept=events.Where(n=>n.Judge>=length.Start && n.Judge<length.End).ToArray();
                int cut=kept.Count(n=>Math.Min(n.Cut,n.Play)<length.Start || Math.Max(n.Cut,n.Play)+n.Length>length.End);
                int stacked=kept.GroupBy(n=>(n.Judge,n.Lane)).Count(group=>group.Count()>1);
                int outside=kept.Count(n=>Math.Min(n.Cut,n.Play)+n.Length<=length.Start || Math.Max(n.Cut,n.Play)>=length.End);
                info.Text=$"使用 {kept.Length} 件　範囲外 {events.Length-kept.Length} 件"+
                    (stacked>0?$"　同じキーの同時判定 {stacked} 組（1回の入力でまとめて発音）":"")+
                    (cut>0?$"　境界でキー音を短縮します（{cut} 件）。":"")+
                    (outside>0?" 発音が範囲外のため、範囲を広げてください。":"");
                info.ForeColor=cut+stacked>0?Color.DarkRed:Color.DarkSlateBlue;
                apply.Enabled=outside==0;
                before.Enabled=true; after.Enabled=region.SelectedIndex!=3;
            }
            catch(InvalidDataException ex)
            {
                info.Text=ex.Message;info.ForeColor=Color.Firebrick;
                apply.Enabled=before.Enabled=after.Enabled=false;
            }
        }
        private void Stop(){clock.Stop();player.Stop();wave.CursorFrame=null;pause.Enabled=false;pause.Text="一時停止";time.Text="停止中";}
        internal async Task Listen(bool edited)
        {
            Stop();
            adjusted=edited;
            var range=region.SelectedIndex==3 && !edited ? new GameLength(0,total):wave.Range;
            int first=region.SelectedIndex==2?Math.Max(range.Start,range.End-rate*5):range.Start;
            int end=region.SelectedIndex==1?Math.Min(range.End,first+rate*5):range.End;
            try
            {
                var source=new LengthStream(rate,channels,read,first,end,edited?range:null,gain);
                playbackEnd=end;
                ShowFrame(first);
                if(await player.StartLengthAsync(source,new(first,end))){pause.Enabled=true;clock.Start();}
            }
            catch(Exception ex){if(!IsDisposed)info.Text=ex.Message;}
        }
        protected override void Dispose(bool disposing)
        {
            if(disposing && !IsDisposed){Stop();cancel.Cancel();cancel.Dispose();clock.Dispose();player.Dispose();}
            base.Dispose(disposing);
        }
    }

    private sealed class LengthStream(int rate,int channels,Func<int,int,AudioTrack> read,int first,int end,GameLength? range,float level):ISampleProvider
    {
        public WaveFormat WaveFormat {get;}=WaveFormat.CreateIeeeFloatWaveFormat(rate,channels);
        private int at=first,index;
        private float[] buffer=[];
        public int Read(float[] output,int offset,int count)
        {
            int done=0;
            while(done+channels<=count && at<end)
            {
                if(index==buffer.Length){buffer=read(at,Math.Min(rate,end-at)).Samples;index=0;}
                float gain=level*(range?.Gain(at)??1);
                for(int c=0;c<channels;c++) output[offset+done++]=Math.Clamp(buffer[index++]*gain,-1,1);
                at++;
            }
            return done;
        }
    }
}
