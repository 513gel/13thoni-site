import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BORDER_STYLES,borderStudyChoice} from './border-studies.mjs';

test('border studies never alter the default review without explicit opt-in',()=>{
 for(const search of ['', '?border=full','?border-study=false','?border-study=0'])assert.equal(borderStudyChoice(search),null);
});
test('all four shareable border choices resolve correctly',()=>{
 assert.equal(BORDER_STYLES.length,4);
 assert.equal(new Set(BORDER_STYLES.map(style=>style.id)).size,4);
 for(const style of BORDER_STYLES)assert.equal(borderStudyChoice('?border-study=1&border='+style.id),style.id);
});
test('missing or unrecognized styles use the inner-rim comparison safely',()=>{
 for(const search of ['?border-study=1','?border-study=1&border=garbage','?border-study=1&border=%22%20onclick%3Dalert(1)'])assert.equal(borderStudyChoice(search),'inner');
});
