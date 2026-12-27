import { z } from "zod";
const id = z.uuid(),
  label = z.string().trim().min(1).max(80),
  amount = z.int().positive().max(1e12);
const lines = z.record(id, amount);
const bill = z.object({
  type: z.literal("bill"),
  label,
  paid: z.record(z.union([id, z.literal("fund")]), amount),
  parts: lines,
  mode: z.enum(["Equal", "Exact", "Percent", "Weight"]),
  refund: id.optional(),
});
export const command = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create"),
    label,
    date: z.iso.date(),
    name: label,
  }),
  z.object({ type: z.literal("guest"), name: label }),
  z.object({ type: z.literal("join"), name: label, guest: id.optional() }),
  z.object({
    type: z.enum(["remove", "keeper", "owner", "acceptKeeper"]),
    member: id,
  }),
  bill,
  z.object({
    type: z.literal("correct"),
    target: id,
    reason: label,
    replacement: bill.optional(),
  }),
  z.object({ type: z.literal("round"), label, targets: lines }),
  z.object({ type: z.literal("end"), target: id }),
  z.object({ type: z.literal("receipt"), member: id, amount, round: id }),
  z.object({ type: z.literal("return"), member: id, amount }),
  z.object({ type: z.literal("send"), from: id, to: id, amount }),
  z.object({ type: z.enum(["confirm", "dispute", "cancel"]), target: id }),
  z.object({ type: z.enum(["close", "reopen"]) }),
]);
export type Cmd = z.infer<typeof command>;
export type Entry = { id: string; actor: string; c: Cmd };
export type Lines = Record<string, number>;
export function check(ok: unknown, msg = "Action unavailable"): asserts ok {
  if (!ok) throw Error(msg);
}
export function cents(s: string) {
  check(
    /^\d{1,11}(\.\d{1,2})?$/.test(s),
    "Enter rupees with up to two decimals",
  );
  return amount.parse(Math.round(Number(s) * 100));
}
export function sum(l: Lines) {
  return Object.values(l).reduce((a, b) => z.int().parse(a + b), 0);
}
export function split(total: number, parts: Lines, mode: string) {
  amount.parse(total);
  const ids = Object.keys(parts).sort();
  check(ids.length, "Select at least one person");
  if (mode === "Exact") {
    check(sum(parts) === total, "Exact shares must match payments");
    return parts;
  }
  const weights = ids.map((i) =>
    BigInt(mode === "Equal" ? 1 : amount.parse(parts[i])),
  );
  const d = weights.reduce((a, b) => a + b);
  check(mode !== "Percent" || d === 10000n, "Percentages must total 100%");
  const out: Lines = {};
  const ranked = ids
    .map((i, k) => {
      const n = BigInt(total) * weights[k];
      out[i] = Number(n / d);
      return { i, r: n % d };
    })
    .sort((a, b) => Number(b.r - a.r));
  for (const { i } of ranked.slice(0, total - sum(out))) out[i]++;
  return out;
}
type Person = { name: string; active: boolean; guest: boolean };
type Bill = z.infer<typeof bill> & { actor: string; shares: Lines };
type Payment = {
  from: string;
  to: string;
  amount: number;
  status: "pending" | "confirmed" | "disputed" | "cancelled";
};
export function ledger(entries: Entry[]) {
  let owner = "",
    keeper = "",
    nextKeeper = "",
    title = "",
    date = "",
    closed = false,
    fund = 0,
    spent = 0;
  const people: Record<string, Person> = {},
    net: Lines = {},
    bills: Record<string, Bill> = {},
    payments: Record<string, Payment> = {},
    rounds: Record<
      string,
      { label: string; targets: Lines; received: Lines; open: boolean }
    > = {};
  function post(b: Bill, sign: number) {
    const factor = b.refund ? -sign : sign;
    spent += factor * sum(b.paid);
    for (const [i, n] of Object.entries(b.paid))
      if (i === "fund") fund -= factor * n;
      else net[i] += factor * n;
    for (const [i, n] of Object.entries(b.shares)) net[i] -= factor * n;
  }
  for (const { id: key, actor, c } of entries) {
    const admin = actor === owner,
      cash = actor === keeper;
    if (c.type === "create") {
      check(!owner);
      owner = keeper = actor;
      title = c.label;
      date = c.date;
      people[actor] = { name: c.name, active: true, guest: false };
      net[actor] = 0;
      continue;
    }
    check(owner && (!closed || c.type === "reopen"), "Trip closed");
    if (c.type === "join" || c.type === "guest") {
      const i = c.type === "guest" ? key : actor;
      if (c.type === "guest") check(people[actor]?.active);
      if (c.type === "join" && c.guest) {
        check(i === c.guest && people[i]?.guest && people[i].active);
        people[i].guest = false;
      } else {
        check(!people[i]);
        people[i] = { name: c.name, active: true, guest: c.type === "guest" };
        net[i] = 0;
      }
      continue;
    }
    check(people[actor]?.active, "Membership required");
    switch (c.type) {
      case "remove":
      case "owner":
      case "keeper":
      case "acceptKeeper": {
        const i = c.member;
        check(people[i]?.active);
        if (c.type === "remove") {
          check(admin && ![owner, keeper, nextKeeper].includes(i));
          people[i].active = false;
        } else {
          check(!people[i].guest);
          if (c.type === "owner") {
            check(admin);
            owner = i;
          }
          if (c.type === "keeper") {
            check(cash);
            nextKeeper = i;
          }
          if (c.type === "acceptKeeper") {
            check(actor === nextKeeper && actor === i);
            keeper = i;
            nextKeeper = "";
          }
        }
        break;
      }
      case "correct":
      case "bill": {
        let b: z.infer<typeof bill> | undefined;
        if (c.type === "correct") {
          const old = bills[c.target];
          check(
            old && (admin || actor === old.actor) && (!old.paid.fund || cash),
          );
          check(
            !Object.values(bills).some((x) => x.refund === c.target),
            "Reverse credits first",
          );
          post(old, -1);
          delete bills[c.target];
          b = c.replacement;
        } else b = c;
        if (!b) break;
        check(!b.paid.fund || cash, "Only the keeper can use common cash");
        for (const i of [...Object.keys(b.paid), ...Object.keys(b.parts)])
          check(i === "fund" || people[i]?.active || (b.refund && people[i]));
        const shares = split(sum(b.paid), b.parts, b.mode);
        if (b.refund) {
          const original = bills[b.refund];
          check(original && !original.refund);
          const previous = Object.values(bills).filter(
            (x) => x.refund === b.refund,
          );
          for (const [i, n] of Object.entries(shares))
            check(
              n + previous.reduce((a, x) => a + (x.shares[i] || 0), 0) <=
                original.shares[i],
              "Refund exceeds remaining share",
            );
        }
        bills[key] = { ...b, actor, shares };
        post(bills[key], 1);
        break;
      }
      case "round":
        check(
          cash &&
            sum(c.targets) > 0 &&
            Object.keys(c.targets).every((i) => people[i]?.active),
        );
        rounds[key] = { ...c, received: {}, open: true };
        break;
      case "end":
        check(cash && rounds[c.target]?.open);
        rounds[c.target].open = false;
        break;
      case "receipt": {
        const r = rounds[c.round];
        check(cash && r?.open && r.targets[c.member]);
        r.received[c.member] = (r.received[c.member] || 0) + c.amount;
        net[c.member] += c.amount;
        fund += c.amount;
        break;
      }
      case "return":
        check(cash && people[c.member]);
        net[c.member] -= c.amount;
        fund -= c.amount;
        break;
      case "send":
        check(
          (actor === c.from || (admin && people[c.from]?.guest)) &&
            people[c.to] &&
            c.to !== c.from &&
            !Object.values(payments).some(
              (p) => p.from === c.from && p.status === "pending",
            ),
        );
        payments[key] = { ...c, status: "pending" };
        break;
      case "confirm":
      case "dispute":
      case "cancel": {
        const p = payments[c.target];
        if (c.type === "cancel") {
          check(admin && p?.status === "disputed");
          p.status = "cancelled";
          break;
        }
        check(
          p?.status === "pending" &&
            (actor === p.to || (admin && people[p.to].guest)),
        );
        if (c.type === "confirm") {
          net[p.from] += p.amount;
          net[p.to] -= p.amount;
          p.status = "confirmed";
        } else p.status = "disputed";
        break;
      }
      case "close":
        check(
          admin &&
            !fund &&
            !Object.values(net).some(Boolean) &&
            !Object.values(rounds).some((r) => r.open) &&
            !Object.values(payments).some((p) =>
              ["pending", "disputed"].includes(p.status),
            ) &&
            !nextKeeper,
          "Clear all balances, requests and confirmations first",
        );
        closed = true;
        break;
      case "reopen":
        check(admin);
        closed = false;
        break;
    }
    check(fund >= 0, "Insufficient common cash");
    check(
      Number.isSafeInteger(spent) &&
        Number.isSafeInteger(fund) &&
        sum(net) === fund,
      "Ledger limit reached",
    );
  }
  return {
    owner,
    keeper,
    nextKeeper,
    title,
    date,
    closed,
    people,
    net,
    bills,
    payments,
    rounds,
    fund,
    spent,
  };
}
export function suggestions(values: Lines) {
  const n = { ...values },
    out = [];
  while (true) {
    const ids = Object.keys(n).sort();
    const from = ids.reduce((a, b) => (n[a] <= n[b] ? a : b)),
      to = ids.reduce((a, b) => (n[a] >= n[b] ? a : b));
    const amount = Math.min(-n[from], n[to]);
    if (amount <= 0) return out;
    out.push({ from, to, amount });
    n[from] += amount;
    n[to] -= amount;
  }
}
