import { Settlement } from "./Settlement";
import { Balance, Category } from "./Balance";
import { Updates } from "./updates";
import { useCallback, useEffect, useState, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  UserRoundPlus,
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
import { ledger, cents, sum, type Cmd } from "./ledger";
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
function tripInfo(date: string, people: State["people"]) {
  const members = Object.values(people).filter(
    (person) => person.active,
  ).length;
  return (
    new Date(date + "T12:00:00").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) +
    " · " +
    members +
    (members === 1 ? " person" : " people")
  );
}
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
  const s = useMemo(() => trip && ledger(trip.entries), [trip]);
  const [syncing, setSyncing] = useState(false);
  const flight = useRef<{
    id: string;
    again: boolean;
    download: boolean;
  } | null>(null);
  const [inviting, setInviting] = useState(false);
  const navigation = useRef(0);
  const [syncError, setSyncError] = useState("");
  const justSignedIn = useRef("");
  const version = useRef(0);
  const showLocal = useCallback(async (id: string) => {
    const request = ++version.current;
    const local = await read(id);
    if (request === version.current && currentAccount() === id) update(local);
    return local;
  }, []);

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
  // Keep network work outside run(), which temporarily locks the form
  // while a local change is being committed.
  const refresh = useCallback(
    async (id: string, pull = true) => {
      if (!navigator.onLine || currentAccount() !== id) return;
      // Edits during a request need one follow-up pass, not a backlog
      // of full refreshes. A manual refresh still requests a download.
      if (flight.current?.id === id) {
        flight.current.again = true;
        flight.current.download ||= pull;
        return;
      }
      const job = { id, again: false, download: pull };
      flight.current = job;
      setSyncing(true);
      try {
        do {
          const download = job.download;
          job.again = false;
          job.download = false;
          try {
            await sync(id, download);
            if (currentAccount() === id) setSyncError("");
          } finally {
            if (currentAccount() === id) await showLocal(id);
          }
        } while (job.again && currentAccount() === id && navigator.onLine);
      } catch (e) {
        if (currentAccount() === id) setSyncError(message(e));
      } finally {
        if (flight.current === job) {
          flight.current = null;
          setSyncing(false);
        }
      }
    },
    [showLocal],
  );
  const start = useCallback(
    async (token: string) => {
      const id = await login(token);
      justSignedIn.current = id;
      setSyncError("");
      account(id);
      open("");
      go("Overview");
      if (subject === id) {
        const local = await showLocal(id);
        if (local.pending.length) void refresh(id, false);
      }
    },
    [refresh, showLocal, subject],
  );
  useEffect(() => {
    if (!subject) return;
    function resume() {
      if (document.visibilityState === "visible") void refresh(subject);
    }
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [subject, refresh]);
  useEffect(() => {
    if (!subject) return;
    const fresh = justSignedIn.current === subject;
    justSignedIn.current = "";
    void showLocal(subject)
      .then((local) => {
        if (!fresh || local.pending.length) void refresh(subject, !fresh);
      })
      .catch(() => {
        if (currentAccount() === subject) account("");
      });
  }, [subject, showLocal, refresh]);
  useEffect(() => {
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
              theme: "outline",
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
  }, [run, start]);
  function navigate(p: string) {
    navigation.current++;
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
      await showLocal(subject);
      if (!trip || !tabs.includes(page)) choose(id);
      void refresh(subject, false);
    });
  async function invitation(
    action: (stillHere: () => boolean) => Promise<void>,
  ) {
    const screen = navigation.current;
    const stillHere = () =>
      screen === navigation.current && currentAccount() === subject;
    setInviting(true);
    report("");
    try {
      await action(stillHere);
    } catch (e) {
      if (stillHere()) report(message(e));
    } finally {
      setInviting(false);
    }
  }
  function inviteMember(guest?: string) {
    void invitation(async (stillHere) => {
      const email = guest
        ? prompt("Approve this guest’s Google email")?.trim()
        : undefined;
      if (guest && !email) return;
      if (data?.pending.length) {
        await sync(subject, false);
        await showLocal(subject);
      }
      if (!stillHere()) return;
      const { token } = await api({
        action: "invite",
        trip: current,
        guest,
        email,
      });
      if (!stillHere()) return;
      const url = location.origin + "/?invite=" + token;
      share(url);
      if (navigator.share) await navigator.share({ url });
    });
  }
  const me = trip?.me || "";
  const name = (i: string) => s?.people[i]?.name || "Fund";
  const admin = me === s?.owner,
    keeper = me === s?.keeper;
  const home = !s && page !== "New";
  const cards = useMemo(
    () =>
      home
        ? data?.trips
            .map((t) => ({ ...t, ...ledger(t.entries) }))
            .filter((t) => t.closed === archive) || []
        : [],
    [home, data?.trips, archive],
  );
  const owed = cards.reduce((v, t) => v + Math.max(0, t.net[t.me]), 0);
  const due = cards.reduce((v, t) => v + Math.max(0, -t.net[t.me]), 0);
  const [section, target] = page.split(":");
  return (
    <main
      className={
        !subject
          ? "welcome"
          : s && tabs.includes(page)
            ? "trip-view"
            : "workspace"
      }
    >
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
          {home && <img width="34" height="34" src="/icon.svg?v=2" alt="" />}
          SplitMate
        </div>
        {data && syncing && data.pending.length > 0 && (
          <span role="status" className="upload-status">
            Syncing…
          </span>
        )}
        {data && (
          <button
            type="button"
            disabled={busy}
            aria-label="Sign out"
            onClick={() => {
              logout();
              flight.current = null;
              setSyncing(false);
              justSignedIn.current = "";
              setSyncError("");
              account("");
              update(undefined);
              choose("");
            }}
          >
            <LogOut size={19} />
          </button>
        )}
      </header>
      <Updates busy={busy} />
      {subject && syncError && (
        <aside role="alert">
          Sync paused. {syncError}{" "}
          <button
            type="button"
            disabled={syncing}
            onClick={() => void refresh(subject)}
          >
            Retry sync
          </button>{" "}
          <button type="button" onClick={() => setSyncError("")}>
            Dismiss
          </button>
        </aside>
      )}
      {subject && (
        <div
          className="google-login"
          ref={googleButton}
          hidden={!error && !syncError.includes("Sign in")}
        />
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
          <img className="journey" src="/journey.svg" alt="" />
          <h1>
            Travel together.
            <br />
            <span>Split the bill.</span>
          </h1>
          <p>
            Track shared expenses and settle up in Sri Lankan rupees, even
            offline.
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
            <small>Sign in to keep your trips in sync.</small>
          </div>
        </>
      )}
      {data && (
        <fieldset disabled={busy}>
          {home && (
            <div className="row status">
              <span className="avatar" aria-hidden="true">
                {data.name.trim().slice(0, 1).toUpperCase()}
              </span>
              <div className="account-status">
                <strong>
                  <span className="sr-only">Signed in as </span>
                  <bdi>{data.name}</bdi>
                </strong>
                {data.pending.length
                  ? data.pending.length + " pending · provisional"
                  : syncing
                    ? "Syncing…"
                    : "Last sync " + new Date(data.last || 0).toLocaleString()}
              </div>
              <div className="inline">
                <button
                  type="button"
                  aria-label="Sync"
                  disabled={syncing}
                  onClick={() => void refresh(subject)}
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
          )}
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
                      await showLocal(subject);
                      void refresh(subject, false);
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
              disabled={inviting}
              onClick={() =>
                invitation(async () => {
                  await api({ action: "join", token: invite() });
                  if (currentAccount() !== subject) return;
                  history.replaceState({}, "", "/");
                  void refresh(subject);
                })
              }
            >
              Accept invitation
            </button>
          )}
          {data.pending.length > 0 && (
            <details
              className="sync-review"
              hidden={syncing && !data.conflict && !syncError}
              open={data.conflict}
            >
              <summary>
                <RefreshCw size={15} />
                {data.pending.length} pending ·{" "}
                {data.conflict ? "Review conflict" : "Review pending edits"}
              </summary>
              {!home && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void refresh(subject)}
                >
                  Sync
                </button>
              )}
              {data.pending.map((p) => (
                <div key={p.id} className="pending-line">
                  {p.c.type} ·{" "}
                  {"label" in p.c
                    ? p.c.label
                    : "amount" in p.c
                      ? money(p.c.amount)
                      : "name" in p.c
                        ? p.c.name
                        : "Trip change"}
                  <details>
                    <summary>View details</summary>
                    <code>{JSON.stringify(p.c)}</code>
                  </details>
                </div>
              ))}
              <button
                disabled={syncing}
                type="button"
                onClick={() =>
                  run(async () => {
                    if (
                      confirm(
                        "Apply all pending changes to the latest versions?",
                      )
                    ) {
                      await review(subject, true);
                      await showLocal(subject);
                      void refresh(subject, false);
                    }
                  })
                }
              >
                Retry on latest version
              </button>
              <button
                disabled={syncing}
                type="button"
                onClick={() =>
                  run(async () => {
                    if (confirm("Discard all unsynced edits?")) {
                      await review(subject, false);
                      await showLocal(subject);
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
                    className="new-trip"
                    onClick={() => navigate("New")}
                  >
                    <Plus size={18} />
                    New trip
                  </button>
                )}
              </div>
              {!!cards.length && (
                <div className="totals trip-summary">
                  <div>
                    <small>You owe</small>
                    <strong className="debt">{money(due)}</strong>
                  </div>
                  <div>
                    <small>You are owed</small>
                    <strong className="credit">{money(owed)}</strong>
                  </div>
                </div>
              )}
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
                  <span className="trip-art">
                    <Mountain size={24} />
                  </span>
                  <span className="item-title">
                    {t.title}
                    <small>{tripInfo(t.date, t.people)}</small>
                  </span>
                  <Balance net={t.net[t.me]} />
                  <ChevronRight size={16} />
                </button>
              ))}
            </>
          ) : !s ? (
            <form
              className="create-trip"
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
              <div className="trip-title">
                <span className="trip-art">
                  <Mountain size={24} />
                </span>
                <div>
                  <h1>{s.title}</h1>
                  <small>
                    {tripInfo(s.date, s.people)}
                    {s.closed ? " · Closed" : ""}
                  </small>
                </div>
              </div>
              {page === "Overview" && (
                <>
                  <div className="hero">
                    {s.net[me] === 0 ? (
                      "You’re all settled up"
                    ) : (
                      <>
                        {s.net[me] < 0 ? "You owe " : "You are owed "}
                        <strong className={s.net[me] < 0 ? "debt" : "credit"}>
                          {money(Math.abs(s.net[me]))}
                        </strong>
                      </>
                    )}
                    <div className="totals">
                      <div>
                        <small>Total spent</small>
                        <b>{money(s.spent)}</b>
                      </div>
                      <div>
                        <small>Common fund</small>
                        <b>{money(s.fund)}</b>
                      </div>
                    </div>
                  </div>
                  {!s.closed && (
                    <div className="quick-actions">
                      <button
                        type="button"
                        className="settle-action"
                        onClick={() => navigate("Settle")}
                      >
                        Settle up
                      </button>
                      <button type="button" onClick={() => navigate("People")}>
                        Add people
                      </button>
                      <button
                        type="button"
                        className="add-expense"
                        onClick={() => navigate("Bill")}
                      >
                        <Plus size={16} />
                        Add expense
                      </button>
                    </div>
                  )}
                  <h2>Expenses</h2>
                  {!Object.keys(s.bills).length && (
                    <div className="empty-bills">
                      <ReceiptText size={32} />
                      <p>No expenses yet</p>
                    </div>
                  )}
                  {Object.entries(s.bills)
                    .reverse()
                    .map(([id, b]) => (
                      <details key={id} className="expense">
                        <summary>
                          <Category label={b.label} refund={b.refund} />
                          <span className="item-title">
                            {b.label}
                            <small>
                              {Object.keys(b.paid)
                                .map((i) => (i === me ? "You" : name(i)))
                                .join(", ")}{" "}
                              {b.refund ? "received" : "paid"}{" "}
                              {money(sum(b.paid))}
                            </small>
                          </span>
                          <Balance
                            expense
                            net={
                              ((b.paid[me] || 0) - (b.shares[me] || 0)) *
                              (b.refund ? -1 : 1)
                            }
                          />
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
                  <details className="activity">
                    <summary>Activity log</summary>
                    {trip?.entries
                      .slice()
                      .reverse()
                      .map(({ actor, c, id }) => (
                        <p key={id}>
                          <strong>{name(actor)}</strong> ·{" "}
                          {c.type === "send"
                            ? "Recorded payment"
                            : c.type === "confirm"
                              ? "Confirmed receipt"
                              : c.type === "bill"
                                ? "Added expense"
                                : c.type === "guest"
                                  ? "Added guest"
                                  : c.type}{" "}
                          {c.type === "send" && (
                            <small>
                              {name(c.from)} → {name(c.to)}
                            </small>
                          )}
                          {c.type === "guest" && c.name}{" "}
                          {"label" in c && c.label}{" "}
                          {"amount" in c && money(c.amount)}{" "}
                          {"member" in c && name(c.member)}{" "}
                          {"reason" in c && c.reason}
                        </p>
                      ))}
                  </details>
                  {admin && (
                    <button
                      className="trip-state"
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
                  <h2>
                    People{" "}
                    <small className="count">
                      {Object.values(s.people).filter((p) => p.active).length}{" "}
                      active
                    </small>
                  </h2>
                  {Object.entries(s.people).map(([i, p]) => (
                    <details key={i}>
                      <summary>
                        <span className="avatar" aria-hidden="true">
                          {p.name.slice(0, 1).toUpperCase()}
                        </span>{" "}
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
                              disabled={inviting}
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
                        className="add-guest"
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

                      <div className="invite-actions">
                        <button
                          type="button"
                          disabled={inviting}
                          onClick={() => inviteMember()}
                        >
                          <UserRoundPlus size={17} /> Invite a friend
                        </button>
                        <button
                          type="button"
                          disabled={inviting}
                          onClick={() =>
                            invitation(async (stillHere) => {
                              await api({ action: "revoke", trip: current });
                              if (stillHere()) share("");
                            })
                          }
                        >
                          Revoke my links
                        </button>
                      </div>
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
              <div className="dock">
                <nav aria-label="Trip">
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
              </div>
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
        <div className="fund-summary">
          <small>Common fund</small>
          <strong>{money(s.fund)}</strong>
          <small>Kept by {name(s.keeper)}</small>
        </div>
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
              className="collection"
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
      <h2>Settle up</h2>
      {pending.map(([target, p]) => (
        <section className="receipt" key={target}>
          <div className="row">
            <strong>
              {name(p.from)} → {name(p.to)}
            </strong>
            <b>{money(p.amount)}</b>
          </div>
          <small>
            {p.status === "pending"
              ? "Waiting for receipt confirmation"
              : "Payment disputed"}
          </small>
          {p.status === "pending"
            ? (p.to === me || (admin && s.people[p.to].guest)) && (
                <>
                  <button
                    type="button"
                    className="settle-action"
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
        !pending.length && (
          <>
            {!Object.values(s.net).some(Boolean) && <p>All settled.</p>}
            {!s.closed && <Settlement {...{ s, me, submit }} />}
          </>
        )
      )}
      <h2>Balances</h2>
      {ids.map((i) => (
        <details className="member-balance" key={i}>
          <summary>
            <span className="avatar" aria-hidden="true">
              {name(i).slice(0, 1).toUpperCase()}
            </span>{" "}
            {name(i)}{" "}
            <b
              className={
                s.net[i] < 0 ? "debt" : s.net[i] > 0 ? "credit" : "even"
              }
            >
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
    </>
  );
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
