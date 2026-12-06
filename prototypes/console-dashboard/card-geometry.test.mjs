import test from 'node:test';
import assert from 'node:assert/strict';
import {fullFrame,detailPlacement} from './card-geometry.mjs';
test('portrait trailers retain every pixel with their native interior proportions',()=>{
 const frame=fullFrame({cardWidth:360,cardHeight:475.2,aspect:.8,viewportWidth:1440,centerX:720});
 assert.ok(Math.abs((frame.width-8)/(frame.height-8)-.8)<1e-9);assert.equal(frame.shiftX,0);assert.equal(frame.height,475.2);
});
test('all source shapes use the same 4:5 frame and fit narrow phones',()=>{
 for(const viewportWidth of [320,390,1440])for(const aspect of [.5625,.8,1,1.6,16/9])for(const centerX of [0,viewportWidth/2,viewportWidth]){
  const frame=fullFrame({cardWidth:195,cardHeight:277,aspect,viewportWidth,centerX});
  assert.ok(frame.width*1.06<=viewportWidth-36+1e-6);
  assert.ok(Math.abs((frame.width-8)/(frame.height-8)-.8)<1e-9);
  const center=centerX+frame.shiftX*1.06;assert.ok(center-frame.width*1.06/2>=17.99);assert.ok(center+frame.width*1.06/2<=viewportWidth-17.99);
 }
});
test('media dimensions cannot change the common frame size',()=>{
 assert.equal(fullFrame({cardWidth:300,cardHeight:400,aspect:NaN,viewportWidth:1200,centerX:600}).aspect,.8);
 const args={cardWidth:300,cardHeight:400,viewportWidth:1200,centerX:600};
 assert.deepEqual(fullFrame({...args,aspect:.5625}),fullFrame({...args,aspect:1.6}));
});
test('details stay beside the full frame when there is space, otherwise below',()=>{
 assert.equal(detailPlacement({frame:{left:500,right:900},viewportWidth:1440,detailWidth:360}).side,'right');
 assert.equal(detailPlacement({frame:{left:700,right:1100},viewportWidth:1200,detailWidth:360}).side,'left');
 assert.equal(detailPlacement({frame:{left:220,right:620},viewportWidth:844,detailWidth:360}).side,'below');
});

