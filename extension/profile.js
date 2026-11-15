// Functional profile: preferences and usefulness of each help. No URLs, diagnoses or page content.
(() => {
  'use strict';
  const HELPS = ['summary', 'search', 'form_steps', 'read', 'text_size', 'contrast', 'large_controls'];
  const PREFS = {text_scale: [1, 1.25, 1.5], contrast: [false, true], large_controls: [false, true],
    spacing: [false, true], reduce_motion: [false, true], offers: ['auto', 'manual'],
    voice_rate: [0.8, 1, 1.2]};
  const HELP_FIELDS = ['offered', 'accepted', 'useful', 'not_useful'];
  const OFFER_FIELDS = ['shown', 'accepted', 'rejected'];
  const ADJ = {min: -0.1, max: 0.2, reject: 0.03, useful: -0.02};

  function empty() {
    return {
      schema_version: 1,
      preferences: Object.fromEntries(Object.entries(PREFS).map(([k, v]) => [k, k === 'voice_rate' ? 1 : v[0]])),
      helps: Object.fromEntries(HELPS.map(h => [h, Object.fromEntries(HELP_FIELDS.map(f => [f, 0]))])),
      offers: Object.fromEntries(OFFER_FIELDS.map(f => [f, 0])),
      threshold_adjustment: 0
    };
  }
  const isCount = n => Number.isSafeInteger(n) && n >= 0;
  const sameKeys = (o, keys) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join() === [...keys].sort().join();
  function valid(p) {
    return sameKeys(p, ['schema_version', 'preferences', 'helps', 'offers', 'threshold_adjustment']) && p.schema_version === 1 &&
      sameKeys(p.preferences, Object.keys(PREFS)) && Object.entries(PREFS).every(([k, v]) => v.includes(p.preferences[k])) &&
      sameKeys(p.helps, HELPS) && HELPS.every(h => sameKeys(p.helps[h], HELP_FIELDS) && HELP_FIELDS.every(f => isCount(p.helps[h][f]))) &&
      sameKeys(p.offers, OFFER_FIELDS) && OFFER_FIELDS.every(f => isCount(p.offers[f])) &&
      typeof p.threshold_adjustment === 'number' && p.threshold_adjustment >= ADJ.min - 1e-9 && p.threshold_adjustment <= ADJ.max + 1e-9;
  }
  const clone = p => JSON.parse(JSON.stringify(p));
  const clamp = v => Math.round(Math.min(ADJ.max, Math.max(ADJ.min, v)) * 1000) / 1000;
  // Pure updates: each returns a new profile.
  function apply(p, event) {
    const next = clone(p);
    switch (event.type) {
      case 'offer_shown': next.offers.shown++; break;
      case 'offer_accepted': next.offers.accepted++; break;
      case 'offer_rejected': next.offers.rejected++; next.threshold_adjustment = clamp(next.threshold_adjustment + ADJ.reject); break;
      case 'help_offered': if (HELPS.includes(event.help)) next.helps[event.help].offered++; break;
      case 'help_used': if (HELPS.includes(event.help)) next.helps[event.help].accepted++; break;
      case 'help_feedback':
        if (!HELPS.includes(event.help)) break;
        next.helps[event.help][event.useful ? 'useful' : 'not_useful']++;
        if (event.useful) next.threshold_adjustment = clamp(next.threshold_adjustment + ADJ.useful);
        break;
      case 'preference':
        if (PREFS[event.key]?.includes(event.value)) next.preferences[event.key] = event.value;
        break;
      default: return p;
    }
    return next;
  }
  // Context relevance (0..1) from numeric signals and page structure; usefulness is a Beta(1,1) posterior mean.
  function relevance(help, raw, context) {
    const r = raw || {};
    switch (help) {
      case 'summary': return 0.5 + (r.dead_clicks >= 2 || r.repeat_clicks > 0 ? 0.3 : 0);
      case 'search': return 0.35 + (r.backtracks > 0 || r.revisits > 0 || r.scroll_reversals >= 2 ? 0.45 : 0);
      case 'form_steps': return context?.forms ? 0.45 + (r.invalid_events > 0 ? 0.45 : 0) : 0;
      case 'read': return 0.3;
      case 'text_size': return 0.25 + (r.repeat_clicks > 0 ? 0.15 : 0);
      case 'large_controls': return 0.2 + (r.dead_clicks >= 2 || r.repeat_clicks > 0 ? 0.3 : 0);
      case 'contrast': return 0.15;
      default: return 0;
    }
  }
  function utility(p, help) {
    const h = p.helps[help];
    return (h.useful + 1) / (h.useful + h.not_useful + 2);
  }
  function rank(p, raw, context, limit = 2) {
    return HELPS.map(help => ({help, score: relevance(help, raw, context) <= 0 ? 0 : 0.6 * relevance(help, raw, context) + 0.4 * utility(p, help)}))
      .filter(item => item.score > 0).sort((a, b) => b.score - a.score || HELPS.indexOf(a.help) - HELPS.indexOf(b.help)).slice(0, limit);
  }
  const api = {HELPS, PREFS, ADJ, empty, valid, apply, rank, utility};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NavegaProfile = api;
})();
