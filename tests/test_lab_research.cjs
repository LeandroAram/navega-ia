// NAVEGA-Lab research mode: answering "¿Cómo te resultó?" must not count as delay in the labeled task window.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const registry={};
class El {
  constructor(id){this.id=id;this.handlers={};this.children=[];this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.textContent='';}
  set innerHTML(html){for(const m of html.matchAll(/id="([^"]+)"/g)){const el=new El(m[1]);registry[m[1]]=el;this.children.push(el);el.parent=this;}}
  setAttribute(){}click(){}append(el){el.parent=this;this.children.push(el);}
  contains(el){for(;el;el=el.parent)if(el===this)return true;return false;}
  closest(){return this;}matches(){return true;}
  addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
  emit(name,event={}){for(const fn of this.handlers[name]||[])fn({target:this,isTrusted:true,...event});}
}
let time=0;
const main=new El('main'),task=new El('task');main.append(task);
const document=new El('document'),win=new El('window');
Object.assign(document,{visibilityState:'visible',hasFocus:()=>true,createElement:()=>new El(),querySelector:()=>main,getElementById:id=>registry[id]??(id==='welcome'?{hidden:false}:{hidden:true})});
// Events dispatched on an element also reach the document listeners (capture or bubble), as in a browser.
const fire=(el,name)=>{document.emit(name,{target:el});el.emit(name);};
const context=vm.createContext({document,addEventListener:(n,f)=>win.addEventListener(n,f),scrollY:0,performance:{now:()=>time},
  crypto:{getRandomValues:a=>(a[0]=1,a)},setTimeout:fn=>fn(),URL,Blob});
for(const file of ['../extension/features.js','../extension/observation.js','../lab/research.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context);
const byId=id=>registry[id],box=byId('r-code').parent;
let exported=null;context.URL={createObjectURL:b=>(exported=b,'blob:x'),revokeObjectURL(){}};
byId('r-code').value='P-001';byId('r-code').emit('input');byId('r-consent').checked=true;byId('r-consent').emit('change');
byId('r-start').emit('click');
time=1000;fire(task,'pointerdown');fire(task,'click');
time=2000;fire(task,'pointerdown');fire(task,'click');
time=3000;box.emit('pointerenter');                  // the person moves to the evaluation
time=13000;fire(byId('r-duda'),'pointerdown');fire(byId('r-duda'),'click');  // and takes 10 s to answer
time=14000;box.emit('pointerleave');
time=15000;fire(task,'pointerdown');fire(task,'click');
time=16000;fire(byId('r-fluido'),'focusin');          // keyboard: focus enters the evaluation
time=20000;fire(byId('r-fluido'),'click');
time=21000;fire(byId('r-fluido'),'click');            // a second answer without new activity is not a new window
box.emit('pointerleave');time=21005;box.emit('pointerenter');fire(byId('r-fluido'),'click');  // pointer jitter: 5 ms, no task activity
time=22000;fire(task,'pointerdown');fire(task,'click');
time=23000;document.emit('keydown');fire(byId('r-bloqueo'),'focusin');document.activeElement=byId('r-bloqueo');
time=24000;box.emit('pointerleave');                 // the pointer leaves while the keyboard answer goes on
time=34000;fire(byId('r-bloqueo'),'click');
time=35000;fire(task,'pointerdown');fire(task,'click');
time=36000;box.emit('pointerenter');
time=46000;fire(byId('r-duda'),'pointerdown');document.activeElement=byId('r-duda');fire(byId('r-duda'),'click');
time=47000;box.emit('pointerleave');                 // a pointer answer: back to the task even if the button keeps focus
time=50000;fire(task,'pointerdown');fire(task,'click');
time=51000;box.emit('pointerenter');fire(byId('r-fluido'),'pointerdown');fire(byId('r-fluido'),'click');
(async()=>{
  byId('r-export').emit('click');
  const data=JSON.parse(await exported.text()),[first,second]=data.windows;
  assert.equal(first.raw.window_ms,3000,'answering time is not part of the labeled window');
  assert.equal(first.raw.longest_gap_ms,1000,'answering time is not a delay in the task');
  assert.equal(first.raw.clicks,2);
  assert.equal(data.windows.length,5,'one label per window of task interaction');
  assert.deepEqual(data.windows.map(w=>w.label),['duda','fluido','bloqueo','duda','fluido']);
  assert.equal(second.raw.window_ms,2000,'the next window starts after the previous answer');
  assert.equal(second.raw.clicks,1,'clicks already labeled are not labeled again');
  assert.equal(second.raw.longest_gap_ms,1000);
  const third=data.windows[2];
  assert.equal(third.raw.window_ms,1005,'keyboard answering after the pointer leaves is not task time');
  assert.equal(third.raw.longest_gap_ms,1000);
  const fifth=data.windows[4];
  assert.equal(fifth.raw.window_ms,4000,'after a pointer answer, reading the task again counts as task time');
  assert.equal(fifth.raw.longest_gap_ms,3000);
  console.log('PASS: Lab self-report time excluded from the labeled window, windows do not overlap, one label per window.');
})().catch(e=>{console.error(e);process.exitCode=1;});
