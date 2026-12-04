// Begin well inside the deck; the outside 8% is a sustained cruise zone.
export const EDGE_PAN={startFraction:.32,cruiseFraction:.08,maxSpeed:1080};
export function edgePanSpeed(x,left,right,band=(right-left)*EDGE_PAN.startFraction,maxSpeed=EDGE_PAN.maxSpeed){
 if(right<=left||x<left||x>right)return 0;
 const width=right-left,zone=Math.min(band,width*.45),plateau=Math.min(width*EDGE_PAN.cruiseFraction,zone*.5);
 const ramp=distance=>{const t=Math.max(0,Math.min(1,(zone-distance)/(zone-plateau)));return t*t*(3-2*t);};
 return maxSpeed*(ramp(right-x)-ramp(x-left));
}
export function easedEdgeVelocity(current,target,seconds){
 return current+(target-current)*(1-Math.exp(-Math.max(0,Math.min(seconds,.05))*14));
}
