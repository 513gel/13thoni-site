import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gestureIntent,shouldLaunchGesture,nextCardTap} from './deck-gestures.mjs';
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

const tap={id:'retake',x:120,y:250,at:1000,duration:70,travel:0,selected:true,pointerType:'touch'};
test('one tap selects; a nearby second tap on the current card launches once',()=>{
 const first=nextCardTap(null,tap);assert.equal(first.launch,false);
 const second=nextCardTap(first.pending,{...tap,at:1200,x:125,y:245});
 assert.deepEqual(second,{launch:true,pending:null});
 assert.equal(nextCardTap(second.pending,{...tap,at:1350}).launch,false);
});
test('a first tap can select a new card before its second tap launches',()=>{
 const first=nextCardTap(null,{...tap,selected:false});
 assert.equal(nextCardTap(first.pending,{...tap,at:1200}).launch,true);
});
test('slow, distant, different-title and mixed-pointer taps do not launch',()=>{
 for(const changed of [{at:1450},{x:180},{id:'null-hand'},{selected:false},{pointerType:'mouse'}]){
  assert.equal(nextCardTap(tap,{...tap,at:1200,...changed}).launch,false);
 }
});
test('scrolling, holds, cancellation and ghost-click cooldown clear the tap chain',()=>{
 for(const changed of [{dragged:true},{travel:13},{duration:300},{cancelled:true},{blocked:true}]){
  assert.deepEqual(nextCardTap(tap,{...tap,at:1200,...changed}),{launch:false,pending:null});
 }
});
