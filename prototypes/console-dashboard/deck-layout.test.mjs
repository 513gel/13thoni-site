import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deckSize} from './deck-layout.mjs';
import {catalog} from './catalog.mjs';

test('desktop browsing fits three complete diagonals and part of a fourth',()=>{
  const hd=deckSize({width:1920,height:1080,chromeHeight:264});
  const qhd=deckSize({width:2560,height:1440,chromeHeight:264});
  assert.equal(hd.width,480);
  assert.equal(qhd.width,600);
  for(const width of [1280,1440,1920,2560]){
    const card=deckSize({width,height:1440,chromeHeight:164});
    const diagonal=card.width+Math.tan(28*Math.PI/180)*card.height;
    assert.ok(diagonal+2*card.width*.75<width,'three full covers fit');
    assert.ok(card.width<=width*.25,'oversized cards do not consume the viewport');
  }
});
test('the entire raised diagonal fits narrow phones and portrait browsers',()=>{
  for(const width of [320,360,390,430,700,701,820,1000]){
    const card=deckSize({width,height:1200,chromeHeight:300});
    const envelope=(card.width+Math.tan(28*Math.PI/180)*card.height)*1.06;
    assert.ok(envelope<=width-19,`${width}: ${envelope}`);
  }
});
test('compact and landscape windows retain usable covers and natural page scrolling',()=>{
  for(const [width,height] of [[844,390],[1024,600],[1280,720]]){
    const card=deckSize({width,height,chromeHeight:264});
    assert.ok(card.width>=240);
    assert.ok(Number.isFinite(card.width)&&Number.isFinite(card.height));
  }
});
test('phone cover proportions stay unchanged',()=>{
  const card=deckSize({width:390,height:844,chromeHeight:300});
  assert.equal(card.width,195);
  assert.equal(card.height,195*1.42);
});
test('all seven titles have distinct, explanatory copy and real launch URLs',()=>{
  assert.equal(catalog.length,7);
  assert.equal(new Set(catalog.map(item=>item.id)).size,catalog.length);
  for(const item of catalog){
    const words=item.description.split(/\s+/).length;
    assert.ok(words>=30&&words<=65,`${item.id}: ${words} words`);
    assert.ok(new URL(item.href).protocol==='https:');
    assert.ok(item.art);
    assert.doesNotMatch(item.description,/find your line|build your own look|keep.*together/i);
  }
  assert.match(catalog.find(item=>item.id==='null-hand').description,/overheat|cool|card effects/i);
  assert.match(catalog.find(item=>item.id==='glyphshift').description,/own text.*PNG.*WebM/);
  assert.match(catalog.find(item=>item.id==='waterway').description,/locations private/);
});
