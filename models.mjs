// The trees are exported once from scikit-learn. Leaves already contain
// depth plus the expected remaining path length of the leaf population.
import model from "./forest.json" with { type: "json" };
export function anomalyScore(vector) {
  const x = vector.map(Math.fround);
  let sum = 0;
  for (const tree of model.trees) {
    let node = tree[0];
    while (Array.isArray(node)) {
      const [feature, cut, left, right] = node;
      node = tree[x[feature] <= cut ? left : right];
    }
    sum += node;
  }
  return Math.pow(2, -sum / (model.trees.length * model.norm));
}
export function riskScore(recent, days, amount) {
  const unusual = anomalyScore([recent, days, amount]) > model.threshold;
  const reasons = [];
  if (unusual) reasons.push("Unusual rental pattern");
  if (recent >= 2) reasons.push("Rapid bookings");
  if (amount > 500000) reasons.push("High amount");
  return {
    risk: Math.min(
      100,
      (recent >= 2 ? 70 : 0) + (unusual ? 35 : 0) + (amount > 500000 ? 35 : 0),
    ),
    reason: reasons.join(", ") || "Standard",
  };
}
export function recommend(signals, uid, ids) {
  const vehicles = new Set(ids);
  const profiles = new Map();
  const popularity = {};
  for (const s of signals) {
    if (!vehicles.has(s.car)) continue;
    if (!profiles.has(s.uid)) profiles.set(s.uid, new Map());
    const v = profiles.get(s.uid);
    v.set(s.car, (v.get(s.car) || 0) + s.weight);
    popularity[s.car] = (popularity[s.car] || 0) + s.weight;
  }
  const norm = (v) => Math.sqrt([...v.values()].reduce((a, b) => a + b * b, 0));
  const me = profiles.get(uid),
    scores = {};
  if (me) {
    const mag = norm(me);
    for (const [peer, v] of profiles) {
      if (peer === uid) continue;
      let dot = 0;
      for (const [car, w] of v) dot += w * (me.get(car) || 0);
      if (!dot) continue;
      const sim = dot / (mag * norm(v));
      for (const [car, w] of v) scores[car] = (scores[car] || 0) + sim * w;
    }
  }
  return Object.keys(scores).length
    ? { mode: "Similar drivers", scores }
    : {
        mode: profiles.size ? "Fleet popularity" : "Fleet picks",
        scores: popularity,
      };
}
