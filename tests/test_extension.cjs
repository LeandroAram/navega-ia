// Event lifecycle checks in an isolated DOM double; not a browser rendering test.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
class Element {
  constructor(tag='div') { this.tag=tag;this.attrs={};this.children=[];this.events={};this.hidden=false;this.isConnected=true;this.style={setProperty(k,v){this[k]=v}}; }
  setAttribute(k,v){this.attrs[k]=v;} getAttribute(k){return this.attrs[k]??null;} removeAttribute(k){delete this.attrs[k];}
  append(...els){this.children.push(...els);} prepend(el){this.children.unshift(el);}
  remove(){this.isConnected=false;} focus(){} closest(){return this.control?this:null;} matches(){return !!this.disabled;}
  getClientRects(){return this.isConnected?[{}]:[];} getBoundingClientRect(){return {left:100,top:80,width:120,height:30};}
  addEventListener(type,fn,options={}){(this.events[type]??=[]).push({fn,signal:options.signal});}
  emit(type,event={}){for(const l of this.events[type]||[])if(!l.signal?.aborted)l.fn(event);}
  attachShadow(){this.shadow=Object.fromEntries(['body','footer','move','fold','pick','grow','restore','status','close'].map(id=>[id,new Element()]));this.shadow.fold.setAttribute('aria-expanded','true');return {getElementById:id=>this.shadow[id],querySelector:()=>new Element()};}
}
const document=new Element();document.head=new Element();document.body=new Element();document.activeElement=new Element();document.createElement=tag=>new Element(tag);
const window=new Element();const context=vm.createContext({document,window,Element,AbortController,NavegaObservation:{attach:()=>({refresh(){}})},NavegaAssist:{attach:()=>({restore(){},consider(){}})},crypto:require('node:crypto').webcrypto,getComputedStyle:()=>({fontSize:'14',display:'inline'})});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/content.js'),'utf8'),context);
const [host,preview]=document.body.children, ui=host.shadow, banner=ui.body.children[0];
const target=new Element('a');target.control=true;
function event(el,key){return {target:el,key,composedPath:()=>el===host?[host]:[el],preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};}
assert.equal(preview.style.display,'none');assert.equal(banner.hidden,true);
ui.pick.emit('click');assert.equal(banner.hidden,false);assert.equal(ui.pick.getAttribute('aria-pressed'),'true');
document.emit('pointerover',event(target));assert.equal(preview.hidden,false);assert.equal(preview.style.left,'96px');assert.equal(preview.style.display,'block');
document.emit('pointerover',event(host));assert.equal(preview.hidden,true);
document.emit('focusin',event(target));assert.equal(preview.hidden,false);
document.emit('keydown',event(target,'Escape'));assert.equal(preview.hidden,true);assert.equal(banner.hidden,true);
ui.pick.emit('click');const click=event(target);document.emit('click',click);assert(click.prevented&&click.stopped);assert.equal(ui.grow.disabled,false);assert.equal(preview.hidden,true);
ui.grow.emit('click');assert(Object.keys(target.attrs).some(k=>!k.endsWith('selected')));
ui.restore.emit('click');assert.deepEqual(target.attrs,{});
ui.pick.emit('click');target.disabled=true;document.emit('pointerover',event(target));assert.equal(preview.hidden,true);target.disabled=false;
document.emit('pointerover',event(target));document.emit('scroll');assert.equal(preview.hidden,true);
ui.fold.emit('click');assert.equal(banner.hidden,true);assert.equal(ui.pick.getAttribute('aria-pressed'),'false');
assert.equal(ui.body.hidden,true);assert.equal(ui.footer.hidden,true);
ui.move.emit('click');assert.equal(host.style.left,'12px');assert.equal(host.style.right,'auto');
ui.move.emit('click');assert.equal(host.style.left,'auto');assert.equal(host.style.right,'12px');
ui.fold.emit('click');assert.equal(ui.body.hidden,false);assert.equal(ui.footer.hidden,false);
ui.pick.emit('click');ui.move.emit('click');assert.equal(ui.pick.getAttribute('aria-pressed'),'true');
ui.fold.emit('click');context.__navegaAssistV03.open();assert.equal(ui.body.hidden,false);assert.equal(ui.footer.hidden,false);
ui.close.emit('click');assert.equal(host.isConnected,false);assert.equal(preview.isConnected,false);assert.equal(document.head.children[0].isConnected,false);
document.emit('pointerover',event(target));assert.equal(preview.hidden,true);
assert.equal(context.__navegaAssistV03,undefined);
console.log('PASS: instructions, pointer/keyboard preview, panel exclusion, Escape, selection, resizing/restoration, disabled controls, scroll/fold cleanup and listener teardown.');
