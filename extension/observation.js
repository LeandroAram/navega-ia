/* Numeric observation only. No DOM, storage, network or page content. */
(() => {
  'use strict';
  const Features = typeof module !== 'undefined' && module.exports ? require('./features.js') : globalThis.NavegaFeatures;
  const VERSION = '0.3.0';
  const COUNTERS = Features.COUNTERS;
  const MAX_EVENTS = 400, MAX_SECTIONS = 40;
  const FIELDS = ['schema_version', 'extension_version', 'origin', 'state', 'active_ms', 'current_gap_ms', 'longest_gap_ms',
    'counts', 'events', 'sections', 'assist'];
  const isCount = n => Number.isSafeInteger(n) && n >= 0;
  const sameKeys = (o, keys) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join() === [...keys].sort().join();
  const emptyCounts = () => Object.fromEntries(COUNTERS.map(k => [k, 0]));
  function validSnapshot(data) {
    if (!sameKeys(data, FIELDS) || data.schema_version !== 2 || data.extension_version !== VERSION || data.origin !== 'development') return false;
    if (!['paused', 'running', 'background'].includes(data.state) || !sameKeys(data.counts, COUNTERS)) return false;
    if (![data.active_ms, data.current_gap_ms, data.longest_gap_ms, ...Object.values(data.counts)].every(isCount)) return false;
    if (!(data.current_gap_ms <= data.longest_gap_ms && data.longest_gap_ms <= data.active_ms)) return false;
    if (data.state !== 'running' && data.current_gap_ms !== 0) return false;
    if (!Array.isArray(data.events) || data.events.length > MAX_EVENTS) return false;
    let previous = 0;
    for (const e of data.events) {
      if (!sameKeys(e, ['t', 'k']) || !isCount(e.t) || e.t < previous || e.t > data.active_ms || !COUNTERS.includes(e.k)) return false;
      previous = e.t;
    }
    const s = data.sections;
    if (!sameKeys(s, ['salt', 'current', 'visited']) || !isCount(s.salt) || !(s.current === null || isCount(s.current)) ||
      !Array.isArray(s.visited) || s.visited.length > MAX_SECTIONS || !s.visited.every(isCount)) return false;
    const a = data.assist;
    return sameKeys(a, ['last_offer_ms', 'suppressed']) && (a.last_offer_ms === null || (isCount(a.last_offer_ms) && a.last_offer_ms <= data.active_ms)) &&
      typeof a.suppressed === 'boolean';
  }
  // FNV-1a with a random per-measurement salt: section keys are compared, never stored in clear.
  function hash(text, salt) {
    let h = (2166136261 ^ salt) >>> 0;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function createTracker(now = () => performance.now(), random = Math.random) {
    let exists = false, manuallyPaused = false, available = true;
    let active = 0, segmentStart = null, lastActivity = null, longest = 0;
    let counts = emptyCounts(), events = [], sections = {salt: 0, current: null, visited: []};
    let assist = {last_offer_ms: null, suppressed: false};
    let lastScroll = -Infinity, scrollDirection = 0;
    const running = () => exists && !manuallyPaused && available;
    const activeAt = time => Math.floor(active + (segmentStart === null ? 0 : Math.max(0, time - segmentStart)));
    function settle(time) {
      if (segmentStart !== null) {
        active += Math.max(0, time - segmentStart);
        longest = Math.max(longest, Math.max(0, time - lastActivity));
      }
      segmentStart = lastActivity = null;
      lastScroll = -Infinity;
    }
    function begin(time) { if (running()) segmentStart = lastActivity = time; }
    function erase() {
      exists = false; manuallyPaused = false; active = longest = 0;
      segmentStart = lastActivity = null; lastScroll = -Infinity; scrollDirection = 0;
      counts = emptyCounts(); events = []; sections = {salt: 0, current: null, visited: []};
      assist = {last_offer_ms: null, suppressed: false};
    }
    function record(kind, time) {
      counts[kind]++;
      const t = activeAt(time);
      events.push({t, k: kind});
      while (events.length > MAX_EVENTS || (events.length && events[0].t < t - Features.WINDOW_MS)) events.shift();
    }
    const primary = kind => Features.PRIMARY.includes(kind);
    return {
      restore(data) {
        if (!validSnapshot(data)) return false;
        erase(); exists = true; manuallyPaused = data.state === 'paused';
        active = data.active_ms; longest = data.longest_gap_ms; counts = {...data.counts};
        events = data.events.map(e => ({...e})); sections = {...data.sections, visited: [...data.sections.visited]};
        assist = {...data.assist};
        begin(now()); return true;
      },
      start(consent) {
        if (consent !== true || exists) return false;
        erase(); exists = true; sections.salt = Math.floor(random() * 0xffffffff) >>> 0; begin(now()); return true;
      },
      pause() { if (!exists || manuallyPaused) return; settle(now()); manuallyPaused = true; },
      resume() { if (!exists || !manuallyPaused) return; manuallyPaused = false; begin(now()); },
      setAvailable(value) {
        value = !!value;
        if (value === available) return;
        const time = now(); settle(time); available = value; begin(time);
      },
      isRunning: running,
      // kind: a counter name. For scroll_groups, direction (+1/-1) detects reversals between groups.
      activity(kind, direction = 0) {
        if (!running() || !COUNTERS.includes(kind)) return false;
        const time = now();
        if (primary(kind)) { longest = Math.max(longest, Math.max(0, time - lastActivity)); lastActivity = time; }
        if (kind !== 'scroll_groups') { record(kind, time); return true; }
        if (time - lastScroll >= 500) {
          lastScroll = time;
          record(kind, time);
          if (direction && scrollDirection && direction !== scrollDirection) record('scroll_reversals', time);
          if (direction) scrollDirection = direction;
        }
        return true;
      },
      // Called on each page/section key. Returns 'same', 'new' or 'revisit'.
      section(key, count = true) {
        if (!exists) return null;
        const h = hash(String(key), sections.salt);
        if (sections.current === h) return 'same';
        const seen = sections.visited.includes(h);
        const first = sections.current === null;
        sections.current = h;
        if (!seen) { sections.visited.push(h); if (sections.visited.length > MAX_SECTIONS) sections.visited.shift(); }
        if (first || !count || !running()) return seen ? 'revisit' : 'new';
        const time = now();
        record('section_changes', time);
        if (seen) record('revisits', time);
        return seen ? 'revisit' : 'new';
      },
      window() {
        if (!exists) return null;
        return Features.rawWindow(events, activeAt(now()));
      },
      markOffer() { if (exists) assist.last_offer_ms = activeAt(now()); },
      suppressOffers() { if (exists) assist.suppressed = true; },
      assistState() { return exists ? {now: activeAt(now()), lastOfferAt: assist.last_offer_ms, suppressed: assist.suppressed} : null; },
      snapshot() {
        if (!exists) return null;
        const time = now();
        const gap = running() ? Math.max(0, time - lastActivity) : 0;
        const activeMs = activeAt(time);
        return {
          schema_version: 2, extension_version: VERSION, origin: 'development',
          state: manuallyPaused ? 'paused' : available ? 'running' : 'background',
          active_ms: activeMs,
          current_gap_ms: Math.floor(gap), longest_gap_ms: Math.min(activeMs, Math.floor(Math.max(longest, gap))),
          counts: {...counts}, events: events.map(e => ({...e})),
          sections: {...sections, visited: [...sections.visited]}, assist: {...assist}
        };
      },
      erase
    };
  }
  // What a person downloads: counters and the current window, without section hashes.
  function publicSummary(data, raw) {
    if (!data) return null;
    const {sections, events, ...rest} = data;
    return {...rest, current_window: raw};
  }
  const api = {createTracker, validSnapshot, publicSummary, VERSION};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NavegaObservation = api;
})();
