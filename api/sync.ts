import {
  issueSession,
  resumeSession,
  revokeSession,
  expiredCookie,
} from "../session.js";
import { project } from "../projection.js";
import { Pool, type PoolClient } from "pg";
import { OAuth2Client } from "google-auth-library";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { ledger, command, check, type Entry } from "../ledger.js";
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
const google = new OAuth2Client();
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({
    action: z.literal("join"),
    token: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({
    action: z.literal("invite"),
    trip: z.uuid(),
    guest: z.uuid().optional(),
    email: z.email().optional(),
  }),
  z.object({ action: z.literal("revoke"), trip: z.uuid() }),
  z.object({
    action: z.literal("save"),
    trip: z.uuid(),
    base: z.int().nonnegative(),
    id: z.uuid(),
    c: command,
  }),
]);
export async function execute(
  db: Pick<PoolClient, "query">,
  input: unknown,
  subject: string,
  name: string,
  email: string,
) {
  const q = request.parse(input);
  async function rows(sql: string, ...values: unknown[]) {
    return (await db.query(sql, values)).rows;
  }
  if (q.action === "list") {
    const trips = await rows(
      `select m.trip,m.id as me, t.revision,
(select json_agg(payload order by revision) from split_event e where e.trip=m.trip) as entries
from split_member m join split_trip t on t.id=m.trip where m.active and m.subject=$1`,
      subject,
    );
    return { trips, subject, name, admitted: true };
  }
  const token =
    q.action === "join"
      ? [digest(q.token), digest(q.token + "|" + email.toLowerCase())]
      : [];
  const trip =
    q.action === "join"
      ? (
          await rows(
            "select trip from split_invite where digest=any($1::text[])",
            token,
          )
        )[0]?.trip
      : q.trip;
  check(trip, "Invalid invitation");
  if (q.action === "save" && q.c.type === "create") {
    await rows(
      "insert into split_trip(id) values($1) on conflict do nothing",
      trip,
    );
  }
  const [t] = await rows(
    "select revision from split_trip where id=$1 for update",
    trip,
  );
  check(t);
  const [member] = await rows(
    "select id,active from split_member where trip=$1 and subject=$2",
    trip,
    subject,
  );
  const entries: Entry[] = (
    await rows(
      "select payload from split_event where trip=$1 order by revision",
      trip,
    )
  ).map((r) => r.payload);
  let entry: Entry;
  if (q.action === "join") {
    const [invite] = await rows(
      `delete from split_invite i where digest=any($1::text[]) and expires>now() and exists(select 1 from split_member m where m.trip=i.trip and m.id=i.issuer and active) returning guest,issuer`,
      token,
    );
    check(invite && !member, "Invitation expired or already joined");
    if (invite.guest)
      check(ledger(entries).owner === invite.issuer, "Owner approval required");
    entry = {
      id: randomUUID(),
      actor: invite.guest || randomUUID(),
      c: command.parse({
        type: "join",
        name,
        guest: invite.guest ?? undefined,
      }),
    };
  } else {
    const creating =
      q.action === "save" && q.c.type === "create" && !t.revision;
    check(creating || member?.active, "Access denied");
    const actor = creating ? trip : member.id;
    if (q.action !== "save") {
      if (q.action === "revoke") {
        await rows(
          "delete from split_invite where trip=$1 and issuer=$2",
          trip,
          actor,
        );
        return { ok: true };
      }
      const s = ledger(entries);
      check(
        !s.closed &&
          (!q.guest ||
            (actor === s.owner &&
              s.people[q.guest]?.active &&
              s.people[q.guest].guest)),
      );
      check(!q.guest || q.email, "Confirm the Google email for this guest");
      const secret = randomBytes(32).toString("hex");
      await rows(
        "insert into split_invite(digest,trip,issuer,guest) values($1,$2,$3,$4)",
        digest(q.guest ? secret + "|" + q.email?.toLowerCase() : secret),
        trip,
        actor,
        q.guest ?? null,
      );
      return { token: secret };
    }
    check(q.c.type !== "join");
    entry = { actor, id: q.id, c: q.c };
    const [old] = await rows(
      "select revision,actor,payload=$2::jsonb as same from split_event where operation=$1",
      q.id,
      JSON.stringify(entry),
    );
    if (old) {
      check(old.actor === subject && old.same);
      return { revision: old.revision };
    }
    check(q.base === t.revision, "Revision changed. Review your edit.");
  }
  const state = ledger([...entries, entry]);
  await project(rows, trip, entry, state);
  const c = entry.c;
  if (c.type === "create" || c.type === "guest" || c.type === "join") {
    if (c.type === "join" && c.guest)
      await rows(
        "update split_member set subject=$3 where trip=$1 and id=$2 and subject is null",
        trip,
        c.guest,
        subject,
      );
    else
      await rows(
        "insert into split_member values($1,$2,$3,true)",
        trip,
        c.type === "guest" ? entry.id : entry.actor,
        c.type === "guest" ? null : subject,
      );
  }
  if (c.type === "remove")
    await rows(
      "update split_member set active=false where trip=$1 and id=$2",
      trip,
      c.member,
    );
  await rows(
    "insert into split_event(trip,revision,operation,actor,payload) values($1,$2,$3,$4,$5)",
    trip,
    t.revision + 1,
    entry.id,
    subject,
    JSON.stringify(entry),
  );
  await rows("update split_trip set revision=revision+1 where id=$1", trip);
  return { revision: t.revision + 1 };
}
export default async function handler(
  req: IncomingMessage & { body: unknown },
  res: ServerResponse,
) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const client = process.env.GOOGLE_CLIENT_ID;
  if (req.method === "GET") return res.end(JSON.stringify({ client }));
  if (!client || !process.env.DATABASE_URL || req.method !== "POST")
    return res.writeHead(503).end();
  const cookie = req.headers.cookie || "";
  const header = req.headers["x-splitmate-device"];
  const device =
    typeof header === "string" && z.uuid().safeParse(header).success
      ? header
      : "";
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token && (!device || !cookie)) return res.writeHead(401).end();
  const payload = token
    ? (
        await google
          .verifyIdToken({ idToken: token, audience: client })
          .catch(() => null)
      )?.getPayload()
    : null;
  if (token && (!payload?.email_verified || !payload.email || !payload.sub))
    return res.writeHead(401).end();
  const db = await pool.connect();
  try {
    const signingIn =
      payload?.email && payload.sub
        ? {
            sub: payload.sub,
            email: payload.email,
            name: payload.name || payload.given_name || "Member",
          }
        : undefined;
    const user = signingIn || (await resumeSession(db, cookie, device));
    if (!user) return res.writeHead(401).end();
    if (
      !signingIn &&
      z.object({ action: z.literal("logout") }).safeParse(req.body).success
    ) {
      await revokeSession(db, cookie, device);
      res.setHeader("Set-Cookie", expiredCookie);
      return res.end("{}");
    }
    await db.query("BEGIN");
    const result = await execute(
      db,
      req.body,
      user.sub,
      user.name || "Member",
      user.email,
    );
    const session =
      signingIn && device ? await issueSession(db, device, signingIn) : null;
    await db.query("COMMIT");
    if (session) res.setHeader("Set-Cookie", session);
    res.end(JSON.stringify(result));
  } catch (error) {
    await db.query("ROLLBACK");
    res.writeHead(409).end(
      JSON.stringify({
        error:
          error instanceof z.ZodError
            ? "Invalid fields"
            : error instanceof Error && !("code" in error)
              ? error.message
              : "Could not save change",
      }),
    );
  } finally {
    db.release();
  }
}
