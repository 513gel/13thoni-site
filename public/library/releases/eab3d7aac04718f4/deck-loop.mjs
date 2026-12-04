// Scroll copies are only presentation buffers. Titles and saved order stay unique.
export function loopCopies(count,period,viewport){
 if(count<2||period<=0)return 1;
 const copies=Math.max(3,Math.ceil(viewport/period)+2);
 return copies%2?copies:copies+1;
}
export function wrapScroll(left,anchor,period){
 if(period<=0)return {left,cycles:0};
 const cycles=Math.floor((left-anchor)/period);
 return {left:left-cycles*period,cycles};
}
export function cleanOrder(saved,ids){
 const allowed=new Set(ids),seen=new Set();
 return [...(Array.isArray(saved)?saved:[]),...ids].filter(id=>allowed.has(id)&&!seen.has(id)&&seen.add(id));
}
export function orderedIds(order,favorites){
 return [...order.filter(id=>favorites.has(id)),...order.filter(id=>!favorites.has(id))];
}
export function moveTitle(order,id,target,after,favorites){
 if(id===target||!order.includes(id)||!order.includes(target)||favorites.has(id)!==favorites.has(target))return [...order];
 const next=order.filter(value=>value!==id),index=next.indexOf(target);
 next.splice(index+(after?1:0),0,id);
 return next;
}
