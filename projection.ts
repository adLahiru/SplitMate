import { sum, type Entry, type ledger } from "./ledger.js";
type Query = (sql: string, ...values: unknown[]) => Promise<unknown>;
export async function project(
  rows: Query,
  trip: string,
  entry: Entry,
  state: ReturnType<typeof ledger>,
) {
  const { c, id } = entry;
  if (c.type === "correct")
    await rows(
      "update split_bill set voided=true where trip=$1 and id=$2",
      trip,
      c.target,
    );
  const b = state.bills[id];
  if (b) {
    await rows(
      "insert into split_bill(trip,id,original,label,total,method) values($1,$2,$3,$4,$5,$6)",
      trip,
      id,
      b.refund ?? null,
      b.label,
      sum(b.paid),
      b.mode,
    );
    await rows(
      "insert into split_payment select $1,$2,nullif(key,'fund')::uuid,value::bigint from jsonb_each_text($3)",
      trip,
      id,
      JSON.stringify(b.paid),
    );
    await rows(
      "insert into split_share select $1,$2,key::uuid,value::bigint from jsonb_each_text($3)",
      trip,
      id,
      JSON.stringify(b.shares),
    );
  }
  if (c.type === "round") {
    await rows(
      "insert into split_collection(trip,id,label) values($1,$2,$3)",
      trip,
      id,
      c.label,
    );
    await rows(
      "insert into split_target select $1,$2,key::uuid,value::bigint from jsonb_each_text($3)",
      trip,
      id,
      JSON.stringify(c.targets),
    );
  }
  if (c.type === "end")
    await rows(
      "update split_collection set closed=true where trip=$1 and id=$2",
      trip,
      c.target,
    );
  if (c.type === "receipt" || c.type === "return" || c.type === "send") {
    await rows(
      "insert into split_transfer values($1,$2,$3,$4,$5,$6,$7)",
      trip,
      id,
      c.type === "receipt" ? c.member : c.type === "send" ? c.from : null,
      c.type === "return" ? c.member : c.type === "send" ? c.to : null,
      c.type === "receipt" ? c.round : null,
      c.amount,
      c.type === "send" ? "pending" : "confirmed",
    );
  }
  if (c.type === "confirm" || c.type === "cancel" || c.type === "dispute")
    await rows(
      "update split_transfer set state=$3 where trip=$1 and id=$2",
      trip,
      c.target,
      state.payments[c.target].status,
    );
}
