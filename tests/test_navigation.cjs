const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const {createTracker} = require('../extension/observation.js');
const data = {}, tabs = new Map([[7,{url:'https://example.org/start'}]]), injections=[];
let alive=false;
const local={};
let listeners;
const clone = value => JSON.parse(JSON.stringify(value));
function boot() {
  listeners = {};
  const chrome = {
    runtime:{id:'test',onMessage:{addListener:fn=>listeners.message=fn}},
    storage:{local:{
      get:async key=>local[key]?{[key]:clone(local[key])}:{},
      set:async value=>Object.assign(local,clone(value)),
      remove:async key=>{delete local[key];}
    },session:{
      get:async keys=>Object.fromEntries([].concat(keys).filter(k=>data[k]).map(k=>[k,clone(data[k])])),
      set:async value=>Object.assign(data,clone(value)),
      remove:async keys=>{for(const k of [].concat(keys))delete data[k];}
    }},
    tabs:{get:async id=>tabs.get(id),onUpdated:{addListener:fn=>listeners.update=fn},onRemoved:{addListener:fn=>listeners.remove=fn}},
    scripting:{executeScript:async args=>args.func?[{result:alive}]:injections.push(args)}
  };
  const context=vm.createContext({chrome,URL,Promise,performance,importScripts(){},NAVEGA_SCRIPTS:['content.js'],NavegaProfile:require('../extension/profile.js'),NavegaObservation:require('../extension/observation.js')});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8'),context);
}
const sender=(documentId='doc1',url=tabs.get(7).url)=>({id:'test',tab:{id:7},frameId:0,documentId,url,documentLifecycle:'active'});
const send=(action,extra={},from=sender())=>new Promise(resolve=>listeners.message({channel:'navega-observation',action,...extra},from,resolve));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  boot();
  assert.equal((await send('load')).snapshot,null);
  let time=0; const tracker=createTracker(()=>time);tracker.start(true);time=2000;tracker.activity('clicks');
  assert.equal((await send('start',{snapshot:tracker.snapshot()})).ok,false);
  assert.equal((await send('start',{consent:true,snapshot:tracker.snapshot()})).ok,true);
  time=3000;tracker.pause();await send('save',{snapshot:tracker.snapshot()});
  boot(); // worker restart retains only session storage
  tabs.set(7,{url:'https://example.org/next?private=not-stored'});
  listeners.update(7,{status:'complete'},tabs.get(7));await flush();
  assert.equal(injections.length,1);
  alive=true;listeners.update(7,{status:'complete'},tabs.get(7));await flush();await flush();
  assert.equal(injections.length,1,'a live document (fragment/SPA navigation) is not re-injected');
  alive=false;
  const restored=(await send('load',{},sender('doc2'))).snapshot;
  assert.equal(restored.active_ms,3000);assert.equal(restored.counts.clicks,1);assert.equal(restored.state,'paused');
  assert.equal((await send('save',{snapshot:tracker.snapshot()},sender('doc1'))).ok,false);
  assert.equal((await send('erase',{},sender('doc1'))).ok,false);
  assert.equal((await send('save',{snapshot:{...restored,text:'private'}},sender('doc2'))).ok,false);
  assert(!JSON.stringify(data).includes('private'));
  const next=createTracker(()=>time);assert(next.restore(restored));time=90000;
  assert.equal(next.snapshot().active_ms,3000); // manual pause survives navigation
  next.resume();time+=1000;assert.equal(next.snapshot().active_ms,4000);
  assert.equal(next.snapshot().current_gap_ms,1000); // loading time excluded
  tabs.set(7,{url:'https://other.org/'});listeners.update(7,{url:'https://other.org/'},tabs.get(7));await flush();
  assert.equal(Object.keys(data).length,0);assert.equal(injections.length,1);
  assert.equal((await send('load',{},sender('doc3'))).snapshot,null);
  assert.equal((await send('start',{consent:true,snapshot:tracker.snapshot()}, {...sender('doc3'),frameId:1})).ok,false);
  await send('start',{consent:true,snapshot:tracker.snapshot()},sender('doc3'));
  await send('erase',{},sender('doc3'));assert.equal(Object.keys(data).length,0);
  await send('start',{consent:true,snapshot:tracker.snapshot()},sender('doc3'));
  listeners.remove(7);await flush();assert.equal(Object.keys(data).length,0);
  const Profile=require('../extension/profile.js'),profileSend=(action,extra={})=>new Promise(resolve=>listeners.message({channel:'navega-profile',action,...extra},sender('doc3'),resolve));
  assert.equal((await profileSend('apply',{event:{type:'offer_shown'}})).ok,false);
  const tabA=Profile.empty(),tabB=Profile.empty();
  assert.equal((await profileSend('save',{profile:tabA,consent:true})).ok,true);
  await profileSend('apply',{event:{type:'preference',key:'contrast',value:true}});
  // A second tab with a stale copy can neither overwrite the profile nor lose the first tab's change.
  const joined=await profileSend('save',{profile:tabB,consent:true});assert.equal(joined.profile.preferences.contrast,true);
  await profileSend('apply',{event:{type:'offer_rejected'}});
  const saved=local['navega-profile'];assert.equal(saved.preferences.contrast,true);assert.equal(saved.offers.rejected,1);
  assert.equal((await profileSend('save',{profile:{...tabB,diagnosis:'x'},consent:true})).ok,false);
  await profileSend('erase');assert.equal(local['navega-profile'],undefined);
  // The objective (an intent code only) keeps the assistance across pages of the same site and ends when leaving it.
  tabs.set(7,{url:'https://example.org/'});
  const assistSend=(action,extra={},from=sender('doc4'))=>new Promise(resolve=>listeners.message({channel:'navega-assist',action,...extra},from,resolve));
  assert.equal((await assistSend('load')).intent,null);
  assert.equal((await assistSend('save',{intent:'Quiero sacar un turno'})).ok,false,'free text is never stored');
  assert.equal((await assistSend('save',{intent:'turno'})).ok,true);
  assert.deepEqual(Object.keys(data),['assist:7']);
  const before=injections.length;
  tabs.set(7,{url:'https://example.org/turnos'});listeners.update(7,{status:'complete'},tabs.get(7));await flush();await flush();
  assert.equal(injections.length,before+1,'an objective alone re-opens the assistance on the same site');
  assert.equal((await assistSend('load',{},sender('doc5'))).intent,'turno');
  tabs.set(7,{url:'https://turnos.example.net/'});listeners.update(7,{url:'https://turnos.example.net/'},tabs.get(7));await flush();await flush();
  assert.equal(data['assist:7'],undefined,'leaving the site ends the objective');assert.equal(injections.length,before+1);
  tabs.set(7,{url:'https://example.org/'});await assistSend('save',{intent:'turno'});
  await assistSend('erase');assert.equal(data['assist:7'],undefined);
  await assistSend('save',{intent:'turno'});listeners.remove(7);await flush();assert.equal(Object.keys(data).length,0);
  console.log('PASS: objective kept as a code across same-site pages, ended on leaving the site, on close and with the tab.');
  console.log('PASS: profile events from several tabs merged in order, stale copies never overwrite, consent required, erase.');
  console.log('PASS: consent, worker restart, same-origin reinjection, totals and pause restored, stale writes rejected, privacy schema, cross-origin stop, tab close and erase.');
})().catch(error=>{console.error(error);process.exitCode=1;});
