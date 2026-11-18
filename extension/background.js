'use strict';
importScripts('scripts.js', 'features.js', 'observation.js', 'profile.js');
// Measurement: browser-session memory only. Profile: local storage, only after explicit consent.
// Neither contains page contents, URLs, field values or health data.
const keyFor = tabId => 'observation:'+tabId;
// Assistance objective (an intent code such as 'turno', never the person's words), kept while the tab stays on the same site.
const assistKey = tabId => 'assist:'+tabId;
const PROFILE_KEY = 'navega-profile';
let queue = Promise.resolve();
function serial(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}
function originOf(url) {
  try { const parsed = new URL(url); return /^https?:$/.test(parsed.protocol) ? parsed.origin : null; }
  catch { return null; }
}
function trusted(sender) {
  return sender.id === chrome.runtime.id && !!sender.tab && sender.frameId === 0 && !!sender.documentId &&
    (!sender.documentLifecycle || sender.documentLifecycle === 'active') && !!originOf(sender.url);
}
async function profileMessage(message) {
  const stored = (await chrome.storage.local.get(PROFILE_KEY))[PROFILE_KEY];
  if (message.action === 'load') return {ok:true, profile: stored && NavegaProfile.valid(stored) ? stored : null};
  if (message.action === 'erase') { await chrome.storage.local.remove(PROFILE_KEY); return {ok:true}; }
  const current = stored && NavegaProfile.valid(stored) ? stored : null;
  // Creating the profile requires consent. An existing profile is never replaced by a tab's copy:
  // tabs send single events, applied here in order, so changes made in other tabs are kept.
  if (message.action === 'save' && message.consent === true && NavegaProfile.valid(message.profile)) {
    if (current) return {ok:true, profile: current};
    await chrome.storage.local.set({[PROFILE_KEY]: message.profile});
    return {ok:true, profile: message.profile};
  }
  if (message.action === 'apply' && current && message.event && typeof message.event === 'object') {
    const next = NavegaProfile.apply(current, message.event);
    if (next !== current) await chrome.storage.local.set({[PROFILE_KEY]: next});
    return {ok:true, profile: next};
  }
  return {ok:false};
}
async function message(message, sender) {
  if (!trusted(sender)) return {ok:false};
  const key = keyFor(sender.tab.id), origin = originOf(sender.url);
  const tab = await chrome.tabs.get(sender.tab.id);
  if (originOf(tab.url) !== origin) return {ok:false};
  let record = (await chrome.storage.session.get(key))[key];
  if (record && record.origin !== origin) { await chrome.storage.session.remove(key); record = null; }
  if (message.action === 'load') {
    if (!record) return {ok:true, snapshot:null};
    record.documentId = sender.documentId;
    await chrome.storage.session.set({[key]:record});
    return {ok:true, snapshot:record.snapshot};
  }
  if (message.action === 'start') {
    if (record || message.consent !== true || !NavegaObservation.validSnapshot(message.snapshot)) return {ok:false};
    record = {origin, documentId:sender.documentId, snapshot:message.snapshot};
    await chrome.storage.session.set({[key]:record});
    return {ok:true};
  }
  if (!record || record.documentId !== sender.documentId) return {ok:false};
  if (message.action === 'erase') { await chrome.storage.session.remove(key); return {ok:true}; }
  if (message.action === 'save' && NavegaObservation.validSnapshot(message.snapshot)) {
    record.snapshot = message.snapshot;
    await chrome.storage.session.set({[key]:record});
    return {ok:true};
  }
  return {ok:false};
}
async function assistMessage(message, sender) {
  if (!trusted(sender)) return {ok:false};
  const key = assistKey(sender.tab.id), origin = originOf(sender.url);
  const tab = await chrome.tabs.get(sender.tab.id);
  if (originOf(tab.url) !== origin) return {ok:false};
  const record = (await chrome.storage.session.get(key))[key];
  if (message.action === 'load') return {ok:true, intent: record && record.origin === origin ? record.intent : null};
  if (message.action === 'erase') { await chrome.storage.session.remove(key); return {ok:true}; }
  if (message.action === 'save' && typeof message.intent === 'string' && /^[a-z]{1,20}$/.test(message.intent)) {
    await chrome.storage.session.set({[key]: {origin, intent: message.intent}});
    return {ok:true};
  }
  return {ok:false};
}
chrome.runtime.onMessage.addListener((data, sender, reply) => {
  if (data?.channel === 'navega-assist') {
    serial(() => assistMessage(data, sender)).then(reply, () => reply({ok:false}));
    return true;
  }
  if (data?.channel === 'navega-profile') {
    if (!trusted(sender)) { reply({ok:false}); return; }
    serial(() => profileMessage(data)).then(reply, () => reply({ok:false}));
    return true;
  }
  if (data?.channel !== 'navega-observation') return;
  serial(() => message(data, sender)).then(reply, () => reply({ok:false}));
  return true;
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!change.url && change.status !== 'complete') return;
  // Do not await script execution inside the queue: injected code requests load.
  serial(async () => {
    // Measurement or an objective keeps the assistance open across pages of the same site; leaving the site ends both.
    const keys = [keyFor(tabId), assistKey(tabId)], stored = await chrome.storage.session.get(keys);
    const live = keys.filter(k => stored[k]);
    if (!live.length) return false;
    const origin = originOf(change.url || tab.url), gone = live.filter(k => stored[k].origin !== origin);
    if (gone.length) await chrome.storage.session.remove(gone);
    return change.status === 'complete' && gone.length < live.length;
  }).then(async inject => {
    if (!inject) return;
    // Fragment and SPA navigations keep the same document: re-opening it would steal focus and pause measurement.
    const [alive] = await chrome.scripting.executeScript({target:{tabId}, func: () => !!globalThis.__navegaAssistV03});
    if (!alive?.result) return chrome.scripting.executeScript({target:{tabId},files:NAVEGA_SCRIPTS});
  }).catch(() => { /* A restricted or closed tab cannot receive scripts. */ });
});
chrome.tabs.onRemoved.addListener(tabId => { serial(() => chrome.storage.session.remove([keyFor(tabId), assistKey(tabId)])); });
