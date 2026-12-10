'use strict';
importScripts('scripts.js', 'features.js', 'observation.js', 'profile.js');
// Measurement: browser-session memory only. Profile: local storage, only after explicit consent.
// Neither contains page contents, URLs, field values or health data.
const keyFor = tabId => 'observation:'+tabId;
// Assistance objective (an intent code such as 'turno', never the person's words), kept while the tab stays on the same site.
const assistKey = tabId => 'assist:'+tabId;
// Session-only recent objective (code + origin + timestamp, never URLs or credentials) so the person can resume
// after an external login or in a new tab/domain with one click — or automatically on the original site if opted in.
const RECENT_KEY = 'assist:recent';
const RECENT_TTL_MS = 30 * 60 * 1000;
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
function hostOf(origin) {
  try { return new URL(origin).hostname; } catch { return ''; }
}
function trusted(sender) {
  return sender.id === chrome.runtime.id && !!sender.tab && sender.frameId === 0 && !!sender.documentId &&
    (!sender.documentLifecycle || sender.documentLifecycle === 'active') && !!originOf(sender.url);
}
function fromPopup(sender) {
  return sender.id === chrome.runtime.id && !sender.tab;
}
function validIntent(value) {
  return typeof value === 'string' && /^[a-z]{1,20}$/.test(value);
}
function freshRecent(rec) {
  return rec && validIntent(rec.intent) && typeof rec.origin === 'string' && typeof rec.at === 'number' &&
    Date.now() - rec.at < RECENT_TTL_MS ? rec : null;
}
async function setResumeBadge(tabId, on) {
  try {
    if (!chrome.action?.setBadgeText) return;
    await chrome.action.setBadgeText({tabId, text: on ? '•' : ''});
    if (on && chrome.action.setBadgeBackgroundColor) {
      await chrome.action.setBadgeBackgroundColor({tabId, color: '#12574c'});
    }
  } catch { /* ignore if tab closed or action unavailable */ }
}
async function hasOriginPermission(origin) {
  try {
    if (!origin || !chrome.permissions?.contains) return false;
    return await chrome.permissions.contains({origins: [origin + '/*']});
  } catch { return false; }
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
  if (message.action === 'erase') {
    const recent = freshRecent((await chrome.storage.session.get(RECENT_KEY))[RECENT_KEY]);
    const drop = recent && recent.tabId === sender.tab.id && recent.origin === origin ? [key, RECENT_KEY] : [key];
    await chrome.storage.session.remove(drop);
    await setResumeBadge(sender.tab.id, false);
    return {ok:true};
  }
  if (message.action === 'save' && validIntent(message.intent)) {
    await chrome.storage.session.set({
      [key]: {origin, intent: message.intent},
      [RECENT_KEY]: {origin, intent: message.intent, tabId: sender.tab.id, leftOrigin: false, at: Date.now()}
    });
    await setResumeBadge(sender.tab.id, false);
    return {ok:true};
  }
  return {ok:false};
}
async function popupMessage(message, sender) {
  if (!fromPopup(sender)) return {ok:false};
  const origin = originOf(message.url);
  if (message.action === 'clearRecent') {
    await chrome.storage.session.remove(RECENT_KEY);
    if (typeof message.tabId === 'number') await setResumeBadge(message.tabId, false);
    return {ok:true};
  }
  if (!origin || typeof message.tabId !== 'number') return {ok:false};
  const aKey = assistKey(message.tabId);
  if (message.action === 'status') {
    const stored = await chrome.storage.session.get([aKey, RECENT_KEY]);
    const active = stored[aKey] && stored[aKey].origin === origin ? stored[aKey].intent : null;
    const recent = freshRecent(stored[RECENT_KEY]);
    const hasSitePermission = await hasOriginPermission(origin);
    return {
      ok: true,
      activeIntent: active,
      recentIntent: recent ? recent.intent : null,
      recentHost: recent ? hostOf(recent.origin) : '',
      sameOrigin: !!recent && recent.origin === origin,
      hasSitePermission
    };
  }
  if (message.action === 'resume' && validIntent(message.intent)) {
    const prev = freshRecent((await chrome.storage.session.get(RECENT_KEY))[RECENT_KEY]);
    const keepOrigin = prev && prev.leftOrigin && prev.tabId === message.tabId && prev.origin !== origin && prev.intent === message.intent;
    await chrome.storage.session.set({
      [aKey]: {origin, intent: message.intent},
      [RECENT_KEY]: keepOrigin
        ? {...prev, at: Date.now()}
        : {origin, intent: message.intent, tabId: message.tabId, leftOrigin: false, at: Date.now()}
    });
    await setResumeBadge(message.tabId, false);
    return {ok:true};
  }
  return {ok:false};
}
chrome.runtime.onMessage.addListener((data, sender, reply) => {
  if (data?.channel === 'navega-popup') {
    serial(() => popupMessage(data, sender)).then(reply, () => reply({ok:false}));
    return true;
  }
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
    const obsKey = keyFor(tabId), aKey = assistKey(tabId);
    const stored = await chrome.storage.session.get([obsKey, aKey, RECENT_KEY]);
    const origin = originOf(change.url || tab.url);
    const recent = freshRecent(stored[RECENT_KEY]);
    const live = [obsKey, aKey].filter(k => stored[k]);
    if (live.length) {
      const gone = live.filter(k => stored[k].origin !== origin);
      if (gone.length) await chrome.storage.session.remove(gone);
      if (gone.includes(aKey) && recent && recent.tabId === tabId && recent.origin === stored[aKey].origin) {
        await chrome.storage.session.set({[RECENT_KEY]: {...recent, leftOrigin: true, at: Date.now()}});
        await setResumeBadge(tabId, true);
      }
      if (gone.length < live.length) {
        if (change.status === 'complete') {
          if (await hasOriginPermission(origin)) {
            await setResumeBadge(tabId, false);
            return true;
          }
          if (stored[aKey] && stored[aKey].origin === origin) {
            await chrome.storage.session.remove(aKey);
            if (recent && recent.tabId === tabId && recent.origin === origin) {
              await chrome.storage.session.set({[RECENT_KEY]: {...recent, leftOrigin: true, at: Date.now()}});
            }
            await setResumeBadge(tabId, true);
          }
        }
        return false;
      }
    }
    // Same tab returned to the original site after an external login/redirect: auto-resume only if the person opted in
    // for this origin; otherwise show a subtle badge so they can resume in one click from the popup.
    if (recent && recent.leftOrigin && recent.tabId === tabId && origin && recent.origin === origin && change.status === 'complete') {
      if (await hasOriginPermission(origin)) {
        await chrome.storage.session.set({
          [aKey]: {origin, intent: recent.intent},
          [RECENT_KEY]: {...recent, leftOrigin: false, at: Date.now()}
        });
        await setResumeBadge(tabId, false);
        return true;
      }
      await setResumeBadge(tabId, true);
    }
    return false;
  }).then(async inject => {
    if (!inject) return;
    // Fragment and SPA navigations keep the same document: re-opening it would steal focus and pause measurement.
    const [alive] = await chrome.scripting.executeScript({target:{tabId}, func: () => !!globalThis.__navegaAssistV03});
    if (!alive?.result) return chrome.scripting.executeScript({target:{tabId},files:NAVEGA_SCRIPTS});
  }).catch(() => { /* A restricted or closed tab cannot receive scripts. */ });
});
chrome.tabs.onRemoved.addListener(tabId => { serial(() => chrome.storage.session.remove([keyFor(tabId), assistKey(tabId)])); });
