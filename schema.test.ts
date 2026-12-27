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
