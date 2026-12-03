import {test} from 'node:test';
import assert from 'node:assert/strict';
import {safeLibraryUrl,gameLaunchUrl,readReturnState,LIBRARY_FALLBACK} from './library-return.mjs';

test('library return accepts only the site root and exact local preview',()=>{
  for(const url of ['https://13thoni.com/#deck','https://www.13thoni.com/#library','http://127.0.0.1:59994/#deck'])assert.equal(safeLibraryUrl(url),url);
  for(const url of ['javascript:alert(1)','data:text/html,hello','//evil.test/','https://13thoni.com.evil.test/','https://13thoni.com/null-hand/','http://127.0.0.1:59995/','https://evil.test/','https://user:pass@13thoni.com/',null])assert.equal(safeLibraryUrl(url),LIBRARY_FALLBACK);
});
test('game launches carry a return URL without losing existing game parameters',()=>{
  const item={kind:'game',href:'https://13thoni.com/games/retake/?touch=1#title'};
  const url=new URL(gameLaunchUrl(item,'http://127.0.0.1:59994/#deck'));
  assert.equal(url.searchParams.get('library'),'http://127.0.0.1:59994/#deck');
  assert.equal(url.searchParams.get('touch'),'1');assert.equal(url.hash,'#title');
  assert.equal(gameLaunchUrl({kind:'app',href:'https://13thoni.com/MOTTLE/'},'http://127.0.0.1:59994/'),'https://13thoni.com/MOTTLE/');
});
const now=100000000;
const valid={version:1,createdAt:now,selectedId:'retake',layout:'deck',category:'game',query:'',favoritesOnly:true,previewOpen:true,phase:.42,scrollY:350};
test('library snapshot preserves selected card, filters, phase and page position',()=>{
  assert.deepEqual(readReturnState(JSON.stringify({...valid,unknown:'discarded'}),['retake'],now),valid);
});
test('invalid, stale or oversized library snapshots fail safely',()=>{
  for(const patch of [{version:2},{selectedId:'missing'},{layout:'invalid'},{category:'private'},{query:[]},{favoritesOnly:'yes'},{phase:1},{phase:-1},{scrollY:-1},{createdAt:now-86400001},{createdAt:now+60001}])assert.equal(readReturnState(JSON.stringify({...valid,...patch}),['retake'],now),null);
  for(const raw of ['broken','null','x'.repeat(12001),null])assert.equal(readReturnState(raw,['retake'],now),null);
});
