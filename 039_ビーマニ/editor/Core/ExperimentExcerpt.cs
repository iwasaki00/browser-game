using System.Text.Json;
using NAudio.Wave;

namespace RhythmAudioLab;

public static class ExperimentExcerpt
{
    public sealed record Source(string InputPath, string File, int SampleRate, long StartSample, int Frames);
    public sealed record Result(string Folder, Source[] Sources)
    {
        public string Original => Path.Combine(Folder, Sources[0].File);
        public string[] Stems => Sources.Skip(1).Select(source => Path.Combine(Folder, source.File)).ToArray();
    }

    public static Result Write(string parent, string original, IEnumerable<string> stems, decimal startSeconds, int seconds)
    {
        if (startSeconds is < 0 or > 100_000 || seconds is < 15 or > 30)
            throw new ArgumentOutOfRangeException(nameof(seconds), "開始秒と15～30秒の長さを指定してください。");
        var paths = new[] { original }.Concat(stems).Select(Path.GetFullPath).ToArray();
        if (paths.Length > StemLibrary.MaxStems + 1 || paths.Distinct(StringComparer.OrdinalIgnoreCase).Count() != paths.Length)
            throw new InvalidDataException($"原曲と異なる分離WAVを最大{StemLibrary.MaxStems}個選んでください。同じファイルは一度だけ選べます。");
        var folder = Path.Combine(parent, $"experiment-{Guid.NewGuid():N}");
        var sources = new List<Source>();
        var created = new List<string>();
        var buffer = new byte[64 * 1024];
        Directory.CreateDirectory(folder);
        try
        {
            for (var index = 0; index < paths.Length; index++)
            {
                var path = paths[index];
                var name = $"{index:D2}-{Path.GetFileName(path)}";
                try
                {
                    using var reader = WaveFiles.Open(path);
                    var format = WaveFiles.ValidateFormat(reader);
                    var start = checked((long)Math.Round(startSeconds * format.SampleRate, MidpointRounding.AwayFromZero));
                    var frames = seconds * format.SampleRate;
                    var block = format.BlockAlign;
                    if (start + frames > reader.Length / block)
                        throw new InvalidDataException("指定区間の末尾まで音声がありません。全WAVが揃う開始秒・長さに変更してください。");
                    reader.Position = start * block;
                    var output = Path.Combine(folder, name);
                    using var stream = new FileStream(output, FileMode.CreateNew, FileAccess.Write);
                    created.Add(output);
                    using var writer = new WaveFileWriter(stream, format);
                    for (var remaining = frames * block; remaining > 0;)
                    {
                        var count = reader.Read(buffer, 0, Math.Min(remaining, buffer.Length / block * block));
                        if (count <= 0) throw new EndOfStreamException("WAVが途中で切れています。元のソフトから再出力してください。");
                        writer.Write(buffer, 0, count);
                        remaining -= count;
                    }
                    sources.Add(new(path, name, format.SampleRate, start, frames));
                }
                catch (Exception error) when (error is IOException or FormatException or NotSupportedException or InvalidDataException)
                {
                    throw new InvalidDataException($"{Path.GetFileName(path)}：{error.Message}", error);
                }
            }
            var manifest = Path.Combine(folder, "excerpt.json");
            using (var stream = new FileStream(manifest, FileMode.CreateNew, FileAccess.Write))
            {
                created.Add(manifest);
                JsonSerializer.Serialize(stream, new { startSeconds, seconds, sources }, new JsonSerializerOptions { WriteIndented = true });
            }
            return new(folder, sources.ToArray());
        }
        catch
        {
            foreach (var file in created) File.Delete(file);
            Directory.Delete(folder);
            throw;
        }
    }
}
