import { recommend, riskScore } from "./models.mjs";
export const today = () =>
  new Date(Date.now() + 18000000).toISOString().slice(0, 10);
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
export function dates(a, b) {
  const valid = (d) =>
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d);
  const days = (Date.parse(b) - Date.parse(a)) / 86400000;
  check(
    valid(a) && valid(b) && a >= today() && days > 0 && days <= 90,
    "Choose a future rental of 1–90 days.",
  );
  return days;
}
export async function risk(q, uid, days, amount) {
  const recent = (
    await q(
      "SELECT id FROM bookings WHERE uid=? AND created>?",
      uid,
      Date.now() - 600000,
    )
  ).length;
  return riskScore(recent, days, amount);
}
export async function inventory(q, pickup, dropoff, uid, rank = true) {
  const days = dates(pickup, dropoff);
  const cars = await q(
    "SELECT * FROM cars WHERE status='Available' ORDER BY yr DESC,name",
  );
  const busy = await q(
    "SELECT car,pickup,dropoff FROM bookings WHERE dropoff>? AND status NOT IN ('Cancelled','Completed')",
    today(),
  );
  for (let c of cars) {
    c.blocks = busy.filter((b) => b.car === c.id);
    c.free = !c.blocks.some((b) => b.pickup < dropoff && b.dropoff > pickup);
  }
  for (let c of cars) {
    const group = cars.filter(
      (g) => g.category === c.category && g.city === c.city,
    );
    c.demand = group.filter((g) => !g.free).length / group.length;
  }
  const d = new Date(pickup);
  const prices = Object.fromEntries(
    cars.map((c) => [
      c.id,
      Math.round(
        c.rate *
          (1 +
            ([0, 5, 6].includes(d.getUTCDay()) ? 0.08 : 0) +
            ([5, 6, 11].includes(d.getUTCMonth()) ? 0.05 : 0) +
            0.22 * c.demand -
            (days >= 7 ? 0.1 : 0)),
      ),
    ]),
  );
  let result = { mode: "Fleet picks", scores: {} };
  if (rank) {
    const signals = (
      await q(
        "SELECT uid,car FROM bookings WHERE status IN ('Confirmed','Active','Completed')",
      )
    ).map((b) => ({ ...b, weight: 5 }));
    for (let v of await q("SELECT * FROM visits"))
      signals.push({ ...v, weight: Math.min(3, v.hits) });
    result = recommend(
      signals,
      uid,
      cars.map((c) => c.id),
    );
  }
  for (let c of cars) {
    c.price = Math.round(
      Math.min(c.rate * 1.5, Math.max(c.rate * 0.5, prices[c.id])),
    );
    c.score = result.scores[c.id] || 0;
  }
  return {
    cars: cars.sort((a, b) => b.score - a.score),
    mode: result.mode,
    days,
  };
}
