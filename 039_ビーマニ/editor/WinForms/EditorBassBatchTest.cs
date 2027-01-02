namespace RhythmAudioLab.Editor;

internal sealed partial class EditorForm
{
    sealed partial class BassBatch
    {
        internal async Task Exercise(string dir,int[] ids,Action<bool,string> check)
        {
            void Shot(string name){Refresh();CaptureControl(this,Path.Combine(dir,name+".png"));}
            check(!commit.Enabled && CheckedRows.Length==0,"empty selection");
            filter.SelectedIndex=1;
            Shot("list");
            foreach(int id in ids)
            {
                var row=grid.Rows.Cast<DataGridViewRow>().Single(x=>((BassRepair)x.Tag!).Item.Id==id);
                grid.CurrentCell=row.Cells[0];Toggle(Current!);Shot("check-"+id);
            }
            filter.SelectedIndex=6;
            check(grid.RowCount==ids.Length && commit.Enabled,"selected filter");
            grid.CurrentCell=grid.Rows.Cast<DataGridViewRow>().Single(x=>((BassRepair)x.Tag!).Item.Id==ids[0]).Cells[0];
            for(int i=0;i<2;i++)
            {
                compare.SelectedIndex=i;
                Shot(i==0?"current":"proposal");
                var msg=new Message();
                ProcessCmdKey(ref msg,Keys.F11);
                check(await lastPreview!,"F11 "+compare.Text);
                await Task.Delay(520);
            }
            bool protectedOk=false;
            Confirm((dlg,ok,unlock)=>{
                protectedOk=CheckedRows.Any(r=>r.Manual)?unlock!=null && !ok.Enabled:unlock==null && ok.Enabled;
                dlg.Refresh();CaptureControl(dlg,Path.Combine(dir,"confirm.png"));
                if(unlock!=null)unlock.Checked=true;
                ok.PerformClick();
            });
            check(protectedOk && DialogResult==DialogResult.OK,"confirmation manual guard");
        }
    }

    internal async Task BatchTestAsync(string folder)
    {
        void Log(string line)=>File.AppendAllText(Path.Combine(folder,"events.txt"),line+Environment.NewLine);
        void Check(bool ok,string msg){if(!ok)throw new Exception(msg);Log("PASS "+msg);}
        inspectImport=f=>f.DialogResult=DialogResult.OK;
        foreach(bool legacy in new[]{false,true})
        {
            var dir=Directory.CreateDirectory(Path.Combine(folder,legacy?"legacy":"latest")).FullName;
            string At(string name)=>Path.Combine(dir,name);
            var path=legacy?Path.GetFullPath(".artifacts/lab17/verified/copy.ralproj.json"):Environment.GetEnvironmentVariable("RAL_ONSET_PROJECT")!;
            var project=StudyJson.ReadProject(path);
            var files=project.Stems!.Select(s=>StudyJson.ResolvePath(path,s.Path)!).Append(StudyJson.ResolvePath(path,project.OriginalPath)!).Append(path).ToArray();
            var hashes=files.Select(WebReplay.Fingerprint).ToArray();
            File.WriteAllLines(At("before.txt"),hashes);
            await RestoreProjectAsync(path);
            var stem=stems.Single(s=>OnsetReview.CategoryFor(s.Spec)=="ベース");
            var t=stem.Aligned!.Track;
            BassRepair[] Rows()=>BassRepair.List(assist,stem);
            void Stats(string label)
            {
                var list=Rows();var four=list.Single(r=>r.Item.Id==4);
                Log($"{label} {stem.Spec.Id} #4 {four.Key} {four.State} id={four.Item.ChartNoteId} end={four.Item.Cut.End} manual={four.Manual} N={list.Length} adopted={list.Count(x=>x.Adopted)} over={list.Count(x=>x.OverMs>0)} adoptedOver={list.Count(x=>x.Adopted && x.OverMs>0)} eligible={list.Count(x=>x.Allowed)} protected={list.Count(x=>x.Manual)} reviews={list.Count(x=>x.Review.StartsWith("要確認"))}");
            }
            Stats("saved");
            var a=Rows().Single(r=>r.Item.Id==4);
            Check(!a.Allowed && a.Manual && a.Item.Cut.End==134199,"no double shortening");
            if(legacy)
            {
                await ApplyLabAsync(a.Item with{Cut=new(a.Item.Cut.Start,141890),Overlap=true},stem.Aligned);
                Stats("restored old end in memory");
                Check(Rows().Single(r=>r.Item.Id==4).Boundary==134199,"seam #4");
            }
            var rows=Rows();
            File.WriteAllLines(At("rows.tsv"),new[]{"id\tlane\tstatus\tchartId\tstart\tonset\tend\tnext\tproposal\tguard\treview"}.Concat(rows.Select(r=>$"{r.Item.Id}\t{r.Item.Lane}\t{r.State}\t{r.Item.ChartNoteId}\t{r.Item.Cut.Start}\t{r.Item.Onset}\t{r.Item.Cut.End}\t{r.Next?.Onset}\t{r.Boundary}\t{r.Guard}\t{r.Review}")));
            int[] ids=legacy?[4,2,6]:[2,6,8];
            var before=assist;
            var oldNotes=notes;
            using var ui=new BassBatch(this,stem,rows,true);
            Exception? error=null;
            ui.Shown+=async(_,_)=>{try{await ui.Exercise(dir,ids,Check);}catch(Exception e){error=e;}finally{ui.Close();}};
            ui.ShowDialog(this);
            if(error!=null)throw error;
            var changes=ui.CheckedRows;
            Check(before==assist && changes.Length==ids.Length,"diagnosis non-mutating");
            var invalid=changes[^1] with{Item=changes[^1].Item with{Lane=99}};
            bool failed=false;
            try{BassRepair.Stage(assist,notes,stem,[changes[0],invalid]);}catch(InvalidOperationException){failed=true;}
            Check(failed && before==assist && notes.SequenceEqual(oldNotes),"stale batch refused");
            var bank=new TailBank(original!,stem,mix!,applied.Levels,[]);
            var drafts=changes.Select(r=>r.Recut()).ToArray();
            var expected=drafts.ToDictionary(n=>n.Id,n=>bank.Key(n,drafts));
            foreach(var r in changes)
            {
                var b=ResolveNote(r.Item,r.Item.ChartNoteId)!.Clip;
                var c=expected[r.Item.Id];
                WaveFiles.WritePcm16(At($"{r.Item.Id}-B.wav"),b,1);
                WaveFiles.WritePcm16(At($"{r.Item.Id}-C.wav"),c,1);
                Check(c.Frames<b.Frames && AfterAttack(r,b)>0 && AfterAttack(r,c)==0 && r.Next!.Cut.Start<=r.Boundary+441 &&
                    Math.Abs(c.Samples[^1])<.001,$"#{r.Item.Id} {b.Frames}->{c.Frames} attack {AfterAttack(r,b):F7}->0, tail {c.Samples[^1]:G4}");
            }
            Log(await CommitBassAsync(stem,rows,changes,dir));
            Stats("after");
            NoteAudition Actual(int id){var n=assist.Candidates.Single(x=>x.Id==id);return ResolveNote(n,n.ChartNoteId)!;}
            void Verify()
            {
                Check(assist.Candidates.SequenceEqual(before.Candidates.Select(n=>drafts.FirstOrDefault(x=>x.Id==n.Id)??n)),"only checked cuts changed");
                Check(ids.All(id=>Actual(id).Clip.Samples.SequenceEqual(expected[id].Samples)),"exact PCM of all C");
            }
            Verify();
            await TravelAssistAsync(true);
            Check(assist.Candidates.SequenceEqual(before.Candidates) && notes.SequenceEqual(oldNotes),"one undo");
            await TravelAssistAsync(false);Verify();
            var save=At("copy.ralproj.json");
            StudyJson.Save(save,StudyJson.RelativePaths(save,CaptureProject()));
            await RestoreProjectAsync(save);
            Verify();
            ShowAssistPanel(stemId:stem.Spec.Id,vertical:true);
            var current=Actual(ids[0]);
            await assistPanel!.CheckLabF11(PreviewAudio.PadClip(current.Clip,current.Gain(true),1),At("F11.wav"),Check,ids[0]);
            Refresh();CaptureControl(this,At("editor.png"));
            if(legacy)
            {
                var range=new FrameRange(t.FramesFromMs(2300),t.FramesFromMs(4200));
                double err=mix!.Compare(range).MaxAbsoluteError;
                Check(err<.00001,$"reconstruction {err:G6}");
                var reduced=new GameLength(range.Start,range.End).Render(mix!);
                var result=WebOutput.Write(dir,WebFormat.Zip,root=>ChartExport.Write(root,"batch",project.Bpm,reduced,forPlayer:true),r=>r.Path);
                WebOutput.WithFolder(result.Files.Zip!,root=>{
                    var pkg=PlayerPackage.ReadAndValidate(root);
                    foreach(var n in drafts)
                    {
                        var note=pkg.Notes.Single(z=>z.Id==n.ChartNoteId);
                        var pcm=WaveFiles.Read(Path.Combine(root,pkg.KeySounds.Single(k=>k.Id==note.KeySoundId).File));
                        var item=expected[n.Id];
                        double diff=pcm.Samples.Zip(item.Samples,(x,y)=>Math.Abs(x-y*result.Result.Gain)).Max();
                        Check(diff<=.5001/32768 && pcm.Frames==item.Frames,$"#{n.Id} ZIP frames={pcm.Frames} maxError={diff:G5}");
                    }
                    return true;
                });
            }
            File.WriteAllLines(At("after.txt"),files.Select(WebReplay.Fingerprint));
            Check(hashes.SequenceEqual(files.Select(WebReplay.Fingerprint)),"source hashes");
        }
    }
}
