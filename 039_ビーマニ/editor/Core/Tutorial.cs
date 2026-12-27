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
            new("demo", "デモ曲を読み込む", "左側の「デモを読み込む」を押してください。", "画面左の色枠を目印にしてください。", "波形は音の強さ、下のレーンは押す位置です。"),
            new("original", "原曲を聴く", "下の「原曲再生」を押して、曲を聴いてみましょう。", "スピーカーや試聴音量を確認してください。", "ここで聴いた音が比較の基準になります。"),
            new("background", "背景音を聴く", "下の「背景音源」を押してください。原曲との違いを聴いてみましょう。", "波形の一部を選択すると、短い区間で比較できます。", "キー音として割り当てた音を、背景から先に差し引いています。"),
            new("auto", "音が戻るのを聴く", "下の「オート再構成」を押してください。背景音から抜けていた音が戻ります。", "波形の同じ区間で「背景音源」と交互に再生してください。", "オートではノートの発音位置に合わせてキー音を混ぜます。"),
            new("manual", "自分で音を鳴らす", "「手動再演奏」を押し、再生線がノートに重なるときに対応するキーを押してください。", "レーン名を見ながら、まず1音だけ鳴らしてみてください。", "強調した再生線がノートに重なる前後で押し、早押し・遅押しも試してください。"),
            new("miss", "押さないとどうなるか聴く", "「手動再演奏」を押し、今度はキーを押さずに再生が終わるまで聴きましょう。", "「手動再演奏」で曲頭の3秒を再生します。キーを押さないまま待ってみてください。", "押さなかったノートは背景から抜けたままです。自然に聞こえるかは耳で判断します。"),
            new("manual-review", "自分の演奏を聴き直す", "「音の抜き出し・復元を比較」を押し、「D 手動・補正前」を選んで「再生」を押してください。", "Dがなければ、同じ範囲で手動再演奏を最後まで流してください。", "Dは直近の手動演奏から再構成します。早押し、遅押し、押さなかった音がオートとどう違うか確認できます。"),
        ],
        [
            new("demo", "練習用の曲を開く", "左側の「デモを読み込む」を押してください。", "24秒の自作曲と4パートがあらかじめ用意されています。", "完成見本と、ノートが空の練習用プロジェクトは別々に保存します。"),
            new("drums", "ドラムを選ぶ", "左側の「登録音源」を開き、「ドラム（合成打音）」を選んでください。", "ドラムは発音が分かりやすいので最初の教材に向いています。", "ここで選んだ分離音源が候補解析の対象になります。"),
            new("detect", "ノート候補を作る", "「ノート候補生成」を開き、「発音を解析」を押してください。", "候補が出たら、一覧を開いたままガイドの「次へ」を押せます。", "候補は音の立ち上がりから推定します。"),
            new("audition", "候補の音を聴く", "一覧から候補を選び、「選択を試聴」を押してください。", "複数選ぶと発音時刻の順に鳴ります。", "前後の音が混じっていないかを聴きます。"),
            new("exclude", "いらない音を外す", "一覧から使わない候補を選び、「選択を除外」を押してください。", "候補の左端のチェックで、複数件をまとめて選べます。", "「選択を未採用へ戻す」で採用できる状態に戻ります。"),
            new("adopt", "使う音をノートにする", "未採用の候補を選び、「選択を採用 (F5)」を押してください。", "F5キーでも採用できます。「表示分を全選択」で、表示中の候補を選べます。", "採用すると波形の下のレーンと右側のノート一覧に表示されます。"),
            new("lanes", "演奏するキーを割り当てる", "右のノート一覧でノートを選び、「レーン」を変えて「ノートを更新」を押してください。6レーンすべてにノートを置きます。", "候補解析のレーン順番を 1,2,3,4,5,6 にすると仮配置もできます。", "1～5はKEY1～KEY5、6がスクラッチです。この練習では全レーンに1件以上配置します。"),
            new("compare", "採用したノートを確認する", "「採用ノートのみ表示」をオンにし、「全音源の採用ノートを聴く」を押してください。その後、背景音とオートを聴き比べます。", "左の「表示設定」と「再生操作」で、表示するノートと再生する音を別々に選べます。", "同じ区間を聴き比べると、キー音が背景に重なる違いを確認できます。"),
            new("export", "ゲーム用データを作る", "「Webプレイ用に書き出し」を押し、保存先を選んでください。", "曲名、ノートと元音源の割り当てを確認してください。", "曲ZIPや曲フォルダに譜面、背景音、キー音が入ります。"),
            new("web", "作った譜面で遊ぶ", "「Webプレイヤーを開く」から曲ZIPか曲フォルダを選び、遊んだら「入力ログを保存」を押してください。編集画面の「演奏ログを確認」でそのログを開きます。", "繋がらないときはプロジェクトの「ゲームを起動.cmd」を開きます。保存したログは「演奏ログを確認」から選びます。", "譜面と音源が一致し、その曲で演奏したログを確認して完了します。"),
        ],
        [
            new("own", "自分の曲を開く", "左の「原曲WAVを開く」を押してください。長い曲は下の「区間一覧」から開けます。", "短いWAVは左の「原曲WAVを開く」、長いWAVは画面下の「区間一覧」です。", "元ファイルは編集に使う参照です。保存や出力は別フォルダを使います。"),
            new("stems", "分けた音を取り込む", "左側の「分離済みWAVを追加」を押し、取り込むWAVを選んでください。", "通常編集の「音源分離・作成ガイド」でUVR等の外部GUIを開く手順を確認できます。", "外部ソフトは任意です。分離パートが用意できたらWAVで取り込み、ドラムの波形や位置を確認します。"),
            new("grid", "曲の速さを合わせる", "「ノート候補生成」を押し、「BPM」を確認して「拍グリッドを適用」を押してください。", "原曲を短く試聴し、波形と拍線がずれていないか確認してください。", "グリッド吸着は判定位置を整えます。切り抜き位置とは別の設定です。"),
            new("detect", "ノート候補を作る", "「ノート候補生成」を開き、「発音を解析」を押してください。", "候補が出たら一覧を開いたまま「次へ」を押せます。", "候補を聴いてから採用します。"),
            new("adopt", "使う音をノートにする", "一覧で使う音を選び、「選択を採用 (F5)」を押してください。", "F5キーでも採用できます。まず少数だけ採用すると、背景との違いを聞き取りやすくなります。", "ノートごとの切り抜き、時間、音量を右側で編集できます。"),
            new("sections", "曲の区間を確認する", "「区間一覧」を押し、編集する区間を作るか、今ある区間を確認してください。", "すでに区間プロジェクトなら、追加や切り替えを試してください。", "原曲上の絶対位置と区間内の位置を分けて保存します。"),
            new("export", "ゲーム用データを作る", "「Webプレイ用に書き出し」を押し、保存先を選んでください。", "区間別の出力から試せます。全曲出力は区間一覧の別操作です。", "書き出したZIPまたはフォルダをWebで選びます。"),
            new("web", "自分の曲で遊ぶ", "「Webプレイヤーを開く」から曲ZIPか曲フォルダを選び、遊んだら「入力ログを保存」を押してください。編集画面の「演奏ログを確認」でそのログを開きます。", "必要ならWinFormsの「Web演奏ログを開く」で早押しと遅押しを確認できます。", "チュートリアルを終えた後も作業コピーを通常編集で続けられます。"),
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
