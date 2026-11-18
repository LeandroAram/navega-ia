const assert = require('node:assert/strict');
const F = require('../extension/features.js'), P = require('../extension/predictor.js'), Profile = require('../extension/profile.js');
const O = require('../extension/observation.js');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const ctx = vm.createContext({}); vm.runInContext(fs.readFileSync(path.join(__dirname, '../extension/model.js'), 'utf8'), ctx);
const model = ctx.NavegaModelData;

// Features: window limited to the last 30 s of active time; derived signals do not split pauses.
const events = [{t: 1000, k: 'clicks'}, {t: 31000, k: 'clicks'}, {t: 31000, k: 'repeat_clicks'}, {t: 40000, k: 'dead_clicks'}, {t: 50000, k: 'edits'}];
const raw = F.rawWindow(events, 60000);
assert.equal(raw.window_ms, 30000); assert.equal(raw.clicks, 1); assert.equal(raw.repeat_clicks, 1); assert.equal(raw.dead_clicks, 1);
assert.equal(raw.longest_gap_ms, 19000);
const f = F.features(raw);
assert.deepEqual(Object.keys(f), F.FEATURES); assert.equal(f.repeat_click_ratio, 1); assert.equal(f.clicks_pm, 2);
assert.deepEqual(F.indicators({...raw, longest_gap_ms: 12000}), ['repeat_clicks', 'long_pause']);

// Model is the exported one, marked synthetic, and the policy never offers on weak evidence.
assert.equal(model.format, 'navega-model'); assert.equal(model.meta.synthetic_only, true); assert.equal(JSON.stringify(model.features), JSON.stringify(F.FEATURES));
const zero = Object.fromEntries(F.RAW_FIELDS.map(k => [k, 0]));
const calm = {...zero, window_ms: 30000, clicks: 4, edits: 2, scroll_groups: 3, focus_changes: 3, longest_gap_ms: 5000};
const stuck = {...zero, window_ms: 30000, clicks: 8, repeat_clicks: 4, dead_clicks: 4, scroll_groups: 5, scroll_reversals: 3, backtracks: 2, section_changes: 2, revisits: 2, invalid_events: 2, focus_changes: 4, longest_gap_ms: 12000};
const probs = P.probabilities(model, F.features(stuck));
assert(Math.abs(Object.values(probs).reduce((a, b) => a + b, 0) - 1) < 1e-9);
assert.equal(P.decide(model, calm, {now: 60000, lastOfferAt: null}).offer, false);
const offer = P.decide(model, stuck, {now: 60000, lastOfferAt: null});
assert.equal(offer.offer, true, JSON.stringify(offer));
assert.equal(P.decide(model, stuck, {now: 60000, lastOfferAt: 20000}).reason, 'cooldown');
assert.equal(P.decide(model, stuck, {now: 60000, lastOfferAt: null, suppressed: true}).reason, 'suppressed');
assert.equal(P.decide(model, {...stuck, window_ms: 10000, longest_gap_ms: 5000}, {now: 10000, lastOfferAt: null}).reason, 'short_window');
// A single long pause, or a single repeated click, is not enough evidence.
assert.equal(P.decide(model, {...calm, longest_gap_ms: 29000}, {now: 60000, lastOfferAt: null}).reason, 'insufficient_evidence');
assert.equal(P.decide(model, {...calm, repeat_clicks: 3}, {now: 60000, lastOfferAt: null}).reason, 'insufficient_evidence');
// Calm reading: long pauses plus scrolling up and down is still not combined evidence of difficulty.
assert.equal(P.decide(model, {...calm, longest_gap_ms: 25000, scroll_groups: 6, scroll_reversals: 3}, {now: 60000, lastOfferAt: null}).reason, 'insufficient_evidence');
assert.equal(P.threshold(model, 5), P.POLICY.threshold_max);
for (const type of ['tree', 'majority']) assert.throws(() => P.probabilities({...model, type}, f));
assert.throws(() => P.probabilities(model, {}), /missing feature/);
const tree = {type: 'tree', classes: ['fluido', 'duda', 'bloqueo'], features: F.FEATURES, threshold: 0.5,
  nodes: [{f: 1, thr: 0.4, l: 1, r: 2, value: [1, 1, 1]}, {f: -1, thr: -2, l: -1, r: -1, value: [9, 1, 0]}, {f: -1, thr: -2, l: -1, r: -1, value: [1, 2, 7]}]};
assert.equal(P.probabilities(tree, F.features(stuck)).bloqueo, 0.7);

// Profile: consent-free pure updates, bounded sensitivity, usefulness changes ranking, no free text accepted.
let p = Profile.empty();
assert(Profile.valid(p));
for (let i = 0; i < 20; i++) p = Profile.apply(p, {type: 'offer_rejected'});
assert.equal(p.threshold_adjustment, Profile.ADJ.max); assert.equal(p.offers.rejected, 20);
p = Profile.apply(p, {type: 'preference', key: 'text_scale', value: 9}); assert.equal(p.preferences.text_scale, 1);
p = Profile.apply(p, {type: 'preference', key: 'contrast', value: true}); assert.equal(p.preferences.contrast, true);
assert.equal(Profile.apply(p, {type: 'diagnosis', value: 'x'}), p);
assert.equal(Profile.valid({...p, site: 'https://example.org'}), false);
assert.equal(Profile.valid({...p, preferences: {...p.preferences, offers: 'always'}}), false);
const lost = {...zero, window_ms: 30000, backtracks: 2, revisits: 1, section_changes: 2};
assert.equal(Profile.rank(Profile.empty(), lost, {forms: false})[0].help, 'search');
let q = Profile.empty();
for (let i = 0; i < 6; i++) q = Profile.apply(q, {type: 'help_feedback', help: 'search', useful: false});
for (let i = 0; i < 6; i++) q = Profile.apply(q, {type: 'help_feedback', help: 'summary', useful: true});
assert.equal(Profile.rank(q, lost, {forms: false})[0].help, 'summary');
assert(!Profile.rank(Profile.empty(), {...zero, invalid_events: 2}, {forms: false}).some(r => r.help === 'form_steps'));
assert.equal(Profile.rank(Profile.empty(), {...zero, invalid_events: 2}, {forms: true})[0].help, 'form_steps');

// Tracker: new signals, salted section codes, sensitive data never present in the snapshot.
let time = 0;
const t = O.createTracker(() => time, () => 0.25);
t.start(true); t.section('/inicio?dni=123', false);
time = 1000; t.activity('clicks'); t.activity('repeat_clicks');
time = 2000; t.activity('scroll_groups', 1); time = 3000; t.activity('scroll_groups', -1); time = 4000; t.activity('scroll_groups', -1);
time = 5000; assert.equal(t.section('/turnos'), 'new'); time = 6000; assert.equal(t.section('/inicio?dni=123'), 'revisit'); assert.equal(t.section('/inicio?dni=123'), 'same');
time = 7000; t.activity('invalid_events'); t.activity('backtracks');
const w = t.window();
assert.deepEqual([w.clicks, w.repeat_clicks, w.scroll_groups, w.scroll_reversals, w.section_changes, w.revisits, w.invalid_events, w.backtracks], [1, 1, 3, 1, 2, 1, 1, 1]);
const edge = F.rawWindow([{t: 500, k: 'clicks'}, {t: 1300, k: 'dead_clicks'}, {t: 1400, k: 'revisits'}], 30800);
assert.equal(edge.clicks, 0); assert.equal(edge.dead_clicks, 0); assert.equal(edge.revisits, 0);
const snap = t.snapshot();
assert(O.validSnapshot(snap)); assert(!JSON.stringify(snap).includes('turnos')); assert(!JSON.stringify(snap).includes('dni'));
assert.equal(O.validSnapshot({...snap, events: [...snap.events, {t: 1, k: 'clicks'}]}), false);
assert.equal(O.validSnapshot({...snap, events: [{t: 1, k: 'clicks', text: 'hola'}]}), false);
assert.equal(O.validSnapshot({...snap, counts: {...snap.counts, passwords: 1}}), false);
const pub = O.publicSummary(snap, w); assert.equal(pub.sections, undefined); assert.equal(pub.events, undefined); assert.equal(pub.current_window.revisits, 1);
t.markOffer(); assert.equal(t.assistState().lastOfferAt, 7000); t.suppressOffers();
const restored = O.createTracker(() => time); assert(restored.restore(t.snapshot())); assert.equal(restored.assistState().suppressed, true);
assert.equal(restored.section('/turnos'), 'revisit');
// Old events leave the window: the model never sees more than the last 30 s of active time.
time = 60000; assert.equal(t.window().clicks, 0);
console.log('PASS: feature window, local model and offer policy (evidence, cooldown, suppression), functional profile, new non-content signals, salted sections and public export.');
