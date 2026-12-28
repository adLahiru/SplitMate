import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ledger,
  split,
  cents,
  suggestions,
  type Cmd,
  type Entry,
} from "./ledger";
const group: Entry[] = [];
function add(id: string, c: Cmd) {
  group.push({ id, c, actor: "a" });
}
add("trip", { type: "create", name: "A", label: "Ella", date: "2026-12-27" });
for (const name of "bcde") add(name, { type: "guest", name });
const parts = { a: 1, b: 1, c: 1, d: 1, e: 1 };
const meal = {
  type: "bill",
  label: "Lunch",
  paid: { a: 100000, b: 300000 },
  mode: "Equal",
  parts,
} as const;
test("two payers and deterministic splits", () => {
  const { net } = ledger([...group, { actor: "a", id: "x", c: meal }]);
  assert.deepEqual(net, {
    a: 20000,
    b: 220000,
    c: -80000,
    d: -80000,
    e: -80000,
  });
  assert.equal(suggestions(net).length, 4);
  assert.deepEqual(split(10000, { c: 1, b: 1, a: 1 }, "Equal"), {
    a: 3334,
    b: 3333,
    c: 3333,
  });
  assert.deepEqual(split(400, { a: 2, b: 1, c: 1 }, "Weight"), {
    a: 200,
    b: 100,
    c: 100,
  });
  assert.equal(split(400, { a: 2500, b: 7500 }, "Percent").a, 100);
  assert.throws(() => split(400, { a: 399 }, "Exact"));
  assert.throws(() => cents("1.009"));
});
test("cash, reimbursement, refund cap and double confirmation", () => {
  const log = [...group];
  function run(c: Cmd) {
    log.push({ id: String(log.length), actor: "a", c });
    return ledger(log);
  }
  run({ type: "round", label: "Cash", targets: parts });
  for (const member of "abcd")
    run({ type: "receipt", round: "5", amount: 100000, member });
  run({ ...meal, paid: { fund: 250000, b: 150000 } });
  const s = run({ type: "return", amount: 150000, member: "b" });
  assert.equal(s.fund, 0);
  assert.equal(s.net.b, 20000);
  assert.equal(s.spent, 400000);
  run({ type: "send", from: "e", to: "a", amount: 10000 });
  assert.equal(run({ type: "confirm", target: "12" }).net.a, 10000);
  assert.throws(() => run({ type: "confirm", target: "12" }));
  log.pop();
  assert.equal(run({ ...meal, refund: "10" }).spent, 0);
  assert.throws(() => run({ ...meal, refund: "10" }));
});

test("payments only change balances once, on receipt", () => {
  const base: Entry[] = [
    ...group.slice(0, 3),
    {
      id: "lunch",
      actor: "a",
      c: { ...meal, parts: { b: 1 }, paid: { a: 100000 } },
    },
  ];
  const apply = (...commands: Cmd[]) =>
    ledger([
      ...base,
      ...commands.map((c, i) => ({ actor: "a", id: String(i), c })),
    ]);
  const send = { type: "send", from: "b", to: "a", amount: 40000 } as const;
  const confirm = { type: "confirm", target: "0" } as const;
  assert.deepEqual(apply(send).net, apply().net);
  assert.deepEqual(
    apply(send, { type: "dispute", target: "0" }).net,
    apply().net,
  );
  for (const amount of [40000, 100000, 120000]) {
    const { net } = apply({ ...send, amount }, confirm);
    assert.deepEqual(net, { a: 100000 - amount, b: amount - 100000, c: 0 });
  }
  assert.deepEqual(apply({ ...send, to: "c" }, confirm).net, {
    a: 100000,
    b: -60000,
    c: -40000,
  });
  assert.throws(() => apply({ ...send, to: "b" }));
  assert.throws(() => apply(send, send));
  assert.throws(() => apply(send, confirm, confirm));
  for (const invalid of ["0", "-1", "1.234", "NaN", ""])
    assert.throws(() => cents(invalid));
});
