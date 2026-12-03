// Measure visible artwork, not transparent PNG padding. No asset is rewritten.
export function alphaBounds(pixels,width,height,threshold=8){
 if(width<=0||height<=0||pixels.length<width*height*4)return null;
 let left=width,top=height,right=0,bottom=0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  if(pixels[(y*width+x)*4+3]<threshold)continue;
  left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
 }
 return right>left&&bottom>top?{left,top,width:right-left,height:bottom-top}:null;
}
export function cropLayout(bounds,width,height){
 const b=bounds||{left:0,top:0,width,height};
 return {aspectRatio:b.width+' / '+b.height,width:width/b.width*100+'%',height:height/b.height*100+'%',left:-b.left/b.width*100+'%',top:-b.top/b.height*100+'%'};
}
export function restingLogoWidth(cardWidth){
 return Math.max(84,Math.min(245,cardWidth*.56));
}
