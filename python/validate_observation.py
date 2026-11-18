"""Validate extension observation exports (schema 1: 0.2.x, schema 2: 0.3.x). No prediction is made here."""
import argparse
import json
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'ml'))
from navega_ml.schema import RAW_FIELDS, validate_raw  # noqa: E402

FIELDS = {'schema_version', 'extension_version', 'origin', 'state', 'active_ms',
          'current_gap_ms', 'longest_gap_ms', 'counts'}
COUNTS = {'clicks', 'edits', 'scroll_groups'}
# Schema 2 (0.3.x): more non-content counters and the current 30 s window; no section codes or events.
FIELDS_V2 = (FIELDS - {'counts'}) | {'counts', 'assist', 'current_window'}
COUNTS_V2 = set(RAW_FIELDS) - {'window_ms', 'longest_gap_ms'}


def validate(data):
    version = data.get('schema_version') if isinstance(data, dict) else None
    if type(version) is not int or version not in (1, 2):
        raise ValueError('Unsupported schema version.')
    fields, counts = (FIELDS, COUNTS) if version == 1 else (FIELDS_V2, COUNTS_V2)
    if set(data) != fields:
        raise ValueError('Missing or unexpected fields. Page content is not permitted.')
    if data['extension_version'] not in (('0.2.0', '0.2.1') if version == 1 else ('0.3.0', '0.4.0', '0.5.0')):
        raise ValueError('Unsupported extension version.')
    if data['origin'] not in ('development', 'synthetic'):
        raise ValueError('Only development or synthetic measurements are supported.')
    if data['state'] not in ('running', 'paused', 'background'):
        raise ValueError('Invalid measurement state.')
    if not isinstance(data['counts'], dict) or set(data['counts']) != counts:
        raise ValueError('Missing or unexpected interaction counters.')
    for value in [data[k] for k in ('active_ms', 'current_gap_ms', 'longest_gap_ms')] + list(data['counts'].values()):
        if type(value) is not int or value < 0:
            raise ValueError('Times and counters must be nonnegative integers.')
    if not 0 <= data['current_gap_ms'] <= data['longest_gap_ms'] <= data['active_ms']:
        raise ValueError('Inconsistent times.')
    if data['state'] != 'running' and data['current_gap_ms'] != 0:
        raise ValueError('Suspended measurements must have zero current interval.')
    if version == 2:
        validate_raw(data['current_window'])
        assist = data['assist']
        if not isinstance(assist, dict) or set(assist) != {'last_offer_ms', 'suppressed'} or \
                type(assist['suppressed']) is not bool or \
                not (assist['last_offer_ms'] is None or (type(assist['last_offer_ms']) is int and 0 <= assist['last_offer_ms'] <= data['active_ms'])):
            raise ValueError('Invalid assistance state.')
    return {'valid': True, 'origin': data['origin'], 'active_seconds': data['active_ms'] / 1000,
            'longest_gap_seconds': data['longest_gap_ms'] / 1000,
            'interactions': sum(data['counts'].values()), 'difficulty_prediction': None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding='utf-8'))
        result = validate(data)
    except (OSError, ValueError, TypeError) as error:
        parser.exit(1, f'Validation failed: {error}\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
