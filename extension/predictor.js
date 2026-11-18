// Local inference with the model exported by ml/navega_ml/export.py, plus the offer policy.
// Mirrors ml/navega_ml/policy.py; both are checked by tests/test_parity.py.
(() => {
  'use strict';
  const Features = typeof module !== 'undefined' && module.exports ? require('./features.js') : globalThis.NavegaFeatures;
  const POLICY = {min_window_ms: 15000, min_indicators: 2, cooldown_ms: 90000, threshold_min: 0.35, threshold_max: 0.95};

  function softmax(scores) {
    const top = Math.max(...scores), exp = scores.map(s => Math.exp(s - top)), sum = exp.reduce((a, b) => a + b, 0);
    return exp.map(v => v / sum);
  }
  function probabilities(model, featureValues) {
    const x = model.features.map(name => {
      const value = featureValues[name];
      if (!Number.isFinite(value)) throw new Error('missing feature ' + name);
      return value;
    });
    let probs;
    if (model.type === 'logistic') {
      const z = x.map((v, i) => (v - model.mean[i]) / model.scale[i]);
      const scores = model.coef.map((row, k) => row.reduce((acc, w, i) => acc + w * z[i], model.intercept[k]));
      probs = scores.length === 1 ? [1 - 1 / (1 + Math.exp(-scores[0])), 1 / (1 + Math.exp(-scores[0]))] : softmax(scores);
    } else if (model.type === 'tree') {
      let node = model.nodes[0];
      while (node.f !== -1) node = model.nodes[x[node.f] <= node.thr ? node.l : node.r];
      const total = node.value.reduce((a, b) => a + b, 0);
      probs = node.value.map(v => v / total);
    } else if (model.type === 'majority') {
      probs = model.prior.slice();
    } else throw new Error('unsupported model');
    return Object.fromEntries(model.classes.map((c, i) => [c, probs[i]]));
  }
  function threshold(model, adjustment = 0) {
    return Math.min(POLICY.threshold_max, Math.max(POLICY.threshold_min, model.threshold + adjustment));
  }
  // state: {now, lastOfferAt, suppressed, adjustment}
  function decide(model, raw, state) {
    const probs = probabilities(model, Features.features(raw));
    const need = (probs.duda || 0) + (probs.bloqueo || 0);
    const found = Features.indicators(raw);
    const limit = threshold(model, state.adjustment || 0);
    let reason = 'offer';
    if (state.suppressed) reason = 'suppressed';
    else if (raw.window_ms < POLICY.min_window_ms) reason = 'short_window';
    else if (state.lastOfferAt !== null && state.lastOfferAt !== undefined && state.now - state.lastOfferAt < POLICY.cooldown_ms) reason = 'cooldown';
    // A pause is never evidence by itself: it can be calm reading. Only action indicators count.
    else if (found.filter(i => i !== 'long_pause').length < POLICY.min_indicators) reason = 'insufficient_evidence';
    else if (need < limit) reason = 'below_threshold';
    return {offer: reason === 'offer', reason, need, threshold: limit, probs, indicators: found};
  }
  const api = {POLICY, probabilities, decide, threshold};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NavegaPredictor = api;
})();
