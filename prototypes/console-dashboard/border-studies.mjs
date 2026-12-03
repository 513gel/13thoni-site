export const BORDER_STYLES = [
  {id:'full',label:'A · Full border',note:'Color around the whole frame.'},
  {id:'inner',label:'B · Inner rim',note:'A fine colored line inside a dark frame.'},
  {id:'bottom',label:'C · Bottom edge',note:'Color along the bottom edge only.'},
  {id:'corners',label:'D · Corners',note:'Small colored brackets at opposite corners.'}
];

export function borderStudyChoice(search) {
  const params=new URLSearchParams(search);
  if(params.get('border-study')!=='1')return null;
  return BORDER_STYLES.find(style=>style.id===params.get('border'))?.id||'inner';
}

export function mountBorderStudy(onChange=()=>{}) {
  const initial=borderStudyChoice(location.search);
  if(!initial)return false;
  const panel=document.getElementById('border-study');
  panel.hidden=false;document.body.dataset.borderStudy='true';
  document.querySelector('.study-bar>span>b').textContent='Card border mockups';
  document.querySelector('.study-bar>span>small').textContent='Local comparison · nothing published';
  const select=id=>{
    const style=BORDER_STYLES.find(style=>style.id===id);if(!style)return;
    document.body.dataset.borderStyle=id;
    panel.querySelectorAll('[data-border]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.border===id)));
    document.getElementById('border-note').textContent=style.note;
    const url=new URL(location.href);url.searchParams.set('border',id);history.replaceState(null,'',url);
    onChange();
  };
  panel.querySelectorAll('[data-border]').forEach(button=>{button.onclick=()=>select(button.dataset.border);});
  // Initialize before the deck's first render measures the comparison toolbar.
  document.body.dataset.borderStyle=initial;
  panel.querySelectorAll('[data-border]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.border===initial)));
  document.getElementById('border-note').textContent=BORDER_STYLES.find(style=>style.id===initial).note;
  return true;
}
