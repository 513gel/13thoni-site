import {fullFrame,detailPlacement} from './card-geometry.mjs';

export function installCardExpansion({rail,library,preview,refreshPreview}){
 document.body.dataset.straighten='on';let frame=0;
 function schedule(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;sync();});}
 function sync(){
  const viewportWidth=document.documentElement.clientWidth;
  const updates=[];
  for(const card of library.children){
   const button=card.querySelector('.card-select');if(!button)continue;
   if(!button.querySelector('.rect-face')){
    const face=document.createElement('span');face.className='rect-face';face.append(...button.childNodes);button.append(face);
   }
   const bounds=card.getBoundingClientRect();
   const geometry=fullFrame({cardWidth:card.offsetWidth,cardHeight:card.offsetHeight,viewportWidth,centerX:bounds.left+bounds.width/2});
   updates.push({card,geometry});
  }
  // Batch geometry reads before writes so panning does not force one layout
  // calculation per card. Keep unchanged values off the style mutation path.
  for(const {card,geometry} of updates){
   for(const [key,value] of Object.entries({'--rect-width':geometry.width,'--rect-height':geometry.height,'--rect-shift-x':geometry.shiftX})){
    const next=value+'px';if(card.style.getPropertyValue(key)!==next)card.style.setProperty(key,next);
   }
  }
  refreshPreview();
 }
 function positionDetails(){
  if(document.body.dataset.straighten!=='on'||preview.hidden){delete preview.dataset.rectPlacement;return false;}
  if(matchMedia('(max-width:700px)').matches){delete preview.dataset.rectPlacement;return false;}
  const face=library.querySelector('.is-raised .rect-face');if(!face)return false;
  const bounds=face.getBoundingClientRect(),section=library.closest('section').getBoundingClientRect();
  const placement=detailPlacement({frame:bounds,viewportWidth:document.documentElement.clientWidth,detailWidth:preview.offsetWidth});
  preview.dataset.rectPlacement=placement.side;
  if(placement.side==='below')return true;
  preview.style.left=(placement.left-section.left)+'px';
  preview.style.top=Math.max(12,bounds.top-section.top+(bounds.height-preview.offsetHeight)/2)+'px';
  return true;
 }
 new MutationObserver(schedule).observe(library,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
 new ResizeObserver(schedule).observe(library);
 rail.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);
 rail.addEventListener('transitionend',event=>{if(event.propertyName==='transform'||event.propertyName==='width')positionDetails();});
 // The original button remains the activation surface while the inner face
 // morphs. Its full resting shape and the full rectangle are both hit-testable,
 // so straightening cannot move the hovered surface out from under the cursor.
 sync();return {positionDetails};
}

