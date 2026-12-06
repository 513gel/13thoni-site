import {gestureIntent,shouldLaunchGesture,nextCardTap} from './deck-gestures.mjs';
import {edgePanSpeed,easedEdgeVelocity} from './deck-hover.mjs';
import {loopCopies,wrapScroll,cleanOrder,orderedIds,moveTitle} from './deck-loop.mjs';
import {alphaBounds,cropLayout,restingLogoWidth} from './logo-layout.mjs';
import {catalog} from './catalog.mjs';
import {deckSize} from './deck-layout.mjs';
import {RETURN_STATE_KEY,gameLaunchUrl,readReturnState} from './library-return.mjs';
import {mountBorderStudy} from './border-studies.mjs';
import {installCardExpansion} from './card-expansion.mjs';
const $ = id => document.getElementById(id);
let cardExpansion=null;
let pendingReturn=null;
try{pendingReturn=readReturnState(sessionStorage.getItem(RETURN_STATE_KEY),catalog.map(item=>item.id));}catch{}
let category=pendingReturn?.category||'all', query=pendingReturn?.query||'', selectedId='kowan-drift', favoritesOnly=pendingReturn?.favoritesOnly||false,raisedId=null,lastPointerType='mouse';
let favorites=new Set();
try { const saved=JSON.parse(localStorage.getItem('oni-dashboard-study-favorites')||'[]'); if(Array.isArray(saved)) favorites=new Set(saved.filter(id=>catalog.some(p=>p.id===id))); } catch {}
let titleOrder=catalog.map(item=>item.id),selectedKey=null,raisedKey=null,loop=null,reorder=null;
try{titleOrder=cleanOrder(JSON.parse(localStorage.getItem('oni-dashboard-study-order')||'null'),titleOrder);}catch{}
selectedId=pendingReturn?.selectedId||orderedIds(titleOrder,favorites)[0];
function announce(message){$('deck-status').textContent=message;}
function saveTitleOrder(next){titleOrder=next;try{localStorage.setItem('oni-dashboard-study-order',JSON.stringify(next));}catch{}announce('Title order saved on this browser.');}
const labels={game:'GAME',app:'APPLICATION',project:'PROJECT'};
function favoriteSave() {try {localStorage.setItem('oni-dashboard-study-favorites',JSON.stringify([...favorites]));}catch{}}
function paintStar(button,on){button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.78 5.63L21 9.54l-4.5 4.39 1.06 6.2L12 17.2l-5.56 2.93 1.06-6.2L3 9.54l6.22-.91Z"/></svg>';button.setAttribute('aria-pressed',String(on));}
function toggleFavorite(id) {
 favorites.has(id)?favorites.delete(id):favorites.add(id);favoriteSave();
 if(inDeck()||favoritesOnly){selectedId=id;clearHover();render();announce((favorites.has(id)?'Starred ':'Unstarred ')+catalog.find(p=>p.id===id).title);return;}
 const button=$('library').querySelector('[data-id="'+id+'"] .tile-favorite');
 if(button)paintStar(button,favorites.has(id));
 paintSelection();
}
function artFor(item,cls) {
  const frame=document.createElement('div');frame.className=cls;
  const reducedMotion=matchMedia('(prefers-reduced-motion:reduce)').matches;
  if(item.video&&!reducedMotion){
   const video=document.createElement('video');video.muted=true;video.autoplay=true;video.loop=true;video.playsInline=true;video.preload='auto';video.poster=item.art;video.src=item.video;video.style.objectFit=item.fit||'cover';video.disablePictureInPicture=true;video.setAttribute('aria-hidden','true');
   let triedFallback=false;
   video.addEventListener('error',()=>{if(item.videoFallback&&!triedFallback){triedFallback=true;video.src=item.videoFallback;video.load();video.play().catch(()=>{});return;}const img=document.createElement('img');img.src=item.poster||item.art;img.alt='';img.draggable=false;img.style.objectFit=item.fit||'cover';video.replaceWith(img);});
   frame.append(video);
  }
  else if(item.art){
   const img=document.createElement('img');img.src=reducedMotion&&item.poster?item.poster:item.art;img.alt='';img.draggable=false;img.loading='lazy';img.style.objectFit=item.fit||'cover';
   if(item.poster&&img.getAttribute('src')!==item.poster)img.addEventListener('error',()=>{img.src=item.poster;},{once:true});
   frame.append(img);
  }
  else {const placeholder=document.createElement('span');placeholder.className='art-pending';placeholder.textContent=item.kind==='game'?'Gameplay loop in progress':'WATERWAY / WORKBOOK';frame.append(placeholder);}
  return frame;
}
function inDeck(){return document.body.dataset.layout==='deck';}
function sizeDeck(){
 if(!inDeck())return;
 const study=document.querySelector('.study-bar'),header=document.querySelector('.dashboard-header'),footer=document.querySelector('.dashboard-footer');
 const sectionStyle=getComputedStyle($('library').closest('section'));
 const studyHeight=study?.offsetHeight||0;
 const chromeHeight=studyHeight+header.offsetHeight+footer.offsetHeight+parseFloat(sectionStyle.paddingTop)+parseFloat(sectionStyle.paddingBottom);
 const layout=deckSize({width:document.documentElement.clientWidth,height:window.innerHeight,chromeHeight});
 document.body.style.setProperty('--study-bar-height',studyHeight+'px');
 $('library').style.setProperty('--rest-logo-width',restingLogoWidth(layout.width)+'px');
 $('library').style.setProperty('--rest-logo-bottom',Math.max(22,Math.min(54,layout.height*.065))+'px');
 for(const [key,value] of Object.entries({'--card-width':layout.width,'--card-height':layout.height,'--deck-pad-top':layout.top,'--deck-pad-bottom':layout.bottom}))$('library').style.setProperty(key,value+'px');
}
function mobileInput(){return matchMedia('(max-width:700px), (pointer:coarse)').matches||lastPointerType==='touch';}
function rememberLibrary(item){
 if(item.kind!=='game')return;
 const phase=loop?((rail.scrollLeft-loop.anchor)%loop.period+loop.period)%loop.period/loop.period:null;
 const snapshot={version:1,createdAt:Date.now(),selectedId:item.id,layout:document.body.dataset.layout,category,query:query.slice(0,500),favoritesOnly,previewOpen:!$('deck-preview').hidden,phase,scrollY:window.scrollY};
 try{sessionStorage.setItem(RETURN_STATE_KEY,JSON.stringify(snapshot));}catch{}
}
function configureLaunch(link,item){
 link.href=gameLaunchUrl(item,location.href);
 link.onclick=()=>rememberLibrary(item);
 if(item.kind==='game')link.removeAttribute('target');
}
function launchItem(id){const item=catalog.find(p=>p.id===id);if(item){rememberLibrary(item);location.assign(gameLaunchUrl(item,location.href));}}
function restoreLibraryPosition(snapshot){
 if(!snapshot)return;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  stopEdgePan();cancelAnimationFrame(panFrame);clearTimeout(scrollTimer);programmaticScrollTarget=null;ignoreScrollUntil=performance.now()+250;
  if(inDeck()&&loop&&snapshot.phase!==null)rail.scrollTo({left:loop.anchor+snapshot.phase*loop.period,behavior:'instant'});
  selectedKey=nearestCopy(selectedId)?.dataset.key||selectedKey;
  if(inDeck()&&snapshot.previewOpen){raisedId=selectedId;raisedKey=selectedKey;previewId=selectedId;}
  paintSelection();window.scrollTo({top:snapshot.scrollY,behavior:'instant'});
  try{sessionStorage.removeItem(RETURN_STATE_KEY);}catch{}
 }));
}
const logoMeasurements=new Map();
function measureLogo(img){
 const src=img.getAttribute('src');if(logoMeasurements.has(src))return logoMeasurements.get(src);
 const result=new Promise(resolve=>{
  const measure=()=>{
   const width=img.naturalWidth,height=img.naturalHeight;if(!width||!height){resolve(null);return;}
   let bounds=null;
   try{const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(img,0,0);bounds=alphaBounds(context.getImageData(0,0,width,height).data,width,height);}catch{}
   resolve(cropLayout(bounds,width,height));
  };
  if(img.complete)measure();else{img.addEventListener('load',measure,{once:true});img.addEventListener('error',()=>resolve(null),{once:true});}
 });
 logoMeasurements.set(src,result);return result;
}
function titleFor(item,forPreview=false){
 const label=document.createElement('b');
 const logos={'kowan-drift':'kowan-drift','null-hand':'null-hand',mottle:'mottle',waterway:'waterway'};
 const logo=item.logo||(logos[item.id]?'assets/logos/'+logos[item.id]+'.png':null);
 if(inDeck()&&logo){
  const img=document.createElement('img');img.src=logo;img.alt='';img.draggable=false;img.className='title-logo '+(item.id==='mottle'?'mottle-logo':'');
  const measurement=measureLogo(img);
  const window=document.createElement('span');window.className=forPreview?'preview-logo-window':'card-logo-window';window.style.aspectRatio='437 / 120';window.append(img);label.append(window);
  measurement.then(layout=>{if(!layout)return;window.style.aspectRatio=layout.aspectRatio;for(const key of ['width','height','left','top'])img.style[key]=layout[key];if(forPreview&&window.isConnected)positionPreview();});
 }
 else if(inDeck()&&['glyphshift','pixel-forge'].includes(item.id)){
  const word=document.createElement('span');word.className='wordmark-text';word.append(item.id==='glyphshift'?'GLYPH':'PIXEL ');const second=document.createElement('span');second.className='brand-second';second.textContent=item.id==='glyphshift'?'SHIFT':'FORGE';word.append(second);label.append(word);
 }else label.textContent=item.title;
 if(forPreview&&!label.querySelector('img'))label.classList.add('text-logo');
 return label;
}
let ignoreScrollUntil=0,programmaticScrollTarget=null,scrollTimer,gesture=null,holdTimer,suppressClickUntil=0,lastCardTap=null;
let hoverFrame=0,hoverPoint=null,previewId=null,previewTimer;
let edgeFrame=0,edgePoint=null,edgeTime=0,edgeVelocity=0;
let detailAnimationKey=null,detailAnimations=[],detailFrame=0;
const settlingTimers=new WeakMap();
function deferPreview(id){
 clearTimeout(previewTimer);previewId=null;
 previewTimer=setTimeout(()=>{
  if(inDeck()&&raisedId===id&&!gesture?.dragged){previewId=id;paintSelection();}
 },420);
}
function clearHover(){
 cancelAnimationFrame(hoverFrame);hoverFrame=0;hoverPoint=null;
 clearTimeout(scrollTimer);cancelAnimationFrame(panFrame);panFrame=0;
 clearTimeout(previewTimer);previewId=null;
 if(raisedId!==null){raisedId=null;raisedKey=null;paintSelection();}
}
function restingRects(){return [...$('library').children].map(card=>{
 const rect=card.getBoundingClientRect();return {id:card.dataset.key,left:rect.left,top:rect.top,width:rect.width,height:rect.height};
});}
function cardByKey(key){return key?$('library').querySelector('[data-key="'+key+'"]'):null;}
function nearestCopy(id){
 const viewport=rail.getBoundingClientRect(),middle=viewport.left+viewport.width/2;
 return [...$('library').children].filter(card=>card.dataset.id===id).sort((a,b)=>Math.abs(a.getBoundingClientRect().left+a.offsetWidth/2-middle)-Math.abs(b.getBoundingClientRect().left+b.offsetWidth/2-middle))[0];
}
function normalizeLoop(){
 if(!loop||programmaticScrollTarget!==null)return;
 const wrapped=wrapScroll(rail.scrollLeft,loop.anchor,loop.period);
 if(!wrapped.cycles)return;
 const delta=wrapped.left-rail.scrollLeft;
 const remap=key=>{const card=cardByKey(key);return card?(Number(card.dataset.copy)-wrapped.cycles)+':'+card.dataset.id:null;};
 const moveFocus=document.activeElement?.matches('.card-select')&&document.activeElement.closest('article')?.dataset.key===selectedKey;
 selectedKey=remap(selectedKey);raisedKey=remap(raisedKey);
 rail.scrollTo({left:wrapped.left,behavior:'instant'});
 if(gesture)gesture.scroll+=delta;
 paintSelection();
 if(moveFocus)cardByKey(selectedKey)?.querySelector('.card-select')?.focus({preventScroll:true});
}
function queueHover(x,y){
 hoverPoint={x,y};if(hoverFrame)return;
 hoverFrame=requestAnimationFrame(()=>{
  hoverFrame=0;if(!hoverPoint||gesture||!inDeck())return;
  // The browser hit-tests the actual skewed, raised cover, including all
  // its enlarged edges. Do not carve the visible artwork into arbitrary zones.
  const hit=document.elementFromPoint(hoverPoint.x,hoverPoint.y);
  if(hit?.closest('#deck-preview'))return;
  const card=hit?.closest('.library-card'),key=card?.dataset.key;
  if(card&&key!==raisedKey)choose(card.dataset.id,false,false,true,key);
  else if(!card)clearHover();
 });
}
function visibleCatalog(){return orderedIds(titleOrder,favorites).map(id=>catalog.find(p=>p.id===id)).filter(p=>(category==='all'||p.kind===category)&&(!favoritesOnly||favorites.has(p.id))&&[p.title,p.genre,p.description].join(' ').toLowerCase().includes(query.toLowerCase()));}
function positionPreview(){
 if(cardExpansion?.positionDetails())return;
 if(!inDeck()||$('deck-preview').hidden)return;
 const card=$('library').querySelector('.is-raised');if(!card)return;
 const section=$('library').closest('section').getBoundingClientRect(),bounds=card.getBoundingClientRect(),preview=$('deck-preview');
 const width=preview.getBoundingClientRect().width;
 preview.style.left=Math.max(12,Math.min(section.width-width-12,bounds.left-section.left+bounds.width*.72))+'px';
 preview.style.top=Math.max(12,bounds.top-section.top+bounds.height*.7-preview.querySelector('.preview-body').offsetTop)+'px';
}
function fitPreviewWordmark(){
 const title=$('preview-title'),word=title.querySelector('.text-logo');
 if(!word||!title.clientWidth)return;
 // Fixed tracking and pixel rounding make a single ratio slightly overshoot.
 for(let pass=0;pass<3&&word.offsetWidth&&Math.abs(word.offsetWidth-title.clientWidth)>.5;pass++)word.style.fontSize=(parseFloat(getComputedStyle(word).fontSize)*title.clientWidth/word.offsetWidth)+'px';
}
function fitRestingWordmarks(){
 for(const word of $('library').querySelectorAll('.wordmark-text')){
  const label=word.parentElement;
  for(let pass=0;pass<3&&word.offsetWidth&&Math.abs(word.offsetWidth-label.clientWidth)>.5;pass++)word.style.fontSize=(parseFloat(getComputedStyle(word).fontSize)*label.clientWidth/word.offsetWidth)+'px';
 }
}
function animatePreview(){
 const preview=$('deck-preview'),key=preview.hidden?null:raisedKey;
 if(key===detailAnimationKey)return;
 detailAnimationKey=key;cancelAnimationFrame(detailFrame);for(const animation of detailAnimations)animation.cancel();detailAnimations=[];
 if(!key||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 detailFrame=requestAnimationFrame(()=>{
  if(preview.hidden||raisedKey!==key)return;
  positionPreview();
  const brand=preview.querySelector('.preview-brand'),body=preview.querySelector('.preview-body'),source=cardByKey(key)?.querySelector('.lower-third>b');
  if(source){
   const from=source.getBoundingClientRect(),to=brand.getBoundingClientRect(),scale=Math.min(1,from.width/Math.max(1,to.width));
   detailAnimations.push(brand.animate([
    {transform:'translate('+ (from.left-to.left)+'px,'+(from.top-to.top)+'px) scale('+scale+')',opacity:.5},
    {transform:'translate(0,0) scale(1)',opacity:1}
   ],{duration:360,easing:'cubic-bezier(.16,1,.3,1)'}));
  }
  detailAnimations.push(body.animate([{transform:'translateY(18px) scale(.9)',opacity:0},{transform:'translateY(0) scale(1)',opacity:1}],{duration:300,easing:'cubic-bezier(.16,1,.3,1)'}));
 });
}
function centerSelected(smooth=false){
 if(!inDeck())return;
 const rail=$('library-viewport'),card=cardByKey(selectedKey)||nearestCopy(selectedId);if(!card)return;
 const bounds=card.getBoundingClientRect(),viewport=rail.getBoundingClientRect();
 const offset=bounds.left-viewport.left-(viewport.width-bounds.width)/2;
 if(Math.abs(offset)>1){
  const animate=smooth&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
  // A long smooth jump can outlast a fixed 400ms guard. Keep ownership
  // until the actual target arrives, rather than selecting a passing card.
  clearTimeout(scrollTimer);cancelAnimationFrame(panFrame);panFrame=0;
  programmaticScrollTarget=Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,rail.scrollLeft+offset));
  ignoreScrollUntil=performance.now()+1200;
  rail.scrollTo({left:programmaticScrollTarget,behavior:animate?'smooth':'instant'});
 }
 positionPreview();
}
function paintSelection(){
 const visible=visibleCatalog(),selected=visible.find(p=>p.id===selectedId)||visible[0],index=visible.indexOf(selected);
 $('hero').hidden=!selected;$('deck-preview').hidden=!selected||!inDeck()||raisedId!==selected.id||previewId!==selected.id;
 $('deck-position').textContent=selected?(index+1)+' / '+visible.length:'0 / 0';
 if(!selected)return;
 selectedId=selected.id;document.body.dataset.selection=selected.id;
 if(!cardByKey(selectedKey))selectedKey=nearestCopy(selected.id)?.dataset.key;
 for(const card of $('library').children){
  const active=inDeck()?card.dataset.key===selectedKey:card.dataset.id===selectedId;card.classList.toggle('is-selected',active);
  const raising=inDeck()&&card.dataset.key===raisedKey&&card.dataset.id===raisedId;
  if(card.classList.contains('is-raised')&&!raising&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
   clearTimeout(settlingTimers.get(card));card.classList.add('is-settling');
   settlingTimers.set(card,setTimeout(()=>card.classList.remove('is-settling'),220));
  }
  if(raising){clearTimeout(settlingTimers.get(card));card.classList.remove('is-settling');}
  card.classList.toggle('is-raised',raising);
  card.classList.toggle('has-preview',raising&&!$('deck-preview').hidden);
  const button=card.querySelector('.card-select');button.setAttribute('aria-pressed',String(active));
  if(inDeck()){button.tabIndex=active?0:-1;for(const control of card.querySelectorAll('.tile-favorite,.tile-reorder'))control.tabIndex=active?0:-1;}
  if(active&&inDeck())button.setAttribute('aria-describedby','preview-description');else button.removeAttribute('aria-describedby');
 }
 const launchLabel=(selected.kind==='game'?'Play ':'Open ')+selected.title;
 if($('preview-title').dataset.titleId!==selected.id){$('preview-title').replaceChildren(titleFor(selected,true));$('preview-title').dataset.titleId=selected.id;$('preview-title').setAttribute('aria-label',selected.title);}
 $('preview-kind').textContent=selected.genre;
 $('preview-description').textContent=selected.description;configureLaunch($('preview-launch'),selected);$('preview-launch').textContent=launchLabel;
 // Keep cover GIF nodes alive while browsing; only the text/classes change.
 if(!inDeck())$('hero-art').replaceChildren(artFor(selected,'hero-art-inner'));
 $('hero-title').textContent=selected.title;$('hero-category').textContent=labels[selected.kind]+' / '+selected.genre;
 $('hero-description').textContent=selected.description;$('hero-note').textContent=selected.note;
 configureLaunch($('launch'),selected);$('launch').textContent=launchLabel;
 $('favorite').textContent=favorites.has(selected.id)?'★':'☆';$('favorite').setAttribute('aria-pressed',String(favorites.has(selected.id)));
 $('favorite').setAttribute('aria-label',(favorites.has(selected.id)?'Remove '+selected.title+' from':'Add '+selected.title+' to')+' favorites');
 if(document.body.dataset.layout==='focus'){
  $('selection-panel').replaceChildren();
  const title=document.createElement('h2'),desc=document.createElement('p'),link=document.createElement('a');
  title.textContent=selected.title;desc.textContent=selected.description;link.href=selected.href;link.textContent=launchLabel;link.className='launch';link.target='_blank';link.rel='noopener';
  configureLaunch(link,selected);
  $('selection-panel').append(artFor(selected,'panel-art'),title,desc,link);
 }
 if(!$('deck-preview').hidden)fitPreviewWordmark();
 positionPreview();
 animatePreview();
}
function choose(id,scroll=false,center=true,waitForInfo=false,key=null) {
 const nextKey=key||nearestCopy(id)?.dataset.key;
 const changed=selectedId!==id||raisedId!==id||raisedKey!==nextKey;selectedId=id;selectedKey=nextKey;
 if(inDeck()){
  raisedId=id;raisedKey=nextKey;
  if(waitForInfo){if(changed||previewId!==id)deferPreview(id);}
  else{clearTimeout(previewTimer);previewId=id;}
 }
 paintSelection();if(inDeck()){if(center)centerSelected(true);return;}
 if(scroll&&matchMedia('(max-width:700px)').matches)$('hero').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'start'});
}
function render() {
  lastCardTap=null;
  const focused=document.activeElement?.matches('.card-select')?document.activeElement.closest('.library-card')?.dataset.id:null;
  const visible=visibleCatalog();
  const selected=visible.find(p=>p.id===selectedId)||visible[0];
  loop=null;$('library').replaceChildren();$('hero').hidden=!selected;$('empty').hidden=visible.length>0;
  $('library-title').textContent=favoritesOnly?'Favorites':query?'Search results':({all:'Library',game:'Games',app:'Applications',project:'Projects'})[category];
  if(selected)selectedId=selected.id;
  function addCopy(copy){visible.forEach((item,index)=>{
    const card=document.createElement('article');card.className='library-card';card.dataset.id=item.id;card.dataset.kind=item.kind;card.dataset.key=copy+':'+item.id;card.dataset.copy=copy;
    card.style.setProperty('--deck-order',100-(copy*visible.length+index));
    const select=document.createElement('button');select.className='card-select';select.setAttribute('aria-label','Select '+item.title);select.setAttribute('aria-pressed',String(item.id===selectedId));
    select.draggable=inDeck()&&!mobileInput();
    select.append(artFor(item,'tile-art'));
    const lower=document.createElement('span');lower.className='lower-third';
    const kind=document.createElement('small');kind.textContent=labels[item.kind];
    const name=titleFor(item);
    const genre=document.createElement('span');genre.textContent=item.genre;
    lower.append(kind,name,genre);select.append(lower);select.onclick=event=>{
     if(!inDeck()){choose(item.id,true);return;}
     if(event.detail===0||!mobileInput())launchItem(item.id);else choose(item.id,false,true,false,card.dataset.key);
    };
    select.onfocus=()=>{if(inDeck()&&select.matches(':focus-visible')&&selectedKey!==card.dataset.key)choose(item.id,false,true,false,card.dataset.key);};
    const star=document.createElement('button');star.className='tile-favorite';star.setAttribute('aria-label','Favorite '+item.title);paintStar(star,favorites.has(item.id));star.onclick=()=>toggleFavorite(item.id);
    star.title='Star to keep this title first';
    const handle=document.createElement('button');handle.className='tile-reorder';handle.textContent='Reorder';handle.draggable=inDeck();handle.setAttribute('aria-label','Reorder '+item.title);handle.title='Left/right arrows move this title.';
    handle.onkeydown=event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();event.stopPropagation();const group=visibleCatalog().filter(p=>favorites.has(p.id)===favorites.has(item.id)),index=group.findIndex(p=>p.id===item.id),target=group[index+(event.key==='ArrowLeft'?-1:1)];if(target){saveTitleOrder(moveTitle(titleOrder,item.id,target.id,event.key==='ArrowRight',favorites));selectedId=item.id;render();cardByKey(selectedKey)?.querySelector('.tile-reorder')?.focus({preventScroll:true});}};
    const launch=document.createElement('a');launch.className='tile-launch';launch.href=item.href;launch.target='_blank';launch.rel='noopener';launch.textContent=item.kind==='game'?'Play':'Open';launch.setAttribute('aria-label',(item.kind==='game'?'Play ':'Open ')+item.title);
    configureLaunch(launch,item);
    card.append(select,star,handle,launch);$('library').append(card);
  });}
  sizeDeck();addCopy(0);
  if(inDeck()&&visible.length>1){
   const first=$('library').firstElementChild,width=first.getBoundingClientRect().width,estimatedPeriod=width*.75*visible.length,copies=loopCopies(visible.length,estimatedPeriod,rail.clientWidth),middle=Math.floor(copies/2);
   for(let copy=1;copy<copies;copy++)addCopy(copy);
   const firstBounds=first.getBoundingClientRect(),period=$('library').children[visible.length].getBoundingClientRect().left-firstBounds.left;
   const firstCenter=firstBounds.left-rail.getBoundingClientRect().left+rail.scrollLeft+width/2-rail.clientWidth/2;
   loop={period,anchor:period*middle+firstCenter-period/2};selectedKey=middle+':'+selectedId;
  }else selectedKey='0:'+selectedId;
  if(raisedId)raisedKey=selectedKey;
  fitRestingWordmarks();paintSelection();
  if(focused===selectedId)cardByKey(selectedKey)?.querySelector('.card-select')?.focus({preventScroll:true});
  // Artwork arrives asynchronously; rebuilding the rail resets its scroll
  // width, so recenter after every render rather than only after a click.
  centerSelected();
  mediaObserver.disconnect();for(const video of $('library').querySelectorAll('video'))mediaObserver.observe(video);
}
function updateHint(){$('deck-hint').textContent=mobileInput()?'Swipe to browse. Double-tap or swipe up on the selected card to open. Hold to reorder.':'Hover to preview. Click to open. Drag a card to reorder.';}
window.addEventListener('resize',()=>{stopEdgePan();if(gesture)finishGesture({pointerId:gesture.id,type:'pointercancel'});updateHint();requestAnimationFrame(()=>{if(inDeck())render();else centerSelected();});});
window.addEventListener('blur',()=>{lastCardTap=null;stopEdgePan();if(gesture)finishGesture({pointerId:gesture.id,type:'pointercancel'});else if(reorder)endReorder();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopEdgePan();});
const rail=$('library-viewport');
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.card-select'))lastCardTap=null;},{capture:true});
const playbackEpoch=performance.now();
const mediaObserver=new IntersectionObserver(entries=>{
 for(const {target:video,isIntersecting} of entries){
  if(isIntersecting){if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=((performance.now()-playbackEpoch)/1000)%video.duration;video.play().catch(()=>{});}
  else video.pause();
 }
},{root:rail,rootMargin:'100px 0px'});
function stopEdgePan(){cancelAnimationFrame(edgeFrame);edgeFrame=0;edgePoint=null;edgeTime=0;edgeVelocity=0;}
function queueEdgePan(x,y){
 edgePoint={x,y};if(!edgeFrame)edgeFrame=requestAnimationFrame(tickEdgePan);
}
function tickEdgePan(now){
 edgeFrame=0;
 if(!edgePoint||(gesture&&gesture.mode!=='reorder')||!inDeck()||(mobileInput()&&gesture?.mode!=='reorder')){stopEdgePan();return;}
 const rect=rail.getBoundingClientRect(),seconds=edgeTime?Math.min((now-edgeTime)/1000,.04):1/60;edgeTime=now;
 const target=edgePanSpeed(edgePoint.x,rect.left,rect.right);
 edgeVelocity=easedEdgeVelocity(edgeVelocity,target,seconds);
 if(!target&&Math.abs(edgeVelocity)<2){edgeVelocity=0;edgeTime=0;return;}
 const before=rail.scrollLeft;
 programmaticScrollTarget=null;ignoreScrollUntil=0;
 rail.scrollLeft=Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,before+edgeVelocity*seconds));
 normalizeLoop();
 const moved=Math.abs(rail.scrollLeft-before)>.1;
 if(moved){if(reorder)updateReorderTarget(edgePoint.x,edgePoint.y);else queueHover(edgePoint.x,edgePoint.y);}
 if(!moved&&target&&!loop){edgeVelocity=0;edgeTime=0;return;}
 edgeFrame=requestAnimationFrame(tickEdgePan);
}
function nearestCenteredCard(){
 const viewport=rail.getBoundingClientRect(),center=viewport.left+viewport.width/2;
 const nearest=restingRects().reduce((best,card)=>{
  const distance=Math.abs(card.left+card.width/2-center);
  return !best||distance<best.distance?{id:card.id,distance}:best;
 },null);
 return cardByKey(nearest?.id);
}
function settleDeck(){
 if(!inDeck()||gesture||programmaticScrollTarget!==null)return;
 if(!mobileInput()&&!rail.matches(':hover'))return;
 if(edgePoint&&!mobileInput()){queueHover(edgePoint.x,edgePoint.y);return;}
 const card=nearestCenteredCard();if(card)choose(card.dataset.id,false,true,true,card.dataset.key);
}
let panFrame=0;
rail.addEventListener('scroll',()=>{
 if(programmaticScrollTarget!==null){
  if(Math.abs(rail.scrollLeft-programmaticScrollTarget)<=1){programmaticScrollTarget=null;normalizeLoop();ignoreScrollUntil=performance.now()+80;return;}
  if(performance.now()<ignoreScrollUntil)return;
  programmaticScrollTarget=null;
 }
 if(!inDeck()||performance.now()<ignoreScrollUntil||(!mobileInput()&&!rail.matches(':hover')))return;
 normalizeLoop();
 if(!panFrame)panFrame=requestAnimationFrame(()=>{
  panFrame=0;if(!inDeck()||performance.now()<ignoreScrollUntil||(!mobileInput()&&!rail.matches(':hover')))return;
  if(reorder)return;
  if(edgePoint&&!mobileInput()){queueHover(edgePoint.x,edgePoint.y);return;}
  const card=nearestCenteredCard();if(card&&card.dataset.key!==raisedKey)choose(card.dataset.id,false,false,true,card.dataset.key);
 });
 clearTimeout(scrollTimer);scrollTimer=setTimeout(settleDeck,160);
},{passive:true});
rail.addEventListener('wheel',event=>{
 if(!event.deltaX&&!event.deltaY)return;
 lastCardTap=null;stopEdgePan();programmaticScrollTarget=null;ignoreScrollUntil=0;
},{passive:true});
rail.addEventListener('pointerdown',event=>{
 if(event.isPrimary===false){lastCardTap=null;if(gesture)finishGesture({pointerId:gesture.id,type:'pointercancel'});return;}
 if(!inDeck()||event.button!==0||event.target.closest('a,.tile-favorite'))return;
 stopEdgePan();
 cancelAnimationFrame(hoverFrame);hoverFrame=0;hoverPoint=null;
 clearTimeout(previewTimer);clearTimeout(scrollTimer);programmaticScrollTarget=null;ignoreScrollUntil=0;
 // A new hand movement takes over from any in-flight programmatic glide.
 rail.scrollTo({left:rail.scrollLeft,behavior:'instant'});
 const card=event.target.closest('.library-card');if(!card)return;
 lastPointerType=event.pointerType;updateHint();
 if(!mobileInput())return; // Desktop dragging uses native reorder, not pan.
 if(event.target.closest('.tile-reorder')){
  event.preventDefault();beginReorder(card.dataset.id);
  gesture={id:event.pointerId,mode:'reorder',scroll:rail.scrollLeft,cardId:card.dataset.id};
  rail.setPointerCapture(event.pointerId);return;
 }
 gesture={id:event.pointerId,pointerType:event.pointerType,startedAt:performance.now(),mouse:event.pointerType==='mouse',mobile:mobileInput(),x:event.clientX,y:event.clientY,scroll:rail.scrollLeft,dragged:false,mode:'pending',cardId:card.dataset.id,eligible:card.dataset.id===selectedId&&raisedId===selectedId,dx:0,dy:0,lastY:event.clientY,lastAt:performance.now(),upSpeed:0,lastMotion:0};
 choose(card.dataset.id,false,false,true,card.dataset.key);
 clearTimeout(holdTimer);holdTimer=setTimeout(()=>{
  if(!gesture||gesture.id!==event.pointerId||gesture.mode!=='pending')return;
  beginReorder(card.dataset.id);gesture.mode='reorder';gesture.dragged=true;
  rail.setPointerCapture(event.pointerId);$('deck-hint').textContent='Drag the card into position, then release.';
 },500);
});
rail.addEventListener('pointermove',event=>{
 if(!inDeck())return;
 if(gesture){
  if(gesture.mode==='reorder'){event.preventDefault();updateReorderTarget(event.clientX,event.clientY);queueEdgePan(event.clientX,event.clientY);return;}
  const now=performance.now(),g=gesture;
  g.dx=event.clientX-g.x;g.dy=event.clientY-g.y;
  g.upSpeed=Math.max(0,(g.lastY-event.clientY)/Math.max(16,now-g.lastAt)*1000);g.lastY=event.clientY;g.lastAt=now;g.lastMotion=now;
  if(g.mode==='pending')g.mode=gestureIntent(g.dx,g.dy);
  if(g.mode==='pending')return;
  clearTimeout(holdTimer);
  g.dragged=true;lastCardTap=null;
  if(!rail.hasPointerCapture(event.pointerId))rail.setPointerCapture(event.pointerId);
  if(g.mode==='horizontal'){
   if(g.mouse){event.preventDefault();rail.scrollLeft=g.scroll-g.dx;rail.classList.add('is-dragging');}
  }else if(g.mode==='up'&&g.mobile&&g.eligible){
   event.preventDefault();const card=cardByKey(selectedKey);
   card.classList.add('is-pulling');card.style.setProperty('--pull-y',Math.max(-190,g.dy-13)+'px');
   const ready=shouldLaunchGesture({...g,recentMs:0});card.classList.toggle('can-launch',ready);
   $('deck-hint').textContent=ready?'Release to open.':'Swipe up to open. Release early to cancel.';
  }
  return;
 }
 if(event.pointerType!=='mouse'||event.buttons!==0||!matchMedia('(hover:hover)').matches)return;
 if(lastPointerType!=='mouse'){lastPointerType='mouse';updateHint();}
 queueHover(event.clientX,event.clientY);
 queueEdgePan(event.clientX,event.clientY);
});
rail.addEventListener('pointerleave',event=>{if(!reorder)stopEdgePan();if(event.relatedTarget?.closest?.('#deck-preview'))return;if(!gesture&&!mobileInput())clearHover();});
$('library').closest('section').addEventListener('pointerleave',()=>{
 if(inDeck()&&!gesture&&!mobileInput())clearHover();
});
$('deck-preview').addEventListener('pointerenter',()=>{stopEdgePan();clearTimeout(scrollTimer);cancelAnimationFrame(hoverFrame);hoverFrame=0;hoverPoint=null;});
$('deck-preview').addEventListener('pointerleave',event=>{if(!mobileInput()&&!event.relatedTarget?.closest?.('#library-viewport'))clearHover();});
rail.addEventListener('transitionend',event=>{if(event.propertyName==='transform')positionPreview();});
function finishGesture(event){
 if(!gesture||gesture.id!==event.pointerId)return;
 clearTimeout(holdTimer);
 const completed=gesture;gesture=null;rail.classList.remove('is-dragging');
 const cancelled=event.type==='pointercancel'||event.type==='lostpointercapture';
 if(completed.mode==='reorder'){
  lastCardTap=null;
  if(rail.hasPointerCapture(event.pointerId))rail.releasePointerCapture(event.pointerId);
  if(!cancelled){updateReorderTarget(event.clientX,event.clientY);completeReorder();}else endReorder();
  updateHint();
  suppressClickUntil=performance.now()+400;return;
 }
 const launch=completed.mobile&&shouldLaunchGesture({...completed,recentMs:performance.now()-completed.lastMotion,cancelled});
 for(const card of $('library').children){card.classList.remove('is-pulling','can-launch');card.style.removeProperty('--pull-y');}
 if(rail.hasPointerCapture(event.pointerId))rail.releasePointerCapture(event.pointerId);
 updateHint();
 if(launch){lastCardTap=null;suppressClickUntil=performance.now()+500;launchItem(completed.cardId);return;}
 const now=performance.now();
 const tap=nextCardTap(lastCardTap,{id:completed.cardId,selected:completed.cardId===selectedId,pointerType:completed.pointerType,x:event.clientX,y:event.clientY,at:now,duration:now-completed.startedAt,travel:Math.hypot(event.clientX-completed.x,event.clientY-completed.y),dragged:completed.dragged||Math.abs(rail.scrollLeft-completed.scroll)>8,cancelled,blocked:completed.startedAt<suppressClickUntil});
 lastCardTap=tap.pending;
 if(tap.launch){clearTimeout(scrollTimer);suppressClickUntil=now+500;launchItem(completed.cardId);return;}
 if(completed.dragged){
  suppressClickUntil=performance.now()+350;
  if(completed.mode==='horizontal'){
   if(completed.mouse)settleDeck();
   else{clearTimeout(scrollTimer);scrollTimer=setTimeout(settleDeck,180);}
  }
 }
 else if(!completed.mouse){clearTimeout(scrollTimer);scrollTimer=setTimeout(settleDeck,180);}
}
rail.addEventListener('pointerup',finishGesture);rail.addEventListener('pointercancel',finishGesture);
rail.addEventListener('lostpointercapture',event=>{
 // Touch starts with implicit capture on the card. Moving capture to the rail
 // emits a bubbling loss from that child; it is not a cancelled swipe.
 if(event.target===rail&&!rail.hasPointerCapture(event.pointerId))finishGesture(event);
});
rail.addEventListener('click',event=>{if(performance.now()<suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
function beginReorder(id){
 lastCardTap=null;
 stopEdgePan();clearHover();programmaticScrollTarget=null;ignoreScrollUntil=0;
 rail.scrollTo({left:rail.scrollLeft,behavior:'instant'});
 reorder={id,target:null,after:false};suppressClickUntil=Infinity;
 for(const card of $('library').children)card.classList.toggle('is-reordering',card.dataset.id===id);
 announce('Drag to a title in the same group. Favorites stay first.');
}
function updateReorderTarget(x,y){
 if(!reorder)return;
 const card=document.elementFromPoint(x,y)?.closest('.library-card');
 for(const item of $('library').children)item.classList.remove('is-drop-target');
 reorder.target=null;
 if(!card||card.dataset.id===reorder.id||favorites.has(card.dataset.id)!==favorites.has(reorder.id))return;
 const bounds=card.getBoundingClientRect(),slope=Math.tan(28*Math.PI/180),restX=x-(y-bounds.top-bounds.height/2)*slope;
 reorder.target=card.dataset.id;reorder.after=restX>bounds.left+bounds.width/2;
 card.classList.add('is-drop-target');card.dataset.dropLabel=reorder.after?'Place after':'Place before';
}
function endReorder(){
 stopEdgePan();reorder=null;suppressClickUntil=performance.now()+400;
 for(const card of $('library').children)card.classList.remove('is-reordering','is-drop-target');
}
function completeReorder(){
 if(!reorder)return;
 const {id,target,after}=reorder;
 if(target)saveTitleOrder(moveTitle(titleOrder,id,target,after,favorites));
 selectedId=id;endReorder();render();
}
rail.addEventListener('dragstart',event=>{
 const card=event.target.closest('.library-card');
 if(!inDeck()||mobileInput()||!card||event.target.closest('.tile-favorite')){event.preventDefault();return;}
 beginReorder(card.dataset.id);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',card.dataset.id);
});
rail.addEventListener('dragover',event=>{
 if(!reorder)return;event.preventDefault();updateReorderTarget(event.clientX,event.clientY);queueEdgePan(event.clientX,event.clientY);
 event.dataTransfer.dropEffect='move';
});
rail.addEventListener('drop',event=>{if(reorder){event.preventDefault();event.stopPropagation();updateReorderTarget(event.clientX,event.clientY);completeReorder();}});
rail.addEventListener('dragend',()=>{if(reorder)endReorder();});
function stepCard(offset){const cards=visibleCatalog(),index=cards.findIndex(card=>card.id===selectedId),next=cards[(index+offset+cards.length)%cards.length];if(next)choose(next.id);}
$('favorite').onclick=()=>toggleFavorite(selectedId);
$('favorites').onclick=()=>{favoritesOnly=!favoritesOnly;$('favorites').setAttribute('aria-pressed',String(favoritesOnly));showLibrary();render();};
$('search').oninput=e=>{query=e.target.value;showLibrary();render();};
$('reset').onclick=()=>{category='all';query='';favoritesOnly=false;$('search').value='';$('favorites').setAttribute('aria-pressed','false');setCategory('all');};
function showLibrary() {$('dashboard').hidden=false;}
function setCategory(value){stopEdgePan();clearHover();category=value;showLibrary();document.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-current',b.dataset.category===value?'page':'false'));render();centerSelected();}
document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>setCategory(b.dataset.category));
function setLayout(value){stopEdgePan();clearTimeout(previewTimer);previewId=null;raisedId=null;raisedKey=null;document.body.dataset.layout=value;document.querySelectorAll('.study-options button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.layout===value)));const url=new URL(location.href);url.hash=value;history.replaceState(null,'',url);render();updateHint();requestAnimationFrame(()=>centerSelected());}
document.querySelectorAll('.study-options button').forEach(b=>b.onclick=()=>setLayout(b.dataset.layout));
// Initial layout is applied after all helper constants have initialized below.
document.addEventListener('keydown',e=>{
 if(e.target.matches('input,textarea'))return;
 if(e.key==='Escape'){stopEdgePan();if(reorder){if(gesture)finishGesture({pointerId:gesture.id,type:'pointercancel'});else endReorder();return;}if(!$('boot').hidden){finishBoot();return;}raisedId=null;raisedKey=null;query='';$('search').value='';render();return;}
 if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','End'].includes(e.key)||!e.target.matches('.card-select'))return;
 if(inDeck()){
  e.preventDefault();
  stopEdgePan();cancelAnimationFrame(hoverFrame);hoverFrame=0;hoverPoint=null;
  if(e.key==='Home'||e.key==='End'){const cards=visibleCatalog(),card=e.key==='Home'?cards[0]:cards.at(-1);if(card)choose(card.id);}
  else stepCard(e.key==='ArrowRight'||e.key==='ArrowDown'?1:-1);
  cardByKey(selectedKey)?.querySelector('.card-select')?.focus({preventScroll:true});return;
 }
 if(e.key==='Home'||e.key==='End')return;
 const cards=[...document.querySelectorAll('.card-select')],index=cards.indexOf(e.target),columns=getComputedStyle($('library')).gridTemplateColumns.split(' ').length;
 const offset=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowUp'?-columns:columns;
 cards[Math.max(0,Math.min(cards.length-1,index+offset))]?.focus();e.preventDefault();
});
let bootTimer;function finishBoot(){clearTimeout(bootTimer);$('boot').hidden=true;if(document.body.dataset.published==='true'){try{sessionStorage.setItem('oni-boot-seen','1');}catch{}document.querySelector('.brand')?.focus({preventScroll:true});}}
$('skip-boot').onclick=finishBoot;
function startBoot(){$('boot').hidden=false;$('skip-boot').focus({preventScroll:true});bootTimer=setTimeout(finishBoot,3200);}
if($('boot-replay'))$('boot-replay').onclick=startBoot;
function clock(){$('clock').textContent=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}clock();setInterval(clock,60000);
$('search').value=query;$('favorites').setAttribute('aria-pressed',String(favoritesOnly));
document.querySelectorAll('[data-category]').forEach(button=>button.setAttribute('aria-current',button.dataset.category===category?'page':'false'));
const borderStudy=mountBorderStudy(()=>{stopEdgePan();positionPreview();});
setLayout(borderStudy?'deck':pendingReturn?.layout||(['deck','console','library','focus'].includes(location.hash.slice(1))?location.hash.slice(1):'deck'));
restoreLibraryPosition(pendingReturn);pendingReturn=null;
if(document.body.dataset.published==='true'&&!matchMedia('(prefers-reduced-motion:reduce)').matches){let seen=false;try{seen=sessionStorage.getItem('oni-boot-seen')==='1';}catch{}if(!seen)startBoot();}
window.addEventListener('pageshow',event=>{if(!event.persisted)return;try{restoreLibraryPosition(readReturnState(sessionStorage.getItem(RETURN_STATE_KEY),catalog.map(item=>item.id)));}catch{}});
cardExpansion=installCardExpansion({rail,library:$('library'),preview:$('deck-preview'),refreshPreview:positionPreview});
async function refreshMedia(){try{const r=await fetch('/api/media',{cache:'no-store'});if(!r.ok)return;const media=await r.json();let changed=false;for(const item of catalog){if(!item.mediaPinned&&!item.video&&media[item.id]&&item.art!==media[item.id]){item.art=media[item.id];item.note='Gameplay captured from '+item.title;changed=true;}}if(changed)render();}catch{}}
refreshMedia();setInterval(refreshMedia,15000);
