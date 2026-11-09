import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
from validate_observation import validate


class ObservationTests(unittest.TestCase):
    def sample(self):
        return dict(schema_version=1, extension_version='0.2.0', origin='synthetic',
                    state='paused', active_ms=5000, current_gap_ms=0, longest_gap_ms=3000,
                    counts=dict(clicks=1, edits=2, scroll_groups=0))

    def test_valid_without_prediction(self):
        result = validate(self.sample())
        self.assertEqual(result['interactions'], 3)
        self.assertIsNone(result['difficulty_prediction'])

    def test_no_extra_page_content(self):
        for key in ('url', 'password', 'text'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate(dict(self.sample(), **{key: 'not-allowed'}))

    def test_inconsistent_time(self):
        for changes in ({'longest_gap_ms': 6000}, {'current_gap_ms': 10}, {'active_ms': -1}, {'active_ms': True}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                validate(dict(self.sample(), **changes))

    def test_unknown_count_and_schema(self):
        for changes in ({'counts': {'clicks': 1, 'edits': 0, 'scroll_groups': 0, 'text': 'no'}},
                        {'schema_version': True}, {'origin': 'real'}, {'counts': {'clicks': 0}}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                validate(dict(self.sample(), **changes))


if __name__ == '__main__':
    unittest.main()
