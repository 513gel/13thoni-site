export const EXPANDED_ASPECT=4/5;
export function fullFrame({cardWidth,cardHeight,viewportWidth,centerX,border=4,scale=1.06,margin=18}){
 // Frame size never depends on the artwork. Narrow artwork uses black backing.
 const ratio=EXPANDED_ASPECT;
 const maxWidth=Math.max(border*2+1,(viewportWidth-margin*2)/scale);
 const height=Math.max(border*2+1,cardHeight);
 const width=Math.min((height-border*2)*ratio+border*2,maxWidth);
 const frameHeight=(width-border*2)/ratio+border*2;
 const half=width*scale/2;
 const center=Math.max(margin+half,Math.min(viewportWidth-margin-half,centerX));
 return {width,height:frameHeight,shiftX:(center-centerX)/scale,aspect:ratio};
}
export function detailPlacement({frame,viewportWidth,detailWidth,gap=22,margin=18}){
 if(frame.right+gap+detailWidth<=viewportWidth-margin)return {side:'right',left:frame.right+gap};
 if(frame.left-gap-detailWidth>=margin)return {side:'left',left:frame.left-gap-detailWidth};
 return {side:'below',left:Math.max(margin,Math.min(viewportWidth-detailWidth-margin,(frame.left+frame.right-detailWidth)/2))};
}

