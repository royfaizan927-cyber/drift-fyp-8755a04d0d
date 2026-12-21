import React, { useEffect, useState as state } from "react";
import { api, fields, Field, money } from "./app";
import { Plus, Printer, Search, ArrowRight } from "lucide-react";
function Trip({ b, run, refresh, me }) {
  const staff = !me;
  const action = (name, x = {}) =>
    run(async () => {
      const result = await api("trips/" + b.id + "/" + name, x);
      if (result.url) location.assign(result.url);
      else {
        refresh();
        if (name === "review") alert("Review published.");
      }
    });
  const info = b.inspection && JSON.parse(b.inspection),
    ret = b.returned && JSON.parse(b.returned);
  const pickup = b.status === "Confirmed";
  return (
    <section className="panel stack">
      <div className="between">
        <h3>{b.vehicle}</h3>
        <b className="tag">{b.status}</b>
      </div>
      <small>Drift · {b.id}</small>
      {staff && (
        <>
          <b>
            {b.name} · {b.phone}
          </b>
          {b.email}
          <small>
            Risk {b.risk}/100 · {b.reason}
          </small>
        </>
      )}
      <div>
        {b.city} · {b.pickup} → {b.dropoff} · Noon PKT
      </div>
      <strong>
        {money(b.amount)} · {b.state}
      </strong>
      {b.status === "Review" && (
        <div className="note">Awaiting staff review. Payment is paused.</div>
      )}
      {info && (
        <p>
          Pickup · {info.stamp} · {info.km} km · {info.fuel}% fuel ·{" "}
          {info.notes}
        </p>
      )}
      {ret && (
        <p>
          Return · {ret.stamp} · {ret.km} km · {ret.fuel}% fuel · {ret.notes}
          <br />
          Distance travelled · {ret.km - info.km} km
        </p>
      )}
      <div className="row flex-wrap">
        {!staff && pickup && b.state === "Due" && (
          <>
            {me.gateway && (
              <button className="primary" onClick={() => action("pay")}>
                Pay online
              </button>
            )}
            {me.demo && (
              <button
                className="outline"
                onClick={() => action("pay", { demo: true })}
              >
                Simulate payment
              </button>
            )}
            <small>Or pay at pickup</small>
          </>
        )}
        {staff && b.status === "Review" && (
          <>
            <button className="dark" onClick={() => action("approve")}>
              Approve
            </button>
            <button
              onClick={() =>
                confirm(
                  "Block customer for confirmed fraud and cancel this booking?",
                ) && action("fraud")
              }
            >
              Confirm fraud
            </button>
          </>
        )}
        {["Review", "Confirmed"].includes(b.status) &&
          (staff || b.pickup > me.today) && (
            <button
              className="outline"
              onClick={() =>
                confirm("Cancel reservation and refund any payment?") &&
                action("cancel")
              }
            >
              Cancel booking
            </button>
          )}
        <button
          onClick={(e) => {
            const el = e.currentTarget.closest("section");
            el.classList.add("printing");
            window.print();
            el.classList.remove("printing");
          }}
        >
          <Printer />
          Print record
        </button>
      </div>
      {staff && (pickup || b.status === "Active") && (
        <details>
          <summary>{pickup ? "Record pickup" : "Record return"}</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              action(pickup ? "pickup" : "return", fields(e));
            }}
          >
            <div className="pair">
              <Field label="Odometer (km)" type="number" min="1" name="km" />
              <Field
                label="Fuel (%)"
                min="1"
                max="100"
                type="number"
                name="fuel"
              />
            </div>
            <Field name="notes" label="Condition and damage notes" />
            {pickup && (
              <label>
                <input type="checkbox" required name="verified" /> Identity and
                licence verified
              </label>
            )}
            {pickup && b.state === "Due" && (
              <label>
                <input type="checkbox" required name="cash" /> Cash collected
              </label>
            )}
            <button className="primary">Save handover</button>
          </form>
        </details>
      )}
      {!staff && b.status === "Completed" && (
        <details>
          <summary>Leave a review</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              action("review", fields(e));
            }}
          >
            <Field
              type="number"
              label="Stars (1–5)"
              name="stars"
              min="1"
              max="5"
            />
            <Field name="body" label="Your experience" />
            <button className="dark">Publish</button>
          </form>
        </details>
      )}
    </section>
  );
}
export function Trips({ trips, ...props }) {
  return (
    <main className="wrap stack">
      <h2>My trips</h2>
      {!trips.length && <p>Your reservations will appear here.</p>}
      {trips.map((b) => (
        <Trip key={b.id + b.status} b={b} {...props} />
      ))}
    </main>
  );
}
function Editor({ car: a, close, run, refresh }) {
  return (
    <form
      className="panel stack"
      onSubmit={(e) => {
        e.preventDefault();
        let data = new FormData(e.target);
        run(async () => {
          if (data.getAll("photo").reduce((n, f) => n + f.size, 0) > 4000000)
            throw Error("Select photos under 4 MB combined.");
          await api("admin/cars", data);
          close();
          refresh();
        });
      }}
    >
      <h3>{a.id ? "Edit vehicle" : "New vehicle"}</h3>
      <input type="hidden" name="id" value={a.id || ""} />
      <div className="pair">
        {Object.entries({
          name: "Brand & model",
          category: "Category",
          city: "City",
          yr: "Year",
          rate: "Base PKR/day",
          seats: "Seats",
          eff: "km/L",
          fuel: "Fuel",
          gear: "Transmission",
        }).map(([key, label]) => (
          <Field
            key={key}
            name={key}
            label={label}
            defaultValue={a[key]}
            type={
              ["yr", "rate", "seats", "eff"].includes(key) ? "number" : "text"
            }
          />
        ))}
        <label>
          Visibility
          <select name="status" defaultValue={a.status}>
            <option>Available</option>
            <option>Maintenance</option>
            <option>Archived</option>
          </select>
        </label>
      </div>
      <Field
        label="1–5 photos (JPEG/PNG, 3 MB each, 4 MB total)"
        required={!a.id}
        type="file"
        multiple
        name="photo"
        accept="image/jpeg,image/png"
      />
      <button className="primary">Save vehicle</button>
      <button type="button" onClick={close}>
        Discard
      </button>
    </form>
  );
}
function Chart({ title, rows }) {
  const max = Math.max(1, ...Object.values(rows));
  return (
    <div className="panel stack">
      <h3>{title}</h3>
      {!Object.keys(rows).length && <small>No records yet</small>}
      {Object.entries(rows).map(([k, v]) => (
        <div key={k}>
          <div className="between">
            {k}
            <b>{v.toLocaleString()}</b>
          </div>
          <progress value={v} max={max} />
        </div>
      ))}
    </div>
  );
}
function group(rows, key, amount = () => 1) {
  const result = Object.create(null);
  for (const b of rows) {
    const k = key(b);
    result[k] = (result[k] || 0) + amount(b);
  }
  return result;
}
export function Admin({ run, refresh, version }) {
  const [tab, set] = state("Overview"),
    [data, load] = state(null),
    [edit, choose] = state(null),
    [q, search] = state(""),
    [status, filter] = state(""),
    [from, start] = state(""),
    [to, end] = state("");
  useEffect(() => {
    run(async () => load(await api("admin")));
  }, [version]);
  if (!data) return <main className="wrap">Loading operations…</main>;
  const { bookings, users, fleet, events } = data,
    alerts = bookings.filter((b) => b.status === "Review"),
    month = (b) => b.pickup.slice(0, 7);
  const matches = bookings.filter(
    (b) =>
      (tab === "Review queue"
        ? b.status === "Review"
        : !status || b.status === status) &&
      (!from || b.dropoff >= from) &&
      (!to || b.pickup <= to) &&
      [b.email, b.name, b.vehicle, b.id, b.uid]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const switchTo = (t) => {
    set(t);
    choose(null);
    search("");
    start("");
    end("");
    filter("");
  };
  return (
    <main className="wrap admin">
      <aside>
        {[
          "Overview",
          "Reservations",
          "Fleet",
          "Customers",
          "Review queue",
          "Audit log",
        ].map((t) => (
          <button
            key={t}
            className={tab === t ? "dark" : ""}
            onClick={() => switchTo(t)}
          >
            {t} {t === "Review queue" ? alerts.length : ""}
          </button>
        ))}
      </aside>
      <div className="stack">
        <div className="between">
          <h2>{tab}</h2>
          <button onClick={refresh}>Refresh</button>
        </div>
        {tab === "Overview" && (
          <>
            <div className="note">
              {fleet.length} vehicles · {users.length} customers ·{" "}
              {bookings.length} reservations · {alerts.length} for review
            </div>
            <div className="pair">
              <Chart
                title="Bookings by pickup month"
                rows={group(bookings, month)}
              />
              <Chart
                title="Paid PKR by pickup month"
                rows={group(
                  bookings.filter((b) =>
                    ["Paid", "Cash paid"].includes(b.state),
                  ),
                  month,
                  (b) => b.amount,
                )}
              />
              <Chart
                title="Rentals per model"
                rows={group(
                  bookings.filter((b) =>
                    ["Active", "Completed"].includes(b.status),
                  ),
                  (b) => b.vehicle,
                )}
              />
              <Chart
                title="Risk alerts by month"
                rows={group(
                  bookings.filter((b) => b.risk >= 70),
                  month,
                )}
              />
              <Chart
                title="Distinct renters by month"
                rows={group(
                  [
                    ...new Map(
                      bookings.map((b) => [month(b) + b.uid, b]),
                    ).values(),
                  ],
                  month,
                )}
              />
            </div>
          </>
        )}
        {tab === "Audit log" &&
          events.map((e) => (
            <div key={e.id} className="panel">
              <small>
                {new Date(e.stamp).toLocaleString()} · {e.actor}
              </small>
              <p>{e.action}</p>
            </div>
          ))}
        {tab === "Fleet" &&
          (edit ? (
            <Editor
              car={edit}
              close={() => choose(null)}
              run={run}
              refresh={refresh}
            />
          ) : (
            <>
              <button className="primary" onClick={() => choose({})}>
                <Plus />
                Add vehicle
              </button>
              {fleet.map((a) => (
                <div className="panel between" key={a.id}>
                  <div>
                    <b>
                      {a.name} · {a.city}
                    </b>
                    <p>
                      {money(a.rate)} · {a.status}
                    </p>
                  </div>
                  <button onClick={() => choose(a)}>
                    Edit <ArrowRight />
                  </button>
                </div>
              ))}
            </>
          ))}
        {tab === "Customers" &&
          users.map((u) => (
            <div key={u.id} className="panel stack">
              <b>
                {u.name} · {u.phone}
              </b>
              {u.email}
              <div className="row flex-wrap">
                <button
                  onClick={() => {
                    switchTo("Reservations");
                    search(u.id);
                  }}
                >
                  History
                </button>
                {[u.active ? "Disable" : "Enable", "Delete"].map((action) => (
                  <button
                    className="outline"
                    key={action}
                    onClick={() =>
                      confirm(
                        action +
                          " customer? Deletion anonymizes the profile and retains rental records.",
                      ) &&
                      run(async () => {
                        await api("admin/users/" + u.id, { action });
                        refresh();
                      })
                    }
                  >
                    {action}
                  </button>
                ))}
              </div>
            </div>
          ))}
        {["Reservations", "Review queue"].includes(tab) && (
          <>
            <input
              placeholder="Search customer, vehicle or reference"
              aria-label="Search reservations"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <div className="pair">
              <Field
                label="From"
                type="date"
                value={from}
                onChange={(e) => start(e.target.value)}
              />
              <Field
                label="To"
                type="date"
                value={to}
                onChange={(e) => end(e.target.value)}
              />
            </div>
            {tab === "Reservations" && (
              <select
                aria-label="Status"
                value={status}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All statuses</option>
                {[
                  "Confirmed",
                  "Active",
                  "Review",
                  "Completed",
                  "Cancelled",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
            {!matches.length && <p>No matching reservations.</p>}
            {matches.map((b) => (
              <Trip key={b.id + b.status} b={b} run={run} refresh={refresh} />
            ))}
          </>
        )}
      </div>
    </main>
  );
}
