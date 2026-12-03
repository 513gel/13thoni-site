import {test} from 'node:test';
import assert from 'node:assert/strict';
import {alphaBounds,cropLayout,restingLogoWidth} from './logo-layout.mjs';
test('transparent padding is excluded from the visible logo bounds',()=>{
 const pixels=new Uint8ClampedArray(8*6*4);
 for(let y=1;y<5;y++)for(let x=2;x<7;x++)pixels[(y*8+x)*4+3]=255;
 assert.deepEqual(alphaBounds(pixels,8,6),{left:2,top:1,width:5,height:4});
});
test('faint transparent specks do not make a small logo appear smaller',()=>{
 const pixels=new Uint8ClampedArray(4*4*4);pixels[3]=1;pixels[(2*4+2)*4+3]=255;
 assert.deepEqual(alphaBounds(pixels,4,4),{left:2,top:2,width:1,height:1});
});
test('empty or unreadable images have a safe uncropped fallback',()=>{
 assert.equal(alphaBounds(new Uint8ClampedArray(16),2,2),null);
 assert.equal(alphaBounds([],2,2),null);
 assert.deepEqual(cropLayout(null,437,120),{aspectRatio:'437 / 120',width:'100%',height:'100%',left:'0%',top:'0%'});
});
test('cropping preserves image proportions while removing padded margins',()=>{
 const result=cropLayout({left:232,top:202,width:1344,height:271},1800,700);
 assert.equal(result.aspectRatio,'1344 / 271');
 assert.ok(Math.abs(parseFloat(result.width)*1344/1800-100)<1e-9);
 assert.ok(Math.abs(parseFloat(result.height)*271/700-100)<1e-9);
 assert.ok(Math.abs(parseFloat(result.left)*1344/232+100)<1e-9);
});
test('resting logos share a visible width with breathing room on narrow cards',()=>{
 assert.equal(restingLogoWidth(160),89.60000000000001);
 assert.ok(Math.abs(restingLogoWidth(195)-109.2)<1e-8);
 assert.equal(restingLogoWidth(546),245);
 assert.equal(restingLogoWidth(819),245);
});
