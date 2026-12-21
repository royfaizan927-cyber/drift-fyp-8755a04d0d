import React, { useEffect, useState as state, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowLeft,
  MapPin,
  CalendarDays,
  Heart,
  UserRound,
  Users,
  Fuel,
  Settings2,
  SlidersHorizontal,
  Search,
  Menu,
  X,
  Sparkles,
  GitCompareArrows,
  CarFront,
  Check,
  ChevronRight,
  Route,
  ShieldCheck,
  Star,
  Printer,
} from "lucide-react";
import { Admin, Trips } from "./operations";
export const money = (n) => "PKR " + Math.round(n).toLocaleString("en-US");
export async function api(path, body, method) {
  const multipart = body instanceof FormData;
  const r = await fetch("/api/v1/" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: {
      "X-Drift": "1",
      ...(multipart ? {} : { "Content-Type": "application/json" }),
    },
    body: multipart ? body : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ error: "Please try again later." }));
  if (!r.ok) throw Error(j.error);
  return j;
}
export const fields = (e) => Object.fromEntries(new FormData(e.currentTarget));
export function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input required {...props} />
    </label>
  );
}
const shift = (date, n) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
const day = new Date(Date.now() + 18000000).toISOString().slice(0, 10);
const uniq = (a) => [...new Set(a)];
const slides = ["153347", "155251", "150337"];
function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="between">
        <h2>{title}</h2>
        <button className="round" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Account({ mode, set, run, done, user }) {
  const [address, email] = state("");
  const signup = mode === "register",
    profile = mode === "profile",
    forgot = mode === "forgot",
    reset = mode === "reset";
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const x = fields(e);
        run(async () => {
          const result = await api(
            profile ? "profile" : "auth/" + mode,
            x,
            profile ? "PUT" : "POST",
          );
          if (forgot) return set("reset");
          if (reset) return set("login");
          await done(result.role);
        });
      }}
    >
      {(signup || profile) && (
        <>
          <Field label="Full name" name="name" defaultValue={user?.name} />
          <Field
            label="Phone number"
            name="phone"
            type="tel"
            defaultValue={user?.phone}
          />
        </>
      )}
      {!profile && (
        <Field
          label="Email address"
          name="email"
          type="email"
          value={address}
          onChange={(e) => email(e.target.value)}
        />
      )}
      {reset && (
        <>
          <p>If registered, check your email for a code.</p>
          <Field label="Reset code" name="code" />
        </>
      )}
      {!profile && !forgot && (
        <Field
          label="Password"
          type="password"
          name="password"
          placeholder="8+ characters with letters and numbers"
        />
      )}
      {(signup || reset) && (
        <Field label="Confirm password" name="confirm" type="password" />
      )}
      <button className="primary">
        {{
          register: "Create account",
          profile: "Save changes",
          forgot: "Send code",
          reset: "Reset password",
        }[mode] || "Sign in"}{" "}
        <ArrowRight />
      </button>
      {mode === "login" ? (
        <div className="between">
          <button type="button" onClick={() => set("register")}>
            Create account
          </button>
          <button type="button" onClick={() => set("forgot")}>
            Forgot password?
          </button>
        </div>
      ) : (
        !profile && (
          <button type="button" onClick={() => set("login")}>
            Customer sign in
          </button>
        )
      )}
      {profile && (
        <button
          type="button"
          onClick={() =>
            run(async () => {
              await api("logout", {});
              location.replace("/");
            })
          }
        >
          Sign out
        </button>
      )}
    </form>
  );
}
function App() {
  const [photo, setPhoto] = state(0),
    [offers, setOffers] = state(null);
  const [me, setMe] = state({}),
    [page, go] = state(
      location.hash === "#admin"
        ? "admin"
        : location.hash === "#trips"
          ? "trips"
          : "home",
    ),
    [modal, show] = state(""),
    [menu, toggle] = state(false),
    [slide, move] = state(0);
  const [pickup, start] = state(shift(day, 1)),
    [dropoff, end] = state(shift(day, 4)),
    [city, place] = state(""),
    [data, load] = state({ cars: [], reviews: [], days: 3 }),
    [trips, history] = state([]),
    [version, bump] = state(0);
  const [cat, category] = state("All cars"),
    [search, query] = state(""),
    [budget, limit] = state(""),
    [sort, order] = state("Recommended"),
    [pax, seat] = state(1),
    [km, distance] = state(250),
    [petrol, price] = state(260),
    [low, min] = state("");
  const [saved, save] = state(JSON.parse(localStorage.savedDrift || "[]")),
    [compare, pick] = state([]),
    [selected, select] = state(""),
    [error, warn] = state(""),
    [busy, wait] = state(false),
    [ready, loaded] = state(false);
  useEffect(() => setOffers(null), [pickup, dropoff, selected]);
  const user = me.user,
    staff = user?.role === "admin",
    cars = data.cars,
    c = cars.find((a) => a.id === selected),
    days = data.days,
    ref = useRef();
  const refresh = () => bump((n) => n + 1);
  const run = async (fn) => {
    warn("");
    wait(true);
    try {
      await fn();
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  };
  const open = (m) => {
    warn("");
    show(m);
    toggle(false);
  };
  const nav = (p) => {
    go(p);
    open("");
    window.history.replaceState(null, "", p === "home" ? "/" : "/#" + p);
    window.scrollTo(0, 0);
    refresh();
  };
  useEffect(() => {
    api("me")
      .then((x) => {
        setMe(x);
        if (page === "admin" && x.user?.role !== "admin") open("admin");
        if (page === "trips" && !x.user) open("login");
      })
      .catch((e) => warn(e.message));
  }, []);
  useEffect(() => {
    let active = true;
    loaded(false);
    if (!pickup || !dropoff || pickup >= dropoff) return;
    api("cars?" + new URLSearchParams({ pickup, dropoff }))
      .then((x) => {
        if (active) {
          load(x);
          loaded(true);
        }
      })
      .catch((e) => active && warn(e.message));
    return () => {
      active = false;
    };
  }, [pickup, dropoff, version, user?.id]);
  useEffect(() => {
    if (user && !staff && page === "trips") {
      const update = () =>
        api("trips")
          .then(history)
          .catch((e) => warn(e.message));
      update();
      const t = setInterval(update, 12000);
      return () => clearInterval(t);
    }
  }, [user?.id, page, version]);
  const detail = (a) => {
    setPhoto(0);
    select(a.id);
    open("detail");
    if (user && !staff) api("visit", { car: a.id }).catch(() => {});
  };
  const fav = (a) => {
    let n = saved.includes(a.id)
      ? saved.filter((i) => i !== a.id)
      : [...saved, a.id];
    save(n);
    localStorage.savedDrift = JSON.stringify(n);
  };
  const reset = () => {
    category("All cars");
    place("");
    limit("");
    min("");
    seat(1);
    query("");
    order("Recommended");
  };
  const total = (a) => a.price * days + Math.round((km / a.eff) * petrol);
  const visible = cars
    .filter(
      (a) =>
        (page !== "saved" || saved.includes(a.id)) &&
        (!city || city === a.city) &&
        (cat === "All cars" || cat === a.category) &&
        a.name.toLowerCase().includes(search.toLowerCase()) &&
        a.seats >= pax &&
        (!budget || a.price <= budget) &&
        a.price >= low,
    )
    .sort(
      (a, b) =>
        b.free - a.free ||
        (sort === "Trip cost"
          ? total(a) - total(b)
          : sort === "Lowest price"
            ? a.price - b.price
            : sort === "Most seats"
              ? b.seats - a.seats
              : 0),
    );
  const dateInputs = (
    <>
      <label>
        <CalendarDays />
        Pick-up date
        <input
          type="date"
          value={pickup}
          min={day}
          onChange={(e) => {
            let v = e.target.value;
            start(v);
            if (v && v >= dropoff) end(shift(v, 1));
          }}
          required
        />
      </label>
      <label>
        <CalendarDays />
        Return date
        <input
          type="date"
          min={pickup ? shift(pickup, 1) : day}
          value={dropoff}
          onChange={(e) => end(e.target.value)}
          required
        />
      </label>
    </>
  );
  const fleet = () => {
    if (page !== "home") nav("home");
    setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth" }), 80);
  };
  const names = {
    login: "Welcome back",
    register: "Create your account",
    admin: "Staff sign in",
    forgot: "Recover account",
    reset: "Choose a password",
    profile: "My account",
    detail: c?.name,
    filters: "Filter cars",
    planner: "Trip cost planner",
    compare: "Compare cars",
    confirm: "Confirm reservation",
    help: "How it works",
  };
  const banner = (
    <div className="alert" role="alert">
      {error}
      <button aria-label="Dismiss" onClick={() => warn("")}>
        <X />
      </button>
    </div>
  );
  return (
    <>
      {me.demo && (
        <div className="bg-slate-900 text-white text-center text-xs py-2 px-3">
          University demo · Use test details only. No real bookings or charges.
        </div>
      )}
      <header className="wrap between">
        <button
          className="brand"
          onClick={() => {
            reset();
            nav("home");
          }}
        >
          <img src="/icon.svg" />
          Drift
        </button>
        <nav className={menu ? "expanded" : ""}>
          <button
            className={page === "home" ? "on" : ""}
            onClick={() => nav("home")}
          >
            Explore
          </button>
          <button onClick={() => open("planner")}>Trip planner</button>
          <button
            className={page === "trips" ? "on" : ""}
            onClick={() =>
              nav(staff ? "admin" : "trips") || (!user && open("login"))
            }
          >
            {staff ? "Dashboard" : "My trips"}
          </button>
          <button onClick={() => open("help")}>How it works</button>
        </nav>
        <div className="row">
          <button
            className="round"
            aria-label="Saved cars"
            onClick={() => {
              reset();
              nav("saved");
            }}
          >
            <Heart fill={saved.length ? "#ff632e" : "none"} />
          </button>
          <button
            className="dark"
            onClick={() => open(user ? "profile" : "login")}
          >
            <UserRound />
            {staff
              ? "Account"
              : user
                ? user.name.split(" ")[0].slice(0, 12)
                : "Sign in"}
          </button>
          <button
            className="hamburger"
            aria-label="Menu"
            onClick={() => toggle(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      {error && !modal && banner}
      {page === "admin" && staff ? (
        <Admin {...{ run, version, refresh }} />
      ) : page === "trips" && user ? (
        <Trips {...{ run, refresh, trips, me }} />
      ) : (
        <>
          {page === "home" && (
            <section className="hero">
              <img src={"/" + slides[slide] + ".jpg"} alt="" key={slide} />
              <div className="overlay"></div>
              <div className="wrap heroText">
                <div className="eyebrow">
                  <i /> CAR RENTAL IN PAKISTAN
                </div>
                <h1>
                  Your next drive,
                  <br />
                  made simple<span>.</span>
                </h1>
                <p>Compare cars, plan your trip and book in minutes.</p>
                <div className="slides row">
                  <button
                    className="round"
                    aria-label="Previous photo"
                    onClick={() => move((slide + 2) % 3)}
                  >
                    <ArrowLeft />
                  </button>
                  <button
                    className="round"
                    aria-label="Next photo"
                    onClick={() => move((slide + 1) % 3)}
                  >
                    <ArrowRight />
                  </button>
                </div>
              </div>
            </section>
          )}
          <main className="wrap">
            <form
              className={"searchbar " + (page === "home" ? "lift" : "")}
              onSubmit={(e) => {
                e.preventDefault();
                warn("");
                refresh();
                ref.current?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <label>
                <MapPin />
                Pick-up location
                <select value={city} onChange={(e) => place(e.target.value)}>
                  <option value="">All locations</option>
                  {uniq(cars.map((a) => a.city)).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {dateInputs}
              <button className="primary">
                <Search />
                Search cars
              </button>
            </form>
            <section ref={ref} className="fleet">
              <div className="between">
                <h2>{page === "saved" ? "Saved cars" : "Explore our fleet"}</h2>
                <button className="link" onClick={() => open("planner")}>
                  <Sparkles />
                  Trip cost planner <ChevronRight />
                </button>
              </div>
              <div className="between controls">
                <div className="tabs">
                  {[
                    "All cars",
                    ...uniq(cars.map((a) => a.category)).sort(),
                  ].map((t) => (
                    <button
                      className={t === cat ? "dark" : ""}
                      key={t}
                      onClick={() => category(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button className="outline" onClick={() => open("filters")}>
                  <SlidersHorizontal />
                  Filters
                  {search || budget || low || pax > 1 || sort !== "Recommended"
                    ? " •"
                    : ""}
                </button>
              </div>
              {!ready ? (
                <p>Check your dates for availability.</p>
              ) : !visible.length ? (
                <div className="panel">
                  <p>
                    {page === "saved" && !saved.length
                      ? "Tap the heart on a car to save it here."
                      : "No cars match your filters."}
                  </p>
                  <button
                    onClick={() => {
                      reset();
                      nav("home");
                    }}
                  >
                    Browse all cars <ArrowRight />
                  </button>
                </div>
              ) : (
                <div className="cards">
                  {visible.map((a, i) => (
                    <article key={a.id}>
                      <div className="photo">
                        <button className="cover" onClick={() => detail(a)}>
                          <img src={a.image.split(",")[0]} alt={a.name} />
                        </button>
                        <button
                          className="round"
                          aria-label={"Save " + a.name}
                          onClick={() => fav(a)}
                        >
                          <Heart
                            fill={saved.includes(a.id) ? "#ff6029" : "none"}
                          />
                        </button>
                        {!a.free ? (
                          <b>Booked</b>
                        ) : i < 3 && sort === "Recommended" ? (
                          <b>
                            <Sparkles />{" "}
                            {data.mode === "Similar drivers"
                              ? "For you"
                              : data.mode === "Fleet picks"
                                ? "Fleet pick"
                                : "Popular"}
                          </b>
                        ) : null}
                      </div>
                      <div className="pad">
                        <div className="between">
                          <small>
                            {a.category} · {a.yr}
                          </small>
                          <small>
                            <MapPin />
                            {a.city}
                          </small>
                        </div>
                        <h3>
                          <button onClick={() => detail(a)}>{a.name}</button>
                        </h3>
                        <div className="spec">
                          <span>
                            <Users />
                            {a.seats} seats
                          </span>
                          <span>
                            <Settings2 />
                            {a.gear}
                          </span>
                          <span>
                            <Fuel />
                            {a.eff} km/L
                          </span>
                        </div>
                        {sort === "Trip cost" && (
                          <p>With fuel ≈ {money(total(a))}</p>
                        )}
                        <div className="between bottom">
                          <div>
                            <strong>{money(a.price)}</strong> / day
                          </div>
                          <button
                            className="round"
                            aria-label={"View " + a.name}
                            onClick={() => detail(a)}
                          >
                            <ArrowRight />
                          </button>
                        </div>
                        <button
                          className="muted"
                          onClick={() =>
                            compare.includes(a.id)
                              ? pick(compare.filter((v) => v !== a.id))
                              : compare.length < 3
                                ? pick([...compare, a.id])
                                : open("compare")
                          }
                        >
                          {compare.includes(a.id) ? (
                            <Check />
                          ) : (
                            <GitCompareArrows />
                          )}{" "}
                          Compare
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </main>
          {!!compare.length && (
            <div className="dock">
              <button onClick={() => open("compare")}>
                Compare ({compare.length}/3) <ArrowRight />
              </button>
              <button aria-label="Clear comparison" onClick={() => pick([])}>
                <X />
              </button>
            </div>
          )}
        </>
      )}
      <footer className="wrap between">
        <span>Drift · Pakistan · PKR</span>
        <button
          onClick={() => {
            if (user && !staff) return open("profile");
            nav("admin");
            if (!staff) open("admin");
          }}
        >
          <ShieldCheck /> Staff portal
        </button>
      </footer>
      {modal && (
        <Modal title={names[modal]} close={() => open("")}>
          {error && banner}
          {[
            "login",
            "admin",
            "register",
            "profile",
            "forgot",
            "reset",
          ].includes(modal) && (
            <Account
              mode={modal}
              user={user}
              set={open}
              run={run}
              done={async (role) => {
                const x = await api("me");
                setMe(x);
                if (role === "admin") nav("admin");
                else if (selected && c && modal !== "profile") open("detail");
                else nav(page === "admin" ? "home" : page);
              }}
            />
          )}
          {modal === "filters" && (
            <div className="stack">
              <Field
                label="Brand or model"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
              <div className="pair">
                <Field
                  label="Min PKR / day"
                  type="number"
                  value={low}
                  onChange={(e) => min(e.target.value)}
                />
                <Field
                  label="Max PKR / day"
                  type="number"
                  value={budget}
                  onChange={(e) => limit(e.target.value)}
                />
              </div>
              <label>
                Sort by
                <select value={sort} onChange={(e) => order(e.target.value)}>
                  {[
                    "Recommended",
                    "Lowest price",
                    "Trip cost",
                    "Most seats",
                  ].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <button className="primary" onClick={() => open("")}>
                Show {visible.length} cars
              </button>
              <button onClick={reset}>Reset filters</button>
            </div>
          )}
          {modal === "planner" && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                order("Trip cost");
                open("");
                fleet();
              }}
            >
              <p>
                Rank rentals by the cost of the entire journey, including
                estimated fuel. Adjust the example fuel price for your trip.
              </p>
              <div className="pair">{dateInputs}</div>
              <Field
                label="Round trip distance (km)"
                type="number"
                min="1"
                value={km}
                onChange={(e) => distance(e.target.value)}
              />
              <div className="pair">
                <Field
                  label="Fuel price (PKR/L)"
                  type="number"
                  min="1"
                  value={petrol}
                  onChange={(e) => price(e.target.value)}
                />
                <Field
                  label="Travellers"
                  type="number"
                  min="1"
                  value={pax}
                  onChange={(e) => seat(e.target.value)}
                />
              </div>
              {visible.some((a) => a.free) && ready && (
                <div className="note">
                  Lowest estimate for {days} days ·{" "}
                  {money(Math.min(...visible.filter((a) => a.free).map(total)))}
                </div>
              )}
              <button className="primary">
                <Route />
                Rank by trip cost
              </button>
            </form>
          )}
          {modal === "compare" && (
            <div className="stack">
              {cars
                .filter((a) => compare.includes(a.id))
                .map((a) => (
                  <div className="panel" key={a.id}>
                    <button onClick={() => detail(a)}>
                      {a.name} <ArrowRight />
                    </button>
                    <p>
                      {a.city} · {a.seats} seats · {a.eff} km/L ·{" "}
                      {a.free ? "Available" : "Booked"}
                    </p>
                    Rental {money(a.price * days)} · With fuel {money(total(a))}
                  </div>
                ))}
              <p>
                Estimates assume {km} km and PKR {petrol}/L.
              </p>
              <button
                onClick={() => {
                  pick([]);
                  open("");
                }}
              >
                Clear comparison
              </button>
            </div>
          )}
          {modal === "help" && (
            <div className="stack">
              <h3>1. Find a car</h3>Choose dates and a pickup city. Rentals run
              from noon to noon, Pakistan time.<h3>2. Reserve and pay</h3>Sign
              in and confirm your rate. Pay at pickup or use checkout when
              available. Cancel before the pickup date for a full refund.
              <h3>3. Collect and return</h3>Confirm the branch address with the
              operator. Bring your original licence and ID. Check the mileage,
              fuel and condition report in My trips.
            </div>
          )}
          {modal === "detail" && c && (
            <div className="stack">
              <img
                className="detail"
                src={c.image.split(",")[photo]}
                alt={c.name}
              />
              {c.image.includes(",") && (
                <div className="row">
                  {c.image.split(",").map((v, i) => (
                    <button
                      key={v}
                      aria-label={"Photo " + (i + 1)}
                      onClick={() => setPhoto(i)}
                    >
                      <img
                        src={v}
                        className="w-16 h-12 object-cover rounded-lg"
                      />
                    </button>
                  ))}
                </div>
              )}
              <b>
                {c.city} · {c.yr} · {c.category} · {c.gear} · {c.seats} seats ·{" "}
                {c.fuel}
              </b>
              <div className="pair">{dateInputs}</div>
              <div className="calendar">
                {Array.from({ length: 14 }, (_, i) => {
                  const d = shift(day, i),
                    blocked = c.blocks.some(
                      (b) => d >= b.pickup && d < b.dropoff,
                    );
                  return (
                    <button
                      key={d}
                      disabled={blocked}
                      title={d}
                      className={d >= pickup && d < dropoff ? "chosen" : ""}
                      onClick={() => {
                        start(d);
                        end(shift(d, days));
                      }}
                    >
                      {d.slice(8)}
                      <small>
                        {new Date(d).toLocaleDateString("en", {
                          month: "short",
                          timeZone: "UTC",
                        })}
                      </small>
                    </button>
                  );
                })}
              </div>
              <small>
                Next 14 days · Struck dates are booked. Pick a start date to
                move your trip.
              </small>
              <button
                className="outline"
                disabled={busy || !ready}
                onClick={() =>
                  run(async () =>
                    setOffers(
                      await api(
                        "flex?" +
                          new URLSearchParams({ pickup, dropoff, car: c.id }),
                      ),
                    ),
                  )
                }
              >
                <Sparkles />
                Find better dates
              </button>
              {offers && (
                <div className="stack">
                  <small>Best available starts over the next seven days</small>
                  {offers.length ? (
                    offers.map((v) => (
                      <button
                        className="panel between"
                        key={v.start}
                        onClick={() => {
                          start(v.start);
                          end(v.end);
                        }}
                      >
                        <div>
                          {v.start} → {v.end}
                          <small>
                            {v.total < c.price * days
                              ? "Save " + money(c.price * days - v.total)
                              : "Same duration"}
                          </small>
                        </div>
                        {money(v.total)}
                      </button>
                    ))
                  ) : (
                    <p>No open dates this week.</p>
                  )}
                </div>
              )}
              <div className="note">
                {data.mode} · Base {money(c.rate)}/day. Adjusted for pickup
                season, weekends, demand and stays of 7+ days.
              </div>
              <div className="between">
                {money(c.price)} × {days} days{" "}
                <strong>{money(c.price * days)}</strong>
              </div>
              <button
                disabled={!ready || !c.free || staff}
                className="primary"
                onClick={() => open(user ? "confirm" : "login")}
              >
                {staff
                  ? "Customer account required"
                  : !c.free
                    ? "Choose different dates"
                    : user
                      ? "Review reservation"
                      : "Sign in to book"}{" "}
                <ArrowRight />
              </button>
              <h3>Verified rental reviews</h3>
              {data.reviews
                .filter((v) => v.car === c.id)
                .map((v, i) => (
                  <p key={i}>
                    <Star />
                    {v.stars}/5 · {v.body}
                  </p>
                ))}
              {!data.reviews.some((v) => v.car === c.id) && (
                <p>No reviews yet.</p>
              )}
            </div>
          )}
          {modal === "confirm" && c && (
            <div className="stack">
              <h3>
                {c.name} · {c.city}
              </h3>
              {pickup} → {dropoff} · Noon PKT
              <strong>
                {money(c.price * days)} for {days} days
              </strong>
              <p>
                Fuel excluded. Pay at pickup or use available payment options in
                My trips. Free cancellation before {pickup}. Bring your ID and
                driving licence.
              </p>
              <button
                className="primary"
                disabled={busy || !ready}
                onClick={() =>
                  run(async () => {
                    await api("trips", {
                      pickup,
                      dropoff,
                      car: c.id,
                      amount: c.price * days,
                    });
                    select("");
                    nav("trips");
                  })
                }
              >
                Confirm booking
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
