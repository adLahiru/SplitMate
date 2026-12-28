import { useState } from "react";
import { cents, type ledger, sum, split, type Cmd, type Lines } from "./ledger";
export type State = ReturnType<typeof ledger>;
export type Submit = (c: Cmd) => Promise<void>;
type Purchase = Extract<Cmd, { type: "bill" }>;
export const money = (n: number) =>
  "Rs. " +
  (n / 100).toLocaleString("en-US", {
    minimumFractionDigits: n % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
export const message = (e: unknown) =>
  e instanceof Error && e.name !== "ZodError"
    ? e.message
    : "Check the names and amounts";
export function Bill({
  s,
  me,
  submit,
  edit,
  refund,
}: {
  s: State;
  me: string;
  submit: Submit;
  edit?: string;
  refund?: string;
}) {
  const prev = edit ? s.bills[edit] : undefined;
  const original = refund || prev?.refund;
  const members = Object.keys(s.people).filter(
    (i) => s.people[i].active || original,
  );
  const [mode, choose] = useState<Purchase["mode"]>(prev?.mode || "Equal");
  const [selected, select] = useState(
    prev
      ? Object.keys(prev.parts)
      : original
        ? Object.keys(s.bills[original].shares)
        : members,
  );
  const [paid, setPaid] = useState<Record<string, string>>(
    Object.fromEntries(
      Object.entries(prev?.paid || {}).map(([k, v]) => [k, String(v / 100)]),
    ),
  );
  const [values, set] = useState<Record<string, string>>(
    Object.fromEntries(
      Object.entries(prev?.parts || {}).map(([k, v]) => [
        k,
        String(v / (prev?.mode === "Weight" ? 1 : 100)),
      ]),
    ),
  );
  let preview: Lines = {},
    total = 0,
    error = "";
  const payments: Lines = {},
    parts: Lines = {};
  try {
    for (const [i, v] of Object.entries(paid))
      if (v && Number(v) !== 0) payments[i] = cents(v);
    total = sum(payments);
    for (const i of selected)
      parts[i] =
        mode === "Equal"
          ? 1
          : mode === "Weight"
            ? Number(values[i] || 1)
            : cents(values[i] || "");
    if (!total) throw Error("Enter a payment above zero");
    preview = split(total, parts, mode);
  } catch (e) {
    error = message(e);
  }
  return (
    <form
      className="expense-form"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const b: Purchase = {
          type: "bill",
          label: String(data.get("label")),
          paid: payments,
          mode,
          parts,
          refund: original,
        };
        void submit(
          edit
            ? {
                type: "correct",
                target: edit,
                reason: String(data.get("reason")),
                replacement: b,
              }
            : b,
        );
      }}
    >
      <h1>
        {edit
          ? "Correct expense"
          : original
            ? "Merchant refund"
            : "Add expense"}
      </h1>
      <label>
        Description
        <input
          required
          name="label"
          maxLength={80}
          placeholder="Lunch, tickets, taxi…"
          defaultValue={
            prev?.label || (refund ? "Refund · " + s.bills[refund].label : "")
          }
        />
      </label>
      <h2>{original ? "Received by" : "Paid by"}</h2>
      {[...members, ...(s.keeper === me ? ["fund"] : [])].map((i) => (
        <label className="row" key={i}>
          {i === "fund" ? "Common fund" : s.people[i].name}
          <input
            className="num"
            placeholder="0.00"
            inputMode="decimal"
            value={paid[i] || ""}
            onChange={(e) => setPaid({ ...paid, [i]: e.target.value })}
          />
        </label>
      ))}
      <b className="row expense-total">
        Total <span>{money(total)}</span>
      </b>
      <div className="row split-method">
        <h2>Split between</h2>
        <select
          aria-label="Split method"
          value={mode}
          onChange={(e) => {
            choose(e.target.value as Purchase["mode"]);
            set({});
          }}
        >
          {["Equal", "Exact", "Percent", "Weight"].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      {members.map((i) => (
        <div className="row" key={i}>
          <label className="inline">
            <input
              type="checkbox"
              checked={selected.includes(i)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, i]
                    : selected.filter((x) => x !== i),
                )
              }
            />
            {s.people[i].name}
          </label>
          {mode !== "Equal" && selected.includes(i) && (
            <input
              className="num"
              aria-label={s.people[i].name + " " + mode}
              inputMode="decimal"
              placeholder={
                mode === "Weight" ? "1" : mode === "Percent" ? "%" : "0.00"
              }
              value={values[i] || ""}
              onChange={(e) => set({ ...values, [i]: e.target.value })}
            />
          )}
          {preview[i] !== undefined && <small>{money(preview[i])}</small>}
        </div>
      ))}
      {edit && (
        <label>
          Reason
          <input required name="reason" maxLength={80} />
        </label>
      )}
      <p aria-live="polite">
        {error === "Enter a payment above zero"
          ? "Enter the amount each person paid."
          : error}
      </p>
      <button type="submit" className="primary" disabled={!!error}>
        Save {original ? "refund" : "expense"} · {money(total)}
      </button>
    </form>
  );
}
