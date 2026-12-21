import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID as id, randomBytes, createHash } from "node:crypto";

import multer from "multer";
import nodemailer from "nodemailer";
import Stripe from "stripe";
import { read, write, ensureDatabase } from "./db.mjs";
import { check, inventory, today, dates, risk } from "./intelligence.mjs";
const env = process.env,
  prod = !!env.VERCEL || env.NODE_ENV === "production",
  simulate = !prod || (env.DRIFT_DEMO === "1" && !env.STRIPE_SECRET),
  secret = env.JWT_SECRET || randomBytes(40).toString("hex");
const stripe = env.STRIPE_SECRET ? new Stripe(env.STRIPE_SECRET) : null;
if (prod && (!env.JWT_SECRET || secret.length < 32))
  throw Error("Configure JWT_SECRET");
if (stripe && (!env.STRIPE_WEBHOOK || !env.ORIGIN))
  throw Error("Set STRIPE_WEBHOOK and ORIGIN");
const mailer = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
function email(to, subject, text) {
  if (mailer)
    mailer
      .sendMail({ to, from: env.MAIL_FROM, subject, text })
      .catch((e) => console.error("Mail failed", e.code));
  else if (!prod) console.log("Local mail:", to, subject, text);
}
const app = express(),
  api = express.Router();
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: { "upgrade-insecure-requests": prod ? [] : null },
    },
  }),
);
if (env.TRUST_PROXY) app.set("trust proxy", Number(env.TRUST_PROXY));
if (!env.VERCEL) app.use(express.static("public"));
app.get("/", (req, res) =>
  res
    .type("html")
    .send(
      '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width,initial-scale=1" />\n    <title>Drift \u2014 Car rentals in Pakistan</title>\n    <link rel="stylesheet" href="/site.css" />\n    <link rel="icon" href="/icon.svg" />\n  </head>\n  <body>\n    <div id="root"></div>\n    <script src="/app.js"></script>\n  </body>\n</html>\n',
    ),
);
app.use(async (req, res, next) => {
  try {
    await ensureDatabase();
    next();
  } catch (e) {
    console.error("Database setup failed", e.code || e.name);
    res.status(503).json({
      error: "Check the Neon connection, empty database and admin settings.",
    });
  }
});
app.get("/api/v1/health", async (req, res) => {
  await read("SELECT 1");
  res
    .set("Cache-Control", "no-store")
    .json({ ok: true, db: "postgres", demo: simulate });
});
app.get("/api/v1/photos/:key", async (req, res) => {
  const [pic] = await read(
    "SELECT mime,content FROM photos WHERE path=?",
    req.path,
  );
  if (!pic) return res.sendStatus(404);
  res
    .type(pic.mime)
    .set("Cache-Control", "public,max-age=86400")
    .send(pic.content);
});
const audit = (q, user, action) =>
  q("INSERT INTO events VALUES(?,?,?,?)", id(), user, action, Date.now());
const one = async (q, sql, ...args) => (await q(sql, ...args))[0];
const clean = (s, n = 100) => {
  check(
    typeof s === "string" && s.trim() && s.length <= n,
    "Check text fields and length.",
  );
  return s.trim();
};
const num = (x, max) => {
  check(
    Number.isInteger(+x) && +x > 0 && +x <= max,
    "Enter valid positive numbers.",
  );
  return +x;
};
const digest = (s) => createHash("sha256").update(s).digest("hex");
const profile = ({ name, phone }) => {
  check(/^[+() 0-9-]{8,24}$/.test(phone), "Check your phone number.");
  return [clean(name), clean(phone, 24)];
};
async function password(x) {
  check(
    typeof x.password === "string" &&
      Buffer.byteLength(x.password) <= 72 &&
      /^(?=.*[a-zA-Z])(?=.*\d).{8,}$/.test(x.password) &&
      x.password === x.confirm,
    "Use matching passwords with 8+ characters including a number and a letter.",
  );
  return bcrypt.hash(x.password, 12);
}
const bookingSQL =
  "SELECT b.*,p.state,p.ref,u.email,u.name,u.phone FROM bookings b JOIN payments p ON b.id=p.bid JOIN users u ON u.id=b.uid";
function receipt(b) {
  email(
    b.email,
    "Drift receipt " + b.id,
    b.vehicle +
      " • " +
      b.pickup +
      " to " +
      b.dropoff +
      " • PKR " +
      b.amount +
      " • " +
      b.state +
      " • " +
      b.status,
  );
}
// Only a verified gateway event can settle an online payment.
app.post(
  "/api/v1/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    check(stripe, "No gateway", 404);
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"],
        env.STRIPE_WEBHOOK,
      );
    } catch {
      check(false, "Invalid signature");
    }
    const x = event.data.object;
    if (
      event.type === "checkout.session.completed" &&
      x.payment_status === "paid"
    ) {
      const b = await write(async (q) => {
        const b = await one(
          q,
          bookingSQL + " WHERE b.id=?",
          x.client_reference_id,
        );
        check(
          b && x.amount_total === b.amount * 100 && x.currency === "pkr",
          "Payment mismatch",
        );
        if (b.ref === x.payment_intent) return;
        if (b.state !== "Due" || b.status !== "Confirmed") {
          await stripe.refunds.create(
            { payment_intent: x.payment_intent },
            { idempotencyKey: "late-" + x.id },
          );
          return;
        }
        await q(
          "UPDATE payments SET state='Paid',ref=? WHERE bid=?",
          x.payment_intent,
          b.id,
        );
        return { ...b, state: "Paid" };
      });
      if (b) receipt(b);
    }
    if (event.type === "refund.updated" || event.type === "refund.created") {
      await write((q) =>
        q(
          "UPDATE payments SET state=? WHERE ref=? AND state IN ('Refund pending','Refund failed')",
          x.status === "succeeded"
            ? "Refunded"
            : x.status === "failed"
              ? "Refund failed"
              : "Refund pending",
          x.payment_intent,
        ),
      );
    }
    res.json({ ok: true });
  },
);
app.use("/api/v1", api);
api.use(
  express.json({ limit: "32kb" }),
  rateLimit({ limit: 350, windowMs: 60000 }),
  async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET")
      check(
        req.headers["x-drift"] === "1" &&
          (!req.headers.origin ||
            req.headers.origin ===
              (env.ORIGIN ||
                (prod ? "https://" : "http://") + req.headers.host)),
        "Invalid request origin",
        403,
      );
    const token =
      req.headers.cookie?.match(/(?:^|; )drift=([^;]+)/)?.[1] ||
      req.headers.authorization?.replace(/^Bearer /, "");
    let claim;
    try {
      claim = jwt.verify(token, secret, { algorithms: ["HS256"] });
    } catch {}
    if (claim)
      req.user = await one(
        read,
        "SELECT id,name,email,phone,role,rev FROM users WHERE id=? AND rev=? AND active=1",
        claim.sub,
        claim.rev,
      );
    next();
  },
);
function login(res, u) {
  res.cookie(
    "drift",
    jwt.sign({ sub: u.id, rev: u.rev, role: u.role }, secret, {
      expiresIn: "24h",
    }),
    { httpOnly: true, sameSite: "lax", secure: prod, maxAge: 86400000 },
  );
  res.json({ role: u.role });
}
function auth(req, res, next) {
  check(req.user, "Please sign in.", 401);
  next();
}
function admin(req, res, next) {
  check(req.user?.role === "admin", "Staff access required.", 403);
  next();
}
api.get("/me", (req, res) =>
  res.json({
    user: req.user || null,
    today: today(),
    gateway: !!stripe,
    demo: simulate,
  }),
);
api.use("/auth", rateLimit({ windowMs: 900000, limit: 25 }));
api.post("/auth/:action", async ({ body: x, params: { action } }, res) => {
  const address = clean(x.email, 250).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address), "Invalid email.");
  const u = await one(read, "SELECT * FROM users WHERE email=?", address);
  if (action === "register") {
    check(!u, "Email already registered.", 409);
    const hash = await password(x),
      uid = id();
    await write((q) =>
      q(
        "INSERT INTO users(id,name,phone,email,hash,role) VALUES(?,?,?,?,?,'customer')",
        uid,
        ...profile(x),
        address,
        hash,
      ),
    );
    email(address, "Welcome to Drift", "Your rental account is ready.");
    return login(res, { id: uid, rev: 0, role: "customer" });
  }
  if (action === "forgot") {
    check(
      !prod || mailer,
      "Email recovery is disabled for this demo. Use a test account.",
      503,
    );
    if (u?.active && u.role === "customer") {
      const code = randomBytes(16).toString("hex");
      await write((q) =>
        q(
          "UPDATE users SET resetHash=?,expires=? WHERE id=?",
          digest(code),
          Date.now() + 900000,
          u.id,
        ),
      );
      email(
        address,
        "Reset Drift password",
        "Your single-use code expires in 15 minutes. " + code,
      );
    }
    return res.json({});
  }
  if (action === "reset") {
    const hash = await password(x);
    await write(async (q) => {
      const a = await one(
        q,
        "SELECT id FROM users WHERE email=? AND resetHash=? AND expires>? AND active=1",
        address,
        digest(clean(x.code)),
        Date.now(),
      );
      check(a, "Invalid or expired code.");
      await q(
        "UPDATE users SET hash=?,rev=rev+1,resetHash=NULL WHERE id=?",
        hash,
        a.id,
      );
    });
    return res.json({});
  }
  check(
    ["admin", "login"].includes(action) &&
      u?.active &&
      u.role === (action === "admin" ? "admin" : "customer") &&
      (await bcrypt.compare(x.password || "", u.hash)),
    "Invalid account or password.",
    401,
  );
  login(res, u);
});
api.post("/refresh", auth, (r, s) => login(s, r.user));
api.post("/logout", async (r, s) => {
  if (r.user)
    await write((q) => q("UPDATE users SET rev=rev+1 WHERE id=?", r.user.id));
  s.clearCookie("drift").json({});
});
api.put("/profile", auth, async (r, s) => {
  await write((q) =>
    q(
      "UPDATE users SET name=?,phone=? WHERE id=?",
      ...profile(r.body),
      r.user.id,
    ),
  );
  s.json({});
});
api.get("/cars", async (r, s) =>
  s.json({
    ...(await inventory(read, r.query.pickup, r.query.dropoff, r.user?.id)),
    reviews: await read("SELECT car,stars,body FROM reviews"),
  }),
);
api.get("/flex", async (r, s) => {
  const { car, pickup, dropoff } = r.query;
  const days = dates(pickup, dropoff);
  const shift = (n) =>
    new Date(Date.parse(pickup) + n * 86400000).toISOString().slice(0, 10);
  const offers = await Promise.all(
    Array.from({ length: 7 }, async (_, i) => {
      const start = shift(i + 1),
        end = shift(i + days + 1);
      const { cars } = await inventory(read, start, end, null, false);
      const c = cars.find((a) => a.id === car && a.free);
      return c ? { start, end, total: c.price * days } : null;
    }),
  );
  s.json(
    offers
      .filter(Boolean)
      .sort((a, b) => a.total - b.total)
      .slice(0, 3),
  );
});
api.post("/visit", auth, async (r, s) => {
  const car = clean(r.body.car, 40),
    uid = r.user.id;
  await write(async (q) => {
    check(await one(q, "SELECT id FROM cars WHERE id=?", car), "Car not found");
    if (await one(q, "SELECT hits FROM visits WHERE uid=? AND car=?", uid, car))
      await q("UPDATE visits SET hits=hits+1 WHERE uid=? AND car=?", uid, car);
    else await q("INSERT INTO visits VALUES(?,?,1)", uid, car);
  });
  s.json({});
});
api.get("/trips", auth, async (r, s) =>
  s.json(
    await read(
      "SELECT b.id,vehicle,city,pickup,dropoff,amount,status,inspection,returned,car,state FROM bookings b JOIN payments p ON p.bid=b.id WHERE uid=? ORDER BY created DESC",
      r.user.id,
    ),
  ),
);
api.post("/trips", auth, async ({ body: x, user }, res) => {
  check(user.role === "customer", "Use a customer account.");
  const { pickup, dropoff, car } = x,
    uid = user.id;
  const b = await write(async (q) => {
    const { cars, days } = await inventory(q, pickup, dropoff, uid, false);
    const c = cars.find((c) => c.id === car);
    check(c?.free, "Vehicle unavailable. Refresh your dates.", 409);
    const amount = c.price * days;
    check(
      amount === x.amount,
      "Price changed. Refresh before confirming.",
      409,
    );
    const { risk: score, reason } = await risk(q, uid, days, amount);
    const status = score >= 70 ? "Review" : "Confirmed",
      bid = id();
    await q(
      "INSERT INTO bookings VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      bid,
      uid,
      car,
      c.name,
      c.city,
      pickup,
      dropoff,
      amount,
      status,
      score,
      reason,
      Date.now(),
      null,
      null,
    );
    await q("INSERT INTO payments(bid,state) VALUES(?,'Due')", bid);
    await audit(q, uid, status + " " + bid);
    return { id: bid, status };
  });
  email(
    user.email,
    "Drift reservation " + b.status,
    b.id + " • " + pickup + " to " + dropoff,
  );
  res.json(b);
});
api.post("/trips/:id/pay", auth, async (r, s) => {
  const b = await one(
    read,
    bookingSQL + " WHERE b.id=? AND uid=?",
    r.params.id,
    r.user.id,
  );
  check(b?.status === "Confirmed" && b.state === "Due", "Payment unavailable.");
  if (r.body.demo && simulate) {
    await write(async (q) => {
      const t = await one(q, bookingSQL + " WHERE b.id=?", b.id);
      check(t.status === "Confirmed" && t.state === "Due", "Already processed");
      await q("UPDATE payments SET state='Demo paid' WHERE bid=?", b.id);
    });
    receipt({ ...b, state: "Demo paid" });
    return s.json({});
  }
  check(stripe, "Online payments unavailable.");
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      client_reference_id: b.id,
      customer_email: b.email,
      line_items: [
        {
          price_data: {
            currency: "pkr",
            unit_amount: b.amount * 100,
            product_data: { name: b.vehicle },
          },
          quantity: 1,
        },
      ],
      success_url: env.ORIGIN + "/#trips",
      cancel_url: env.ORIGIN + "/#trips",
    },
    { idempotencyKey: b.id + "-" + Math.floor(Date.now() / 1800000) },
  );
  s.json({ url: session.url });
});
api.post(
  "/trips/:id/:action",
  auth,
  async ({ params: { id: bid, action }, user, body: x }, res) => {
    const staff = user.role === "admin";
    const changed = await write(async (q) => {
      const b = await one(q, bookingSQL + " WHERE b.id=?", bid);
      check(b && (staff || b.uid === user.id), "Trip not found.", 404);
      const log = () => audit(q, user.id, action + " " + bid);
      let status = b.status,
        state = b.state;
      if (action === "review" && !staff && status === "Completed") {
        check(
          !(await one(q, "SELECT bid FROM reviews WHERE bid=?", bid)),
          "Already reviewed.",
        );
        await q(
          "INSERT INTO reviews VALUES(?,?,?,?)",
          bid,
          b.car,
          num(x.stars, 5),
          clean(x.body, 500),
        );
        return;
      } else if (
        action === "cancel" &&
        ["Review", "Confirmed"].includes(status) &&
        (staff || b.pickup > today())
      ) {
        status = "Cancelled";
        if (state === "Paid") {
          const refund = await stripe.refunds.create(
            { payment_intent: b.ref },
            { idempotencyKey: "cancel-" + bid },
          );
          state = refund.status === "succeeded" ? "Refunded" : "Refund pending";
        } else state = state === "Demo paid" ? "Demo refunded" : "Void";
      } else if (staff && action === "approve" && status === "Review")
        status = "Confirmed";
      else if (staff && action === "fraud" && status === "Review") {
        await q("UPDATE users SET active=0,rev=rev+1 WHERE id=?", b.uid);
        status = "Cancelled";
        state = "Void";
      } else if (staff && ["pickup", "return"].includes(action)) {
        const start = action === "pickup";
        check(
          start
            ? status === "Confirmed" &&
                today() >= b.pickup &&
                today() < b.dropoff
            : status === "Active",
          "Check rental dates and status.",
        );
        if (start) {
          check(
            !(await one(
              q,
              "SELECT id FROM bookings WHERE car=? AND status='Active'",
              b.car,
            )),
            "Previous rental still active.",
          );
          check(x.verified, "Verify licence and identity before handover.");
          if (state === "Due") {
            check(x.cash, "Collect payment before pickup.");
            state = "Cash paid";
          }
        }
        const km = num(x.km, 9999999);
        check(
          start || km >= JSON.parse(b.inspection).km,
          "Mileage cannot decrease.",
        );
        const report = JSON.stringify({
          km,
          fuel: num(x.fuel, 100),
          notes: clean(x.notes, 600),
          stamp: today(),
        });
        await q(
          "UPDATE bookings SET " +
            (start ? "inspection" : "returned") +
            "=? WHERE id=?",
          report,
          bid,
        );
        status = start ? "Active" : "Completed";
      } else
        check(
          false,
          "This action is unavailable for the current status or date.",
          409,
        );
      await q("UPDATE bookings SET status=? WHERE id=?", status, bid);
      await q("UPDATE payments SET state=? WHERE bid=?", state, bid);
      await log();
      return { ...b, status, state };
    });
    if (changed) receipt(changed);
    res.json({});
  },
);
api.use("/admin", admin);
api.get("/admin", async (r, s) =>
  s.json({
    fleet: await read("SELECT * FROM cars WHERE status!='Archived'"),
    users: await read(
      "SELECT id,name,phone,email,active FROM users WHERE role='customer'",
    ),
    bookings: await read(bookingSQL + " ORDER BY created DESC"),
    events: await read("SELECT * FROM events ORDER BY stamp DESC LIMIT 80"),
  }),
);
api.post("/admin/users/:id", async (r, s) => {
  const uid = r.params.id,
    action = r.body.action;
  await write(async (q) => {
    check(
      await one(q, "SELECT id FROM users WHERE role='customer' AND id=?", uid),
      "Unknown customer.",
    );
    if (action === "Delete") {
      check(
        !(await one(
          q,
          "SELECT id FROM bookings WHERE uid=? AND status NOT IN ('Cancelled','Completed')",
          uid,
        )),
        "Close all trips first.",
      );
      await q(
        "UPDATE users SET name='Removed',role='removed',email=?,phone='',hash='',active=0,rev=rev+1,resetHash=NULL WHERE id=?",
        id() + "@removed.invalid",
        uid,
      );
      await q("DELETE FROM visits WHERE uid=?", uid);
    } else {
      check(["Enable", "Disable"].includes(action), "Unknown action.");
      await q(
        "UPDATE users SET active=?,rev=rev+1 WHERE id=?",
        action === "Enable" ? 1 : 0,
        uid,
      );
    }
    await audit(q, r.user.id, action + " customer " + uid);
  });
  s.json({});
});
const upload = multer({ limits: { fileSize: 3000000, files: 5 } });
api.post("/admin/cars", upload.array("photo", 5), async (r, s) => {
  check(
    (r.files || []).reduce((n, f) => n + f.size, 0) <= 4000000,
    "Use up to 4 MB in total.",
  );
  const x = r.body,
    cid = x.id || id();
  let image;
  const images = [];
  for (const f of r.files || []) {
    const hex = f.buffer.subarray(0, 8).toString("hex");
    const ext = hex.startsWith("ffd8ff")
      ? "jpg"
      : hex === "89504e470d0a1a0a"
        ? "png"
        : null;
    check(ext, "Choose a JPEG or PNG under 3 MB.");
    image = "/api/v1/photos/" + id() + "." + ext;

    images.push(image);
  }
  await write(async (q) => {
    const old = await one(q, "SELECT * FROM cars WHERE id=?", cid);
    check(old || (!x.id && image), "New cars need a photo.");
    check(
      ["Available", "Maintenance", "Archived"].includes(x.status),
      "Invalid status.",
    );
    if (
      old &&
      (x.status !== "Available" || old.name !== x.name || old.city !== x.city)
    )
      check(
        !(await one(
          q,
          "SELECT id FROM bookings WHERE car=? AND status NOT IN ('Cancelled','Completed')",
          cid,
        )),
        "Close open reservations before moving or withdrawing a vehicle.",
      );
    const args = [
      clean(x.name),
      clean(x.category, 30),
      num(x.rate, 1000000),
      num(x.seats, 30),
      num(x.eff, 120),
      clean(x.gear, 20),
      clean(x.city, 70),
      images.length ? images.join(",") : old.image,
      x.status,
      clean(x.fuel, 18),
      num(x.yr, 2100),
    ];
    if (old)
      await q(
        "UPDATE cars SET name=?,category=?,rate=?,seats=?,eff=?,gear=?,city=?,image=?,status=?,fuel=?,yr=? WHERE id=?",
        ...args,
        cid,
      );
    else
      await q("INSERT INTO cars VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", cid, ...args);
    if (images.length || x.status === "Archived") {
      for (const path of old?.image.split(",") || [])
        await q("DELETE FROM photos WHERE path=?", path);
      if (x.status !== "Archived")
        for (const [i, path] of images.entries())
          await q(
            "INSERT INTO photos VALUES(?,?,?)",
            path,
            path.endsWith(".jpg") ? "image/jpeg" : "image/png",
            r.files[i].buffer,
          );
    }
    await audit(q, r.user.id, x.status + " • " + x.name);
  });
  s.json({});
});
app.use((e, r, s, next) => {
  if (!e.status) console.error(e.message);
  s.status(e.status || 400).json({
    error:
      e.status && e.status < 500
        ? e.message
        : e.code === "LIMIT_FILE_SIZE"
          ? "Photo exceeds 3 MB."
          : "Could not complete request. Check your input or contact staff.",
  });
});
export default app;
