'use strict';
importScripts('observation.js');
// Only browser-session memory; no local/sync storage and no page contents.
const keyFor = tabId => 'observation:'+tabId;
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
async function message(message, sender) {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !sender.documentId) return {ok:false};
  const key = keyFor(sender.tab.id), origin = originOf(sender.url);
  if (!origin) return {ok:false};
  // Reject a delayed message from a document that is no longer active.
  if (sender.documentLifecycle && sender.documentLifecycle !== 'active') return {ok:false};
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
chrome.runtime.onMessage.addListener((data, sender, reply) => {
  if (data?.channel !== 'navega-observation') return;
  serial(() => message(data, sender)).then(reply, () => reply({ok:false}));
  return true;
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!change.url && change.status !== 'complete') return;
  // Do not await script execution inside the queue: injected code requests load.
  serial(async () => {
    const key = keyFor(tabId), record = (await chrome.storage.session.get(key))[key];
    if (!record) return false;
    if (originOf(change.url || tab.url) !== record.origin) {
      await chrome.storage.session.remove(key); return false;
    }
    return change.status === 'complete';
  }).then(inject => {
    if (inject) return chrome.scripting.executeScript({target:{tabId},files:['observation.js','observation-ui.js','content.js']});
  }).catch(() => { /* A restricted or closed tab cannot receive scripts. */ });
});
chrome.tabs.onRemoved.addListener(tabId => { serial(() => chrome.storage.session.remove(keyFor(tabId))); });
