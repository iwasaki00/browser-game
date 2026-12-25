'use strict';
const main = document.querySelector('main');
const piece = document.querySelector('#block');
const ring = document.querySelector('#ring');
const sound = createSound(document.querySelector('#sound'));
const paper = document.querySelector('#paper');
const spark = document.querySelector('#spark');
const title = document.querySelector('h1');
const field = document.querySelector('#field');
const legacy=new URLSearchParams(location.search).get('legacy')==='1';
main.classList.toggle('normal',!legacy);
const outcome=document.querySelector('#outcome');
const games = [
  { id:'01', name:'ピタッとブロック', hint:'四角を弾いてみよう', icon:'games/01-block/menu-icon.svg',
    target:piece, model:Block, draw:drawBlock, effect:sound.knock },
  { id:'02', name:'ゴミ箱シュート', hint:'紙を弾いてみよう', icon:'games/02-paper/shoot.svg',
    target:paper, model:Paper, draw:drawPaper, effect:sound.rustle },
  { id:'03', name:'コイン投入口', hint:'コインを弾いてみよう', icon:'games/03-coin/coin.svg',
    target:document.querySelector('#coin'), model:Coin, draw:drawCoin, effect:sound.chime, rim:sound.rim },
  { id:'04', name:'ボトルフリップ', hint:'ボトルを弾いてみよう', icon:'games/04-bottle/bottle.svg',
    target:document.querySelector('#bottle'), model:Bottle, draw:drawBottle, effect:sound.bottle },
  { id:'05', name:'奇跡のバスケット', hint:'ボールを弾いてみよう', icon:'games/05-hoops/hoops.svg',
    target:document.querySelector('#basketball'), model:Hoops, draw:drawHoops, effect:sound.hoops },
  { id:'06', name:'奇跡のビリヤード', hint:'白球を弾いてみよう', icon:'games/06-pool/pool.svg',
    target:document.querySelector('#cue'), model:Pool, draw:drawPool, effect:sound.pool },
  { id:'07', name:'ピタッとパズル', hint:'ピースをひとつ弾いてみよう', icon:'games/07-puzzle/puzzle.svg',
    target:document.querySelector('#puzzle'), model:Puzzle, draw:PuzzleView.draw,
    pick:PuzzleView.pick, effect:sound.puzzle },
  { id:'08', name:'USB一発挿し', hint:'USB端子を弾いてみよう', icon:'games/08-usb/usb.svg',
    target:document.querySelector('#usb'), model:USB, draw:drawUSB, effect:sound.usb },
  { id:'09', name:'奇跡のダーツ', hint:'ダーツを弾いてみよう', icon:'games/09-darts/darts.svg',
    target:document.querySelector('#dart'), model:Darts, draw:drawDarts, effect:sound.darts },
  { id:'10', name:'スルスルほどけるケーブル', hint:'プラグを引いてみよう', icon:'games/10-cable/cable.svg',
    target:document.querySelector('#plug'), model:Cable, draw:CableView.draw,
    pick:CableView.pick, effect:sound.cable }
].filter(game=>legacy||Physical.ids.includes(game.id));
if(!legacy){
  const hints=['四角を弾いてみよう','紙を上に弾いてみよう','コインを下に弾いてみよう',
    '上に弾いて一回転させよう','リングを狙って上に弾こう','白球で番号球を落とそう','真ん中を狙って上に弾こう'];
  games.forEach((game,i)=>game.hint=hints[i]);
}
let current, tape, stop;
const requestedMode=new URLSearchParams(location.search).get('mode');
const mode=Variety.modes.includes(requestedMode)?requestedMode:'BALANCED';

function drawBlock({ x, y, angle, depth }, elapsed = -1) {
  const h = (1 - depth) * (main.dataset.state === 'held' ? 1.55 : 1);
  piece.style.transform = `translate(${x/10-3}em,${y/10-3}em) rotate(${angle}rad)`;
  // Counter-rotate the cast shadow so the light stays overhead.
  const offset = d => `${Math.sin(angle)*d*h}em ${Math.cos(angle)*d*h}em`;
  piece.style.boxShadow = `inset 0 .32em #ffffff58, inset 0 -.22em #bf342a47,
    ${offset(.41)} 0 -.17em #d3492f, ${offset(.44)} 0 var(--ink),
    ${offset(.87)} ${.43*h}em rgba(28,64,65,${.28*h})`;
  const pulse = elapsed < 0 ? 0 : Math.min(1, elapsed / .24);
  ring.style.opacity = elapsed < 0 ? 0 : 1 - pulse;
  ring.style.transform = `scale(${1 + pulse * .75})`;
}
function drawPaper({x,y,angle,depth,behind}, elapsed = -10) {
  const size = (1 - depth*.31) * (main.dataset.state === 'held' ? 1.1 : 1);
  paper.style.transform = `translate(${x/10-3}em,${y/10-3}em) rotate(${angle}rad) scale(${size})`;
  // Pass behind the front wall only once the ball is above the opening.
  paper.style.zIndex = behind==null?(elapsed < -.56 ? 3 : 1):(behind ? 1 : 3);
  const pulse = Math.max(0, Math.min(1, (elapsed+.16)/.47));
  spark.style.opacity = Math.sin(Math.PI*pulse);
  spark.style.transform = `translateY(${-pulse*3}em)`;
}

function reset() {
  outcome.textContent='';
  main.dataset.state = 'ready';
  current.draw(current.model.start);
}
function run(slow) {
  outcome.textContent='';
  main.dataset.state = slow ? 'slow' : 'playing';
  if(slow)current.replayStarted?.(tape);
  sound.unlock();
  stop = Replay.play(tape, slow ? .5 : 1, current.draw, current.effect, () => {
    main.dataset.state = 'done';
    if(current.complete)current.complete(tape,slow);
    else if(legacy){if(!slow)Variety.complete(current.id,mode,tape);}
    else{
      outcome.dataset.result=tape.success?'hit':'miss';
      outcome.textContent=tape.success?'成功！':'惜しい！';
    }
  }, current.rim);
}
function select(game) {
  outcome.textContent='';
  stop?.();
  sound.stop();
  current?.cancel();
  current = game;
  tape = null;
  main.dataset.game = game?.id || '';
  if (!game) {
    title.textContent = '運試しゲーム';
    main.dataset.state = 'home';
    return;
  }
  const badge = document.createElement('span');
  badge.textContent = game.id;
  title.replaceChildren(badge, game.name);
  document.querySelector('#hint span').textContent = game.hint;
  reset();
}

for (const game of games) {
  const card = document.createElement('button');
  card.innerHTML = `<img alt="" src="${game.icon}"><span><small>${game.id}</small>
    <strong>${game.name}</strong><b>PLAY ▸</b></span>`;
  card.onclick = () => select(game);
  document.querySelector('#cards').append(card);
  let selected;
  game.cancel = bindFlick(field, game.target, e => {
    if (current !== game || main.dataset.state !== 'ready') return false;
    selected = game.pick?.(e);
    if (selected === -1) return false;
    main.dataset.state = 'held';
    game.draw(game.model.start, undefined, selected);
    return true;
  }, (vx, vy) => {
    if(!legacy){
      tape=Physical.launch(game.id,vx,vy);
      run(false);
      return;
    }
    const motion=Variety.choose(game,vx,vy,selected,mode,Variety.history(game.id,mode));
    tape = Replay.record(withContacts(game.id,motion));
    tape.route=motion.route;
    tape.natural=motion.natural;
    run(false);
  }, reset);
}
document.querySelector('#again').onclick = () => {
  if (main.dataset.state === 'done') reset();
};
document.querySelector('#watch').onclick = () => {
  if (main.dataset.state === 'done') run(true);
};
document.querySelector('#next').onclick = () => {
  if (main.dataset.state === 'done') select(games[(games.indexOf(current)+1)%games.length]);
};
document.querySelector('#home').onclick = () => select(null);
