import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EDGE_PAN,edgePanSpeed,easedEdgeVelocity} from './deck-hover.mjs';
test('edge pan is still in the middle and points towards either edge',()=>{
 assert.equal(edgePanSpeed(500,100,900),0);
 assert.equal(edgePanSpeed(100,100,900),-1080);
 assert.equal(edgePanSpeed(900,100,900),1080);
 assert.equal(edgePanSpeed(950,100,900),0);
});
test('edge speed ramps progressively rather than jumping at entry',()=>{
 assert.ok(edgePanSpeed(850,100,900)>edgePanSpeed(800,100,900));
 assert.ok(edgePanSpeed(800,100,900)>0);
 assert.ok(edgePanSpeed(800,100,900)<1080);
});
test('panning starts well before the former four-percent side borders',()=>{
 assert.equal(edgePanSpeed(600,0,1200),0);
 assert.ok(edgePanSpeed(300,0,1200)<0);
 assert.ok(edgePanSpeed(900,0,1200)>0);
 assert.equal(edgePanSpeed(48,0,1200),-EDGE_PAN.maxSpeed);
 assert.equal(edgePanSpeed(1152,0,1200),EDGE_PAN.maxSpeed);
});
test('both outer zones hold maximum speed, not just the final edge pixel',()=>{
 for(const offset of [0,1,12,48,95]){
  assert.equal(edgePanSpeed(offset,0,1200),-EDGE_PAN.maxSpeed);
  assert.equal(edgePanSpeed(1200-offset,0,1200),EDGE_PAN.maxSpeed);
 }
});
test('edge acceleration and stopping ease without overshooting',()=>{
 const speed=easedEdgeVelocity(0,720,1/60);
 assert.ok(speed>0&&speed<720);
 const stop=easedEdgeVelocity(speed,0,1/60);
 assert.ok(stop>0&&stop<speed);
 assert.equal(easedEdgeVelocity(0,720,0),0);
});
