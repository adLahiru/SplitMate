import { useCallback, useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  MapPin,
  Plus,
  Wallet,
  Users,
  ArrowLeft,
  ArrowLeftRight,
  ReceiptText,
  ChevronRight,
  Mountain,
  RefreshCw,
  Download,
  LogOut,
} from "lucide-react";
import "@fontsource-variable/manrope/index.css";
import "./style.css";
import { Bill, money, message, type State, type Submit } from "./Bill";
import { ledger, cents, suggestions, sum, type Cmd } from "./ledger";
import {
  login,
  logout,
  api,
  currentAccount,
  importLegacy,
  save,
  sync,
  read,
  review,
} from "./storage";
const uid = () => crypto.randomUUID();
const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
const invite = () => new URLSearchParams(location.search).get("invite");
const tabs = ["Overview", "Fund", "Settle", "People"];
const icons = [ReceiptText, Wallet, ArrowLeftRight, Users];
function App() {
  const [subject, account] = useState(currentAccount);
  const [data, update] = useState<Awaited<ReturnType<typeof read>>>();
  const [current, open] = useState(""),
    [page, go] = useState("Overview"),
    [error, report] = useState(""),
    [busy, wait] = useState(false),
    [link, share] = useState(""),
    [archive, toggle] = useState(false);
  const [googleUnavailable, setGoogleUnavailable] = useState(false);
  useEffect(() => {
    function changed(e: StorageEvent) {
      if (e.key === "account" || e.key === "deviceKey" || e.key === null)
        location.reload();
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  const googleButton = useRef<HTMLDivElement>(null);
  const trip = data?.trips.find((t) => t.trip === current);
  const s = trip && ledger(trip.entries);

  const run = useCallback(async function run(fn: () => Promise<void>) {
    report("");
    wait(true);
    try {
      await fn();
    } catch (e) {
      report(message(e));
    } finally {
      wait(false);
    }
  }, []);
  const refresh = useCallback(async function refresh(id: string) {
    try {
      if (navigator.onLine) await sync(id);
    } finally {
      if (currentAccount() === id) update(await read(id));
    }
  }, []);
  const start = useCallback(
    async function start(token: string) {
      const id = await login(token);
      account(id);
      if (currentAccount() === id) update(await read(id));
      open("");
      go("Overview");
      if (subject === id) await refresh(id);
    },
    [refresh, subject],
  );
  useEffect(() => {
    if (!subject) return;
    function resume() {
      if (document.visibilityState === "visible")
        void run(() => refresh(subject));
    }
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [subject, run, refresh]);
  useEffect(() => {
    if (subject)
      void run(async () => {
        const cached = await read(subject).catch(() => null);
        if (!cached) {
          account("");
          return;
        }
        update(cached);
        if (navigator.onLine) await refresh(subject);
      });

    let alive = true;
    setGoogleUnavailable(false);
    function unavailable() {
      if (alive) setGoogleUnavailable(true);
    }
    let observer: ResizeObserver | undefined;
    fetch("/api/sync")
      .then((r) => r.json())
      .then(({ client }) => {
        if (!client || !alive) return unavailable();
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client?hl=en";
        script.onerror = unavailable;
        script.onload = () => {
          if (!alive || !googleButton.current) return;
          const gis = (
            window as unknown as {
              google: {
                accounts: {
                  id: {
                    initialize: (options: unknown) => void;
                    renderButton: (el: HTMLElement, opts: unknown) => void;
                  };
                };
              };
            }
          ).google.accounts.id;
          gis.initialize({
            client_id: client,
            callback: ({ credential }: { credential: string }) =>
              run(() => start(credential)),
          });
          const host = googleButton.current;
          let renderedWidth = 0;
          observer = new ResizeObserver(() => {
            const width = Math.min(host.clientWidth, 400);
            if (!alive || !width || width === renderedWidth) return;
            renderedWidth = width;
            host.replaceChildren();
            gis.renderButton(host, {
              locale: "en",
              text: "continue_with",
              theme: "filled_blue",
              size: "large",
              shape: "pill",
              width,
            });
          });
          observer.observe(host);
        };
        document.head.append(script);
      })
      .catch(unavailable);
    return () => {
      alive = false;
      observer?.disconnect();
    };
  }, [subject, run, refresh, start]);
  function navigate(p: string) {
    go(p);
    report("");
    share("");
    window.scrollTo(0, 0);
  }
  function choose(id: string) {
    open(id);
    navigate("Overview");
  }
  const submit: Submit = async (c) =>
    run(async () => {
      const id = trip?.trip || uid();
      await save(subject, id, c, trip?.revision || 0);
      update(await read(subject));
      if (!trip || !tabs.includes(page)) choose(id);
      if (navigator.onLine) await refresh(subject);
    });
  function inviteMember(guest?: string) {
    void run(async () => {
      const email = guest
        ? prompt("Approve this guest’s Google email")?.trim()
        : undefined;
      if (guest && !email) return;
      const { token } = await api({
        action: "invite",
        trip: current,
        guest,
        email,
      });
      const url = location.origin + "/?invite=" + token;
      share(url);
      if (navigator.share) await navigator.share({ url });
    });
  }
  const me = trip?.me || "";
  const name = (i: string) => s?.people[i]?.name || "Fund";
  const admin = me === s?.owner,
    keeper = me === s?.keeper;
  const cards =
    data?.trips
      .map((t) => ({ ...t, ...ledger(t.entries) }))
      .filter((t) => t.closed === archive) || [];
  const home = !s && page !== "New";
  const [section, target] = page.split(":");
  return (
    <main className={subject ? undefined : "welcome"}>
      <header>
        <div className="inline">
          {!home && (
            <button
              type="button"
              aria-label="Back"
              onClick={() => choose(tabs.includes(page) ? "" : current)}
            >
              <ArrowLeft />
            </button>
          )}
          <img width="34" height="34" src="/icon.svg" alt="" />
          SplitMate
        </div>
        {data && (
          <button
            type="button"
            disabled={busy}
            aria-label="Sign out"
            onClick={() => {
              logout();
              account("");
              update(undefined);
              choose("");
            }}
          >
            <LogOut size={19} />
          </button>
        )}
      </header>
      {subject && (
        <div className="google-login" ref={googleButton} hidden={!error} />
      )}
      {error && (
        <aside role="alert">
          {error}{" "}
          <button type="button" onClick={() => report("")}>
            Dismiss
          </button>
        </aside>
      )}
      {!subject && (
        <>
          <img
            className="scene"
            src="/hills.svg"
            alt="Train crossing a mountain bridge"
          />
          <h1>
            Share the trip.
            <br />
            <span>Split the costs.</span>
          </h1>
          <p>
            Track expenses together and see who owes what in Sri Lankan rupees.
          </p>
          <div className="login-options">
            {googleUnavailable ? (
              <small role="status">
                Google sign-in is unavailable. Reconnect and reload to share
                trips.
              </small>
            ) : (
              <div className="google-login" ref={googleButton} />
            )}
            <small>
              Sign in with Google once to save trips on this device and use them
              offline.
            </small>
          </div>
        </>
      )}
      {data && (
        <fieldset disabled={busy}>
          <div className="row status">
            <div className="account-status">
              <strong>
                <span className="sr-only">Signed in as </span>
                <bdi>{data.name}</bdi>
              </strong>
              {data.pending.length
                ? data.pending.length + " pending · provisional"
                : "Last sync " + new Date(data.last || 0).toLocaleString()}
            </div>
            <div className="inline">
              <button
                type="button"
                aria-label="Sync"
                onClick={() => run(() => refresh(subject))}
              >
                <RefreshCw size={17} />
              </button>
              <button
                type="button"
                aria-label="Export JSON"
                onClick={() =>
                  run(async () => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(
                      new Blob([JSON.stringify(data)], {
                        type: "application/json",
                      }),
                    );
                    a.download = "splitmate.json";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  })
                }
              >
                <Download size={17} />
              </button>
            </div>
          </div>
          {home && data.legacyCount > 0 && (
            <section>
              <strong>Previous device-only trips ({data.legacyCount})</strong>
              <p>
                Only import these trips if they belong to you. They will sync
                with your Google account.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (
                    confirm(
                      "Move all previous device-only trips to " +
                        data.name +
                        "?",
                    )
                  )
                    void run(async () => {
                      await importLegacy(subject);
                      await refresh(subject);
                    });
                }}
              >
                Import my trips
              </button>
            </section>
          )}
          {invite() && (
            <button
              type="button"
              className="primary"
              onClick={() =>
                run(async () => {
                  await api({ action: "join", token: invite() });
                  history.replaceState({}, "", "/");
                  await refresh(subject);
                })
              }
            >
              Accept invitation
            </button>
          )}
          {data.pending.length > 0 && (
            <details open={data.conflict}>
              <summary>Review pending edits</summary>
              {data.pending.map((p) => (
                <p key={p.id}>{JSON.stringify(p.c)}</p>
              ))}
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    if (
                      confirm(
                        "Apply all pending changes to the latest versions?",
                      )
                    ) {
                      await review(subject, true);
                      await refresh(subject);
                    }
                  })
                }
              >
                Retry on latest version
              </button>
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    if (confirm("Discard all unsynced edits?")) {
                      await review(subject, false);
                      update(await read(subject));
                    }
                  })
                }
              >
                Discard edits
              </button>
            </details>
          )}
          {home ? (
            <>
              <div className="row">
                <h1>My trips</h1>
                {data.admitted && (
                  <button
                    type="button"
                    className="primary compact"
                    onClick={() => navigate("New")}
                  >
                    <Plus size={18} />
                    New trip
                  </button>
                )}
              </div>
              <div className="switch">
                {["Active", "Archived"].map((v, i) => (
                  <button
                    type="button"
                    key={v}
                    aria-pressed={archive === !!i}
                    onClick={() => toggle(!!i)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              {!cards.length && (
                <section className="empty">
                  <img className="scene" src="/hills.svg" alt="" />
                  <h2>
                    {archive
                      ? "No archived trips"
                      : data.admitted
                        ? "Where are you heading?"
                        : "Invitation required"}
                  </h2>
                  <p>
                    {archive
                      ? "Closed trips appear here."
                      : data.admitted
                        ? "Start with a name and a travel date."
                        : "Open the link from your group."}
                  </p>
                </section>
              )}
              {cards.reverse().map((t) => (
                <button
                  type="button"
                  key={t.trip}
                  className="card"
                  onClick={() => choose(t.trip)}
                >
                  <Mountain />
                  <span>
                    {t.title}
                    <small>
                      {t.date} · {Object.keys(t.people).length} people
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </>
          ) : !s ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void submit({
                  type: "create",
                  name: data.name,
                  label: String(f.get("name")),
                  date: String(f.get("date")),
                });
              }}
            >
              <img className="scene" src="/hills.svg" alt="" />
              <h1>New trip</h1>
              <label>
                Trip name
                <input
                  name="name"
                  placeholder="Weekend in Ella"
                  required
                  maxLength={80}
                />
              </label>
              <label>
                Travel date
                <input
                  required
                  type="date"
                  name="date"
                  defaultValue={today()}
                />
              </label>
              <button type="submit" className="primary">
                Create trip
              </button>
            </form>
          ) : !tabs.includes(page) ? (
            <Bill
              key={page}
              s={s}
              me={me}
              submit={submit}
              edit={section === "Edit" ? target : undefined}
              refund={section === "Refund" ? target : undefined}
            />
          ) : (
            <>
              <h1>{s.title}</h1>
              <p className="inline">
                <MapPin size={16} />
                {s.date} · {name(me)} {s.closed ? " · Closed" : ""}
              </p>
              {page === "Overview" && (
                <>
                  <div className="hero">
                    <small>Total spent</small>
                    <strong>{money(s.spent)}</strong>
                    <div className="row">
                      <div>
                        <small>Common fund</small>
                        {money(s.fund)}
                      </div>
                      <div>
                        <small>
                          {s.net[me] < 0 ? "You owe" : "You receive"}
                        </small>
                        {money(Math.abs(s.net[me]))}
                      </div>
                    </div>
                  </div>
                  {!s.closed && (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => navigate("Bill")}
                    >
                      <Plus /> Add expense
                    </button>
                  )}
                  <h2>Expenses</h2>
                  {!Object.keys(s.bills).length && (
                    <section>
                      No expenses yet.{" "}
                      <button type="button" onClick={() => navigate("People")}>
                        Add people
                      </button>
                    </section>
                  )}
                  {Object.entries(s.bills)
                    .reverse()
                    .map(([id, b]) => (
                      <details key={id}>
                        <summary>
                          {b.label}{" "}
                          <b>
                            {b.refund ? "−" : ""}
                            {money(sum(b.paid))}
                          </b>
                        </summary>
                        <p>
                          Recorded by {name(b.actor)} · {b.mode}
                        </p>
                        {[b.paid, b.shares].map((l, k) => (
                          <div key={k ? "shares" : "paid"}>
                            <b>
                              {k ? "Shares" : b.refund ? "Received" : "Paid"}
                            </b>
                            {Object.entries(l).map(([i, v]) => (
                              <p className="row" key={i}>
                                {name(i)}
                                <span>{money(v)}</span>
                              </p>
                            ))}
                          </div>
                        ))}
                        {!s.closed && (
                          <>
                            {!b.refund && (
                              <button
                                type="button"
                                onClick={() => navigate("Refund:" + id)}
                              >
                                Refund
                              </button>
                            )}
                            {(admin || me === b.actor) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => navigate("Edit:" + id)}
                                >
                                  Correct
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const reason = prompt(
                                      "Reason for voiding this bill",
                                    );
                                    if (reason)
                                      void submit({
                                        type: "correct",
                                        target: id,
                                        reason,
                                      });
                                  }}
                                >
                                  Void
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </details>
                    ))}
                  <details>
                    <summary>Activity log</summary>
                    {trip?.entries
                      .slice()
                      .reverse()
                      .map(({ actor, c, id }) => (
                        <p key={id}>
                          {name(actor)} · {c.type} {"label" in c && c.label}{" "}
                          {"amount" in c && money(c.amount)}{" "}
                          {"member" in c && name(c.member)}{" "}
                          {"reason" in c && c.reason}
                        </p>
                      ))}
                  </details>
                  {admin && (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          navigator.onLine &&
                          !data.pending.length &&
                          confirm("Change trip status?")
                        )
                          void submit({ type: s.closed ? "reopen" : "close" });
                        else if (!navigator.onLine || data.pending.length)
                          report("Sync before closing");
                      }}
                    >
                      {s.closed ? "Reopen" : "Close"} trip
                    </button>
                  )}
                </>
              )}
              {page === "People" && (
                <>
                  <h2>People</h2>
                  {Object.entries(s.people).map(([i, p]) => (
                    <details key={i}>
                      <summary>
                        {p.name}{" "}
                        <small>
                          {i === s.owner ? "Owner " : p.guest ? "Guest " : ""}
                          {i === s.keeper ? "Keeper" : ""}
                          {!p.active ? "Inactive" : ""}
                        </small>
                      </summary>
                      {!s.closed && p.active && (
                        <>
                          {admin && i !== me && i !== s.keeper && (
                            <button
                              type="button"
                              onClick={() =>
                                confirm("Deactivate member?") &&
                                submit({ type: "remove", member: i })
                              }
                            >
                              Deactivate
                            </button>
                          )}
                          {admin && p.guest && (
                            <button
                              type="button"
                              onClick={() => inviteMember(i)}
                            >
                              Invite to claim guest
                            </button>
                          )}
                          {admin && !p.guest && i !== me && (
                            <button
                              type="button"
                              onClick={() =>
                                confirm("Transfer ownership?") &&
                                submit({ type: "owner", member: i })
                              }
                            >
                              Make owner
                            </button>
                          )}
                          {keeper && !p.guest && i !== me && (
                            <button
                              type="button"
                              onClick={() =>
                                confirm("Hand over " + money(s.fund) + "?") &&
                                submit({ type: "keeper", member: i })
                              }
                            >
                              Hand over fund
                            </button>
                          )}
                        </>
                      )}
                    </details>
                  ))}
                  {s.nextKeeper === me && (
                    <button
                      type="button"
                      onClick={() =>
                        submit({ type: "acceptKeeper", member: me })
                      }
                    >
                      Accept {money(s.fund)} cash
                    </button>
                  )}
                  {!s.closed && (
                    <>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          const value = String(new FormData(form).get("name"));
                          void submit({ type: "guest", name: value }).then(() =>
                            form.reset(),
                          );
                        }}
                      >
                        <label>
                          Guest name
                          <input name="name" required maxLength={80} />
                        </label>
                        <button type="submit" className="primary">
                          Add guest
                        </button>
                      </form>

                      <button type="button" onClick={() => inviteMember()}>
                        Invite a friend
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          run(async () => {
                            await api({ action: "revoke", trip: current });
                            share("");
                          })
                        }
                      >
                        Revoke my links
                      </button>
                      {link && (
                        <label>
                          Single-use link · 48 hours
                          <input
                            readOnly
                            value={link}
                            onFocus={(e) => e.target.select()}
                          />
                        </label>
                      )}
                    </>
                  )}
                </>
              )}
              {(page === "Fund" || page === "Settle") && (
                <Cash {...{ s, me, submit, page, name, report }} />
              )}
              <nav>
                {tabs.map((t, k) => {
                  const Icon = icons[k];
                  return (
                    <button
                      type="button"
                      aria-current={page === t ? "page" : undefined}
                      key={t}
                      onClick={() => navigate(t)}
                    >
                      <Icon size={21} />
                      {t}
                    </button>
                  );
                })}
              </nav>
            </>
          )}
        </fieldset>
      )}
    </main>
  );
}
function Cash({
  s,
  me,
  submit,
  page,
  name,
  report,
}: {
  s: State;
  me: string;
  submit: Submit;
  page: string;
  name: (id: string) => string;
  report: (text: string) => void;
}) {
  const ids = Object.keys(s.people),
    keeper = me === s.keeper && !s.closed,
    admin = me === s.owner;
  function amountButton(
    label: string,
    n: number,
    make: (amount: number) => Cmd,
  ) {
    return (
      <button
        type="button"
        onClick={() => {
          const v = prompt(label + " (Rs.)", String(n / 100));
          if (v)
            try {
              void submit(make(cents(v)));
            } catch (e) {
              report(message(e));
            }
        }}
      >
        {label}
      </button>
    );
  }
  if (page === "Fund")
    return (
      <>
        <h2>Common fund · {money(s.fund)}</h2>
        <p>Kept by {name(s.keeper)}</p>
        {Object.entries(s.rounds).map(([round, r]) => (
          <section key={round}>
            <h3>
              {r.label} {!r.open && "· Closed"}
            </h3>
            {Object.entries(r.targets).map(([member, v]) => (
              <div key={member} className="row">
                <div>
                  {name(member)}
                  <small>
                    {money(r.received[member] || 0)} of {money(v)}
                  </small>
                </div>
                {keeper &&
                  r.open &&
                  amountButton(
                    "Receive",
                    Math.max(0, v - (r.received[member] || 0)),
                    (amount) => ({ type: "receipt", amount, round, member }),
                  )}
              </div>
            ))}
            {keeper && r.open && (
              <button
                type="button"
                onClick={() => submit({ type: "end", target: round })}
              >
                Close collection
              </button>
            )}
          </section>
        ))}
        {keeper && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  const targets = Object.fromEntries(
                    ids
                      .filter((i) => f.get(i))
                      .map((i) => [i, cents(String(f.get(i)))]),
                  );
                  void submit({
                    type: "round",
                    label: String(f.get("label")),
                    targets,
                  });
                } catch (e) {
                  report(message(e));
                }
              }}
            >
              <h2>New collection</h2>
              <label>
                Purpose
                <input
                  required
                  name="label"
                  maxLength={80}
                  placeholder="Shared cash"
                />
              </label>
              <p>Leave blank to skip a person.</p>
              {ids
                .filter((i) => s.people[i].active)
                .map((i) => (
                  <label key={i} className="row">
                    {name(i)}
                    <input
                      className="num"
                      name={i}
                      placeholder="0.00"
                      inputMode="decimal"
                    />
                  </label>
                ))}
              <button type="submit" className="primary">
                Request contributions
              </button>
            </form>
            {s.fund > 0 && (
              <section>
                <h2>Return cash</h2>
                {ids.map((member) => (
                  <div className="row" key={member}>
                    {name(member)}
                    {amountButton(
                      "Return",
                      Math.min(s.fund, Math.max(0, s.net[member])),
                      (amount) => ({ type: "return", amount, member }),
                    )}
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </>
    );
  const pending = Object.entries(s.payments).filter(([, p]) =>
    ["pending", "disputed"].includes(p.status),
  );
  return (
    <>
      <h2>Balances</h2>
      {ids.map((i) => (
        <details key={i}>
          <summary>
            {name(i)}{" "}
            <b>
              {s.net[i] < 0 ? "Owes " : s.net[i] ? "Gets " : ""}
              {money(Math.abs(s.net[i]))}
            </b>
          </summary>
          {Object.entries(s.bills).map(([id, b]) => (
            <p key={id}>
              {b.label} ·{" "}
              {money(
                ((b.paid[i] || 0) - (b.shares[i] || 0)) * (b.refund ? -1 : 1),
              )}
            </p>
          ))}
          <p>Includes confirmed transfers and fund movements.</p>
        </details>
      ))}
      <h2>Settle up</h2>
      {pending.map(([target, p]) => (
        <section key={target}>
          {name(p.from)} → {name(p.to)} · {money(p.amount)}
          <p>{p.status}</p>
          {p.status === "pending"
            ? (p.to === me || (admin && s.people[p.to].guest)) && (
                <>
                  <button
                    type="button"
                    onClick={() => submit({ type: "confirm", target })}
                  >
                    Confirm receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => submit({ type: "dispute", target })}
                  >
                    Dispute
                  </button>
                </>
              )
            : admin && (
                <button
                  type="button"
                  onClick={() => submit({ type: "cancel", target })}
                >
                  Cancel disputed payment
                </button>
              )}
        </section>
      ))}
      {s.fund || Object.values(s.rounds).some((r) => r.open) ? (
        <p>Close collections and return remaining cash first.</p>
      ) : (
        !pending.length &&
        (Object.values(s.net).some(Boolean) ? (
          suggestions(s.net).map(({ from, to, amount: n }) => (
            <section key={from + to}>
              {name(from)} → {name(to)}
              <h3>{money(n)}</h3>
              {(me === from || (admin && s.people[from].guest)) &&
                amountButton("Mark paid", n, (amount) => ({
                  type: "send",
                  amount,
                  from,
                  to,
                }))}
            </section>
          ))
        ) : (
          <p>All settled.</p>
        ))
      )}
    </>
  );
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js");
