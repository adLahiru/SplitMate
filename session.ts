import { randomBytes, createHash } from "node:crypto";
import type { PoolClient } from "pg";
type DB = Pick<PoolClient, "query">;
type Identity = { sub: string; name: string; email: string };
const cookieName = "__Host-splitmate";
const options = "; Path=/; Secure; HttpOnly; SameSite=Strict";
export const expiredCookie = cookieName + "=; Max-Age=0" + options;
function key(cookie: string, device: string) {
  const secret = cookie
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  if (!secret || !device) return null;
  return createHash("sha256")
    .update(secret + ":" + device)
    .digest("hex");
}
export async function issueSession(db: DB, device: string, user: Identity) {
  const cookie = cookieName + "=" + randomBytes(32).toString("hex");
  await db.query("delete from split_session where expires_at<=now()");
  await db.query(
    "insert into split_session(digest,subject,display_name,email) values($1,$2,$3,$4)",
    [key(cookie, device), user.sub, user.name, user.email],
  );
  return cookie + "; Max-Age=2592000" + options;
}
export async function resumeSession(
  db: DB,
  cookie: string,
  device: string,
): Promise<Identity | undefined> {
  const digest = key(cookie, device);
  if (!digest) return;
  return (
    await db.query(
      "select subject as sub,display_name as name,email from split_session where digest=$1 and expires_at>now()",
      [digest],
    )
  ).rows[0];
}
export async function revokeSession(db: DB, cookie: string, device: string) {
  await db.query("delete from split_session where digest=$1", [
    key(cookie, device),
  ]);
}
