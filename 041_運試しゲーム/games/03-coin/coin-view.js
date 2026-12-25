'use strict';
const drawCoin = (() => {
  const canvas = document.querySelector('#coin');
  const ctx = canvas.getContext('2d');
  const shadow = document.querySelector('#coin-shadow');
  const slot = document.querySelector('#slot');
  const {radius:r,thickness,slot:s} = Coin;
  Object.assign(slot.style, {left:(s.x-s.width/2)/10+'em',top:(s.y-s.height/2)/10+'em',
    width:s.width/10+'em',height:s.height/10+'em'});
  ctx.setTransform(3,0,0,3,120,120);
  const gold = ctx.createLinearGradient(-18,-26,15,27);
  gold.addColorStop(0,'#fff5ad');
  gold.addColorStop(.42,'#ffda47');
  gold.addColorStop(1,'#f49a16');

  function face(back,roll) {
    ctx.beginPath();
    ctx.arc(0,0,r-1,0,2*Math.PI);
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.strokeStyle = '#743e1e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.rotate(roll);
    ctx.strokeStyle = '#c78016';
    ctx.beginPath();
    ctx.arc(0,0,24,0,2*Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#a76013';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px Arial';
    ctx.fillText(back ? '★' : '1',0,12);
    ctx.strokeStyle = '#fff9cd';
    ctx.beginPath();
    ctx.arc(0,0,27,3.55,4.88);
    ctx.stroke();
  }

  return function draw({x,y,angle,roll,lift,depth}, elapsed=-1) {
    const held = document.querySelector('main').dataset.state === 'held';
    const height = lift + (held ? 6 : 0);
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const rx = Math.abs(cosine)*r, half = Math.abs(sine)*thickness/2;
    const shrink = 1-height/210;
    shadow.style.transform = `translate(${(x-r)/10}em,${(y-r+4)/10}em) scale(${Coin.width(angle)/64*shrink},${shrink})`;
    shadow.style.opacity = (1-depth)*.26*shrink;
    canvas.style.transform = `translate(${(x-40)/10}em,${(y-height-40)/10}em)`;
    const pulse = Math.max(0,Math.min(1,elapsed/.35));
    slot.style.setProperty('--glow',Math.sin(Math.PI*pulse)*.85);
    slot.style.setProperty('--pulse',.8+pulse*.55);
    ctx.clearRect(-40,-40,80,80);
    if (depth >= 1) return;
    ctx.save();
    // The lower lip occludes the sinking coin. Keep the canvas fixed
    // to the slot, so nothing is painted on the board below it.
    if (depth > 0) {
      ctx.beginPath();
      ctx.rect(s.x-x-s.width/2,s.y-y-s.height/2,s.width,s.height);
      ctx.clip();
      ctx.translate(0,depth*(s.height/2+r));
    }
    // The outline is the union of the two projected faces and their rim.
    ctx.beginPath();
    ctx.ellipse(-half,0,rx,r,0,Math.PI/2,1.5*Math.PI);
    ctx.ellipse(half,0,rx,r,0,-Math.PI/2,Math.PI/2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#8c4b14';
    ctx.fillRect(-36,-r,72,2*r);
    for (let i=-30;i<31;i+=4) {
      ctx.fillStyle = i<0 ? '#ffd859' : '#eda424';
      ctx.fillRect(-rx-half+1,i,2*(rx+half)-2,2.8);
    }
    if (rx>.08) {
      ctx.translate(Math.sign(cosine)*sine*thickness/2,0);
      ctx.scale(Math.abs(cosine),1);
      face(cosine<0,roll);
    }
    ctx.restore();
  };
})();
