import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from '../dist/server/index.js';
import {sections,documentFor,parseDraft,SCHEMA} from '../public/shop-brief-a478387301e21db258e2be6a6b583654/model.mjs';
const path='/shop-brief-a478387301e21db258e2be6a6b583654';
async function request(suffix='/',method='GET'){
 const context={waitUntil(){},passThroughOnException(){}};
 return worker.fetch(new Request('https://13thoni.com'+path+suffix,{method}),{ASSETS:{fetch:async request=>{
  const url=new URL(request.url),name=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{return new Response(await readFile(new URL('../dist/client'+name,import.meta.url)),{headers:{'content-type':name.endsWith('.html')?'text/html':'text/javascript'}});}catch{return new Response('Not found',{status:404});}
 }}},context);
}
test('standalone questionnaire is signed-out, noindex and not linked from navigation or sitemap',async()=>{
 const response=await request();assert.equal(response.status,200);
  assert.match(response.headers.get('x-robots-tag'),/noindex/);assert.match(response.headers.get('cache-control'),/no-store/);assert.match(response.headers.get('cache-control'),/no-transform/);
 const html=await response.text();assert.match(html,/Every answer is optional/);assert.match(html,/does not send answers to a server/);assert.match(html,/send it back/);
 assert.doesNotMatch(html,/<form\b/,'no native GET form can put answers in URLs');
 for(const file of ['public/sitemap.xml','public/library/index.html','prototypes/console-dashboard/catalog.mjs'])assert.ok(!(await readFile(file,'utf8')).includes(path),file);
});
test('questionnaire is read-only on the server and cannot be embedded or send form data',async()=>{
 assert.equal((await request('/','POST')).status,405);
 const response=await request();assert.match(response.headers.get('content-security-policy'),/connect-src 'none'/);assert.match(response.headers.get('content-security-policy'),/form-action 'none'/);assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(response.headers.get('referrer-policy'),'no-referrer');
 const redirect=await request('');assert.equal(redirect.status,308);assert.equal(redirect.headers.get('location'),'https://13thoni.com'+path+'/');
 const asset=await request('/model.mjs');assert.equal(asset.status,200);assert.match(asset.headers.get('x-robots-tag'),/noindex/);
});
test('exports readable, versioned JSON with stable core keys and optional answers',()=>{
 const answers={products:{items:[],notSure:true},delivery:{methods:[],notSure:true}};
 const record=documentFor(answers,new Date('2026-12-04T12:00:00Z'));
 assert.equal(record.schema,SCHEMA);assert.equal(record.schemaVersion,1);assert.equal(record.sharingMethod,'download_and_send');assert.deepEqual(record.answers,answers);
 assert.deepEqual(parseDraft(JSON.stringify(record)),record);
 assert.deepEqual(sections.map(section=>section.id),['products','delivery','goals','assets','handoff','approvals','budget','other']);
 assert.equal(sections.find(section=>section.id==='handoff').fields[0].limit,3);
});
test('draft loading rejects corrupt, oversized and unsupported-version data',()=>{
 for(const raw of [null,'{','x'.repeat(100001),'{}',JSON.stringify({schema:SCHEMA,schemaVersion:2,answers:{}}),JSON.stringify({schema:SCHEMA,schemaVersion:1,answers:[]})])assert.equal(parseDraft(raw),null);
});
