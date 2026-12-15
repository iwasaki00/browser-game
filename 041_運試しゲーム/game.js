'use strict';
const main = document.querySelector('main');
const piece = document.querySelector('#block');
const ring = document.querySelector('#ring');
const sound = createSound(document.querySelector('#sound'));
let tape;

function draw({ x, y, angle, depth }, elapsed = -1) {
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
function reset() {
  main.dataset.state = 'ready';
  draw(Block.start);
}
function run(slow) {
  main.dataset.state = slow ? 'slow' : 'playing';
  sound.unlock();
  Replay.play(tape, slow ? .5 : 1, draw, sound.knock, () => {
    main.dataset.state = 'done';
  });
}
bindFlick(document.querySelector('#field'), piece, () => {
  if (main.dataset.state !== 'ready') return false;
  main.dataset.state = 'held';
  draw(Block.start);
  return true;
}, (vx, vy) => {
  tape = Replay.record(Block.launch(vx, vy));
  run(false);
}, reset);
document.querySelector('#again').onclick = () => {
  if (main.dataset.state === 'done') reset();
};
document.querySelector('#watch').onclick = () => {
  if (main.dataset.state === 'done') run(true);
};
reset();
