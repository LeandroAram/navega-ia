"""Feature construction. Must stay identical to extension/features.js (see tests/test_parity.py)."""
import pandas as pd

from .schema import FEATURES, RAW_FIELDS


def features(raw):
    minutes = max(raw['window_ms'], 5000) / 60000

    def ratio(a, b):
        return a / max(1, b)
    return {
        'clicks_pm': raw['clicks'] / minutes,
        'repeat_click_ratio': ratio(raw['repeat_clicks'], raw['clicks']),
        'dead_click_ratio': ratio(raw['dead_clicks'], raw['clicks']),
        'edits_pm': raw['edits'] / minutes,
        'scroll_pm': raw['scroll_groups'] / minutes,
        'scroll_reversal_ratio': ratio(raw['scroll_reversals'], raw['scroll_groups']),
        'backtracks_pm': raw['backtracks'] / minutes,
        'section_changes_pm': raw['section_changes'] / minutes,
        'revisit_ratio': ratio(raw['revisits'], raw['section_changes']),
        'invalid_pm': raw['invalid_events'] / minutes,
        'focus_pm': raw['focus_changes'] / minutes,
        'longest_gap_s': raw['longest_gap_ms'] / 1000,
        'idle_fraction': min(1.0, raw['longest_gap_ms'] / max(1, raw['window_ms'])),
    }


def indicators(raw):
    found = []
    if raw['repeat_clicks'] > 0:
        found.append('repeat_clicks')
    if raw['dead_clicks'] >= 2:
        found.append('dead_clicks')
    if raw['backtracks'] > 0:
        found.append('backtracks')
    if raw['revisits'] > 0:
        found.append('revisits')
    if raw['invalid_events'] > 0:
        found.append('invalid_events')
    if raw['scroll_reversals'] >= 2:
        found.append('scroll_reversals')
    if raw['longest_gap_ms'] >= 10000:
        found.append('long_pause')
    return found


def windows_frame(data):
    """Flatten a validated dataset into one row per labeled window. Outcomes stay in separate columns."""
    rows = []
    for w in data['windows']:
        if w['label'] is None:
            continue
        row = {'participant': w['participant'], 'session': w['session'], 'label': w['label'],
               'origin': data['origin']}
        row.update({k: w['raw'][k] for k in RAW_FIELDS})
        row.update(features(w['raw']))
        row.update({'outcome_' + k: v for k, v in w['outcome'].items()})
        rows.append(row)
    return pd.DataFrame(rows)


def feature_matrix(frame):
    leaked = [c for c in FEATURES if c.startswith('outcome_')]
    assert not leaked, 'outcome columns cannot be features'
    return frame[FEATURES].to_numpy(dtype=float)
