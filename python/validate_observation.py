"""Validate extension observation exports. This is not a trained model."""
import argparse
import json
from pathlib import Path

FIELDS = {'schema_version', 'extension_version', 'origin', 'state', 'active_ms',
          'current_gap_ms', 'longest_gap_ms', 'counts'}
COUNTS = {'clicks', 'edits', 'scroll_groups'}


def validate(data):
    if not isinstance(data, dict) or set(data) != FIELDS:
        raise ValueError('Missing or unexpected fields. Page content is not permitted.')
    if type(data['schema_version']) is not int or data['schema_version'] != 1:
        raise ValueError('Unsupported schema version.')
    if data['extension_version'] not in ('0.2.0', '0.2.1'):
        raise ValueError('Unsupported extension version.')
    if data['origin'] not in ('development', 'synthetic'):
        raise ValueError('Only development or synthetic measurements are supported.')
    if data['state'] not in ('running', 'paused', 'background'):
        raise ValueError('Invalid measurement state.')
    if not isinstance(data['counts'], dict) or set(data['counts']) != COUNTS:
        raise ValueError('Missing or unexpected interaction counters.')
    for value in [data[k] for k in ('active_ms', 'current_gap_ms', 'longest_gap_ms')] + list(data['counts'].values()):
        if type(value) is not int or value < 0:
            raise ValueError('Times and counters must be nonnegative integers.')
    if not 0 <= data['current_gap_ms'] <= data['longest_gap_ms'] <= data['active_ms']:
        raise ValueError('Inconsistent times.')
    if data['state'] != 'running' and data['current_gap_ms'] != 0:
        raise ValueError('Suspended measurements must have zero current interval.')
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
