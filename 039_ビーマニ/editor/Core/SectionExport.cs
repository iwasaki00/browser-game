namespace RhythmAudioLab;

public static class SectionExport
{
    public sealed record Item(SectionMetadata Section, ExportResult Package);

    public static Item[] Write(string parent, SectionProject project, IReadOnlyList<Guid> selection, SectionAudioCache cache,
        IProgress<string>? progress = null, CancellationToken token = default)
    {
        var sections = selection.Select(project.Find).ToArray();
        if(project.GameLength is {} window)
        {
            sections=sections.Where(s=>s.State.Notes.Any(n=>s.ToOriginal(n.Start)>=window.Start && s.ToOriginal(n.Start)<window.End)).ToArray();
            if(sections.Length==0) throw new InvalidDataException("選んだ区間のゲーム使用範囲内に採用ノートがありません。");
        }
        if (sections.Length == 0 || sections.Any(section => section.State.Notes.Length == 0))
            throw new InvalidDataException("書き出す全区間にノートを1件以上配置してください。");
        var folder = Path.Combine(parent, $"section-packages-{Guid.NewGuid():N}");
        var results = new List<Item>();
        Directory.CreateDirectory(folder);
        try
        {
            foreach (var section in sections)
            {
                token.ThrowIfCancellationRequested();
                progress?.Report($"{results.Count + 1}/{sections.Length}　{section.Name} を再構成しています。");
                var (audio, stems) = cache.Load(project, section, token: token);
                var state = section.State;
                var mix = Reconstructor.BuildStems(audio, stems, state.UseFullMix, state.Notes, state.Levels);
                var name = $"{state.Title.Trim()} / {section.Name}";
                var metadata = project.Metadata(section);
                if (project.GameLength is { } game)
                {
                    mix = game.Render(mix,checked((int)section.Start));
                    metadata = game.Trim(metadata);
                }
                var package = ChartExport.Write(folder, name[..Math.Min(200, name.Length)], state.Bpm, mix,
                    stems.Select(stem => stem.Spec).ToArray(), true, metadata, token);
                results.Add(new(metadata, package));
            }
            StudyJson.Save(Path.Combine(folder, "sections.json"), results.Select(result => new
            { result.Section, Folder = Path.GetFileName(result.Package.Path), result.Package.Verification }).ToArray());
        }
        catch (OperationCanceledException error) { throw new OperationCanceledException($"中止しました。完了済みの出力先: {folder}", error, token); }
        catch (Exception error) { throw new IOException($"区間の書き出しを完了できませんでした。出力先: {folder}\n{error.Message}", error); }
        return results.ToArray();
    }
}
