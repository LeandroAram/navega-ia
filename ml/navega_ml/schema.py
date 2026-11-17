"""Data contract shared with extension/features.js. Only numeric counters are allowed."""

WINDOW_MS = 30000
RAW_FIELDS = ['window_ms', 'clicks', 'repeat_clicks', 'dead_clicks', 'edits', 'scroll_groups',
              'scroll_reversals', 'backtracks', 'section_changes', 'revisits', 'invalid_events',
              'focus_changes', 'longest_gap_ms']
FEATURES = ['clicks_pm', 'repeat_click_ratio', 'dead_click_ratio', 'edits_pm', 'scroll_pm',
            'scroll_reversal_ratio', 'backtracks_pm', 'section_changes_pm', 'revisit_ratio', 'invalid_pm',
            'focus_pm', 'longest_gap_s', 'idle_fraction']
LABELS = ['fluido', 'duda', 'bloqueo']
NEED_LABELS = ['duda', 'bloqueo']
# Recorded after a possible offer. They must never be used to predict the state that preceded it.
OUTCOME_FIELDS = ['offered', 'accepted', 'useful', 'task_completed']
ORIGINS = ['synthetic', 'lab', 'extension-dev']
WINDOW_KEYS = {'participant', 'session', 'raw', 'label', 'outcome'}


def validate_raw(raw):
    if not isinstance(raw, dict) or set(raw) != set(RAW_FIELDS):
        raise ValueError('raw window must contain exactly the numeric counters of the contract')
    for key, value in raw.items():
        if type(value) is not int or value < 0:
            raise ValueError(f'{key} must be a nonnegative integer')
    if raw['window_ms'] > WINDOW_MS or raw['longest_gap_ms'] > raw['window_ms']:
        raise ValueError('inconsistent window time')
    for part, whole in (('repeat_clicks', 'clicks'), ('dead_clicks', 'clicks'), ('revisits', 'section_changes')):
        if raw[part] > raw[whole]:
            raise ValueError(f'{part} cannot exceed {whole}')
    return raw


def validate_dataset(data):
    """Validate an export of labeled windows (synthetic, Lab or extension in development)."""
    if not isinstance(data, dict) or set(data) != {'schema', 'version', 'origin', 'windows'}:
        raise ValueError('unexpected dataset fields')
    if data['schema'] != 'navega-windows' or data['version'] != 1 or data['origin'] not in ORIGINS:
        raise ValueError('unsupported dataset schema or origin')
    if not isinstance(data['windows'], list):
        raise ValueError('windows must be a list')
    for window in data['windows']:
        if not isinstance(window, dict) or set(window) != WINDOW_KEYS:
            raise ValueError('unexpected window fields; page content is not permitted')
        for key in ('participant', 'session'):
            value = window[key]
            if not isinstance(value, str) or not value.isascii() or not 1 <= len(value) <= 24 or not value.replace('-', '').isalnum():
                raise ValueError(f'{key} must be a short pseudonymous code')
        validate_raw(window['raw'])
        if window['label'] is not None and window['label'] not in LABELS:
            raise ValueError('unknown label')
        outcome = window['outcome']
        if not isinstance(outcome, dict) or not set(outcome) <= set(OUTCOME_FIELDS) or \
                any(v is not None and type(v) is not bool for v in outcome.values()):
            raise ValueError('outcome must contain only boolean results')
    return data
