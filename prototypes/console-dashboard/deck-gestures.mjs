// Adapted to CSS pixels from Null Hand's hand-rack gesture rules.
export const thresholds={lock:14,horizontalBias:1.15,upBias:1.35,longPull:100,minRise:36,flickSpeed:850,recentWindow:120,releaseBias:1.10};
export function gestureIntent(dx,dy){
 const x=Math.abs(dx),y=Math.abs(dy);
 if(x>=thresholds.lock&&x>=y*thresholds.horizontalBias)return 'horizontal';
 if(y>=thresholds.lock&&y>=x*thresholds.upBias)return dy<0?'up':'down';
 if(Math.max(x,y)>=thresholds.lock*2)return x>=y?'horizontal':'cancel';
 return 'pending';
}
export function shouldLaunchGesture({mode,eligible,dx,dy,upSpeed=0,recentMs=Infinity,cancelled=false}){
 const rise=-dy;
 return !cancelled&&eligible&&mode==='up'&&rise>=thresholds.minRise&&rise>=Math.abs(dx)*thresholds.releaseBias&&
  (rise>=thresholds.longPull||(recentMs<=thresholds.recentWindow&&upSpeed>=thresholds.flickSpeed));
}

// Track actual pointer releases, not click.detail/dblclick (inconsistent on touch).
// A second tap must still hit the selected title, near the first tap. Movement,
// held touches, cancellations and post-swipe compatibility clicks never arm it.
export const tapThresholds={interval:420,duration:280,travel:12,distance:32};
export function nextCardTap(previous,current){
 const valid=current&&!current.cancelled&&!current.dragged&&!current.blocked&&
  Number.isFinite(current.at)&&Number.isFinite(current.duration)&&current.duration>=0&&current.duration<=tapThresholds.duration&&
  Number.isFinite(current.travel)&&current.travel<=tapThresholds.travel;
 if(!valid)return {launch:false,pending:null};
 const elapsed=previous?current.at-previous.at:Infinity;
 const launch=!!(previous&&current.selected&&previous.id===current.id&&previous.pointerType===current.pointerType&&
  elapsed>0&&elapsed<=tapThresholds.interval&&Math.hypot(current.x-previous.x,current.y-previous.y)<=tapThresholds.distance);
 return {launch,pending:launch?null:current};
}
