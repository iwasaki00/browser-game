using System.Diagnostics;

namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    const string TransferTip="公開曲は「GitHub Pages用に準備…」から登録できます。手元のZIPはプレイヤーの「曲ZIPを読み込む」で選んでください。";

    private sealed class WebExportDialog : Form
    {
        private readonly RadioButton zip=Option("曲ZIP　（おすすめ）");
        private readonly RadioButton folder=Option("曲フォルダ");
        private readonly RadioButton both=Option("ZIPとフォルダの両方");
        private readonly TextBox destination=new(){Dock=DockStyle.Fill,ReadOnly=true};
        private static RadioButton Option(string text)=>new(){Text=text,AutoSize=true,Margin=new(6,8,8,8)};
        internal string Destination=>destination.Text;
        internal WebFormat Format=>zip.Checked?WebFormat.Zip:folder.Checked?WebFormat.Folder:WebFormat.Both;
        internal WebExportDialog(string title)
        {
            Text="Webプレイ用に書き出し";
            StartPosition=FormStartPosition.CenterParent;
            AutoScaleMode=AutoScaleMode.Dpi;
            ClientSize=new(584,312);
            MinimizeBox=MaximizeBox=false;
            FormBorderStyle=FormBorderStyle.FixedDialog;
            var root=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=7,Padding=new(16),AutoScroll=true};
            root.ColumnStyles.Add(new(SizeType.Percent,100));
            root.Controls.Add(new Label{Text=title,AutoEllipsis=true,Font=new Font(Font,FontStyle.Bold),Dock=DockStyle.Top,Height=32,ForeColor=Color.MidnightBlue,UseMnemonic=false});
            root.Controls.Add(Buttons(zip,folder,both));
            var info=new Label{Dock=DockStyle.Top,Height=46};
            void Describe()=>info.Text=zip.Checked?"譜面と音声を1つのZIPにまとめます。展開せずにプレイヤーへ読み込めます。":
                folder.Checked?"譜面と音声を曲ごとのフォルダに保存します。Web演奏ログを編集画面で分析するときにも使えます。":
                "同じ譜面と音声で、転送用のZIPとPCでの確認に使えるフォルダを作成します。";
            foreach(var item in new[]{zip,folder,both})item.CheckedChanged+=(_,_)=>Describe();
            zip.Checked=true;
            root.Controls.Add(info);
            root.Controls.Add(new Label{Text="保存先　新しい名前で作成します",AutoSize=true});
            var browse=ButtonFor("参照…");
            var path=new TableLayoutPanel{AutoSize=true,ColumnCount=2,Dock=DockStyle.Fill};
            path.ColumnStyles.Add(new(SizeType.Percent,100));
            path.ColumnStyles.Add(new(SizeType.AutoSize));
            destination.Text=Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            path.Controls.Add(destination);
            path.Controls.Add(browse);
            root.Controls.Add(path);
            browse.Click+=(_,_)=>{
                using var picker=new FolderBrowserDialog{Description="曲データの保存先を選択",UseDescriptionForTitle=true,SelectedPath=Destination};
                if(picker.ShowDialog(this)==DialogResult.OK)destination.Text=picker.SelectedPath;
            };
            root.Controls.Add(new Label{Text=TransferTip,BackColor=Color.AliceBlue,Padding=new(8),Dock=DockStyle.Top,Height=65});
            var go=ButtonFor("書き出す");
            go.BackColor=Color.Honeydew;
            go.Click+=(_,_)=>{
                if(Directory.Exists(Destination))DialogResult=DialogResult.OK;
                else browse.PerformClick();
            };
            var cancel=ButtonFor("キャンセル");
            cancel.DialogResult=DialogResult.Cancel;
            CancelButton=cancel;
            AcceptButton=go;
            var actions=Buttons(cancel,go);
            actions.FlowDirection=FlowDirection.RightToLeft;
            root.Controls.Add(actions);
            Controls.Add(root);
        }
    }

    private Form ExportComplete(WebFiles files)
    {
        var result=new Form{Text="Web用の曲データを書き出しました",StartPosition=FormStartPosition.CenterParent,
            ClientSize=new(640,files.Zip == null ? 260 : 318),AutoScaleMode=AutoScaleMode.Dpi,MinimizeBox=false,MaximizeBox=false,FormBorderStyle=FormBorderStyle.FixedDialog};
        var list=new TextBox{ReadOnly=true,Multiline=true,ScrollBars=ScrollBars.Vertical,Dock=DockStyle.Fill,TabStop=false,
            Text=string.Join("\r\n\r\n",new[]{files.Zip,files.Folder}.OfType<string>())};
        var hint=new Label{Dock=DockStyle.Top,Height=66,Padding=new(10),BackColor=Color.AliceBlue,
            Text=files.Zip==null?"Webプレイヤーで「曲フォルダを読み込む」を押し、下のフォルダを選択してください。":TransferTip};
        var play=ButtonFor("プレイヤーで開く");
        play.Click+=(_,_)=>OpenLocalPlayer();
        var open=ButtonFor("出力先を開く");
        var locate=ButtonFor("ZIPファイルの場所を表示");
        locate.Visible=files.Zip!=null;
        void Launch(ProcessStartInfo start)
        {
            try{Process.Start(start);}
            catch(Exception ex){MessageBox.Show(result,ex.Message,"場所を開けません");}
        }
        open.Click+=(_,_)=>Launch(new(Path.GetDirectoryName(files.Package)!){UseShellExecute=true});
        locate.Click+=(_,_)=>Launch(new(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe"),
            $"/select,\"{files.Zip}\""){UseShellExecute=true});
        var close=ButtonFor("閉じる");
        close.DialogResult=DialogResult.OK;
        result.CancelButton=close;
        var actions=Buttons(play,open,locate,close);
        actions.Dock=DockStyle.Bottom;
        result.Padding=new(14);
        result.Controls.AddRange([list,hint,actions]);
        if (files.Zip is { } archive)
        {
            var prepare = ButtonFor("GitHub Pages用に準備…");
            prepare.Click += (_,_) =>
            {
                using var dialog = new PagesDialog(archive);
                dialog.ShowDialog(result);
            };
            var publish = Buttons(prepare, Info("公開用の曲一覧とZIPをPCに作成します。", 345));
            publish.Dock = DockStyle.Bottom;
            result.Controls.Add(publish);
        }
        return result;
    }

    private async Task DeliverSongAsync(string parent, WebFormat format)
    {
        WebFiles? files=null;
        await WorkAsync("Web用の譜面・音声を書き出しています。",async ()=>
        {
            var generate=PrepareExport(true);
            await WithSectionProgressAsync("Webプレイ用に書き出し",async (progress,token)=>
            {
                var output=await Task.Run(()=>WebOutput.Write(parent,format,dir=>{
                    progress.Report("曲フォルダを作成し、背景・キー音を検証しています。");
                    var data=generate(dir,token);
                    progress.Report(format==WebFormat.Folder?"参照を確認しています。":"ZIPを作成し、展開内容を照合しています。");
                    return data;
                },r=>r.Path,token),token);
                files=output.Files;
                lastExport=output.Result with{Path=files.Package};
                lastPcm16=lastExport.Verification;
                OnDelivered(files);
            });
            SetStatus($"書き出し完了　{lastExport!.Notes} ノート　共通ゲイン {lastExport.Gain:P1}　曲外で省略 {lastExport.OmittedNotes} 件");
        });
        if(files!=null)
        {
            using var result=ExportComplete(files);
            result.ShowDialog(this);
        }
        else if(status.Text.Contains("上限") || status.Text.Contains("曲フォルダ"))
            MessageBox.Show(this,status.Text,"書き出しを確認してください",MessageBoxButtons.OK,MessageBoxIcon.Information);
    }

    private void OnDelivered(WebFiles files)
    {
        workflow=workflow.Advance(WorkflowStep.Exported);
        exportedVersion=CurrentVersion;
        if(tutorial!=null)MarkTutorialExport(files.Package);
    }

    private static bool Delivered(string package)=>File.Exists(Path.Combine(package,"song.json")) ||
        package.EndsWith(".zip",StringComparison.OrdinalIgnoreCase) && File.Exists(package);
}
