const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
class Node {
  constructor(){this.handlers={};this.nodes={};this.checked=false;this.hidden=false;this.textContent='';}
  set innerHTML(html){for(const match of html.matchAll(/id="([^"]+)"/g))this.nodes[match[1]]=new Node();}
  querySelector(selector){return this.nodes[selector.slice(1)];}
  getElementById(id){return this.nodes[id];}
  append(node){this.child=node;}remove(){}click(){this.clicked=true;}
  addEventListener(name,fn,options={}){(this.handlers[name]??=[]).push({fn,signal:options.signal});}
  emit(name,event={}){for(const h of this.handlers[name]||[])if(!h.signal?.aborted)h.fn(event);}
  contains(node){return Object.values(this.nodes).includes(node);}
}

(async()=>{
let time=0, interval=null, stored=null;
const messages=[];
function page(){
 const document=new Node(),window=new Node(),host=new Node(),root=new Node(),controller=new AbortController();
 document.visibilityState='visible';document.hasFocus=()=>true;document.createElement=()=>new Node();root.nodes.body=new Node();
 const chrome={runtime:{sendMessage:async message=>{
   messages.push(message);
   if(message.action==='load')return {ok:true,snapshot:stored};
   if(['save','start'].includes(message.action))stored=message.snapshot;
   if(message.action==='erase')stored=null;
   return {ok:true};
 }}};
 const context=vm.createContext({chrome,document,window,performance:{now:()=>time},setInterval:fn=>(interval=fn,1),clearInterval:()=>interval=null,setTimeout:fn=>fn(),Blob,URL});
 for(const file of ['features.js','observation.js','observation-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',file),'utf8'),context);
 context.NavegaObservation.attach(root,host,{signal:controller.signal,isPicking:()=>false});
 return {document,window,controller,get:id=>root.nodes.body.child.getElementById(id)};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
let first=page();await flush();first.get('obs-consent').checked=true;first.get('obs-start').emit('click');await flush();
time=2500;first.document.emit('click',{isTrusted:true,composedPath:()=>[]});
first.window.emit('pagehide');await flush();assert.equal(interval,null);assert.equal(stored.active_ms,2500);assert.equal(stored.counts.clicks,1);
assert(!messages.some(m=>m.action==='erase'));
time=10000;let second=page();await flush();assert.equal(second.get('obs-active').textContent,'2.5 s');assert.equal(second.get('obs-counts').textContent,'1 / 0 / 0');
time=11000;interval();assert.equal(second.get('obs-active').textContent,'3.5 s');
second.get('obs-pause').emit('click');second.window.emit('pagehide');await flush();
time=20000;let third=page();await flush();time=30000;interval();assert.equal(third.get('obs-active').textContent,'3.5 s');assert.equal(third.get('obs-pause').textContent,'Reanudar medición');
third.controller.abort();await flush();assert.equal(stored,null);assert.equal(interval,null);
console.log('PASS: connected UI start, pagehide saves without deleting, new document restores counts, navigation time excluded, pause survives and close erases.');
})().catch(e=>{console.error(e);process.exitCode=1;});
