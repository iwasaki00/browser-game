'use strict';
const PuzzleView=(()=>{
  const canvas=document.querySelector('#puzzle');
  const c=canvas.getContext('2d');
  c.scale(2,2);
  const ink='#263753', cream='#fff7cf';
  const paths=Puzzle.pieces.map(p=>{
    const shape=new Path2D();
    for (const [x,y] of p.polygon) shape.lineTo(x,y);
    shape.closePath();
    return shape;
  });

  function pick(e) {
    const rect=canvas.getBoundingClientRect();
    const x=(e.clientX-rect.left)*340/rect.width;
    const y=(e.clientY-rect.top)*500/rect.height;
    return Puzzle.pieces.findIndex(({from,angle},i)=>{
      const dx=x-from[0],dy=y-from[1];
      const cos=Math.cos(angle),sin=Math.sin(angle);
      return c.isPointInPath(paths[i],2*(dx*cos+dy*sin),2*(dy*cos-dx*sin));
    });
  }

  function circle(x,y,r,fill) {
    c.fillStyle=fill;
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
  }
  // All four pieces clip the same continuous compass rose.
  function motif() {
    c.strokeStyle=cream;
    c.lineWidth=4;
    c.beginPath();c.arc(0,0,61,0,Math.PI*2);c.stroke();
    for(let i=0;i<4;i++) {
      c.rotate(Math.PI/2);
      circle(61,61,6,cream);
      c.beginPath();c.moveTo(34,67);c.lineTo(67,34);c.stroke();
    }
    c.beginPath();
    for(let i=0;i<16;i++) {
      const angle=i*Math.PI/8;
      const r=i%2?22:i%4?46:73;
      c.lineTo(r*Math.cos(angle),r*Math.sin(angle));
    }
    c.closePath();
    c.fillStyle=cream;c.fill();
    c.strokeStyle=ink;c.lineWidth=2;c.stroke();
    circle(0,0,19,ink);circle(0,0,15,'#ffd451');circle(-4,-4,5,cream);
  }

  function draw(frame,elapsed,selected) {
    c.clearRect(0,0,340,500);
    c.lineJoin='round';
    c.save();
    c.shadowColor='#58488270';c.shadowBlur=13;c.shadowOffsetY=6;
    c.fillStyle=ink;
    c.beginPath();c.roundRect(81,161,178,178,10);c.fill();
    c.restore();
    c.fillStyle='#9e91bc';c.fillRect(85,165,170,170);
    c.fillStyle='#d6cdec';c.fillRect(90,170,160,160);
    c.strokeStyle='#9d8dbd';c.lineWidth=2;c.setLineDash([5,5]);
    for(const line of Puzzle.seams) {
      c.beginPath();
      for(const [x,y] of line) c.lineTo(x,y);
      c.stroke();
    }
    c.setLineDash([]);
    const stacked=Puzzle.pieces.map((p,i)=>({p,i,z:frame['z'+i]+(selected===i?10:0)}));
    stacked.sort((a,b)=>a.z-b.z);
    for(const {p,i,z} of stacked) {
      c.save();
      c.translate(frame['x'+i],frame['y'+i]);
      c.rotate(frame['a'+i]);
      const path=paths[i], fit=frame['fit'+i];
      if(z>0) {
        c.save();
        const bevel=3*(1-fit);
        c.translate(Math.sin(frame['a'+i])*bevel,Math.cos(frame['a'+i])*bevel);
        c.shadowColor='rgba(42,29,68,'+Math.min(.34,z*.08)+')';
        c.shadowBlur=z*.95;c.shadowOffsetY=z*.8;
        c.fillStyle=ink;c.fill(path);
        c.restore();
      }
      c.fillStyle=p.color;c.fill(path);
      c.save();c.clip(path);
      c.translate(170-p.x,250-p.y);
      motif();
      c.restore();
      c.strokeStyle=ink;c.lineWidth=2.4-1.2*fit;c.stroke(path);
      if(frame['light'+i]>0) {
        c.globalAlpha=.26*frame['light'+i];c.fillStyle='white';c.fill(path);
      }
      c.restore();
    }
    if(frame.flash>0) {
      c.save();
      c.globalAlpha=frame.flash;
      c.strokeStyle='#ffdf73';c.lineWidth=4;
      c.shadowColor='#ffbd3d';c.shadowBlur=24;
      c.beginPath();c.roundRect(83,163,174,174,9);c.stroke();
      c.restore();
    }
  }
  return {draw,pick};
})();
