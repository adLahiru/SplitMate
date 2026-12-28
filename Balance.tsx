import {
  BedDouble,
  Ticket,
  Car,
  ShoppingBag,
  Utensils,
  ReceiptText,
  Undo2,
} from "lucide-react";
import { money } from "./Bill";
export function Balance({
  net,
  expense = false,
}: {
  net: number;
  expense?: boolean;
}) {
  const label =
    net > 0
      ? expense
        ? "you lent"
        : "you are owed"
      : net < 0
        ? expense
          ? "you borrowed"
          : "you owe"
        : expense
          ? "no change"
          : "settled up";
  return (
    <span
      className={`balance ${net > 0 ? "credit" : net < 0 ? "debt" : "even"}`}
    >
      <small>{label}</small>
      {net !== 0 && <b>{money(Math.abs(net))}</b>}
    </span>
  );
}
export function Category({
  label,
  refund,
}: {
  label: string;
  refund?: string;
}) {
  const Icon = refund
    ? Undo2
    : /food|tea|lunch|coffee|breakfast|dinner|meal|restaurant/i.test(label)
      ? Utensils
      : /taxi|car|bus|train|fuel|petrol|uber|transport/i.test(label)
        ? Car
        : /room|hotel|stay|hostel|guest house/i.test(label)
          ? BedDouble
          : /grocer|shop|market/i.test(label)
            ? ShoppingBag
            : /entry|ticket|museum|tour/i.test(label)
              ? Ticket
              : ReceiptText;
  return (
    <span
      className={`category ${Icon === Utensils ? "food" : Icon === Car ? "travel" : Icon === BedDouble ? "lodging" : ""}`}
    >
      <Icon aria-hidden="true" size={21} />
    </span>
  );
}
