import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import pg from "pg";
if (!process.env.DATABASE_URL)
  throw Error("Set DATABASE_URL before running migrations");
const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10000,
});
try {
  await db.connect();
  await db.query("BEGIN");
  await db.query("SET LOCAL lock_timeout='5s'");
  await db.query("SELECT pg_advisory_xact_lock(82617401)");
  await db.query(
    "CREATE TABLE IF NOT EXISTS split_migration (version text PRIMARY KEY,checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  for (const version of readdirSync("migrations")
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync("migrations/" + version, "utf8");
    const hash = createHash("sha256").update(sql).digest("hex");
    const { rows } = await db.query(
      "select checksum from split_migration where version=$1",
      [version],
    );
    if (rows.length) {
      if (rows[0].checksum !== hash)
        throw Error("Applied migration changed: " + version);
      console.log("Verified", version);
      continue;
    }
    await db.query(sql);
    await db.query(
      "insert into split_migration(version,checksum) values($1,$2)",
      [version, hash],
    );
    console.log("Applied", version);
  }
  await db.query("COMMIT");
} catch (e) {
  await db.query("ROLLBACK").catch(() => {});
  throw e;
} finally {
  await db.end();
}
