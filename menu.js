(() => {
  "use strict";

  const games = [
    {
      number: "042",
      title: "JUMP INFINITY",
      genre: "Action / Endless Jump",
      description: "左右に動いて足場を渡り、キツネと一緒に空の果てを目指そう。ゲートの先には氷晶の世界や、巨大クジラが泳ぐ天空の海が待っています。",
      href: "./042_Jump縦スクロールゲーム/index.html",
      icon: "./042_Jump縦スクロールゲーム/menu-icon.svg",
      alt: "青空の浮島からジャンプするドット絵のキツネ",
      cta: "JUMP INFINITYを遊ぶ"
    },
    {
      number: "041",
      title: "運試しゲーム",
      genre: "Physics / Flick",
      description: "01 ピタッとブロック。四角を指で弾いてみよう。弾く向きや強さで変わる軌道や回転を、スローでも楽しめます。",
      href: "./041_運試しゲーム/index.html",
      icon: "./041_運試しゲーム/games/01-block/menu-icon.svg",
      alt: "ミント色の盤面で四角い穴に向かって跳ねるオレンジのブロック",
      cta: "ピタッとブロックを遊ぶ",
      ariaLabel: "運試しゲーム 01 ピタッとブロックを遊ぶ"
    },
    {
      number: "040",
      title: "図形敷き詰めパズル",
      genre: "Logic / Shape Bank Lab",
      description: "見本と同じ形になるようにマスをなぞって、盤面をすき間なく埋めよう。531種類の図形から問題を作り、解き方を一手ずつ確認できます。",
      href: "./040_図形敷き詰めパズル/dist/index.html",
      icon: "./040_図形敷き詰めパズル/menu-icon.svg",
      alt: "ミント色と黄色、青のピースを組み合わせたパズル",
      cta: "パズルを遊ぶ",
      ariaLabel: "図形敷き詰めパズルを遊ぶ"
    },
    {
      number: "039",
      title: "RHYTHM AUDIO LAB",
      genre: "Rhythm / 5 Keys + Scratch",
      description: "Windows編集ツールで書き出した曲フォルダを読み込み、5鍵とスクラッチで演奏できます。10秒の自作デモでも試遊できます。",
      href: "./039_ビーマニ/player/index.html",
      icon: "./039_ビーマニ/menu-icon.svg",
      alt: "鍵盤と波形を描いたアイコン",
      cta: "演奏画面を開く",
      ariaLabel: "RHYTHM AUDIO LABを開く"
    },
    {
      number: "038",
      title: "SAND MOTION / サンドモーション",
      genre: "Physics / Creative",
      description: "写真やイラストを色付きの砂に変える実験室。触れて崩し、なぞって押し流し、8方向の重力で砂の動きを楽しもう。画像は端末内だけで処理します。",
      href: "./038_サンドモーション/index.html",
      icon: "./038_サンドモーション/icon.svg",
      alt: "山と夕日の風景が色付きの砂粒となって崩れるアイコン",
      cta: "砂の実験室を開く",
      ariaLabel: "SAND MOTION サンドモーションを開く"
    },
    {
      number: "037",
      title: "ちょっとカクレロン",
      genre: "Creative / Photo",
      description: "好きな写真に白いカクレロンを配置し、移動・拡大縮小・回転で場所を調整する試作版。写真はブラウザ内だけで扱い、外部へ送信しません。",
      href: "./037_ちょっとカクレロン/index.html",
      icon: "./037_ちょっとカクレロン/assets/menu-icon.svg",
      alt: "緑の背景に立つ、白く丸みのあるカクレロンのアイコン",
      cta: "カクレロンを配置する",
      ariaLabel: "ちょっとカクレロンを開く"
    },
    {
      number: "036",
      title: "お宝回収屋 — THE FINDERS",
      genre: "Exploration / Incremental",
      description: "砂浜を素手で掘り、お宝を回収。スコップ・熊手・砂ふるいを組み合わせ、小さな回収屋の仕事を効率化しよう。",
      href: "./036_お宝回収屋/dist/index.html",
      icon: "./036_お宝回収屋/icon.svg",
      alt: "砂の中に光るお宝のアイコン",
      cta: "砂浜を探索する",
      ariaLabel: "お宝回収屋を遊ぶ"
    },
    {
      number: "035",
      title: "ガチャ王 / GACHA KING",
      genre: "Collection / Simulation",
      description: "12種類のへんてこ生物を集め、即売り・架空フリマ・SNS投稿を使い分けて、資金王・コレクション王・人気王を目指す周回型ガチャゲーム。",
      href: "./035_gacha-king/index.html",
      icon: "./035_gacha-king/assets/items/henteko-vol01/hk01_012.png",
      alt: "大きな王冠と巻き角を持つ、おうかんぽよのガチャ王アイコン",
      cta: "ガチャを回す",
      ariaLabel: "ガチャ王を遊ぶ"
    },
    {
      number: "034",
      title: "ORBIT MAKER",
      genre: "Physics / Puzzle",
      description: "惑星をドラッグして重力場を組み立て、ロケットをゴールへ導く2D軌道パズル。角度と初速を調整し、自分だけのスイングバイ航路を見つけます。",
      href: "./034_惑星重力ゲーム/index.html",
      icon: "./034_惑星重力ゲーム/icon.svg",
      alt: "青い惑星の周囲をロケットが旋回するORBIT MAKERのアイコン",
      cta: "軌道を設計する",
      ariaLabel: "ORBIT MAKERを遊ぶ"
    },
    {
      number: "033",
      title: "一筆で変わる世界",
      genre: "Simulation / Debug",
      description: "地形と水の流れを観察するシミュレーション実験室。3種類の地形で水源・取水・排出口の収支を確認できる、v0.1.0の基盤検証版です。",
      href: "./033_一筆で変わる世界/play/index.html",
      icon: "./033_一筆で変わる世界/public/icon.svg",
      alt: "段状の地形を青い水が流れる実験盤面",
      cta: "シミュレーションを開く",
      ariaLabel: "一筆で変わる世界の水流シミュレーションを開く"
    },
    {
      number: "032",
      title: "すれ違い郵便局 — SORT & SEND",
      genre: "Strategy / Puzzle",
      description: "分岐の2枚の矢印を組み、丸と三角の荷物を正しい出口へ。設定、配送、再挑戦を繰り返す小さな配送パズル。",
      href: "./032_すれ違い郵便局/sort-and-send/dist/index.html",
      icon: "./032_すれ違い郵便局/sort-and-send/game-icon.svg",
      alt: "分岐Aから丸印の赤い出口と三角印の青い出口へつながる配送路"
    },
    {
      number: "031",
      title: "ドット防衛戦線",
      genre: "Action / Shooting",
      description: "8種類の武器を切り替えて機械侵攻群を迎撃する、8bit風横スクロール防衛アクション。市街地を突破し、巨大な巣の中心を破壊せよ。",
      href: "./031_ファミコン風地球防衛軍/index.html",
      icon: "./031_ファミコン風地球防衛軍/assets/game-icon.svg",
      alt: "夜の工業都市で機械生命体へ発砲するピクセル兵士のアイコン",
      cta: "このゲームを遊ぶ",
      ariaLabel: "ドット防衛戦線を遊ぶ"
    },
    {
      number: "030",
      title: "マインスイーパシーケンサ",
      genre: "Puzzle / Music",
      description: "地雷原がそのまま楽器になる音楽パズル。8〜16 STEPの盤面実験と5種類のタッチ操作で、自分に合う演奏スタイルを探せます。",
      href: "./030_minesweeper-sequencer/index.html",
      icon: "./assets/game-icons/030-minesweeper-sequencer.svg",
      alt: "光るマインスイーパ盤面をシーケンサの再生ラインが横切るゲームアイコン"
    },
    { number: "029", title: "RAGDOLL RUN", genre: "Physics / Action", description: "Q・W・O・Pの4キーで左右の股関節とひざを操る、横視点の物理ランニング実験。転んでも、その姿勢から走り続けられます。", href: "./029_qwop-runner/index.html", icon: "./assets/game-icons/029-ragdoll-run.svg", alt: "四つの操作キーの上を走るカラフルな物理人形のアイコン" },
    {
      number: "028",
      title: "MIDI実験室",
      genre: "Music / Tool",
      description: "MIDIファイルの読み込み・解析・再生から、ステップ入力による作成と保存までを試せる検証用音楽ツールです。",
      href: "./_cmn_midi/index.html",
      icon: "./assets/game-icons/028-midi-lab.jpg",
      alt: "光るステップシーケンサーと鍵盤と波形を組み合わせたMIDI実験室のアイコン"
    },
    {
      number: "027",
      title: "Dice Rhythm Challenge",
      genre: "Rhythm",
      description: "光るサイコロと同じ色のボタンを、目の数だけ1拍の中でリズムよくタップ。固定された4×4グリッドを順番に攻略する反射神経ゲームです。",
      href: "./027_dice-rhythm-challenge/index.html",
      icon: "./assets/game-icons/027-dice-rhythm-challenge.svg",
      alt: "赤・青・紫のサイコロとリズムの波形を描いたゲームアイコン"
    },
    {
      number: "026",
      title: "鉄棒ゲーム",
      genre: "Physics / Action",
      description: "こぐ・離すの2ボタンで足を振り、勢いを育て、大車輪から空中回転！マットへのピタッと着地を狙う、1人用の玩具アクションゲームです。",
      href: "./026_tetsubou-game/index.html",
      icon: "./026_tetsubou-game/assets/body.png",
      alt: "赤い胴体と青い腰の玩具体操選手"
    },
    {
      number: "025",
      title: "三重振り子 DUEL",
      genre: "Physics / Action",
      description: "4種類の武器を選び、左右の回転トルクと固定・解放のタイミングで相手のコアを狙う三重振り子対戦。CPU戦と同じ画面での2人対戦に対応しています。",
      href: "./025_pendulum-duel/index.html",
      icon: "./assets/game-icons/025-pendulum-duel.jpg",
      alt: "シアンとオレンジの三重振り子が激突するゲームアイコン"
    },
    {
      number: "024",
      title: "ふたり対戦 ミニゲーム",
      genre: "Local Multiplayer / Mini games",
      description: "スマートフォン1台を左右から操作して、その場ですぐ2人で遊べる対戦ミニゲーム集。第1弾は、連打とタイミングで押し合う「トントン相撲DX」です。",
      href: "./024_two-player-minigames/index.html",
      icon: "./assets/game-icons/024-two-player-minigames.jpg",
      alt: "1台のスマートフォンを左右から操作する2人対戦ミニゲーム集のアイコン"
    },
    {
      number: "023",
      title: "効果音 全部オレゲーム",
      genre: "Sound / Mini games",
      description: "自分で録音した声や音が、そのままゲームの効果音になるミニゲーム集。シューティングやアクションなど、遊ぶたびに自分だけの音が鳴ります。",
      href: "./023_koukaon-ore-game/index.html",
      icon: "./assets/game-icons/023-ore-sound-game.jpg",
      alt: "マイクからゲームの効果音が飛び出すアイコン"
    },
    {
      number: "022",
      title: "コロコロ工作所",
      genre: "Physics / Puzzle",
      description: "坂道、ドミノ、シーソーなどを組み合わせて、ボールをゴールへ運ぶ連鎖装置を作る2D物理パズルです。",
      href: "./022_pythagora-lab/index.html",
      icon: "./assets/game-icons/022-pythagora-lab.jpg",
      alt: "ボールとドミノが連鎖する工作装置のアイコン"
    },
    {
      number: "021",
      title: "BEAT STACK",
      genre: "Rhythm / Puzzle",
      description: "積み上げたブロックが16ステップのビートになる、落ちものパズルと音楽シーケンサーを融合したリズムゲームです。",
      href: "./021_tetris-step-sequencer/index.html",
      icon: "./assets/game-icons/021-beat-stack.jpg",
      alt: "カラフルなブロックと光るビートパッドのアイコン"
    },
    {
      number: "020",
      title: "GPS Detective Chase",
      genre: "GPS / Online",
      description: "犯人と刑事に分かれ、目撃情報を頼りに街で追跡する位置情報ゲーム。周囲の安全を確認し、歩きながら画面を見続けずに遊んでください。",
      href: "./020_gps-detective-chase/index.html",
      icon: "./assets/game-icons/020-gps-detective.jpg",
      alt: "位置ピンと足跡が描かれた地図のアイコン"
    },
    {
      number: "019",
      title: "Bomber Lab",
      genre: "Action",
      description: "ランダム生成される研究施設でエネルギー爆弾を使い、壁を壊しながら出口を探すグリッドアクションです。",
      href: "./019_bomber-lab/index.html",
      icon: "./assets/game-icons/019-bomber-lab.jpg",
      alt: "ブロック迷路で光るエネルギー球のアイコン"
    },
    {
      number: "018",
      title: "スイカ・ドロップ",
      genre: "Physics",
      description: "フルーツを落とし、同じ種類どうしを合体させて大きく育てる物理マージゲーム。積み方を工夫してハイスコアを狙います。",
      href: "./018_suika-style-game/index.html",
      icon: "./assets/game-icons/018-suika-drop.jpg",
      alt: "器の中で丸いフルーツが合体するアイコン"
    },
    {
      number: "017",
      title: "Naval Strike",
      genre: "Strategy",
      description: "10×10の海域へ艦隊を配置し、レーダーを頼りにCPU艦隊の位置を読み切るターン制の海戦ボードゲームです。",
      href: "./017_naval-battle/index.html",
      icon: "./assets/game-icons/017-naval-strike.jpg",
      alt: "グリッドの海とレーダーに映る二隻の船のアイコン"
    },
    {
      number: "016",
      title: "潜入コード: ゼロ",
      genre: "Stealth",
      description: "警備員の視界をかわしながら施設の奥へ進む、スマートフォンでも遊べる見下ろし型ステルスアクションです。",
      href: "./016_stealth-infiltration/index.html",
      icon: "./assets/game-icons/016-stealth-code-zero.jpg",
      alt: "サーチライトを避けて進む潜入者のアイコン"
    },
    {
      number: "015",
      title: "いのちの箱庭",
      genre: "Simulation",
      description: "草、草食動物、肉食動物が世代交代と突然変異を重ねる小さな生態系を、じっくり観察する生命シミュレーターです。",
      href: "./015_inochi-no-hakoniwa/index.html",
      icon: "./assets/game-icons/015-life-garden.jpg",
      alt: "小さな生態系を閉じ込めたガラス箱のアイコン"
    },
    {
      number: "014",
      title: "最強生物トーナメント",
      genre: "Simulation",
      description: "64体の生物が自動で競い、勝者の遺伝子を次世代へつなぐ進化シミュレーション。世代ごとの変化を見守ります。",
      href: "./014_strongest-creature/index.html",
      icon: "./assets/game-icons/014-strongest-creature.jpg",
      alt: "生物のシルエットとDNAとトロフィーのアイコン"
    },
    {
      number: "013",
      title: "Rally Rush",
      genre: "Race",
      description: "ハンドルとターボを使い分け、見下ろし視点のコースを駆け抜けるスピード重視のラリーゲームです。",
      href: "./013_rally-rush/index.html",
      icon: "./assets/game-icons/013-rally-rush.jpg",
      alt: "砂煙を上げてカーブするラリーカーのアイコン"
    },
    {
      number: "012",
      title: "Paint Battle",
      genre: "Action / Online",
      description: "30×30のフィールドを制限時間内に自分の色で塗り広げる陣取りアクション。CPU対戦とオンライン対戦に対応しています。",
      href: "./012_paint-battle/index.html",
      icon: "./assets/game-icons/012-paint-battle.jpg",
      alt: "二色のペイントローラーが陣地を塗るアイコン"
    },
    {
      number: "011",
      title: "スキルオセロ",
      genre: "Board",
      description: "特別なスキルを使いながらCPUと戦う8×8のオセロ。盤面を返すだけではない逆転の駆け引きを楽しめます。",
      href: "./011_skill-othello/index.html",
      icon: "./assets/game-icons/011-skill-othello.jpg",
      alt: "スキルの光をまとって返るオセロ石のアイコン"
    },
    {
      number: "010",
      title: "Retro Plate Baseball",
      genre: "Sports",
      description: "1イニングで勝負する、テンポのよいレトロ野球ゲーム。投球を見極め、狙ったコースへ打ち返します。",
      href: "./010_retro-baseball/index.html",
      icon: "./assets/game-icons/010-retro-baseball.jpg",
      alt: "バットがボールを打ち返す野球のアイコン"
    },
    {
      number: "009",
      title: "Frontier Below",
      genre: "Sandbox",
      description: "地下世界を探索し、素材を採掘して道具や建物を作る2Dサンドボックス。暗い洞窟の奥へ自分の拠点を広げます。",
      href: "./009_block-sandbox/index.html",
      icon: "./assets/game-icons/009-frontier-below.jpg",
      alt: "ランタンを持つ探検家と地下洞窟のアイコン"
    },
    {
      number: "008",
      title: "消える三目並べ",
      genre: "Board",
      description: "古い手から順番に盤面から消えていくCPU対戦の三目並べ。置ける数が限られるため、先を読む力が試されます。",
      href: "./008_disappearing-tictactoe/index.html",
      icon: "./assets/game-icons/008-disappearing-tictactoe.jpg",
      alt: "一つの駒が消えかけている三目並べのアイコン"
    },
    {
      number: "007",
      title: "傾きバランス",
      genre: "Motion",
      description: "スマートフォンを傾けてボールを操作し、障害物を避けながらゴールを目指すバランスゲームです。",
      href: "./007_tilt-ball/index.html",
      icon: "./assets/game-icons/007-tilt-ball.jpg",
      alt: "傾いた台をボールが転がるアイコン"
    },
    {
      number: "006",
      title: "AI遺産",
      genre: "Sound novel",
      description: "残された記憶を文章、背景、音の演出でたどるSFサウンドノベル『Last Memory Protocol』。選択の先で物語が変化します。",
      href: "./006_sound-novel/index.html",
      icon: "./assets/game-icons/006-ai-legacy.jpg",
      alt: "記憶カプセルに浮かぶ光の花のアイコン"
    },
    {
      number: "005",
      title: "Spider Rush",
      genre: "Action",
      description: "ワイヤーを伸ばして地形を飛び移り、勢いを保ったまま進む高速スクロールアクションです。",
      href: "./005_spider-rush/index.html",
      icon: "./assets/game-icons/005-spider-rush.jpg",
      alt: "糸で夜の街をスイングするマスコットのアイコン"
    },
    {
      number: "004",
      title: "Trace Escape",
      genre: "Puzzle",
      description: "走るキャラクターの前に線を描いて橋や足場を作り、穴や障害物を越えてゴールへ導くパズルアクションです。",
      href: "./004_trace-escape/index.html",
      icon: "./assets/game-icons/004-trace-escape.jpg",
      alt: "光る線で描いた橋を走るキャラクターのアイコン"
    },
    {
      number: "003",
      title: "Rune Grid Duel",
      genre: "Battle / Cards",
      description: "盤面へカードを置いてポーカー役を作り、攻撃やスキルへ変換する戦術バトル。相手の配置を読みながらダンジョンを進みます。",
      href: "./003_SwordAndPoker/poker-dungeon/index.html",
      icon: "./assets/game-icons/003-rune-grid-duel.jpg",
      alt: "ルーンカードの盤面と剣と盾のアイコン"
    },
    {
      number: "002",
      title: "ひもパックバトル",
      genre: "Physics / Action",
      description: "紐を引いてパックを弾き、相手へぶつける物理対戦アクション。引く方向と力加減が勝負を左右します。",
      href: "./002_himopack-battle/index.html",
      icon: "./assets/game-icons/002-himopack-battle.jpg",
      alt: "紐で引かれた二つのパックがぶつかるアイコン"
    },
    {
      number: "001",
      title: "五目並べ",
      genre: "Board",
      description: "15×15の盤面へ黒石と白石を交互に置き、縦・横・斜めのいずれかに5個並べる定番ボードゲームです。",
      href: "./001_gomoku/index.html",
      icon: "./assets/game-icons/001-gomoku.jpg",
      alt: "木の盤に黒石と白石が五つ並ぶアイコン"
    }
  ];

  const HOLD_DELAY = 620;
  const MOVE_TOLERANCE = 12;
  const grid = document.querySelector("#games");
  const dialog = document.querySelector("#gameDetails");
  const closeButton = document.querySelector("#detailClose");
  const detailIcon = document.querySelector("#detailIcon");
  const detailGenre = document.querySelector("#detailGenre");
  const detailTitle = document.querySelector("#detailTitle");
  const detailDescription = document.querySelector("#detailDescription");
  const detailPlay = document.querySelector("#detailPlay");

  let holdTimer = 0;
  let activeCard = null;
  let startX = 0;
  let startY = 0;
  let suppressNextClick = false;

  function clearHold() {
    window.clearTimeout(holdTimer);
    holdTimer = 0;
    if (activeCard) activeCard.classList.remove("holding");
    activeCard = null;
  }

  function closeDetails() {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function openDetails(game) {
    detailIcon.src = game.icon;
    detailIcon.alt = game.alt;
    detailGenre.textContent = game.genre;
    detailTitle.textContent = game.title;
    detailDescription.textContent = game.description;
    detailPlay.href = game.href;
    detailPlay.textContent = `${game.cta || "このゲームを遊ぶ"} ↗`;

    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function bindLongPress(card, game) {
    card.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;

      clearHold();
      activeCard = card;
      startX = event.clientX;
      startY = event.clientY;
      card.classList.add("holding");

      holdTimer = window.setTimeout(() => {
        suppressNextClick = true;
        card.classList.remove("holding");
        activeCard = null;
        openDetails(game);
        if (navigator.vibrate) navigator.vibrate(22);
      }, HOLD_DELAY);
    });

    card.addEventListener("pointermove", (event) => {
      if (activeCard !== card) return;
      if (Math.hypot(event.clientX - startX, event.clientY - startY) > MOVE_TOLERANCE) {
        clearHold();
      }
    });

    ["pointerup", "pointercancel", "pointerleave"].forEach((eventName) => {
      card.addEventListener(eventName, clearHold);
    });

    card.addEventListener("click", (event) => {
      if (!suppressNextClick) return;
      event.preventDefault();
      suppressNextClick = false;
    });

    card.addEventListener("contextmenu", (event) => {
      if (window.matchMedia("(pointer: coarse)").matches) event.preventDefault();
    });
  }

  games.forEach((game, index) => {
    const item = document.createElement("article");
    item.className = "game-item";

    const card = document.createElement("a");
    card.className = "game-card";
    card.href = game.href;
    card.setAttribute("aria-label", game.ariaLabel || game.title + "を遊ぶ");

    const number = document.createElement("span");
    number.className = "game-number";
    number.textContent = game.number;

    const image = document.createElement("img");
    image.src = game.icon;
    image.alt = game.alt;
    image.width = 384;
    image.height = 384;
    image.decoding = "async";
    image.loading = index < 3 ? "eager" : "lazy";
    if (index === 0) image.fetchPriority = "high";

    const copy = document.createElement("div");
    copy.className = "game-copy";

    const genre = document.createElement("span");
    genre.textContent = game.genre;

    const title = document.createElement("h2");
    title.textContent = game.title;

    const progress = document.createElement("i");
    progress.className = "hold-progress";
    progress.setAttribute("aria-hidden", "true");

    const details = document.createElement("button");
    details.className = "details-button";
    details.type = "button";
    details.textContent = "i";
    details.setAttribute("aria-label", game.title + "の説明を見る");
    details.addEventListener("click", () => openDetails(game));

    copy.append(genre, title);
    card.append(number, image, copy, progress);
    item.append(card, details);
    grid.append(item);
    bindLongPress(card, game);
  });

  closeButton.addEventListener("click", closeDetails);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDetails();
  });
  dialog.addEventListener("close", () => {
    detailIcon.removeAttribute("src");
    suppressNextClick = false;
  });

  window.addEventListener("blur", clearHold);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearHold();
  });
})();
