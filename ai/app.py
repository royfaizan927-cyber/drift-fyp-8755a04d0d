"""Internal service. No customer contact information or card details required."""
from flask import Flask, request, jsonify
from sklearn.ensemble import IsolationForest
import numpy as np
from collections import defaultdict
from datetime import date
app = Flask(__name__)
rng = np.random.default_rng(31)
# Development baseline only. Replace with labelled operational data before deployment.
sample = np.column_stack((rng.poisson(.18, 800), rng.integers(1, 10, 800),
                          rng.lognormal(10.8, .8, 800)))
model = IsolationForest(random_state=12, contamination=.03, n_estimators=64).fit(sample)

@app.post('/risk')
def risk():
    x = request.json
    row = [[x['recent'], x['days'], x['amount']]]
    anomaly = bool(model.predict(row)[0] < 0)
    score = min(100, (70 if x['recent'] >= 2 else 0) + (35 if anomaly else 0)
                + (35 if x['amount'] > 500000 else 0))
    reasons = [s for flag, s in [(anomaly, 'Unusual rental pattern'),
               (x['recent'] >= 2, 'Rapid bookings'), (x['amount'] > 500000, 'High amount')] if flag]
    return jsonify(risk=score, reason=', '.join(reasons) or 'Standard')

@app.post('/prices')
def prices():
    x = request.json
    d = date.fromisoformat(x['pickup'])
    def quote(c):
        factor = 1 + .08*(d.weekday() >= 4) + .05*(d.month in [6,7,12]) + .22*c['demand'] - .10*(x['days'] >= 7)
        return int(c['rate']*min(1.5,max(.5,factor))+.5)
    return jsonify({c['id']: quote(c) for c in x['cars']})

@app.post('/recommend')
def recommend():
    data = request.json
    vectors = defaultdict(lambda: np.zeros(len(data['ids'])))
    for r in data['signals']:
        if r['car'] in data['ids']:
            vectors[r['uid']][data['ids'].index(r['car'])] += r['weight']
    mine = vectors[data['uid']]
    score = np.zeros_like(mine)
    for user, v in vectors.items():
        if user != data['uid']:
            similarity = (mine @ v) / max(1., np.linalg.norm(mine)*np.linalg.norm(v))
            score += v*similarity
    mode = 'Similar drivers'
    if not score.any():
        score = sum(vectors.values(), np.zeros_like(mine))
        mode = 'Fleet popularity' if score.any() else 'Fleet picks'
    return jsonify(mode=mode, scores=dict(zip(data['ids'],score.tolist())))

if __name__ == '__main__':
    app.run(port=5100)
