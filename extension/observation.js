/* Numeric observation only. No DOM, storage, network or inference. */
(() => {
  'use strict';
  function validSnapshot(data) {
    const fields = ['schema_version','extension_version','origin','state','active_ms','current_gap_ms','longest_gap_ms','counts'];
    return !!data && Object.keys(data).sort().join() === fields.sort().join() &&
      data.schema_version === 1 && ['0.2.0','0.2.1'].includes(data.extension_version) && data.origin === 'development' &&
      ['paused','running','background'].includes(data.state) && !!data.counts &&
      Object.keys(data.counts).sort().join() === 'clicks,edits,scroll_groups' &&
      [data.active_ms,data.current_gap_ms,data.longest_gap_ms,...Object.values(data.counts)].every(n => Number.isSafeInteger(n) && n >= 0) &&
      data.current_gap_ms <= data.longest_gap_ms && data.longest_gap_ms <= data.active_ms &&
      (data.state === 'running' || data.current_gap_ms === 0);
  }
  function createTracker(now = () => performance.now()) {
    let exists = false, manuallyPaused = false, available = true;
    let active = 0, segmentStart = null, lastActivity = null, longest = 0;
    let counts = {clicks: 0, edits: 0, scroll_groups: 0};
    let lastScroll = -Infinity;
    const running = () => exists && !manuallyPaused && available;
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
      segmentStart = lastActivity = null; lastScroll = -Infinity;
      counts = {clicks: 0, edits: 0, scroll_groups: 0};
    }
    return {
      restore(data) {
        if (!validSnapshot(data)) return false;
        erase(); exists = true; manuallyPaused = data.state === 'paused';
        active = data.active_ms; longest = data.longest_gap_ms; counts = {...data.counts};
        begin(now()); return true;
      },
      start(consent) {
        if (consent !== true || exists) return false;
        erase(); exists = true; begin(now()); return true;
      },
      pause() { if (!exists || manuallyPaused) return; settle(now()); manuallyPaused = true; },
      resume() { if (!exists || !manuallyPaused) return; manuallyPaused = false; begin(now()); },
      setAvailable(value) {
        value = !!value;
        if (value === available) return;
        const time = now(); settle(time); available = value; begin(time);
      },
      activity(kind) {
        if (!running() || !['clicks', 'edits', 'scroll_groups'].includes(kind)) return false;
        const time = now(); longest = Math.max(longest, Math.max(0, time-lastActivity)); lastActivity = time;
        if (kind !== 'scroll_groups' || time-lastScroll >= 500) {
          counts[kind]++; if (kind === 'scroll_groups') lastScroll = time;
        }
        return true;
      },
      snapshot() {
        if (!exists) return null;
        const time = now();
        const gap = running() ? Math.max(0,time-lastActivity) : 0;
        return {
          schema_version: 1, extension_version: '0.2.1', origin: 'development',
          state: manuallyPaused ? 'paused' : available ? 'running' : 'background',
          active_ms: Math.floor(active + (segmentStart === null ? 0 : Math.max(0,time-segmentStart))),
          current_gap_ms: Math.floor(gap), longest_gap_ms: Math.floor(Math.max(longest,gap)),
          counts: {...counts}
        };
      },
      erase
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {createTracker, validSnapshot};
  else globalThis.NavegaObservation = {createTracker, validSnapshot};
})();
