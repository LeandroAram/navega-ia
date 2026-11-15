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
let time=0,focused=true,picking=false,interval=null,blob=null;
const document=new Node(),window=new Node(),host=new Node(),root=new Node(),controller=new AbortController();
document.visibilityState='visible';document.hasFocus=()=>focused;document.createElement=()=>new Node();root.nodes.body=new Node();
const context=vm.createContext({document,window,performance:{now:()=>time},setInterval:fn=>(interval=fn,1),clearInterval:()=>interval=null,setTimeout:fn=>fn(),Blob,URL:{createObjectURL:b=>(blob=b,'blob:test'),revokeObjectURL(){}}});
for(const file of ['features.js','observation.js','observation-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',file),'utf8'),context);
context.NavegaObservation.attach(root,host,{signal:controller.signal,isPicking:()=>picking});
const section=root.nodes.body.child,get=id=>section.getElementById(id),event=(own=false)=>({isTrusted:true,composedPath:()=>own?[host]:[],get data(){throw Error('Sensitive input read');},get value(){throw Error('Sensitive value read');},get key(){throw Error('Key read');}});
document.emit('input',event());time=1000;get('obs-start').emit('click');assert.equal(interval,null);
get('obs-consent').checked=true;get('obs-consent').emit('change');get('obs-start').emit('click');assert(interval);assert.equal(get('obs-metrics').hidden,false);
time=4000;interval();assert.equal(get('obs-gap').textContent,'3.0 s');document.emit('input',event());assert.equal(get('obs-counts').textContent,'0 / 1 / 0');
document.emit('click',event(true));assert.equal(get('obs-counts').textContent,'0 / 1 / 0');
host.emit('pointerenter');time=9000;interval();assert.equal(get('obs-active').textContent,'3.0 s');host.emit('pointerleave');
document.visibilityState='hidden';document.emit('visibilitychange');time=15000;interval();assert.equal(get('obs-active').textContent,'3.0 s');
document.visibilityState='visible';document.emit('visibilitychange');time=17000;interval();assert.equal(get('obs-active').textContent,'5.0 s');
get('obs-pause').emit('click');time=20000;interval();assert.equal(get('obs-active').textContent,'5.0 s');
get('obs-export').emit('click');const saved=JSON.parse(await blob.text());assert.equal(saved.state,'paused');assert.equal(saved.counts.edits,1);assert.equal(saved.active_ms,5000);assert.equal(saved.origin,'development');
get('obs-erase').emit('click');assert.equal(interval,null);assert.equal(get('obs-consent').checked,false);assert.equal(get('obs-metrics').hidden,true);
get('obs-consent').checked=true;get('obs-start').emit('click');assert(interval);controller.abort();assert.equal(interval,null);assert.equal(get('obs-metrics').hidden,true);
console.log('PASS: DOM consent gate, field contents never read, panel exclusion, hidden tab suspension, pause, exported summary, erase and close timer cleanup.');
})().catch(e=>{console.error(e);process.exitCode=1;});
