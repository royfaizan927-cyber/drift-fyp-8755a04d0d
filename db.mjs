import pg from "pg";
import bcrypt from "bcryptjs";
import { readFileSync } from "node:fs";
const env = process.env;
const url = new URL(env.DATABASE_URL);
if (
  env.VERCEL &&
  (!url.hostname.endsWith(".neon.tech") || !url.username || !url.password)
)
  throw Error("Use a Neon database URL");
const local = ["localhost", "127.0.0.1"].includes(url.hostname) && !env.VERCEL;
const binding = url.searchParams.get("channel_binding") === "require";
url.search = "";
const pool = new pg.Pool({
  connectionString: url.href,
  ssl: local ? false : { rejectUnauthorized: true },
  enableChannelBinding: binding,
  max: 3,
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 12000,
  allowExitOnIdle: true,
});
pool.on("error", (err) =>
  console.error("Postgres connection closed", err.code),
);
const sql = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const query =
  (client) =>
  async (statement, ...values) => {
    let n = 0;
    const result = await client.query(
      statement.replace(/\?/g, () => "$" + ++n),
      values,
    );
    for (const row of result.rows)
      for (const key of ["created", "stamp", "expires"])
        if (row[key] != null) row[key] = Number(row[key]);
    return result.rows;
  };
export const read = query(pool);
async function transaction(fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
// Transaction-scoped database lock covers competing serverless instances.
export const write = (fn) =>
  transaction(async (c) => {
    await c.query("SELECT id FROM gates WHERE id=1 FOR UPDATE");
    return fn(query(c));
  });
const exists = async (c) =>
  (await c.query("SELECT to_regclass('public.drift_setup_v1') AS t")).rows[0].t;
async function initialize() {
  if (await exists(pool)) return;
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(94651301)");
    if (await exists(c)) return;
    const clash = await c.query(
      "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('users','gates','bookings','cars','payments','events','visits','reviews','photos')",
    );
    if (clash.rowCount) throw Error("Drift needs a fresh database");
    await c.query(sql);
    const read = query(c);
    await read("INSERT INTO gates VALUES(1)");
    const pass = env.ADMIN_PASSWORD;
    if (!pass || pass.length < 12 || Buffer.byteLength(pass) > 72)
      throw Error("Set ADMIN_PASSWORD (12-72 bytes)");
    await read(
      "INSERT INTO users(id,name,email,phone,hash,role) VALUES(?,?,?,?,?, 'admin')",
      "owner",
      "Fleet manager",
      (env.ADMIN_EMAIL || "admin@drift.local").toLowerCase(),
      "",
      await bcrypt.hash(pass, 12),
    );
    if (!(await read("SELECT id FROM cars")).length && env.SEED !== "false") {
      const cars = [
        ["Ford Expedition", "SUV", 18500, 7, 8, 153347, "Bahawalpur"],
        ["BMW 3 Series", "Sedan", 14500, 5, 13, 155521, "Bahawalpur"],
        ["Fiat 500", "Economy", 4500, 4, 18, 154931, "Bahawalpur"],
        ["Hyundai Accent", "Economy", 5800, 5, 16, 161976, "Lahore"],
        ["Porsche Panamera", "Luxury", 32000, 4, 9, 150337, "Lahore"],
        ["Mercedes AMG GT", "Luxury", 39500, 2, 8, 161884, "Islamabad"],
        ["Chevrolet Camaro", "Sport", 25000, 4, 9, 155251, "Bahawalpur"],
        ["Audi Q series", "SUV", 19000, 5, 10, 160666, "Islamabad"],
        ["Mercedes AMG", "Sport", 34500, 2, 8, 160555, "Lahore"],
      ];
      for (let [name, category, rate, seats, eff, image, city] of cars)
        await read(
          "INSERT INTO cars VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
          String(image),
          name,
          category,
          rate,
          seats,
          eff,
          "Automatic",
          city,
          "/" + image + ".jpg",
          "Available",
          "Petrol",
          2023,
        );
    }

    await read("INSERT INTO drift_setup_v1 VALUES(1)");
  });
}
let ready;
export const ensureDatabase = () =>
  (ready ??= initialize().catch((e) => {
    ready = undefined;
    throw e;
  }));
