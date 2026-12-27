import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { execute } from "./api/sync";
test("private invite, replay, stale write and unauthorized access", async () => {
  const db = new PGlite();
  try {
    await db.exec(readFileSync("migrations/001_trips.sql", "utf8"));
    await db.exec(readFileSync("migrations/002_ledger.sql", "utf8"));
    const trip = randomUUID();
    const run = (input: unknown, user = "a") =>
      db.transaction((tx) =>
        execute(
          tx as unknown as Parameters<typeof execute>[0],
          input,
          user,
          user,
          user + "@example.com",
        ),
      );
    const create = {
      trip,
      action: "save",
      id: randomUUID(),
      base: 0,
      c: { type: "create", date: "2026-12-27", label: "Ella", name: "a" },
    };
    await run({ ...create, trip: randomUUID(), id: randomUUID() }, "c");
    await run(create);
    await assert.rejects(run(create, "b"));
    assert.deepEqual(await run(create), { revision: 1 });
    assert.deepEqual((await run({ action: "list" }, "b")).trips, []);
    const { token } = await run({ action: "invite", trip });
    await run({ action: "join", token }, "b");
    await assert.rejects(run({ action: "join", token }, "c"));
    const save = {
      ...create,
      id: randomUUID(),
      c: { type: "guest", name: "x" },
    };
    await assert.rejects(run(save));
    await run({ ...save, base: 2 });
    await assert.rejects(
      run(
        {
          ...save,
          base: 3,
          id: randomUUID(),
          c: { type: "return", member: trip, amount: 10 },
        },
        "b",
      ),
    );
    assert.equal((await run({ action: "list" })).trips?.[0].entries.length, 3);
    const post = (base: number, c: unknown) =>
      run({ ...save, base, id: randomUUID(), c });
    const round = randomUUID();
    await run({
      ...save,
      id: round,
      base: 3,
      c: { type: "round", label: "Cash", targets: { [trip]: 100 } },
    });
    await post(4, { type: "receipt", member: trip, round, amount: 100 });
    await post(5, {
      type: "bill",
      label: "Tea",
      paid: { fund: 100 },
      parts: { [trip]: 1 },
      mode: "Equal",
    });
    assert.deepEqual(
      (await db.query("select amount::int as n from split_share")).rows[0],
      { n: 100 },
    );
    const claim = await run({
      action: "invite",
      trip,
      guest: save.id,
      email: "d@example.com",
    });
    await assert.rejects(run({ action: "join", token: claim.token }, "c"));
    await run({ action: "join", token: claim.token }, "d");
    assert.equal((await run({ action: "list" }, "d")).trips?.[0].me, save.id);
  } finally {
    await db.close();
  }
});
