import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gestureIntent,shouldLaunchGesture} from './deck-gestures.mjs';
test('direction lock ignores jitter and ambiguous diagonals',()=>{
 assert.equal(gestureIntent(4,-9),'pending');assert.equal(gestureIntent(38,-8),'horizontal');
 assert.equal(gestureIntent(5,-32),'up');assert.equal(gestureIntent(4,32),'down');
 assert.equal(gestureIntent(31,-32),'cancel');
});
test('a deliberate fresh selected-card upward pull opens',()=>assert.equal(shouldLaunchGesture({mode:'up',eligible:true,dx:10,dy:-115}),true));
test('a short fast upward flick opens',()=>assert.equal(shouldLaunchGesture({mode:'up',eligible:true,dx:4,dy:-48,upSpeed:1000,recentMs:40}),true));
test('browsing or touching an unselected card cannot open it',()=>{
 assert.equal(shouldLaunchGesture({mode:'horizontal',eligible:true,dx:140,dy:-110}),false);
 assert.equal(shouldLaunchGesture({mode:'up',eligible:false,dx:0,dy:-200}),false);
});
test('short, slow, stale, diagonal, reversed and cancelled swipes do not open',()=>{
 const good={mode:'up',eligible:true,dx:0,dy:-110};
 for(const changed of [{dy:-20,upSpeed:1200,recentMs:10},{dy:-60,upSpeed:120,recentMs:10},{dy:-60,upSpeed:1200,recentMs:150},{dx:120},{dy:20},{cancelled:true}])assert.equal(shouldLaunchGesture({...good,...changed}),false);
});
