using System.Text.Json;

namespace RhythmAudioLab;

public sealed record TutorialStep(string Id, string Title, string Instruction, string Hint, string Detail);

public sealed record TutorialProgress(int Course, int Step, Guid Session, string[] Evidence, string[] Skipped, string? Package = null)
{
    public static TutorialProgress Start(int course) => new(course, 0, Guid.NewGuid(), [], []);
    public bool Has(string id) => Evidence.Contains(id);
    public TutorialProgress Record(string id) => Has(id) ? this : this with { Evidence = [.. Evidence, id] };
    public TutorialProgress Retry(string id) => this with { Evidence = Evidence.Where(item => item != id).ToArray(), Skipped = Skipped.Where(item => item != id).ToArray() };
    public TutorialProgress Move(int direction, bool skip = false)
    {
        var steps = Tutorial.Courses[Course];
        var step = Math.Clamp(Step + direction, 0, steps.Length);
        return this with { Step = step, Skipped = skip && Step < steps.Length ? [.. Skipped, steps[Step].Id] : Skipped };
    }
}

public static class Tutorial
{
    public static readonly TutorialStep[][] Courses =
    [
        [
            new("demo", "デモを開く", "教材を読み込み、波形と色の付いたノートを確認します。", "「操作する」でデモの作業コピーを開けます。", "波形は音の強さ、下のレーンは押す位置です。"),
            new("original", "原曲を聴く", "原曲再生を押し、旋律と伴奏が聞こえることを確かめます。", "スピーカーや試聴音量を確認してください。", "ここで聴いた音が比較の基準になります。"),
            new("background", "音を抜いた背景を聴く", "背景音源を押し、原曲にあった短い打音の違いを聴きます。", "波形の一部を選択すると、短い区間で比較できます。", "キー音として割り当てた音を、背景から先に差し引いています。"),
            new("auto", "オートで音を戻す", "オート再構成を押し、先ほど抜けていた音を聴きます。", "波形の同じ区間で「背景音源」と交互に再生してください。", "オートではノートの発音位置に合わせてキー音を混ぜます。"),
            new("manual", "キーを押して音を戻す", "手動再演奏を開始し、再生線に合わせてレーンのキーを押します。", "レーン名を見ながら、まず1音だけ鳴らしてみてください。", "強調した再生線がノートに重なる前後で押し、早押し・遅押しも試してください。"),
            new("miss", "押さずに音の抜けを確認", "手動で再生し、ノートを一つ以上押さずに最後まで流します。", "「操作する」で3秒の範囲を設定できます。キーを押さないまま待ってみてください。", "押さなかったノートは背景から抜けたままです。自然に聞こえるかは耳で判断します。"),
            new("manual-review", "手動の結果をオートと比べる", "A/B/C/D比較で「D 手動・補正前」を選んで再生します。", "Dがなければ、同じ範囲で手動再演奏を最後まで流してください。", "Dは直近の手動演奏から再構成します。早押し、遅押し、押さなかった音がオートとどう違うか確認できます。"),
        ],
        [
            new("demo", "練習素材を開く", "左に登録音源、中央に原曲と分離音源の波形が表示されます。", "24秒の自作曲と4パートがあらかじめ用意されています。", "完成見本と、ノートが空の練習用プロジェクトは別々に保存します。"),
            new("drums", "ドラム音源を選ぶ", "左の「登録音源」でドラムを選び、波形を確認します。", "ドラムは発音が分かりやすいので最初の教材に向いています。", "ここで選んだ分離音源が候補解析の対象になります。"),
            new("detect", "発音候補を見つける", "「ノート候補生成 → 発音を解析」を押します。", "金色の候補が出たことを確認し、ガイドへ戻るときは候補画面を閉じます。", "候補は音の立ち上がりから推定しています。まだ譜面には追加されません。"),
            new("audition", "候補を試聴する", "候補一覧で一つ選び「候補だけ試聴」を押します。", "前後の音が混じっていないか、余韻が急に切れていないかを確認します。", "音量は試聴時に調整でき、切り抜き長やフェードは候補画面で調整できます。"),
            new("exclude", "不要な候補を除外する", "候補を選び「除外」を押します。", "迷ったら候補を聴き比べ、一つだけ練習で除外してください。", "除外を解除すると再び採用できます。"),
            new("adopt", "候補をノートにする", "「表示した候補を一括採用」または「選択を採用」を押します。", "除外済みの候補は残し、未採用の候補を選んでください。", "採用すると中央のレーンと右のノート一覧に実際のノートが表示されます。"),
            new("lanes", "5鍵とスクラッチに割り当てる", "右のノート編集でレーンを変え「ノートを更新」します。", "候補解析のレーン順番を 1,2,3,4,5,6 にすると仮配置もできます。", "1～5はKEY1～KEY5、6がスクラッチです。この練習では全レーンに1件以上配置します。"),
            new("compare", "背景とオートを聴き比べる", "「A/B/C/D 比較」で背景とオートを再生して切り替えます。", "同じ区間を繰り返すと、抜けた打音が戻ることを確認しやすくなります。", "違いが分かりにくい場合は短い選択区間に変え、右のノート音量や除去率を調整します。"),
            new("export", "Web用の曲フォルダを作る", "「Webプレイ用に書き出し」で新しい出力フォルダを作ります。", "曲名、ノートと元音源の割り当てを確認してください。", "曲フォルダには譜面と背景・キー音が入ります。"),
            new("web", "作った譜面をWebで演奏", "Webプレイヤーの「曲フォルダを選ぶ」で出力を開き、手動演奏して入力ログを保存します。", "繋がらないときはプロジェクトの「ゲームを起動.cmd」を開きます。保存したログを「操作する」から選びます。", "譜面と音源が一致し、その曲で演奏したログを確認して完了します。"),
        ],
        [
            new("own", "原曲WAVを用意する", "自分の曲を開きます。長い曲は「区間一覧」から始められます。", "短いWAVは左の「原曲WAVを開く」、長いWAVは画面下の「区間一覧」です。", "元ファイルは編集に使う参照です。保存や出力は別フォルダを使います。"),
            new("stems", "外部で分けたWAVを取り込む", "分離済みWAVを登録し、原曲との違いを確認します。", "通常編集の「音源分離・作成ガイド」でUVR等の外部GUIを開く手順を確認できます。", "外部ソフトは任意です。分離パートが用意できたらWAVで取り込み、ドラムの波形や位置を確認します。"),
            new("grid", "BPMと拍位置を確認する", "ノート候補生成の「拍グリッド」でBPMと第1拍を合わせ、適用します。", "原曲を短く試聴し、波形と拍線がずれていないか確認してください。", "グリッド吸着は判定位置を整えます。切り抜き位置とは別の設定です。"),
            new("detect", "候補を生成する", "編集する範囲を選び「発音を解析」を実行します。", "分離音源が選ばれているか確認し、検出が多すぎる場合は感度を下げます。", "ノイズで過検出することがあります。候補を聴いてから採用します。"),
            new("adopt", "ノートを採用する", "必要な候補を選んで採用し、レーンと位置を確認します。", "まず少数だけ採用すると、背景とキー音の差を試聴しやすくなります。", "ノートごとの切り抜き、時間、音量を右側で編集できます。"),
            new("sections", "編集区間を管理する", "「区間一覧」で区間化し、名前と範囲を確認します。", "すでに区間プロジェクトなら、追加や切り替えを試してください。", "原曲上の絶対位置と区間内の位置を分けて保存します。"),
            new("export", "プレイ用データを出力する", "「Webプレイ用に書き出し」で現在の譜面を出力します。", "区間別の出力から試せます。全曲出力は区間一覧の別操作です。", "書き出したフォルダを、そのままWebで指定します。"),
            new("web", "Webで演奏して記録する", "手動で演奏してログを保存し、ガイドから選んで照合します。", "必要ならWinFormsの「Web演奏ログを開く」で早押しと遅押しを確認できます。", "チュートリアルを終えた後も作業コピーを通常編集で続けられます。"),
        ],
    ];

    public static TutorialProgress? Read(string folder, int course)
    {
        var path = Path.Combine(folder, $"course-{course}.json");
        if (!File.Exists(path)) return null;
        var state = JsonSerializer.Deserialize<TutorialProgress>(File.ReadAllText(path));
        return state is not null && state.Course == course && state.Session != Guid.Empty && state.Step >= 0
            && state.Step <= Courses[course].Length && state.Evidence is not null && state.Skipped is not null ? state : null;
    }

    public static string SessionFolder(string folder, TutorialProgress state) => Path.Combine(folder, state.Session.ToString("N"));

    public static void Save(string folder, TutorialProgress state)
    {
        Directory.CreateDirectory(folder);
        StudyJson.Save(Path.Combine(folder, $"course-{state.Course}.json"), state);
    }

    public static string PrepareDemo(string folder, bool reference)
    {
        Directory.CreateDirectory(folder);
        var demo = DemoAudio.Create();
        static AudioTrack Repeat(AudioTrack track) => track with { Samples = [.. track.Samples, .. track.Samples, .. track.Samples] };
        var raw = Repeat(demo.Original);
        var drum = Repeat(demo.Target);
        var backing = raw.Samples.Select((sample, i) => sample - drum.Samples[i]).ToArray();
        var original = Path.Combine(folder, "lesson-original.wav");
        WaveFiles.WritePcm16(original, raw, 1);
        var stems = new List<StemSpec>();
        foreach (var (id, name, part) in new[] { ("drums", "ドラム（合成打音）", 0f), ("bass", "伴奏1", .50f), ("pad", "伴奏2", .30f), ("other", "伴奏3", .20f) })
        {
            var file = Path.Combine(folder, $"lesson-{id}.wav");
            var track = id == "drums" ? drum : raw with { Samples = backing.Select(sample => sample * part).ToArray() };
            WaveFiles.WritePcm16(file, track, 1);
            stems.Add(new(id, id, name, "チュートリアル合成素材", file, Category: id == "drums" ? "ドラム" : "その他"));
        }
        var chart = Enumerable.Range(0, 3).SelectMany(repeat => demo.Notes.Select(note => note with
        { Id = note.Id + repeat * demo.Notes.Length, Start = note.Start + repeat * demo.Original.Frames, SourceId = "drums" })).ToArray();
        var data = new StudyProject(2, "はじめての24秒", 120, original, null, false, false, raw.Rate, raw.Channels, raw.Frames,
            false, 0, new(), raw.Extent, chart, 0, .75f, Stems: stems.ToArray(), FocusStemId: "drums");
        var example = Path.Combine(folder, "lesson-reference.json");
        StudyJson.Save(example, StudyJson.RelativePaths(example, data));
        var practice = Path.Combine(folder, "lesson-practice.json");
        StudyJson.Save(practice, StudyJson.RelativePaths(practice, data with { Notes = [], FocusStemId = "bass" }));
        return reference ? example : practice;
    }
}
