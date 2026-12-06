// Publish the approved deck without its local layout/border comparison controls.
// Explicit allowlists prevent draft captures, private files and large GIF alternates
// from entering the public release. Existing game payloads remain untouched.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {catalog} from '../prototypes/console-dashboard/catalog.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=path.join(root,'prototypes/console-dashboard');
const output=path.join(root,'public/library');
const files=new Map();
for(const name of ['mockups.css','stacked-deck.css','card-expansion.css','card-expansion.mjs','card-geometry.mjs','deck-gestures.mjs','deck-hover.mjs','deck-loop.mjs','logo-layout.mjs','deck-layout.mjs','library-return.mjs'])files.set(name,Buffer.from((await readFile(path.join(source,name),'utf8')).replaceAll('\r\n','\n')));
for(const name of ['mottle-raingirl.gif','glyphshift-aw-skull.png','pixel-forge.gif','waterway-river.png','logos/kowan-drift.png','logos/null-hand.png','logos/mottle.png','logos/waterway.png'])files.set('assets/'+name,await readFile(path.join(source,'assets',name)));

const productionCatalog=[];
for(const original of catalog){
 const item={...original};
 for(const key of ['art','poster','video','videoFallback','logo']){
  const value=item[key];if(!value)continue;
  if(value.startsWith('original/'))item[key]='/'+value.slice('original/'.length);
  else if(value.startsWith('incoming/')){
   const extension=key==='videoFallback'?'.mp4':key==='video'?'.webm':'.png';
   const name='media/'+item.id+extension;
   files.set(name,await readFile(path.join(source,value)));item[key]=name;
  }
 }
 productionCatalog.push(item);
}
files.set('catalog.mjs',Buffer.from('export const catalog = '+JSON.stringify(productionCatalog,null,2)+';\n'));

let js=(await readFile(path.join(source,'mockups.js'),'utf8')).replaceAll('\r\n','\n');
js=js.replace("import {mountBorderStudy} from './border-studies.mjs';",'')
 .replace('const borderStudy=mountBorderStudy(()=>{stopEdgePan();positionPreview();});','const borderStudy=false;')
 .replace(/setLayout\(borderStudy\?[^\n]+/,"setLayout('deck');")
 .replace(/async function refreshMedia\(\)[\s\S]*$/,'');
if(js.includes('/api/media')||js.includes('mountBorderStudy'))throw Error('Development media/comparison code leaked into the release');
files.set('mockups.js',Buffer.from(js));

const digest=createHash('sha256');
for(const [name,bytes] of [...files].sort(([a],[b])=>a.localeCompare(b)))digest.update(name).update(bytes);
const version=digest.digest('hex').slice(0,16);
const release=path.join(output,'releases',version);
for(const [name,bytes] of files){await mkdir(path.dirname(path.join(release,name)),{recursive:true});await writeFile(path.join(release,name),bytes);}

let html=(await readFile(path.join(source,'index.html'),'utf8')).replaceAll('\r\n','\n');
const toolbar=html.indexOf('  <div class="study-bar">'),shell=html.indexOf('  <div class="console-shell">');
if(toolbar<0||shell<toolbar)throw Error('Could not isolate the review toolbar');
html=html.slice(0,toolbar)+html.slice(shell);
html=html.replace('<title>13th Oni · Dashboard studies</title>',`<title>13th Oni — Games &amp; Apps</title>
  <base href="/library/releases/${version}/">
  <meta name="description" content="Play Kōwan Drift, NULL HAND and Retake. Explore Mottle, Pixel Forge, Glyphshift and Waterway Workbook.">
  <link rel="canonical" href="https://13thoni.com/">
  <link rel="icon" href="/brand/oni-emblem.png">
  <meta property="og:title" content="13th Oni — Games &amp; Apps">
  <meta property="og:description" content="Games, creative tools and projects by 13th Oni.">
  <meta property="og:url" content="https://13thoni.com/">
  <meta property="og:type" content="website">
  <meta property="og:image" content="https://13thoni.com/brand/oni-emblem.png">`)
 .replace('  <link rel="stylesheet" href="border-studies.css">\n','')
 .replace('<body data-layout="deck">','<body data-layout="deck" data-published="true">')
 .replaceAll('/original/brand/oni-emblem.png','/brand/oni-emblem.png')
 .replace('href="./" class="brand"','href="/" class="brand"')
 .replace('</main>',`<noscript><nav aria-label="Games and apps">${productionCatalog.map(item=>`<p><a href="${item.href}">${item.kind==='game'?'Play':'Open'} ${item.title}</a></p>`).join('')}</nav></noscript></main>`);
if(/Dashboard studies|border-studies|Local mockup|\/original\//.test(html))throw Error('Development UI leaked into the homepage');
await mkdir(output,{recursive:true});
await writeFile(path.join(output,'index.html'),html);
await writeFile(path.join(output,'release.json'),JSON.stringify({version,titles:productionCatalog.map(({id})=>id),files:[...files].map(([name,bytes])=>({path:`releases/${version}/${name}`,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}))},null,2)+'\n');
console.log(`Prepared public library ${version}: ${productionCatalog.length} titles, ${files.size} assets`);
