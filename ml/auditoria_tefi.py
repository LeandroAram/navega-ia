"""Auditoría descriptiva del conjunto sintético y del modelo publicado. Ejecutar desde ml/."""
from pathlib import Path
from collections import Counter
import json
from sklearn.model_selection import GroupShuffleSplit
from navega_ml import synthetic, schema, policy, features

def audit():
    folder = Path(__file__).resolve().parent / 'artifacts'
    model = json.loads((folder/'model.json').read_text(encoding='utf8'))
    rows = schema.validate_dataset(synthetic.generate(seed=7))['windows']
    groups = [r['participant'] for r in rows]
    train, test = next(GroupShuffleSplit(n_splits=1, test_size=.25, random_state=7).split(rows, groups=groups))
    assert not set(groups[i] for i in train).intersection(groups[i] for i in test)
    counts = {}
    for name, ix in [('entrenamiento', train), ('prueba', test)]:
        counts[name] = dict(Counter(rows[i]['label'] for i in ix))
    result = {'sesiones':len(set(r['session'] for r in rows)), 'duplicados_exactos':len(rows)-len(set(json.dumps(r,sort_keys=True) for r in rows)), 'clases':counts}
    # Independent windows: no elapsed cooldown and no user preferences.
    for gate in [False,True]:
        stats=Counter()
        for i in test:
            raw = rows[i]['raw']
            prob = policy.probabilities(model, features.features(raw))
            flag = prob['duda']+prob['bloqueo'] >= model['threshold']
            if gate:
                flag = flag and raw['window_ms'] >= 15000 and len(set(features.indicators(raw))-{'long_pause'}) >= 2
            positive = rows[i]['label'] != 'fluido'
            stats['VP' if flag and positive else 'FP' if flag else 'FN' if positive else 'VN'] += 1
        result['umbral_y_senales' if gate else 'solo_umbral']=dict(stats)
    return result

if __name__ == '__main__':
    print(json.dumps(audit(), indent=2))

