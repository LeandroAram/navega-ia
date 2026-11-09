import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
from validate_sessions import validate


class ValidationTests(unittest.TestCase):
    def row(self):
        return dict(session_code='S-0001', origin='synthetic', task='service_selection', duration_ms=1000,
                    backtracks=0, retries=0, help_requests=0, completed=True)

    def test_provenance_kept_separate(self):
        other = dict(self.row(), session_code='S-0002', origin='real')
        result = validate([self.row(), other])
        self.assertEqual((result['real'], result['synthetic']), (1, 1))

    def test_reject_sensitive_extra_fields(self):
        with self.assertRaises(ValueError):
            validate([dict(self.row(), password='example-not-a-real-secret')])

    def test_reject_bad_numeric_values(self):
        for value in (-1, True, 1.5, float('nan'), '3'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate([dict(self.row(), retries=value)])

    def test_reject_duplicate(self):
        with self.assertRaises(ValueError):
            validate([self.row(), self.row()])

    def test_reject_unknown_provenance(self):
        with self.assertRaises(ValueError):
            validate([dict(self.row(), origin='unknown')])

    def test_reject_empty_and_invalid_duration(self):
        for data in ([], {}, [dict(self.row(), duration_ms=0)]):
            with self.subTest(data=data), self.assertRaises(ValueError):
                validate(data)


if __name__ == '__main__':
    unittest.main()
