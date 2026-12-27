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
export const local = "device";
let bearer = "";
export async function api(body: unknown) {
  const r = await fetch("/api/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + bearer,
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
  const profile = await profiles.get(subject);
  check(profile, "Sign in to continue");
  const pending = await queue.where({ subject }).toArray();
  const view = structuredClone(profile);
  let conflict = false;
  for (const p of pending) {
    try {
      apply(view.trips, p);
    } catch {
      conflict = true;
      break;
    }
  }
  return { ...(conflict ? profile : view), pending, conflict };
}
export async function login(token?: string) {
  bearer = token || "";
  const profile: Profile = token
    ? await api({ action: "list" })
    : (await profiles.get(local)) || {
        subject: local,
        name: "You",
        admitted: true,
        trips: [],
      };
  await reconcile(profile);
  localStorage.setItem("account", profile.subject);
  return profile.subject;
}
export function logout() {
  bearer = "";
  localStorage.removeItem("account");
}
async function reconcile(profile: Profile) {
  await db.transaction("rw", profiles, queue, async () => {
    const pending = await queue.where({ subject: profile.subject }).toArray();
    for (const p of pending)
      if (profile.trips.some((t) => t.entries.some((e) => e.id === p.id)))
        await queue.delete(p.sequence as number);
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
    if (subject === local) {
      const profile = await profiles.get(subject);
      if (profile) await profiles.put({ ...profile, trips: state.trips });
    } else await queue.add(p);
  });
}
export async function sync(subject: string) {
  if (subject === local) return;
  check(bearer, "Sign in again to sync");
  await navigator.locks.request("sync-" + subject, async () => {
    const pending = await queue.where({ subject }).toArray();
    try {
      for (const p of pending) {
        check(localStorage.getItem("account") === subject);
        await api({ ...p, action: "save" });
      }
    } finally {
      const profile: Profile = await api({ action: "list" });
      check(profile.subject === subject);
      await reconcile(profile);
    }
  });
}
export async function review(subject: string, retry: boolean) {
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
}
