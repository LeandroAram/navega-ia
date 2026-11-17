"""Synthetic windows for pipeline development ONLY.

Every row is marked origin='synthetic'. These data come from assumed rates, not from people, so metrics
computed on them show that the pipeline works; they are not evidence of effectiveness with users.
"""
import numpy as np

from .schema import WINDOW_MS

# Expected counts per 30 s window for each state (assumptions documented in docs/ML_PIPELINE.md).
RATES = {
    'fluido': dict(clicks=4.0, repeat=0.12, dead=0.3, edits=1.5, scroll=3.0, reversals=0.4, backtracks=0.05,
                   sections=0.7, revisits=0.06, invalid=0.05, focus=3.0, gap_s=5.0),
    'duda': dict(clicks=3.2, repeat=0.6, dead=1.0, edits=1.2, scroll=4.0, reversals=1.4, backtracks=0.4,
                 sections=1.0, revisits=0.35, invalid=0.3, focus=3.5, gap_s=9.0),
    'bloqueo': dict(clicks=5.0, repeat=1.6, dead=2.2, edits=0.8, scroll=4.5, reversals=2.4, backtracks=0.9,
                    sections=1.3, revisits=0.8, invalid=0.8, focus=4.5, gap_s=12.0),
}
TRANSITIONS = {
    'fluido': [0.85, 0.12, 0.03],
    'duda': [0.35, 0.45, 0.20],
    'bloqueo': [0.15, 0.30, 0.55],
}
STATES = ['fluido', 'duda', 'bloqueo']


def _window(rng, state, person, window_ms):
    r = RATES[state]
    scale = window_ms / WINDOW_MS
    clicks = rng.poisson(r['clicks'] * person['speed'] * scale)
    repeat = min(clicks, rng.poisson(r['repeat'] * scale))
    dead = min(clicks, rng.poisson(r['dead'] * scale))
    scroll = rng.poisson(r['scroll'] * person['scroller'] * scale)
    reversals = min(max(0, scroll - 1), rng.poisson(r['reversals'] * scale))
    sections = rng.poisson(r['sections'] * person['explorer'] * scale)
    revisits = min(sections, rng.poisson(r['revisits'] * scale))
    gap_mean = r['gap_s'] * person['reader'] * 1000
    gap = int(min(window_ms, rng.gamma(2.0, gap_mean / 2.0)))
    return {
        'window_ms': int(window_ms), 'clicks': int(clicks), 'repeat_clicks': int(repeat), 'dead_clicks': int(dead),
        'edits': int(rng.poisson(r['edits'] * person['typist'] * scale)), 'scroll_groups': int(scroll),
        'scroll_reversals': int(reversals), 'backtracks': int(rng.poisson(r['backtracks'] * scale)),
        'section_changes': int(sections), 'revisits': int(revisits),
        'invalid_events': int(rng.poisson(r['invalid'] * scale)),
        'focus_changes': int(rng.poisson(r['focus'] * scale)), 'longest_gap_ms': gap,
    }


def generate(participants=60, sessions=3, windows=(6, 14), seed=7, label_noise=0.05):
    """Return a dataset dict following schema.validate_dataset, with origin='synthetic'."""
    rng = np.random.default_rng(seed)
    rows = []
    for p in range(participants):
        # Individual styles: a slow reader or a fast clicker is not, by itself, a difficulty.
        person = {'speed': rng.lognormal(0, 0.3), 'scroller': rng.lognormal(0, 0.35),
                  'explorer': rng.lognormal(0, 0.3), 'reader': rng.lognormal(0, 0.35), 'typist': rng.lognormal(0, 0.4)}
        for s in range(sessions):
            state = 'fluido'
            for i in range(int(rng.integers(windows[0], windows[1] + 1))):
                if i:
                    state = STATES[rng.choice(3, p=TRANSITIONS[state])]
                window_ms = WINDOW_MS if i else int(rng.integers(15000, WINDOW_MS + 1))
                label = state
                if rng.random() < label_noise:
                    label = STATES[rng.integers(3)]
                rows.append({'participant': f'P{p:03d}', 'session': f'P{p:03d}-S{s}',
                             'raw': _window(rng, state, person, window_ms), 'label': label, 'outcome': {}})
    return {'schema': 'navega-windows', 'version': 1, 'origin': 'synthetic', 'windows': rows}
