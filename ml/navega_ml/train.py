"""Train, compare and export models.

python -m navega_ml.train [--data dataset.json ...] [--out ../extension/model.js]
Without --data it uses synthetic windows and marks every artifact as synthetic.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, f1_score, precision_recall_fscore_support
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from . import synthetic
from .features import feature_matrix, windows_frame
from .schema import FEATURES, LABELS, NEED_LABELS, validate_dataset

ROOT = Path(__file__).resolve().parents[2]
FALSE_ALARM_LIMIT = 0.10


def candidates(seed):
    yield 'majority', {}, lambda: DummyClassifier(strategy='most_frequent')
    for c in (0.1, 1.0, 10.0):
        yield 'logistic', {'C': c}, lambda c=c: make_pipeline(
            StandardScaler(), LogisticRegression(C=c, class_weight='balanced', max_iter=2000))
    for depth in (3, 4, 5, 6):
        yield 'tree', {'max_depth': depth}, lambda d=depth: DecisionTreeClassifier(
            max_depth=d, min_samples_leaf=20, class_weight='balanced', random_state=seed)


def need_scores(model, x):
    classes = list(model.classes_)
    probs = model.predict_proba(x)
    return sum(probs[:, classes.index(c)] for c in NEED_LABELS if c in classes)


def choose_threshold(need, y):
    """Highest F1 for 'needs help' with at most FALSE_ALARM_LIMIT of fluid windows flagged."""
    positive = np.isin(y, NEED_LABELS)
    best = None
    for t in np.round(np.arange(0.35, 0.951, 0.05), 2):
        flagged = need >= t
        false_alarm = flagged[~positive].mean() if (~positive).any() else 0.0
        tp = (flagged & positive).sum()
        f1 = 2 * tp / max(1, flagged.sum() + positive.sum())
        key = (false_alarm <= FALSE_ALARM_LIMIT, f1 if false_alarm <= FALSE_ALARM_LIMIT else -false_alarm)
        if best is None or key > best[0]:
            best = (key, float(t))
    return best[1]


def evaluate(y, pred, need, thr):
    p, r, f, support = precision_recall_fscore_support(y, pred, labels=LABELS, zero_division=0)
    positive = np.isin(y, NEED_LABELS)
    flagged = need >= thr
    return {
        'f1_macro': float(f1_score(y, pred, labels=LABELS, average='macro', zero_division=0)),
        'per_class': {c: {'precision': float(p[i]), 'recall': float(r[i]), 'f1': float(f[i]), 'support': int(support[i])}
                      for i, c in enumerate(LABELS)},
        'confusion_matrix': {'labels': LABELS, 'rows_true_cols_pred': confusion_matrix(y, pred, labels=LABELS).tolist()},
        'threshold': thr,
        'false_alarm_rate': float(flagged[~positive].mean()) if (~positive).any() else 0.0,
        'false_alarms': int((flagged & ~positive).sum()),
        'missed_need_rate': float((~flagged[positive]).mean()) if positive.any() else 0.0,
        'missed_needs': int((~flagged & positive).sum()),
        'missed_blocks': int((~flagged & (y == 'bloqueo')).sum()),
    }


def export(model, kind, thr, meta):
    classes = [str(c) for c in model.classes_]
    out = {'format': 'navega-model', 'version': 1, 'type': kind, 'classes': classes, 'features': FEATURES,
           'threshold': thr, 'meta': meta}
    if kind == 'logistic':
        scaler, lr = model.steps[0][1], model.steps[1][1]
        out.update(mean=scaler.mean_.tolist(), scale=scaler.scale_.tolist(), coef=lr.coef_.tolist(),
                   intercept=lr.intercept_.tolist())
    elif kind == 'tree':
        t = model.tree_
        out['nodes'] = [{'f': int(t.feature[i]) if t.children_left[i] != -1 else -1, 'thr': float(t.threshold[i]),
                         'l': int(t.children_left[i]), 'r': int(t.children_right[i]),
                         'value': [float(v) for v in t.value[i][0]]} for i in range(t.node_count)]
    else:
        prior = [0.0] * len(classes)
        prior[classes.index(str(model.predict(np.zeros((1, len(FEATURES))))[0]))] = 1.0
        out['prior'] = prior
    return out


def run(datasets, seed=7, folds=5):
    frame = pd.concat([windows_frame(validate_dataset(d)) for d in datasets], ignore_index=True)
    x, y, groups = feature_matrix(frame), frame['label'].to_numpy(), frame['participant'].to_numpy()
    # Hold out whole participants: windows of one person never appear in both train and test.
    train_idx, test_idx = next(GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=seed).split(x, y, groups))
    assert not set(groups[train_idx]) & set(groups[test_idx])
    cv = GroupKFold(n_splits=folds)
    results = []
    for kind, params, build in candidates(seed):
        oof_pred = np.empty(len(train_idx), dtype=object)
        oof_need = np.zeros(len(train_idx))
        for fit_i, val_i in cv.split(x[train_idx], y[train_idx], groups[train_idx]):
            m = build().fit(x[train_idx][fit_i], y[train_idx][fit_i])
            oof_pred[val_i] = m.predict(x[train_idx][val_i])
            oof_need[val_i] = need_scores(m, x[train_idx][val_i])
        thr = choose_threshold(oof_need, y[train_idx])
        results.append({'type': kind, 'params': params, 'build': build,
                        'cv': evaluate(y[train_idx], oof_pred, oof_need, thr)})
    best = max(results, key=lambda r: (r['cv']['f1_macro'], -r['cv']['false_alarm_rate']))
    final = best['build']().fit(x[train_idx], y[train_idx])
    test = evaluate(y[test_idx], final.predict(x[test_idx]), need_scores(final, x[test_idx]), best['cv']['threshold'])
    baseline = next(r for r in results if r['type'] == 'majority')
    origins = sorted(frame['origin'].unique())
    meta = {'origins': origins, 'synthetic_only': origins == ['synthetic'], 'includes_synthetic': 'synthetic' in origins, 'seed': seed,
            'participants': int(len(set(groups))), 'windows': int(len(frame)),
            'selected': {'type': best['type'], 'params': best['params']},
            'cv_f1_macro': best['cv']['f1_macro'], 'test_f1_macro': test['f1_macro'],
            'test_false_alarm_rate': test['false_alarm_rate'], 'test_missed_need_rate': test['missed_need_rate']}
    report = {'meta': meta, 'feature_leakage_check': 'outcome_* columns excluded; features computed only from the window before any offer',
              'split': {'method': 'GroupShuffleSplit by participant + GroupKFold(%d) on training participants' % folds,
                        'train_participants': int(len(set(groups[train_idx]))), 'test_participants': int(len(set(groups[test_idx])))},
              'candidates': [{'type': r['type'], 'params': r['params'], 'cv': r['cv']} for r in results],
              'baseline_test': evaluate(y[test_idx], baseline['build']().fit(x[train_idx], y[train_idx]).predict(x[test_idx]),
                                        np.zeros(len(test_idx)), 1.0),
              'selected_test': test}
    return export(final, best['type'], best['cv']['threshold'], meta), report


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', nargs='*', default=[])
    parser.add_argument('--seed', type=int, default=7)
    parser.add_argument('--out', default=str(ROOT / 'extension' / 'model.js'))
    parser.add_argument('--artifacts', default=str(ROOT / 'ml' / 'artifacts'))
    args = parser.parse_args(argv)
    datasets = [json.loads(Path(p).read_text(encoding='utf-8')) for p in args.data] or [synthetic.generate(seed=args.seed)]
    model, report = run(datasets, seed=args.seed)
    art = Path(args.artifacts)
    art.mkdir(parents=True, exist_ok=True)
    (art / 'model.json').write_text(json.dumps(model, indent=1) + '\n', encoding='utf-8')
    (art / 'report.json').write_text(json.dumps(report, indent=1) + '\n', encoding='utf-8')
    Path(args.out).write_text('// Generated by ml/navega_ml/train.py. Do not edit by hand.\n'
                              '// meta.synthetic_only=true: trained only on synthetic data, not on people; meta.includes_synthetic: any synthetic windows.\n'
                              'globalThis.NavegaModelData = ' + json.dumps(model) + ';\n', encoding='utf-8')
    m = report['meta']
    print(f"selected={m['selected']} cv_f1={m['cv_f1_macro']:.3f} test_f1={m['test_f1_macro']:.3f} "
          f"baseline_test_f1={report['baseline_test']['f1_macro']:.3f} false_alarm={m['test_false_alarm_rate']:.3f} "
          f"missed={m['test_missed_need_rate']:.3f} synthetic_only={m['synthetic_only']}")


if __name__ == '__main__':
    main()
