import json
import subprocess
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'ml'))
from navega_ml import policy, synthetic, train  # noqa: E402
from navega_ml.features import features, windows_frame  # noqa: E402
from navega_ml.schema import FEATURES, RAW_FIELDS, validate_dataset, validate_raw  # noqa: E402

MODEL = json.loads((ROOT / 'ml' / 'artifacts' / 'model.json').read_text(encoding='utf-8'))


def random_raws(n, seed=3):
    rng = np.random.default_rng(seed)
    raws = []
    for _ in range(n):
        window = int(rng.integers(1000, 30001))
        clicks = int(rng.integers(0, 12))
        scroll = int(rng.integers(0, 8))
        sections = int(rng.integers(0, 4))
        raws.append({'window_ms': window, 'clicks': clicks, 'repeat_clicks': int(rng.integers(0, clicks + 1)),
                     'dead_clicks': int(rng.integers(0, clicks + 1)), 'edits': int(rng.integers(0, 10)),
                     'scroll_groups': scroll, 'scroll_reversals': int(rng.integers(0, max(1, scroll))),
                     'backtracks': int(rng.integers(0, 3)), 'section_changes': sections,
                     'revisits': int(rng.integers(0, sections + 1)), 'invalid_events': int(rng.integers(0, 3)),
                     'focus_changes': int(rng.integers(0, 6)), 'longest_gap_ms': int(rng.integers(0, window + 1))})
    return raws


class DatasetTests(unittest.TestCase):
    def test_synthetic_is_marked_and_valid(self):
        data = synthetic.generate(participants=4, sessions=1, seed=1)
        self.assertEqual(data['origin'], 'synthetic')
        validate_dataset(data)

    def test_rejects_content_and_identity(self):
        data = synthetic.generate(participants=1, sessions=1, seed=1)
        cases = [dict(data['windows'][0], text='hola'), dict(data['windows'][0], participant='Juan Pérez'),
                 dict(data['windows'][0], raw=dict(data['windows'][0]['raw'], url=1)),
                 dict(data['windows'][0], outcome={'note': 'x'})]
        for window in cases:
            with self.subTest(window=window), self.assertRaises(ValueError):
                validate_dataset(dict(data, windows=[window]))
        with self.assertRaises(ValueError):
            validate_dataset(dict(data, origin='hospital'))
        with self.assertRaises(ValueError):
            validate_raw(dict(data['windows'][0]['raw'], dead_clicks=99))

    def test_outcomes_are_not_features(self):
        data = synthetic.generate(participants=2, sessions=1, seed=1)
        for w in data['windows']:
            w['outcome'] = {'accepted': True, 'useful': True}
        frame = windows_frame(data)
        self.assertIn('outcome_accepted', frame.columns)
        self.assertFalse(any(f.startswith('outcome') for f in FEATURES))


class TrainingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model, cls.report = train.run([synthetic.generate(participants=30, sessions=2, seed=11)], seed=11, folds=3)

    def test_participant_split_and_metrics(self):
        split = self.report['split']
        self.assertEqual(split['train_participants'] + split['test_participants'], 30)
        test = self.report['selected_test']
        for key in ('f1_macro', 'per_class', 'confusion_matrix', 'false_alarm_rate', 'missed_need_rate', 'missed_blocks'):
            self.assertIn(key, test)
        self.assertEqual({c['type'] for c in self.report['candidates']}, {'majority', 'logistic', 'tree'})
        self.assertGreater(test['f1_macro'], self.report['baseline_test']['f1_macro'])
        self.assertTrue(self.model['meta']['synthetic_only'])
        self.assertTrue(self.model['meta']['includes_synthetic'])

    def test_mixed_origins_keep_synthetic_provenance(self):
        lab = synthetic.generate(participants=12, sessions=1, seed=5)
        lab['origin'] = 'lab'
        for w in lab['windows']:
            w['participant'] = 'L' + w['participant']
        model, _ = train.run([synthetic.generate(participants=12, sessions=1, seed=6), lab], seed=6, folds=3)
        self.assertEqual(model['meta']['origins'], ['lab', 'synthetic'])
        self.assertFalse(model['meta']['synthetic_only'])
        self.assertTrue(model['meta']['includes_synthetic'])

    def test_export_matches_sklearn(self):
        model = self.model
        self.assertEqual(model['features'], FEATURES)
        raws = random_raws(50)
        for raw in raws:
            probs = policy.probabilities(model, features(raw))
            self.assertAlmostEqual(sum(probs.values()), 1, places=9)

    def test_threshold_respects_false_alarm_limit_on_cv(self):
        selected = self.report['meta']['selected']
        cv = next(c['cv'] for c in self.report['candidates'] if c['type'] == selected['type'] and c['params'] == selected['params'])
        self.assertLessEqual(cv['false_alarm_rate'], train.FALSE_ALARM_LIMIT)


class ParityTests(unittest.TestCase):
    """The extension (JavaScript) and the pipeline (Python) must compute the same features and decisions."""

    def test_js_and_python_agree(self):
        raws = random_raws(300)
        states = [{'now': 100000, 'lastOfferAt': None if i % 3 else 50000, 'suppressed': i % 17 == 0,
                   'adjustment': [-0.1, 0, 0.1][i % 3]} for i in range(len(raws))]
        script = """
const vm=require('node:vm'),fs=require('node:fs');const F=require('./extension/features.js'),P=require('./extension/predictor.js');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('extension/model.js','utf8'),ctx);
const input=JSON.parse(fs.readFileSync(0,'utf8'));
console.log(JSON.stringify(input.raws.map((r,i)=>({f:F.features(r),d:P.decide(ctx.NavegaModelData,r,input.states[i])}))));"""
        out = subprocess.run(['node', '-e', script], input=json.dumps({'raws': raws, 'states': states}), cwd=ROOT,
                             capture_output=True, text=True, check=True)
        js = json.loads(out.stdout)
        for raw, state, result in zip(raws, states, js):
            py_f = features(raw)
            for name in FEATURES:
                self.assertAlmostEqual(py_f[name], result['f'][name], places=9)
            decision = policy.decide(MODEL, raw, state)
            self.assertEqual(decision['reason'], result['d']['reason'])
            self.assertAlmostEqual(decision['need'], result['d']['need'], places=9)
            self.assertEqual(decision['indicators'], result['d']['indicators'])

    def test_extension_model_is_the_artifact(self):
        text = (ROOT / 'extension' / 'model.js').read_text(encoding='utf-8')
        embedded = json.loads(text.split('globalThis.NavegaModelData = ', 1)[1].rstrip().rstrip(';'))
        self.assertEqual(embedded, MODEL)


class ApiTests(unittest.TestCase):
    def test_local_api(self):
        try:
            from fastapi.testclient import TestClient
        except ImportError:
            self.skipTest('fastapi not installed')
        from navega_ml.api import create_app
        client = TestClient(create_app())
        self.assertTrue(client.get('/model').json()['meta']['synthetic_only'])
        raw = dict.fromkeys(RAW_FIELDS, 0)
        raw['window_ms'] = 30000
        response = client.post('/predict', json={'raw': raw})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()['offer'])
        self.assertEqual(client.post('/predict', json={'raw': dict(raw, text='hola')}).status_code, 422)
        self.assertEqual(client.post('/predict', json={'raw': dict(raw, dead_clicks=3)}).status_code, 422)
        data = synthetic.generate(participants=1, sessions=1, seed=2)
        self.assertTrue(client.post('/validate', json=data).json()['valid'])
        self.assertEqual(client.post('/validate', json=dict(data, origin='bank')).status_code, 422)


if __name__ == '__main__':
    unittest.main()
