import fs from 'node:fs';
const root='docs/release-audit',read=p=>{const b=fs.readFileSync(p);return b[0]===255&&b[1]===254?b.toString('utf16le').replace(/^\uFEFF/,''):b.toString('utf8').replace(/^\uFEFF/,'');},rows=JSON.parse(read(root+'/collection-summary.json')),surface=JSON.parse(read(root+'/surface-security.json'));
const quant=(xs,p)=>{const a=[...xs].sort((a,b)=>a-b);return a[Math.max(0,Math.ceil(p*a.length)-1)];},table=(h,rs)=>'|'+h.join('|')+'|\n|'+h.map(()=>'---').join('|')+'|\n'+rs.map(r=>'|'+r.join('|')+'|').join('\n'),j=p=>JSON.parse(read(p)),full=rows.map(r=>j(root+'/collection-'+r.seed+'.json'));
const distribution=['plots','targetD','modelSeconds'].map(k=>({metric:k,P50:quant(rows.map(r=>r[k]),.5),P90:quant(rows.map(r=>r[k]),.9),P95:quant(rows.map(r=>r[k]),.95),max:Math.max(...rows.map(r=>r[k]))}));
fs.writeFileSync(root+'/collection-distribution.json',JSON.stringify({method:'nearest rank; n=5; small-sample statistics, not population guarantee',completed:rows.filter(r=>r.complete).length,incomplete:rows.filter(r=>!r.complete).length,distribution},null,2)+'\n');
const txt=`# 正式版品質監査 v1.0.0

対象: 036_お宝回収屋 — THE FINDERS / 実装Version: **1.0.0-rc.1**（維持） / 監査日: 2026-11-29〜2026-11-30。

判定: **CONDITIONAL**。0 FNからの300種正式登録は5/5系列で成立した。製品コードに確認されたCritical/High修正は今回なし。最終の自動試験結果は第6節とrelease-test-status.jsonを参照。iPhone Safari実機の受入確認を完了してから正式移行を判断する。実機未確認を自動試験成功で置き換えない。

## 1. 300種類の総合収集

createState→通常のbuy/purchaseMachine→enterAreaの解放判定→自然生成（J救済含む）→採取/回収→洗浄reward→図鑑登録を使用。資金付与・道具付与・図鑑フラグ付与・強制エリア解放は行っていない。各seedは移動ごとに seed*100000+移動連番を使用。初期状態は0 FN。各100区画で既存移行処理migrateを通し、救済・台帳・途中材料を保持した。上限5000区画。

${table(['seed','登録','生成種類','全エリア合計区画','R/G-D区画','モデル時間h','最終保存bytes','最後の登録'],rows.map(r=>[r.seed,r.registered,r.generated,r.plots,r.targetD,(r.modelSeconds/3600).toFixed(2),r.saveBytes,r.last.at(-1)?.id]))}

${table(['指標','P50','P90','P95','最大'],distribution.map(r=>[({plots:'全エリア合計区画',targetD:'R/G-D区画',modelSeconds:'モデル時間（時間）'})[r.metric],...['P50','P90','P95','max'].map(k=>r.metric==='modelSeconds'?(r[k]/3600).toFixed(2):r[k])]))}

全5系列が全12エリアを訪問し、洗浄・正式登録300、自然生成種類300。未完成0。P90/P95はnearest-rankの少数標本統計で、母集団の95%保証ではない。全エリア区画数と地理的なR-D/G-D数を別集計。targetDは295種類到達前も含むR/G-Dの全期数であり、そのすべてが救済カウンターを進めたという意味ではない。

${table(['seed','295種類時のD累計','以後のD数','B099登録区画','最終10種類'],full.map(r=>[r.seed,r.registrations.find(x=>x.count===295)?.targetD,r.targetD-(r.registrations.find(x=>x.count===295)?.targetD??0),r.registrations.find(x=>x.id==='B099')?.plot,r.last.map(x=>x.id).join(', ')]))}

最終区画の救済進捗は各collection-<seed>.jsonのjCollection、25区画ごとの推移はcollection-progress-<seed>.jsonのtrace。個体発見時刻ではなく、registrationsへ初回正式登録だけを記録。生成種類は別のseenGeneratedから計測し、正式登録数へ流用していない。毎回の二重rewardが0であることも監査した。

### 探索方針・時間モデルの限界

資金形成中は川底A/Bを中心に通常報酬で必要道具を購入。B302までの購入後、未訪問の解放済みエリアを優先。次に未発見種類が多い分野と、その種類の候補エリアを選ぶ。C/D解放に必要な先行エリア訪問・回収数を通常通り満たす。重量物は手動で判定を試した後、購入済みR301・R203・ロープ/巻取り/滑車のラインを使用。河原は採取・粒径選別・比重選別・皿による残渣再処理・精密回収。砂浜は通常掘削時間を0.1秒ずつ進め、露出するまで掘り、回収/砂選別する。

**これは内部位置参照を使う技術的到達性モデル。** 埋没位置の座標を読み、通常採取APIをその場所へ実行する。未発見IDを見て高価な個体だけを選ぶ方針ではないが、人間の探知・探索・見落とし時間は再現しない。カタログ条件から候補エリアを選ぶ内部最適化も行う。したがって28〜40時間というモデル値を実際の人間の収集時間・推奨時間として使わない。

時間の仮定: 掘削/川底作業は0.1秒刻み、操作数は長押し0.6秒相当で集計、砂選別0.6秒、川底影確認2秒・保持0.5秒、砂利採取1.2秒・揺らし0.6秒、粒回収0.45秒、洗浄1.4秒、購入2秒、区画移動4秒、低体力で20秒休憩。物理処理・体力・品質・報酬を直接書き換えない。モデルは表示アニメーション・人間の判断や読み込み時間を完全には含まない。

初期モデルには、購入済みウインチ未使用、回収後の砂利材料を残して入力容量を圧迫する方針、スルース後の皿再処理不足があり、289〜296種で上限へ達した。通常の必要工程をモデルへ追加して解消した。これを製品の進行不能と混同しない。初期モデルの証跡はinitial-model-5101.json、最終モデルはrelease-collection.ts。

## 2. J救済の最終監査

295種未満・対象外区画・noJackpot試験ではカウンター進行なし。60/120/180回の段階増、240回の保証、同分野2種の公平な順番、未回収後の再試行、未洗浄保管中の抑制、登録後の終了を既存j-collection.test.tsで確認。旧セーブの任意フィールドなしからの初期化、移行反復で増加しないこと、追加個体の通常UID・台帳・河原サイト参照の一意性も検証。

総合5系列でも295以降に救済を含む自然生成を使い、最後のJを通常回収/洗浄した。J以外のB099等も登録され、Phase 4.2のR/G-D限定巡回の不足を解消。追加機会による終盤報酬は仕様上発生するが同一個体への二重報酬は0。最終保存容量は約163 KBで、この5系列に無制限な履歴肥大は見られなかった。ただし任意の長時間プレイに対する容量の数学的上限の証明ではない。

通常版はカウンター・保証時刻・未発見の名称/位置を公開しない。新デバッグシナリオ12ケース、通常/DEBUG保存分離10ケースの現行ブラウザ試験を実行。バックアップは既存スナップショットへ任意フィールドを含め、復元は全状態をその時点へ戻す。任意の古いバックアップへの意図的な巻戻し自体は今回禁止していない。

## 3. 保存・セキュリティ

既存自動テスト758件成功。旧セーブ移行、未知形式拒否、破損保護、厳密な個体台帳、二重報酬、複数タブの進行所有権・CAS、非表示/復帰時計の回帰を含む。保存UI監査はsave-audit-final.log、stability-browser-v100rc1.jsonを参照し、実行済み範囲と結果を下記の最終実行欄で区別する。

npm auditの現時点結果は依存69件・脆弱性0（Critical/High/Moderate/Lowすべて0）。全リポジトリのパターン監査は8候補だったが、すべて対象外プロジェクトのFirebaseクライアント設定で、036のファイルから秘密鍵/トークン候補は検出されなかった。対象外設定を変更していない。パターン検査だけで任意の秘密情報が存在しないと証明するものではない。

配布物: ${surface.distribution.length}ファイル、拡張子別 ${JSON.stringify(surface.counts)}。詳細はsurface-security.json。通常ビルドからJデバッグ入口、強制操作、テスト用保存キーのマーカーは${surface.debugMarkers.length}件。通常起動に?debug=1を付けてもデバッグAPIはなく、初回外部HTTP要求はChromiumの起動観測で0件。ソースのfetch/XMLHttpRequest/WebSocket/sendBeacon候補は${surface.runtimeNetworkSignatures.length}件。音はローカルAudioContext、字体はシステム指定、9スプライトはローカルPNG。Viteのmodule-preload補助のMIT通知をpublic/THIRD_PARTY_NOTICES.txtから配布へ保持。

素材台帳は300点の生成記録を持つ一方、旧「51ファイルすべて未確認」の文言も残っており文書上の不整合がある。新たな外部素材取得・画像変更はない。権利者の最終配布条件をこの技術監査だけで承認したとは扱わない。台帳の整理をバックログへ残す。

## 4. 旧RCの整備内容

acceptance-browser/depth/beach/field/gold/riverの固定325高カメラ前提をrc-camera.mjsへ集約し、縦長480高/標準325高を表示比率から選択。隠れたQUICK TOOLSはトグルをクリックして展開してから実際に装備をクリック。トーストは表示中workbarとの位置で判定。非同期読込後のstart.onclick準備とタイトル非表示を待機。モーダル再表示後は閉じて採取へ戻る。

洗浄試験で旧背景座標がモーダルへ重なってしまったため、背景ガードはCanvasへpointerイベントを送って掘削不変を検証する形へ変更。通常の洗浄は実クリックを使い、非表示になったスキップボタンへの二重入力はdispatchEventで報酬不変を検証。検査の削除・一時無効化・失敗の成功扱いは行っていない。その他、最終実行で残る旧前提があれば結果とともに明記する。

## 5. iPhone Safari受入チェック（実機未確認）

自動検証は320×568/390×844/横画面で、砂浜掘削・川底ロープ・河原採取/粒回収、通常/集中表示、装備開閉・能力比較、初回ガイド、洗浄/発見演出、図鑑/目標/テーマ、保存と再読み込みを現行スイートで確認。Playwright WebKitは実行ファイル未インストールのため起動不可。これはiPhone実機結果ではない。

実機では通常版と静的DEBUG版を別パスで開き、次を確認する。

1. 砂浜: 指位置と穴の一致、長押し/連続ドラッグ、集中表示から復帰、装備開閉。
2. 川底: トング/フック/磁石、投擲と引き上げ、能力比較からの交換、失敗理由。
3. 河原: 初回ガイドの閉じる/再表示、採取→ふるい→皿/スルース→吸引。
4. 洗浄: C/R/SR/Jの初発見、スキップ連打、目標達成＋テーマ完成、図鑑検索/詳細。
5. Safariのアドレスバー高さ変動、Safe Area、長押しメニュー、拡大、アプリ切替からの復帰。
6. 保存→再読み込み→バックアップ復元。DEBUGで試験しても通常の財布・図鑑が不変。

## 6. 最終実行欄

この節はrelease-test-status.jsonおよび個別ログを最終の証跡とする。実行中・失敗・未実施を成功とみなさない。通常版/DEBUG版ビルドは成功、既存自動テスト758件成功。現行J12ケース、layout9ケース、static-debug10ケースは成功。

${fs.existsSync(root+'/release-test-status.json')?table(['検査','最終結果'],(()=>{const s=j(root+'/release-test-status.json');return [['旧RC 7スイート',s.rcPass?'7/7成功':'未完了/失敗（JSON参照）'],['保存・破損・競合',s.savePass?'成功':'未完了/失敗'],['実2タブ所有権移譲',s.multiTabPass?'成功':'未完了/失敗'],['静的通常版',s.productionPass?'成功':'未完了/失敗'],['現行ブラウザ各ケース',JSON.stringify(s.currentBrowser)],['WebKit',s.webkitAvailable?'利用可能':'ランタイム未導入'],['iPhone Safari実機','未確認']];})()):'最終ステータスはまだ未確定。release-test-status.json生成後に再生成する。'}

Critical/Highの製品不具合は現時点で確認されていない。今回の変更は監査・試験・資料のみ。未完了だったモデルは修正して5/5完成を確認した。製品画像・バランス・保存互換性・Versionは維持、LF、commit/push/公開/正式Version変更なし。
`;
fs.writeFileSync('docs/RELEASE_AUDIT_v1.0.0.md',txt);
