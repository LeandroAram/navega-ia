"""Offer policy and local inference. Mirrors extension/predictor.js."""
import math

from .features import features, indicators

POLICY = {'min_window_ms': 15000, 'min_indicators': 2, 'cooldown_ms': 90000,
          'threshold_min': 0.35, 'threshold_max': 0.95}


def probabilities(model, feature_values):
    x = [float(feature_values[name]) for name in model['features']]
    if model['type'] == 'logistic':
        z = [(v - m) / s for v, m, s in zip(x, model['mean'], model['scale'])]
        scores = [b + sum(w * v for w, v in zip(row, z)) for row, b in zip(model['coef'], model['intercept'])]
        if len(scores) == 1:
            p = 1 / (1 + math.exp(-scores[0]))
            probs = [1 - p, p]
        else:
            top = max(scores)
            exp = [math.exp(s - top) for s in scores]
            probs = [v / sum(exp) for v in exp]
    elif model['type'] == 'tree':
        node = model['nodes'][0]
        while node['f'] != -1:
            node = model['nodes'][node['l'] if x[node['f']] <= node['thr'] else node['r']]
        total = sum(node['value'])
        probs = [v / total for v in node['value']]
    elif model['type'] == 'majority':
        probs = list(model['prior'])
    else:
        raise ValueError('unsupported model')
    return dict(zip(model['classes'], probs))


def threshold(model, adjustment=0.0):
    return min(POLICY['threshold_max'], max(POLICY['threshold_min'], model['threshold'] + adjustment))


def decide(model, raw, state):
    probs = probabilities(model, features(raw))
    need = probs.get('duda', 0) + probs.get('bloqueo', 0)
    found = indicators(raw)
    limit = threshold(model, state.get('adjustment', 0))
    last = state.get('lastOfferAt')
    if state.get('suppressed'):
        reason = 'suppressed'
    elif raw['window_ms'] < POLICY['min_window_ms']:
        reason = 'short_window'
    elif last is not None and state['now'] - last < POLICY['cooldown_ms']:
        reason = 'cooldown'
    elif len([i for i in found if i != 'long_pause']) < POLICY['min_indicators']:  # a pause alone is never evidence
        reason = 'insufficient_evidence'
    elif need < limit:
        reason = 'below_threshold'
    else:
        reason = 'offer'
    return {'offer': reason == 'offer', 'reason': reason, 'need': need, 'threshold': limit,
            'probs': probs, 'indicators': found}
