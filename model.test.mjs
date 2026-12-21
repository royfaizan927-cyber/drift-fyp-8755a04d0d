import { test } from "node:test";
import assert from "node:assert/strict";
import rows from "./scores.json" with { type: "json" };
import { anomalyScore, recommend } from "./models.mjs";
test("Isolation Forest matches 64 Python reference scores", () => {
  for (const [x, expected] of rows)
    assert.ok(Math.abs(anomalyScore(x) - expected) < 1e-10);
});
test("Similar profiles outrank overall popularity", () => {
  const signals = [
    ["a", "1", 1],
    ["b", "1", 2],
    ["b", "2", 3],
    ["c", "3", 20],
  ].map(([uid, car, weight]) => ({ uid, car, weight }));
  assert.equal(recommend(signals, "a", ["1", "2", "3"]).scores["2"] > 0, true);
  assert.equal(recommend(signals, "a", ["1", "2", "3"]).scores["3"], undefined);
  assert.equal(recommend(signals, null, ["1", "2", "3"]).scores["3"], 20);
});
