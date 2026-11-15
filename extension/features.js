// Shared by the extension, NAVEGA-Lab and parity tests with ml/navega_ml/features.py.
// Works only on numeric counters: no page text, field values or URLs.
(() => {
  'use strict';
  const WINDOW_MS = 30000;
  const RAW_FIELDS = ['window_ms', 'clicks', 'repeat_clicks', 'dead_clicks', 'edits', 'scroll_groups',
    'scroll_reversals', 'backtracks', 'section_changes', 'revisits', 'invalid_events', 'focus_changes', 'longest_gap_ms'];
  const FEATURES = ['clicks_pm', 'repeat_click_ratio', 'dead_click_ratio', 'edits_pm', 'scroll_pm',
    'scroll_reversal_ratio', 'backtracks_pm', 'section_changes_pm', 'revisit_ratio', 'invalid_pm', 'focus_pm',
    'longest_gap_s', 'idle_fraction'];
  // Event kinds are the counter names. Derived signals (repeat, dead click, reversal...) never split pauses:
  // only direct user actions define the longest interval without action.
  const COUNTERS = RAW_FIELDS.filter(name => name !== 'window_ms' && name !== 'longest_gap_ms');
  const PRIMARY = ['clicks', 'edits', 'scroll_groups', 'focus_changes'];

  function rawWindow(events, now, windowMs = WINDOW_MS) {
    const start = Math.max(0, now - windowMs);
    const raw = Object.fromEntries(RAW_FIELDS.map(name => [name, 0]));
    raw.window_ms = Math.max(0, Math.round(now - start));
    let previous = start;
    for (const event of events) {
      if (event.t < start || event.t > now) continue;
      if (!COUNTERS.includes(event.k)) continue;
      raw[event.k]++;
      if (!PRIMARY.includes(event.k)) continue;
      raw.longest_gap_ms = Math.max(raw.longest_gap_ms, event.t - previous);
      previous = event.t;
    }
    raw.longest_gap_ms = Math.round(Math.max(raw.longest_gap_ms, now - previous));
    // A dead click is recorded ~800 ms after its click, so a window edge can split them; keep parts within wholes.
    raw.repeat_clicks = Math.min(raw.repeat_clicks, raw.clicks);
    raw.dead_clicks = Math.min(raw.dead_clicks, raw.clicks);
    raw.revisits = Math.min(raw.revisits, raw.section_changes);
    return raw;
  }

  function features(raw) {
    const minutes = Math.max(raw.window_ms, 5000) / 60000;
    const ratio = (a, b) => a / Math.max(1, b);
    return {
      clicks_pm: raw.clicks / minutes,
      repeat_click_ratio: ratio(raw.repeat_clicks, raw.clicks),
      dead_click_ratio: ratio(raw.dead_clicks, raw.clicks),
      edits_pm: raw.edits / minutes,
      scroll_pm: raw.scroll_groups / minutes,
      scroll_reversal_ratio: ratio(raw.scroll_reversals, raw.scroll_groups),
      backtracks_pm: raw.backtracks / minutes,
      section_changes_pm: raw.section_changes / minutes,
      revisit_ratio: ratio(raw.revisits, raw.section_changes),
      invalid_pm: raw.invalid_events / minutes,
      focus_pm: raw.focus_changes / minutes,
      longest_gap_s: raw.longest_gap_ms / 1000,
      idle_fraction: Math.min(1, raw.longest_gap_ms / Math.max(1, raw.window_ms))
    };
  }

  // Distinct non-content indicators. A pause or a repeated click alone never justifies an offer.
  function indicators(raw) {
    const list = [];
    if (raw.repeat_clicks > 0) list.push('repeat_clicks');
    if (raw.dead_clicks >= 2) list.push('dead_clicks');
    if (raw.backtracks > 0) list.push('backtracks');
    if (raw.revisits > 0) list.push('revisits');
    if (raw.invalid_events > 0) list.push('invalid_events');
    if (raw.scroll_reversals >= 2) list.push('scroll_reversals');
    if (raw.longest_gap_ms >= 10000) list.push('long_pause');
    return list;
  }

  const api = {WINDOW_MS, RAW_FIELDS, FEATURES, COUNTERS, PRIMARY, rawWindow, features, indicators};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NavegaFeatures = api;
})();
