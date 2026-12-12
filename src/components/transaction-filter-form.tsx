"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { DropdownSelect } from "@/components/dropdown-select";

const statuses = [
  { value: "", label: "All statuses" },
  { value: "completed", label: "Completed" },
  { value: "partial_reversal", label: "Partially reversed" },
  { value: "reversed", label: "Fully reversed" },
];
const methods = [
  { value: "", label: "All methods" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank Transfer" },
];

type Props = {
  q: string; status: string; method: string; from: string; to: string;
  today: string; sort: string; order: "asc" | "desc";
};

export function TransactionFilterForm({ q, status, method, from, to, today, sort, order }: Props) {
  const [selectedStatus, setStatus] = useState(status);
  const [selectedMethod, setMethod] = useState(method);
  const [dateError, setDateError] = useState("");

  function validateDates(event: FormEvent<HTMLFormElement>) {
    const start = event.currentTarget.elements.namedItem("from") as HTMLInputElement;
    const end = event.currentTarget.elements.namedItem("to") as HTMLInputElement;
    let error = "";
    if (start.validity.badInput || end.validity.badInput) error = "Enter a complete date.";
    else if (start.validity.rangeOverflow || end.validity.rangeOverflow) error = "Choose dates on or before today.";
    else if (!start.validity.valid || !end.validity.valid) error = "Enter a valid calendar date.";
    else if (start.value && end.value && start.value > end.value) error = "The To date must be on or after the From date.";
    setDateError(error);
    if (error) event.preventDefault();
  }

  return <form action="/transactions" method="get" noValidate className="card transaction-filters transaction-filter-bar" onSubmit={validateDates}>
    {sort !== "paid_on" && <input type="hidden" name="sort" value={sort}/>}
    {(sort !== "paid_on" || order !== "desc") && <input type="hidden" name="order" value={order}/>}
    <input type="hidden" name="status" value={selectedStatus}/>
    <input type="hidden" name="method" value={selectedMethod}/>
    <div className="field transaction-search-field">
      <label htmlFor="transaction-query">Search</label>
      <input id="transaction-query" name="q" defaultValue={q} maxLength={100} placeholder="Member, ID, receipt, reference or correction reason"/>
    </div>
    <div className="field"><span>Status</span><DropdownSelect label="Status" value={selectedStatus} options={statuses} onChange={setStatus}/></div>
    <div className="field"><span>Method</span><DropdownSelect label="Method" value={selectedMethod} options={methods} onChange={setMethod}/></div>
    <div className="field">
      <label htmlFor="transaction-from">From</label>
      <input id="transaction-from" name="from" type="date" min="0001-01-01" max={today} defaultValue={from} onChange={() => setDateError("")}/>
    </div>
    <div className="field">
      <label htmlFor="transaction-to">To</label>
      <input id="transaction-to" name="to" type="date" min="0001-01-01" max={today} defaultValue={to} onChange={() => setDateError("")}/>
    </div>
    <div className="transaction-filter-actions"><button type="submit" className="button">Apply</button><Link className="button secondary" href="/transactions">Clear</Link></div>
    {dateError && <p className="transaction-date-error" role="alert">{dateError}</p>}
  </form>;
}
