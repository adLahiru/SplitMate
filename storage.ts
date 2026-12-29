import Dexie, { type Table } from "dexie";
import { check, ledger, command, type Cmd, type Entry } from "./ledger";
export type Trip = {
  trip: string;
  me: string;
  entries: Entry[];
  revision: number;
};
type Profile = {
  subject: string;
  name: string;
  trips: Trip[];
  admitted: boolean;
  last?: number;
};
type Pending = Entry & { trip: string; base: number };
const db = new Dexie("splitra");
db.version(1).stores({ profiles: "subject", queue: "++sequence,subject" });
const profiles: Table<Profile, string> = db.table("profiles");
const queue: Table<Pending & { sequence?: number; subject: string }, number> =
  db.table("queue");
const legacy = "device";
export function currentAccount() {
  const subject = localStorage.getItem("account");
  return subject && subject !== legacy && localStorage.getItem("deviceKey")
    ? subject
    : "";
}
export async function api(
  body: unknown,
  token?: string,
  device = localStorage.getItem("deviceKey"),
) {
  check(device, "Sign in with Google to sync");
  const r = await fetch("/api/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SplitMate-Device": device,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401) throw Error("Sign in again to sync");
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.error || "Server unavailable",
    );
  return r.json();
}
function apply(trips: Trip[], p: Pending) {
  let t = trips.find((x) => x.trip === p.trip);
  if (!t && p.c.type === "create") {
    t = { trip: p.trip, me: p.actor, revision: 0, entries: [] };
    trips.push(t);
  }
  check(t && t.revision === p.base, "Review pending changes");
  t.entries.push({ id: p.id, c: p.c, actor: p.actor });
  t.revision++;
  ledger(t.entries);
}
export async function read(subject: string) {
  check(
    subject && subject === currentAccount(),
    "Sign in with Google to continue",
  );
  // Read the server snapshot and its unsent edits at the same point in time.
  return db.transaction("r", profiles, queue, async () => {
    const profile = await profiles.get(subject);
    check(profile, "Sign in to continue");
    const pending = await queue.where({ subject }).toArray();
    const view = pending.length ? structuredClone(profile) : profile;
    let conflict = false;
    for (const p of pending) {
      try {
        apply(view.trips, p);
      } catch {
        conflict = true;
        break;
      }
    }
    return {
      ...(conflict ? profile : view),
      pending,
      conflict,
      legacyCount: (await profiles.get(legacy))?.trips.length || 0,
    };
  });
}
export async function login(token: string) {
  check(token, "Google sign-in required");
  const key = crypto.randomUUID();
  const profile: Profile = await api({ action: "list" }, token, key);
  check(
    profile.subject && profile.subject !== legacy,
    "Invalid Google account",
  );
  await reconcile(profile);
  localStorage.setItem("deviceKey", key);
  localStorage.setItem("account", profile.subject);
  return profile.subject;
}
export function logout() {
  if (navigator.onLine) void api({ action: "logout" }).catch(() => {});
  localStorage.removeItem("deviceKey");
  localStorage.removeItem("account");
}
export async function importLegacy(subject: string) {
  await db.transaction("rw", profiles, queue, async () => {
    const state = await read(subject);
    const previous = await profiles.get(legacy);
    check(
      previous && !state.pending.length,
      "Sync pending edits before importing",
    );
    for (const trip of previous.trips) {
      check(
        !state.trips.some((t) => t.trip === trip.trip),
        "Trip already exists",
      );
      for (const [base, e] of trip.entries.entries()) {
        const c = e.c.type === "create" ? { ...e.c, name: state.name } : e.c;
        const pending = { ...e, c, subject, trip: trip.trip, base };
        apply(state.trips, pending);
        await queue.add(pending);
      }
    }
    await profiles.delete(legacy);
  });
}
async function reconcile(profile: Profile) {
  await db.transaction("rw", profiles, queue, async () => {
    const pending = await queue.where({ subject: profile.subject }).toArray();
    if (pending.length) {
      const confirmed = new Set(
        profile.trips.flatMap((t) => t.entries.map((e) => e.id)),
      );
      for (const p of pending)
        if (confirmed.has(p.id)) await queue.delete(p.sequence as number);
    }
    await profiles.put({ ...profile, last: Date.now() });
  });
}
export async function save(
  subject: string,
  trip: string,
  c: Cmd,
  revision: number,
) {
  const parsed = command.parse(c);
  await db.transaction("rw", profiles, queue, async () => {
    const state = await read(subject);
    const t = state.trips.find((x) => x.trip === trip);
    check(
      !state.conflict && (t?.revision ?? 0) === revision,
      "Refresh before saving",
    );
    const p = {
      id: crypto.randomUUID(),
      actor: t?.me || trip,
      c: parsed,
      trip,
      base: revision,
      subject,
    };
    apply(state.trips, p);
    await queue.add(p);
  });
}
// Another edit may be queued while the request is in flight. Promote only
// the acknowledged operations, atomically with removing them from the queue.
async function acknowledge(
  subject: string,
  pending: (Pending & { sequence?: number })[],
) {
  await db.transaction("rw", profiles, queue, async () => {
    const profile = await profiles.get(subject);
    check(profile);
    for (const p of pending) {
      if (p.sequence === undefined || !(await queue.get(p.sequence))) continue;
      apply(profile.trips, p);
      await queue.delete(p.sequence);
    }
    await profiles.put(profile);
  });
}
export async function sync(subject: string, pull = true) {
  const device = localStorage.getItem("deviceKey");
  function active() {
    check(
      subject &&
        currentAccount() === subject &&
        device === localStorage.getItem("deviceKey"),
      "Sign in again to sync",
    );
  }
  async function download() {
    active();
    const profile: Profile = await api({ action: "list" }, undefined, device);
    active();
    check(profile.subject === subject);
    await reconcile(profile);
  }
  active();
  await navigator.locks.request(`sync-${subject}`, async () => {
    active();
    const pending = await queue.where({ subject }).toArray();
    if (pending.length) {
      try {
        for (const p of pending) {
          active();
          const { revision } = await api(
            { ...p, action: "save" },
            undefined,
            device,
          );
          check(revision === p.base + 1, "Unexpected trip revision");
        }
        active();
        await acknowledge(subject, pending);
      } catch (error) {
        // A lost response can hide a committed operation. Reconcile by
        // operation ID before offering a retry or showing a conflict.
        if (navigator.onLine) await download();
        throw error;
      }
    }
    if (pull) await download();
  });
}
export async function review(subject: string, retry: boolean) {
  return navigator.locks.request(`sync-${subject}`, async () => {
    check(subject === currentAccount());
    await db.transaction("rw", profiles, queue, async () => {
      const profile = await profiles.get(subject);
      check(profile);
      for (const p of await queue.where({ subject }).toArray()) {
        if (!retry) {
          await queue.delete(p.sequence as number);
          continue;
        }
        p.base = profile.trips.find((t) => t.trip === p.trip)?.revision ?? 0;
        apply(profile.trips, p);
        await queue.put(p);
      }
    });
  });
}
