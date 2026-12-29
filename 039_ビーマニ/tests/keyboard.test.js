import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keyboardLayout,paintBar} from '../player/keyboard.js';
import {noteY} from '../player/game.js';

for(const mode of ['piano','equal']) for(const w of [308,363,378,714]) test(mode+' keys and bars '+w,()=>{
  for(const dpr of [1,1.25,2]){
    const width=Math.round(w*dpr);
    const layout=keyboardLayout(w,width,mode);
    const original=keyboardLayout(w,width);
    if(mode==='piano') assert.deepEqual(layout,original);
    else {
      assert.ok(layout.slice(0,5).every(l=>l.width===layout[0].width));
      assert.ok(Math.abs(layout[5].left-original[5].left)<.001);
      assert.equal(layout[5].width,original[5].width);
    }
    let right=0;
    for(const [index,lane] of layout.entries()){
      assert.ok(Math.abs(lane.left-right)<.001);
      assert.ok(lane.cssSize>=44);
      assert.equal(lane.key.kind,['white','black','white','black','white','scratch'][index]);
      assert.equal(lane.key.fill,['#fffbea','#1877ff','#fffbea','#1877ff','#fffbea','#ff8b29'][index]);
      right=lane.left+lane.width;
      if(index%2===1 && index<5) assert.ok(lane.noteWidth<layout[0].noteWidth);
      for(const speed of [1,2.5,6]){
        const rects=[];
        paintBar({fillRect:(...args)=>rects.push(args)},lane,noteY(800,800,48000,500,1.7/speed),dpr);
        const [x,y,b,h]=rects[0];
        assert.ok(Math.abs(x+b/2-lane.center)<.001);
        assert.equal(y+h/2,500);
        assert.ok(rects.every(([left,,size])=>left>=lane.left&&left+size<=right));
      }
    }
    assert.ok(Math.abs(width-right)<.001);
  }
});
