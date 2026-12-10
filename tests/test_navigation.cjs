const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const {createTracker} = require('../extension/observation.js');
const data = {}, tabs = new Map([[7,{url:'https://example.org/start'}]]), injections=[], badges = new Map();
const grantedOrigins = new Set();
let alive=false;
const local={};
let listeners;
const clone = value => JSON.parse(JSON.stringify(value));
function boot() {
  listeners = {};
  const chrome = {
    runtime:{id:'test',onMessage:{addListener:fn=>listeners.message=fn}},
    action:{
      setBadgeText:async({tabId,text})=>badges.set(tabId,text),
      setBadgeBackgroundColor:async()=>{}
    },
    permissions:{
      contains:async({origins})=>origins.every(o=>grantedOrigins.has(o))
    },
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
  const context=vm.createContext({chrome,URL,Promise,performance,Date,importScripts(){},NAVEGA_SCRIPTS:['content.js'],NavegaProfile:require('../extension/profile.js'),NavegaObservation:require('../extension/observation.js')});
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
  grantedOrigins.add('https://example.org/*');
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
  // The objective (an intent code only) keeps the assistance across pages of the same site,
  // never auto-injects on other sites, and can be resumed after external login or in another tab.
  tabs.set(7,{url:'https://example.org/'});
  const assistSend=(action,extra={},from=sender('doc4'))=>new Promise(resolve=>listeners.message({channel:'navega-assist',action,...extra},from,resolve));
  const popupSend=(action,extra={},from={id:'test'})=>new Promise(resolve=>listeners.message({channel:'navega-popup',action,...extra},from,resolve));
  assert.equal((await assistSend('load')).intent,null);
  assert.equal((await assistSend('save',{intent:'Quiero sacar un turno'})).ok,false,'free text is never stored');
  assert.equal((await assistSend('save',{intent:'turno'})).ok,true);
  assert.equal(data['assist:7'].intent,'turno');
  assert.equal(data['assist:recent'].intent,'turno');
  const before=injections.length;
  tabs.set(7,{url:'https://example.org/turnos'});listeners.update(7,{status:'complete'},tabs.get(7));await flush();await flush();
  assert.equal(injections.length,before+1,'with single-origin permission, an objective re-opens the assistance on the same site');
  assert.equal((await assistSend('load',{},sender('doc5'))).intent,'turno');
  // Revoking single-origin permission stops auto-injection even on the same site, shows badge «•», and offers 1-click resume in popup.
  grantedOrigins.delete('https://example.org/*');
  tabs.set(7,{url:'https://example.org/turnos-2'});listeners.update(7,{status:'complete'},tabs.get(7));await flush();await flush();
  assert.equal(injections.length,before+1,'after revoking site permission, does not auto-inject on a new same-origin page');
  assert.equal(badges.get(7),'•');
  const revokedStatus=await popupSend('status',{tabId:7,url:'https://example.org/turnos-2'});
  assert.equal(revokedStatus.activeIntent,null);assert.equal(revokedStatus.recentIntent,'turno');assert.equal(revokedStatus.sameOrigin,true);
  assert.equal((await popupSend('resume',{tabId:7,url:'https://example.org/turnos-2',intent:'turno'})).ok,true);
  // Leaving the site (e.g. external SSO/login) stops active tab injection, shows badge, keeps only recent code+origin.
  tabs.set(7,{url:'https://accounts.example.net/login'});listeners.update(7,{url:'https://accounts.example.net/login'},tabs.get(7));await flush();await flush();
  assert.equal(data['assist:7'],undefined,'leaving the site ends active tab injection');
  assert.equal(injections.length,before+1,'never auto-injects into an external login domain');
  assert.equal(badges.get(7),'•');
  // Popup status cannot be called by content scripts, only by the popup itself.
  assert.equal((await popupSend('status',{tabId:7,url:'https://accounts.example.net/login'},sender('doc6'))).ok,false);
  const crossStatus=await popupSend('status',{tabId:8,url:'https://other-portal.example.net/turnos'});
  assert.equal(crossStatus.recentIntent,'turno');assert.equal(crossStatus.sameOrigin,false);
  // Returning to the original site after external login: without per-site permission, shows badge only (no auto-inject).
  tabs.set(7,{url:'https://example.org/post-login'});listeners.update(7,{status:'complete'},tabs.get(7));await flush();await flush();
  assert.equal(injections.length,before+1,'without per-site opt-in, waits for 1-click resume');
  assert.equal(badges.get(7),'•');
  // With explicit single-origin permission, returning to the original site auto-resumes.
  grantedOrigins.add('https://example.org/*');
  tabs.set(7,{url:'https://example.org/post-login-2'});listeners.update(7,{status:'complete'},tabs.get(7));await flush();await flush();
  assert.equal(injections.length,before+2,'with single-origin opt-in, auto-resumes on return');
  assert.equal(data['assist:7'].intent,'turno');
  // One-click resume in a new tab / new domain via popup.
  tabs.set(9,{url:'https://turnos.example.net/'});
  assert.equal((await popupSend('resume',{tabId:9,url:'https://turnos.example.net/',intent:'turno'})).ok,true);
  assert.equal(data['assist:9'].intent,'turno');
  // Explicit erase clears both the tab objective and recent objective.
  tabs.set(7,{url:'https://example.org/'});await assistSend('save',{intent:'turno'});
  await assistSend('erase');assert.equal(data['assist:7'],undefined);assert.equal(data['assist:recent'],undefined);
  await assistSend('save',{intent:'turno'});listeners.remove(7);await flush();assert.equal(data['assist:7'],undefined);
  console.log('PASS: objective continuity across same-site, external login return (1-click and single-origin opt-in), new tab/domain, and explicit erase.');
  console.log('PASS: profile events from several tabs merged in order, stale copies never overwrite, consent required, erase.');
  console.log('PASS: consent, worker restart, same-origin reinjection, totals and pause restored, stale writes rejected, privacy schema, cross-origin stop, tab close and erase.');
})().catch(error=>{console.error(error);process.exitCode=1;});
