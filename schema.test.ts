import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
test("migration is repeatable and rejects duplicate operations", async () => {
  const db = new PGlite();
  try {
    const sql = readFileSync("migrations/001_trips.sql", "utf8");
    await db.exec(sql + sql);
    await db.exec(
      "insert into split_trip values(gen_random_uuid()); insert into split_event select id,1,gen_random_uuid(),'test','{}' from split_trip",
    );
    await assert.rejects(
      db.exec(
        "insert into split_event select trip,2,operation,actor,payload from split_event",
      ),
    );
  } finally {
    await db.close();
  }
});

import { issueSession, resumeSession, revokeSession } from "./session";
test("session requires both the HTTP-only cookie and this device, expires and revokes", async () => {
  const db = new PGlite();
  try {
    await db.exec(readFileSync("migrations/003_sessions.sql", "utf8"));
    const sql = db as unknown as Parameters<typeof issueSession>[0];
    const user = { sub: "subject", email: "user@example.com", name: "User" };
    const cookie = await issueSession(sql, "device-a", user);
    assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
    assert.deepEqual(await resumeSession(sql, cookie, "device-a"), user);
    assert.equal(await resumeSession(sql, cookie, "device-b"), undefined);
    assert.equal(await resumeSession(sql, "", "device-a"), undefined);
    await revokeSession(sql, cookie, "device-a");
    assert.equal(await resumeSession(sql, cookie, "device-a"), undefined);
    const next = await issueSession(sql, "device-a", user);
    await db.exec(
      "update split_session set expires_at=now()-interval '1 minute'",
    );
    assert.equal(await resumeSession(sql, next, "device-a"), undefined);
  } finally {
    await db.close();
  }
});
