namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    // Run on an isolated working copy of the four-stem fixture, never on the user's active project.
    internal async Task PolishTestAsync(string folder)
    {
        string At(string name)=>Path.Combine(folder,name);
        var checks=new List<string>();
        void Check(bool ok,string name)
        {
            if(!ok)throw new InvalidOperationException(name+" / "+status.Text);
            checks.Add(name);
            StudyJson.Save(At("zip-checks.json"),checks);
        }
        Size=new(1366,768);
        testProjectPicker=_=>null;
        var input=At("../v952c/saved.ralproj.json");
        var copy=At("input.ralproj.json");
        File.Copy(input,copy);
        await RestoreProjectAsync(copy);
        RememberProject(copy);
        ShowAssistPanel(stemId:stems[0].Spec.Id,vertical:true);
        await Task.Delay(240);
        var originals=stems.Select(s=>s.Spec.Path!).Concat([originalPath!,input,copy]).ToDictionary(p=>p,WebReplay.Fingerprint);
        Check(stems.Length==4 && original!=null && notes.Length>0,"4音源プロジェクトのコピーを復元");

        // Capture only these application windows, without desktop content or audio.
        using var capture=new System.Windows.Forms.Timer{Interval=150};
        var frames=Directory.CreateDirectory(At("frames"));
        int frame=0;
        capture.Tick+=(_,_)=>{
            if(frame>=200)return;
            using var img=new Bitmap(Width,Height);
            DrawToBitmap(img,new Rectangle(Point.Empty,Size));
            if(ActiveForm is {Visible:true} front && front!=this && front.Owner==this)
            {
                using var child=new Bitmap(front.Width,front.Height);
                front.DrawToBitmap(child,new Rectangle(Point.Empty,front.Size));
                using var g=Graphics.FromImage(img);
                g.DrawImageUnscaled(child,(Width-child.Width)/2,(Height-child.Height)/2);
            }
            img.Save(Path.Combine(frames.FullName,$"f{frame++:000}.jpg"),System.Drawing.Imaging.ImageFormat.Jpeg);
        };
        capture.Start();
        await StemPreviewTestAsync(folder);
        await QuickStateTestAsync(folder);
        await ComparisonTestAsync(folder);

        song.Text="日本語の曲 テスト";
        using(var picker=new WebExportDialog(song.Text))
        {
            picker.Show(this);
            await Task.Delay(500);
            Check(picker.Format==WebFormat.Zip,"初期形式は曲ZIP");
            CaptureControl(picker,At("zip-options.png"));
            picker.Close();
        }
        capture.Stop();
        var generate=PrepareExport(true);
        var output=await Task.Run(()=>WebOutput.Write(folder,WebFormat.Both,dir=>generate(dir,default),r=>r.Path));
        var files=output.Files;
        Check(Directory.Exists(files.Folder) && File.Exists(files.Zip) && Path.GetFileName(files.Zip)!.StartsWith(song.Text),"日本語名の曲ZIPと曲フォルダ");
        var restored=await Task.Run(()=>WebOutput.WithFolder(files.Zip!,dir=>PlayerPackage.ReadAndValidate(dir)));
        Check(restored.Title==song.Text && restored.Notes.Length==output.Result.Notes,"ZIP読み戻しで曲名とノート数一致");
        using(var complete=ExportComplete(files))
        {
            complete.Show(this);
            capture.Start();
            await Task.Delay(900);
            CaptureControl(complete,At("zip-done.png"));
            capture.Stop();
            complete.Close();
        }
        var normal=await Task.Run(()=>WebOutput.Write(folder,WebFormat.Folder,dir=>generate(dir,default),r=>r.Path));
        Check(normal.Files.Zip==null && File.Exists(Path.Combine(normal.Files.Folder!,"chart.json")),"曲フォルダのみ");
        var project=SectionProject.Read(At("../v953d/long-v3.json"));
        var split=await Task.Run(()=>WebOutput.Write(folder,WebFormat.Zip,dir=>FullSong.Write(dir,project,new(),true),r=>r.Path));
        Check(split.Files.Folder==null && File.Exists(split.Files.Zip) && split.Result.Chunks==10,"分割背景の全曲v3をZIPだけに出力");
        const int m=1024*1024;
        WebOutput.CheckLimits(2200,165*m,40*m,165*m,m);
        Check(true,"ZIP各上限の境界値");
        foreach(var (n,size,max,packed,dir) in new[]{(2201,1,1,1,1),(1,165*m+1,1,1,1),(1,1,40*m+1,1,1),(1,1,1,165*m+1,1),(1,1,1,1,m+1)})
        {
            bool blocked=false;
            try{WebOutput.CheckLimits(n,size,max,packed,dir);}
            catch(InvalidDataException error){blocked=error.Message.Contains("曲フォルダ");}
            Check(blocked,$"ZIP上限超過の拒否・案内 {n}/{size}/{max}/{packed}/{dir}");
        }
        int before=Directory.GetFiles(folder,"*.zip").Length;
        bool failed=false;
        try{ WebOutput.Write(folder,WebFormat.Zip,dir=>Directory.CreateDirectory(Path.Combine(dir,"bad")).FullName,d=>d); }
        catch(Exception ex) when(ex is IOException or InvalidDataException or ArgumentException){failed=true;}
        Check(failed && before==Directory.GetFiles(folder,"*.zip").Length && !Directory.EnumerateDirectories(folder,".ral-*").Any(),"参照不足で未完成ZIPを残さない");
        Check(originals.All(pair=>WebReplay.Fingerprint(pair.Key)==pair.Value),"元WAV・プロジェクトの変更なし");
    }
}
