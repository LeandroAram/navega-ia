"""Validate a proposed numeric session contract; does not train or infer difficulty."""
import argparse
import json
import re
from pathlib import Path

FIELDS = {'session_code', 'origin', 'task', 'duration_ms', 'backtracks', 'retries', 'help_requests', 'completed'}
COUNTS = ('duration_ms', 'backtracks', 'retries', 'help_requests')


def validate(records):
    if not isinstance(records, list) or not records:
        raise ValueError('Expected a non-empty list of sessions.')
    seen = set()
    for index, row in enumerate(records):
        if not isinstance(row, dict) or set(row) != FIELDS:
            raise ValueError(f'Row {index}: missing or unexpected fields; free text is not allowed.')
        code = row['session_code']
        if not isinstance(code, str) or not re.fullmatch(r'S-[0-9]{4,8}', code):
            raise ValueError(f'Row {index}: use a pseudonymous code S-0001, not a name or identity number.')
        if code in seen:
            raise ValueError(f'Row {index}: duplicate session code.')
        seen.add(code)
        if row['origin'] not in ('synthetic', 'real'):
            raise ValueError(f'Row {index}: unknown provenance.')
        if row['task'] not in ('service_selection', 'appointment_selection', 'form_navigation'):
            raise ValueError(f'Row {index}: unknown task.')
        for field in COUNTS:
            number = row[field]
            if type(number) is not int or number < 0:
                raise ValueError(f'Row {index}: {field} must be a nonnegative integer.')
        if row['duration_ms'] == 0:
            raise ValueError(f'Row {index}: duration must be positive.')
        if type(row['completed']) is not bool:
            raise ValueError(f'Row {index}: completed must be boolean.')
    return {'sessions': len(records), 'synthetic': sum(r['origin'] == 'synthetic' for r in records),
            'real': sum(r['origin'] == 'real' for r in records),
            'completed': sum(r['completed'] for r in records)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    args = parser.parse_args()
    try:
        result = validate(json.loads(args.input.read_text(encoding='utf-8')))
    except (OSError, ValueError, TypeError) as error:
        parser.exit(1, f'Validation failed: {error}\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
