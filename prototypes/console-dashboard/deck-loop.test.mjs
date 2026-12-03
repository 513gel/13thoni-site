import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loopCopies,wrapScroll,cleanOrder,orderedIds,moveTitle} from './deck-loop.mjs';
test('a single search result does not repeat; short decks get enough buffer',()=>{
 assert.equal(loopCopies(1,200,1200),1);
 assert.equal(loopCopies(6,1400,1200),3);
 assert.equal(loopCopies(2,400,1200),5);
});
test('scroll wraps both ways, including several complete laps',()=>{
 assert.deepEqual(wrapScroll(3450,1400,1400),{left:2050,cycles:1});
 assert.deepEqual(wrapScroll(1399,1400,1400),{left:2799,cycles:-1});
 assert.deepEqual(wrapScroll(7000,1400,1400),{left:1400,cycles:4});
 assert.deepEqual(wrapScroll(123,0,0),{left:123,cycles:0});
});
test('wrapping preserves every fractional pixel and visual phase',()=>{
 const original=100.625,period=236.25*6,result=wrapScroll(original,period,period);
 assert.equal(result.left-original,-result.cycles*period);
 assert.ok(result.left>=period&&result.left<period*2);
});
test('saved orders discard unknown/duplicate titles and include new ones',()=>{
 assert.deepEqual(cleanOrder(['b','b','old'],['a','b','c']),['b','a','c']);
 assert.deepEqual(cleanOrder(null,['a','b']),['a','b']);
});
test('adding Retake preserves a returning visitor\'s deck order and favorites',()=>{
 const saved=['mottle','waterway','null-hand','glyphshift','kowan-drift','pixel-forge'];
 const current=['kowan-drift','null-hand','retake','mottle','pixel-forge','glyphshift','waterway'];
 const restored=cleanOrder(saved,current);
 assert.deepEqual(restored,[...saved,'retake']);
 assert.deepEqual(orderedIds(restored,new Set(['waterway','null-hand'])),['waterway','null-hand','mottle','glyphshift','kowan-drift','pixel-forge','retake']);
});
test('favorites come first without losing the custom order in either group',()=>{
 assert.deepEqual(orderedIds(['c','a','b','d'],new Set(['a','d'])),['a','d','c','b']);
});
test('drop before and after moves the real title, never a duplicate copy',()=>{
 assert.deepEqual(moveTitle(['a','b','c'],'c','a',false,new Set()),['c','a','b']);
 assert.deepEqual(moveTitle(['a','b','c'],'a','c',true,new Set()),['b','c','a']);
});
test('dragging cannot silently star/unstar or cross the favorites boundary',()=>{
 assert.deepEqual(moveTitle(['a','b','c'],'a','c',true,new Set(['a'])),['a','b','c']);
});
