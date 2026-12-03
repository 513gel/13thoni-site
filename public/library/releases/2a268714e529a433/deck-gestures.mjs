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
