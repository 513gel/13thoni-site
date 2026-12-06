export const RETURN_STATE_KEY = 'oni-library-return-v1';
export const LIBRARY_FALLBACK = 'https://13thoni.com/';
const origins = new Set(['https://13thoni.com','https://www.13thoni.com','http://127.0.0.1:59994']);
const layouts = new Set(['deck','console','library','focus']);
const categories = new Set(['all','game','app','project']);

export function safeLibraryUrl(value) {
  try {
    const url = new URL(value);
    if(origins.has(url.origin)&&url.pathname==='/'&&!url.username&&!url.password)return url.href;
  } catch {}
  return LIBRARY_FALLBACK;
}

export function gameLaunchUrl(item, libraryUrl) {
  if(item.kind!=='game')return item.href;
  const url = new URL(item.href);
  url.searchParams.set('library',safeLibraryUrl(libraryUrl));
  return url.href;
}

// This stays in the library's sessionStorage; it is never sent to a game.
export function readReturnState(raw, ids, now = Date.now()) {
  try {
    if(typeof raw!=='string'||raw.length>12000)return null;
    const value=JSON.parse(raw);
    if(!value||value.version!==1||!ids.includes(value.selectedId)||!layouts.has(value.layout)||!categories.has(value.category))return null;
    if(typeof value.query!=='string'||value.query.length>500||typeof value.favoritesOnly!=='boolean'||typeof value.previewOpen!=='boolean')return null;
    if(!Number.isFinite(value.createdAt)||value.createdAt>now+60000||now-value.createdAt>86400000)return null;
    if(value.phase!==null&&(!Number.isFinite(value.phase)||value.phase<0||value.phase>=1))return null;
    if(!Number.isFinite(value.scrollY)||value.scrollY<0||value.scrollY>1000000)return null;
    return {version:1,createdAt:value.createdAt,selectedId:value.selectedId,layout:value.layout,category:value.category,query:value.query,favoritesOnly:value.favoritesOnly,previewOpen:value.previewOpen,phase:value.phase,scrollY:value.scrollY};
  } catch {return null;}
}
