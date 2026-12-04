import {sections,DRAFT_KEY,documentFor,parseDraft} from './model.mjs';
const $=id=>document.getElementById(id),root=$('questionnaire');
let sequence=0,timer;
function element(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;}
function field(def,path){
 const wrapper=element('div','field');
 if(def.type==='checks'){
  const group=element('fieldset','choices');group.append(element('legend','',def.label));
  for(const [value,text] of def.options){
   const label=element('label','choice'),input=element('input');input.type='checkbox';input.value=value;input.dataset.field=path;input.dataset.kind='array';input.name=path;
   if(def.limit)input.dataset.limit=String(def.limit);
   label.append(input,element('span','',text));group.append(label);
  }
  if(def.limit){const count=element('p','priority-count');count.id='priority-count';count.setAttribute('role','status');count.setAttribute('aria-live','polite');group.append(count);}
  wrapper.append(group);return wrapper;
 }
 const id='answer-'+(++sequence),label=element('label');label.htmlFor=id;label.append(element('span','',def.label));
 const input=element(def.type==='textarea'?'textarea':def.type==='select'?'select':'input');input.id=id;input.dataset.field=path;input.name=path;
 if(def.type==='select'){
  const unsure=element('option','','Not sure yet / skip');unsure.value='';input.append(unsure);
  for(const [value,text] of def.options){const option=element('option','',text);option.value=value;input.append(option);}
 }else{
  if(def.type!=='textarea')input.type='text';input.maxLength=def.type==='textarea'?2000:300;input.placeholder=def.placeholder||'';
 }
 label.append(input);
 if(def.help){const help=element('small','help',def.help);help.id=id+'-help';input.setAttribute('aria-describedby',help.id);label.append(help);}
 wrapper.append(label);return wrapper;
}
for(const [index,section] of sections.entries()){
 const card=element('section','question');card.id=section.id;
 const title=element('div','question-title');title.append(element('span','number',String(index+1)),element('h2','',section.title));card.append(title);
 if(section.intro)card.append(element('p','',section.intro));
 if(section.products){
  for(let i=0;i<3;i++){
   const product=element(i?'details':'div','product');product.dataset.product=String(i);
   product.append(element(i?'summary':'h3','',i?'Another item (optional)':'First item'));
   product.append(field({key:'name',label:'What is it?',placeholder:'For example, a cutting board or a small table'},`products.items.${i}.name`));
   const grid=element('div','grid');
   for(const [key,label,placeholder] of [['roughPrice','Rough price','$60, or not decided'],['size','Approximate size','For example, 12 × 8 inches'],['weight','Approximate weight','For example, 2 lb']])grid.append(field({key,label,placeholder},`products.items.${i}.${key}`));
   product.append(grid,field({label:'How would you sell this item?',type:'select',options:[['readyMade','Ready-made'],['madeToOrder','Repeatable made-to-order'],['personalized','Personalized'],['customQuote','One-off custom quote']]},`products.items.${i}.orderType`));card.append(product);
  }
 }else for(const def of section.fields)card.append(field(def,`${section.id}.${def.key}`));
 const label=element('label','choice uncertain'),input=element('input');input.type='checkbox';input.dataset.field=section.id+'.notSure';input.dataset.kind='boolean';
 label.append(input,element('span','','I’m not sure about this part yet.'));card.append(label);root.append(card);
}
$('finish').hidden=false;
const controls=[...root.querySelectorAll('[data-field]')];
function valueAt(object,path){return path.split('.').reduce((value,key)=>value&&Object.hasOwn(value,key)?value[key]:undefined,object);}
function setValue(object,path,value){
 const keys=path.split('.');let current=object;
 for(let i=0;i<keys.length-1;i++)current=current[keys[i]]??=(/^\d+$/.test(keys[i+1])?[]:{});
 current[keys.at(-1)]=value;
}
function collect(){
 const answers={};
 for(const control of controls){const key=control.dataset.field;
  if(control.dataset.kind==='boolean')setValue(answers,key,control.checked);
  else if(control.dataset.kind==='array'){
   const values=valueAt(answers,key)||[];if(control.checked)values.push(control.value);setValue(answers,key,values);
  }else setValue(answers,key,control.value.trim());
 }
 return answers;
}
function updatePriority(message=''){
 const chosen=root.querySelectorAll('[data-limit]:checked').length;
 $('priority-count').textContent=message||`${chosen} of 3 priorities chosen.`;$('priority-count').classList.toggle('error',!!message);
}
function restore(answers){
 let priorities=0;
 for(const control of controls){const value=valueAt(answers,control.dataset.field);
  if(control.dataset.kind==='boolean')control.checked=value===true;
  else if(control.dataset.kind==='array'){
   control.checked=Array.isArray(value)&&value.includes(control.value);
   if(control.dataset.limit&&control.checked&&++priorities>3)control.checked=false;
  }else if(typeof value==='string')control.value=value.slice(0,control.maxLength>0?control.maxLength:300);
 }
 for(const product of root.querySelectorAll('details[data-product]'))product.open=[...product.querySelectorAll('[data-field]')].some(control=>control.value);
 updatePriority();
}
function persist(explicit=false){
 clearTimeout(timer);timer=null;const record=documentFor(collect());let saved=true;
 try{localStorage.setItem(DRAFT_KEY,JSON.stringify(record));$('draft-status').textContent='Draft saved in this browser.';}
 catch{saved=false;$('draft-status').textContent='This browser can’t keep a draft. Use Download JSON to keep your answers.';}
 if(explicit)$('save-status').textContent=saved?'Saved on this device—not sent.\nNext: Download JSON and send the file back to the person who sent this link.':'The draft could not be saved in this browser.\nYou can still use Download JSON to keep your answers and send them back.';
 return record;
}
try{
 const raw=localStorage.getItem(DRAFT_KEY),draft=parseDraft(raw);
 if(draft){restore(draft.answers);$('draft-status').textContent='Your saved draft is restored. Nothing has been sent.';}
 else $('draft-status').textContent=raw?'That saved draft could not be read. You can start again below.':'Your draft will save in this browser as you type.';
}catch{$('draft-status').textContent='This browser can’t keep a draft. Use Download JSON when you’re ready.';}
updatePriority();
root.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>persist(),250);$('save-status').textContent='';});
root.addEventListener('change',event=>{
 const target=event.target;
 if(target.matches('[data-limit]')&&root.querySelectorAll('[data-limit]:checked').length>3){target.checked=false;updatePriority('Pick up to three priorities. Uncheck one to choose another.');}
 else updatePriority();
 persist();
});
$('save').addEventListener('click',()=>persist(true));
$('download').addEventListener('click',()=>{
 const record=persist(true),blob=new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='woodworking-shop-answers-v1-'+record.savedAt.slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 $('save-status').textContent='Your JSON download is ready.\nSend that file back to the person who sent this link. Your answers have not been submitted online.';
});
$('clear').addEventListener('click',()=>{
 if(!confirm('Clear the draft on this device? Download a copy first if you want to keep it.'))return;
 clearTimeout(timer);timer=null;try{localStorage.removeItem(DRAFT_KEY);}catch{$('save-status').textContent='This browser could not clear the saved draft.';return;}
 for(const control of controls){if(control.type==='checkbox')control.checked=false;else control.value='';}
 updatePriority();$('draft-status').textContent='Draft cleared on this device.';$('save-status').textContent='';
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer)persist();});
window.addEventListener('pagehide',()=>{if(timer)persist();});
