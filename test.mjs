import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { today } from "./intelligence.mjs";
const temp = mkdtempSync(join(tmpdir(), "drift-")),
  port = 33211;
let child;
before(async () => {
  child = spawn(process.execPath, ["local.mjs"], {
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      PORT: String(port),
      ADMIN_PASSWORD: "TestAccount12",
      NODE_ENV: "production",
      JWT_SECRET: "x".repeat(48),
      DRIFT_DEMO: "1",
      TRUST_PROXY: "1",
    },
  });
  child.stderr.pipe(process.stderr);
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (buf) => {
      if (buf.toString().includes("running")) resolve();
    });
    child.on("exit", () => reject(Error("startup failed")));
  });
});
after(() => {
  child.kill();
  child.on("exit", () => rmSync(temp, { recursive: true, force: true }));
});
function client() {
  let cookie = "";
  return async (path, body, expected = 200) => {
    const r = await fetch("http://127.0.0.1:" + port + "/api/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        cookie,
        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        "X-Drift": "1",
        Origin: "https://127.0.0.1:" + port,
      },
      body:
        body instanceof FormData
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
    });
    const j = await r.json();
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    if (expected)
      assert.equal(r.status, expected, JSON.stringify(j).slice(0, 100));
    return { ...j, http: r.status };
  };
}
const a = client(),
  b = client(),
  admin = client();
const pickup = today(),
  dropoff = new Date(Date.parse(pickup) + 2 * 86400000)
    .toISOString()
    .slice(0, 10);
const catalog = "cars?pickup=" + pickup + "&dropoff=" + dropoff;
const reserve = (c) => ({ pickup, dropoff, car: c.id, amount: c.price * 2 });
test("guest access and permissions", async () => {
  await a("admin", null, 403);
  await a("trips", null, 401);
  await a("cars?pickup=" + pickup + "&dropoff=" + pickup, null, 400);
  assert.ok((await a(catalog)).cars.length);
});
test("registration and role separation", async () => {
  for (const [i, x] of [a, b].entries())
    await x("auth/register", {
      name: "Test",
      email: i + "@example.org",
      password: "Testing123",
      confirm: "Testing123",
      phone: "+923001234567",
    });
  await a("admin", null, 403);
  await admin("auth/admin", {
    email: "admin@drift.local",
    password: "TestAccount12",
  });
  await admin("admin");
});
test("tampering, concurrent overlap and account isolation", async () => {
  const car = reserve((await a(catalog)).cars[0]);
  await a("trips", { ...car, amount: 1 }, 409);
  const result = await Promise.all([a, b].map((x) => x("trips", car, null)));
  assert.deepEqual(result.map((r) => r.http).sort(), [200, 409]);
  const winner = result.find((r) => r.http === 200);
  const other = result[0] === winner ? b : a;
  await other("trips/" + winner.id + "/pay", { demo: true }, 400);
  await admin("trips/" + winner.id + "/cancel", {});
});
test("simulation, cancellation, refund and reopening inventory", async () => {
  const p = dropoff,
    d = new Date(Date.parse(p) + 172800000).toISOString().slice(0, 10);
  const path = "cars?pickup=" + p + "&dropoff=" + d;
  const c = (await a(path)).cars.find((x) => x.category === "Economy");
  const r = await a("trips", { ...reserve(c), pickup: p, dropoff: d });
  await a("trips/" + r.id + "/pay", { demo: true });
  await a("trips/" + r.id + "/cancel", {});
  assert.equal((await a("trips"))[0].state, "Demo refunded");
  assert.ok((await a(path)).cars.find((x) => x.id === c.id).free);
});
test("pickup, odometer validation, verified review", async () => {
  const c = (await b(catalog)).cars.find((x) => x.category === "Sedan");
  const r = await b("trips", reserve(c)),
    path = "trips/" + r.id + "/";
  await b(path + "pickup", {}, 409);
  const report = {
    km: 100,
    fuel: 90,
    verified: true,
    cash: true,
    notes: "Good",
  };
  await admin(path + "pickup", report);
  await admin(path + "return", { ...report, km: 50 }, 400);
  await admin(path + "return", { ...report, km: 201 });
  await b(path + "review", { stars: 5, body: "Smooth pickup" });
  await b(path + "review", { stars: 5, body: "Duplicate" }, 400);
});
test("rapid booking review and admin enforcement", async () => {
  let trip;
  for (let i = 0; i < 2; i++) {
    const c = (await a(catalog)).cars.filter((c) => c.free)[i];
    trip = await a("trips", reserve(c));
  }
  assert.equal(trip.status, "Review");
  await a("trips/" + trip.id + "/pay", { demo: true }, 400);
  await admin("trips/" + trip.id + "/fraud", {});
  await a("trips", null, 401);
});
test("flexible dates and photo gallery creation", async () => {
  const options = await a(
    "flex?pickup=" + pickup + "&dropoff=" + dropoff + "&car=153347",
  );
  assert.ok(options[0].start > pickup);
  assert.ok(options[0].total <= options[1].total);
  const form = new FormData();
  for (let [k, v] of Object.entries({
    name: "Test car",
    category: "Truck",
    city: "Multan",
    fuel: "Diesel",
    gear: "Manual",
    yr: 2025,
    seats: 5,
    rate: 5000,
    eff: 10,
    status: "Available",
  }))
    form.set(k, v);
  const { readFileSync } = await import("node:fs");
  for (const photo of ["155521", "155251"])
    form.append(
      "photo",
      new Blob([readFileSync("public/" + photo + ".jpg")], {
        type: "image/jpeg",
      }),
      "test.jpg",
    );
  await admin("admin/cars", form);
  const c = (await admin(catalog)).cars.find((c) => c.name === "Test car");
  assert.equal(c.image.split(",").length, 2);
  const response = await fetch(
    "http://127.0.0.1:" + port + c.image.split(",")[0],
  );
  assert.equal(response.status, 200);
  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    readFileSync("public/155521.jpg"),
  );
});

test("production health, cookie configuration and origin checks", async () => {
  const base = "http://127.0.0.1:" + port;
  assert.match(await (await fetch(base)).text(), /Drift/);
  assert.equal(
    (await (await fetch(base + "/api/v1/health")).json()).db,
    "postgres",
  );
  for (const [origin, status] of [
    ["https://wrong.invalid", 403],
    ["https://127.0.0.1:" + port, 200],
  ]) {
    const r = await fetch(base + "/api/v1/auth/admin", {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Drift": "1",
      },
      body: JSON.stringify({
        email: "admin@drift.local",
        password: "TestAccount12",
      }),
    });
    assert.equal(r.status, status);
    if (status === 200) assert.match(r.headers.get("set-cookie"), /Secure/i);
  }
});
