import { ArrowRight, ChevronDown } from "lucide-react";
import { useState, useRef } from "react";
import { money, type State, type Submit } from "./Bill";
import { cents, suggestions } from "./ledger";

export function Settlement({
  s,
  me,
  submit,
}: {
  s: State;
  me: string;
  submit: Submit;
}) {
  const members = Object.keys(s.people).filter((id) => s.people[id].active);
  const canPay = (id: string) =>
    members.includes(id) &&
    (id === me || (s.owner === me && s.people[id].guest));
  const routes = suggestions(s.net);
  const first = routes.find((r) => canPay(r.from));
  const [sender, setSender] = useState(first?.from ?? me);
  const from = canPay(sender) ? sender : "";
  const choices = routes.filter(
    (r) => r.from === from && members.includes(r.to),
  );
  const recipients = [
    ...new Set([
      ...choices.map((r) => r.to),
      ...members.filter((id) => id !== from),
    ]),
  ];
  const [recipient, setRecipient] = useState(first?.to ?? "");
  const to = recipients.includes(recipient) ? recipient : "";
  const suggested = choices.find((r) => r.to === to)?.amount;
  const [value, setValue] = useState(first ? String(first.amount / 100) : "");
  const [review, setReview] = useState("");
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = (id: string) => s.people[id].name;
  const change = (payer: string, payee: string) => {
    setSender(payer);
    setRecipient(payee);
    const route = routes.find((r) => r.from === payer && r.to === payee);
    setValue(route ? String(route.amount / 100) : "");
    setReview("");
    setError("");
  };
  if (!members.includes(me) || members.length < 2) return null;
  let amount = 0;
  try {
    amount = cents(value);
  } catch {
    /* Show validation on submission. */
  }
  const warning =
    from && to && amount
      ? !suggested
        ? `No payment to ${name(to)} is suggested for ${name(from)}. Record ${money(amount)} anyway?`
        : amount > suggested
          ? `This is ${money(amount - suggested)} more than suggested. Record ${money(amount)} to ${name(to)} anyway?`
          : ""
      : "";
  return (
    <>
      <form
        className="payment"
        onSubmit={async (e) => {
          e.preventDefault();
          if (sending.current || !from || !to) return;
          if (!amount) {
            setError("Enter a positive amount with up to two decimal places.");
            return;
          }
          if (warning && review !== warning) {
            setReview(warning);
            return;
          }
          sending.current = true;
          setBusy(true);
          try {
            await submit({ type: "send", from, to, amount });
          } finally {
            sending.current = false;
            setBusy(false);
          }
        }}
      >
        <div className="transfer">
          <label>
            Paid by
            <span aria-hidden="true" className="avatar">
              {from ? name(from).slice(0, 1).toUpperCase() : "?"}
            </span>
            <span aria-hidden="true" className="choice">
              {from ? name(from) : "Choose payer"} <ChevronDown size={15} />
            </span>
            <select
              aria-label="Paid by"
              required
              value={from}
              onChange={(e) => {
                const id = e.target.value;
                change(id, routes.find((r) => r.from === id)?.to ?? "");
              }}
            >
              {!from && <option value="">Choose a payer</option>}
              {members.filter(canPay).map((id) => (
                <option key={id} value={id}>
                  {name(id)}
                  {id === me ? " (you)" : " (guest)"}
                </option>
              ))}
            </select>
          </label>
          <ArrowRight aria-hidden="true" size={22} />
          <label>
            Paid to
            <span aria-hidden="true" className="avatar">
              {to ? name(to).slice(0, 1).toUpperCase() : "?"}
            </span>
            <span aria-hidden="true" className="choice">
              {to ? name(to) : "Choose member"} <ChevronDown size={15} />
            </span>
            <select
              aria-label="Paid to"
              required
              value={to}
              onChange={(e) => change(from, e.target.value)}
            >
              <option value="">Choose a member</option>
              {recipients.map((id) => (
                <option key={id} value={id}>
                  {name(id)}
                  {choices.some((r) => r.to === id) ? " · Suggested" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="amount-field">
          <span className="sr-only">Amount (Rs.)</span>
          <span aria-hidden="true">Rs.</span>
          <input
            aria-label="Amount (Rs.)"
            inputMode="decimal"
            required
            placeholder="0.00"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError("");
              setReview("");
            }}
          />
        </label>
        {suggested && (
          <small>
            Suggested {money(suggested)}
            {amount > 0 &&
              amount < suggested &&
              " · " +
                money(suggested - amount) +
                " remaining on this suggestion"}
          </small>
        )}
        {error && <p role="alert">{error}</p>}
        {warning && review === warning ? (
          <>
            <p role="alert">{warning}</p>
            <div className="inline">
              <button type="button" onClick={() => change(from, "")}>
                Cancel
              </button>
              <button className="settle-action" type="submit" disabled={busy}>
                Record anyway
              </button>
            </div>
          </>
        ) : (
          <button type="submit" disabled={busy} className="primary">
            Record payment
          </button>
        )}
      </form>
      {!!routes.length && <h2>Suggested payments</h2>}
      {routes.map((r) => (
        <div className="row route" key={r.from + r.to}>
          <span>
            {name(r.from)} → {name(r.to)}
          </span>
          <b>{money(r.amount)}</b>
        </div>
      ))}
    </>
  );
}
