"use client";

import { useId, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { DropdownSelect } from "@/components/dropdown-select";
import { formatDisplayDate, formatInr, formatPaymentMethod } from "@/lib/domain";
import { paymentMethods, paymentRowsErrors, paymentRowsTotal, type PaymentRow } from "@/lib/split-payments";
import type { CurrencyCode } from "@/lib/types";

export function PaymentEntries({ rows, onChange, balancePaise, today, currencyCode = "INR", required = false, disabled = false, guided = false, followUp, showTotals = true, showFormattedDates = false }: {
  rows: PaymentRow[]; onChange: (rows: PaymentRow[]) => void; balancePaise: number; today: string; currencyCode?: CurrencyCode; required?: boolean; disabled?: boolean;
  guided?: boolean;
  followUp?: ReactNode;
  showTotals?: boolean;
  showFormattedDates?: boolean;
}) {
  const id = useId();
  const errors = paymentRowsErrors(rows, balancePaise, required);
  const total = paymentRowsTotal(rows);
  const remaining = Math.max(0, balancePaise - total);
  function update(index: number, field: keyof PaymentRow, value: string) {
    onChange(rows.map((row, i) => i === index ? { ...row, [field]: value } : row));
  }
  function feedback(index: number, field: string) {
    return errors[`${index}.${field}`] ? <small id={`${id}-${index}-${field}-error`} className="field-error" role="status">{errors[`${index}.${field}`]}</small> : null;
  }
  function attrs(index: number, field: string) {
    return { id: `${id}-${index}-${field}`, "aria-invalid": Boolean(errors[`${index}.${field}`]), "aria-describedby": errors[`${index}.${field}`] ? `${id}-${index}-${field}-error` : undefined };
  }
  function removeButton(index: number) {
    return <button
      type="button"
      className={guided ? "button secondary payment-remove-icon" : "button secondary small"}
      disabled={disabled}
      onClick={() => onChange(rows.filter((_, i) => i !== index))}
      aria-label={`Remove payment ${index + 1}`}
      title={guided ? `Remove payment ${index + 1}` : undefined}
    >{guided ? <Trash2 size={16} aria-hidden="true"/> : "Remove payment"}</button>;
  }
  const addPaymentButton = <button type="button" className={`button ${guided ? "secondary " : ""}small payment-add-button`} disabled={disabled || rows.length >= 10} onClick={() => onChange([...rows, { key: crypto.randomUUID(), amount: (Math.max(0, balancePaise - total) / 100).toFixed(2), method: "cash", paid_on: today, reference: "" }])}>{guided && <Plus size={17} aria-hidden="true"/>}{rows.length ? "Add another payment" : "Add payment"}</button>;

  return <div className="payment-entries">
    <input type="hidden" name="payments" value={JSON.stringify(rows)}/>
    {rows.map((row, index) => <fieldset key={row.key} disabled={disabled} className={guided ? "payment-entry payment-entry-guided" : "payment-entry"}>
      <legend>{guided ? <span className="payment-entry-title"><span>Payment {index + 1}</span>{removeButton(index)}</span> : `Payment ${index + 1}`}</legend>
      <div className="form-grid">
        <div className="field">
          <label htmlFor={`${id}-${index}-amount`}>Amount {guided ? <span className="sr-only">({currencyCode})</span> : `(${currencyCode})`} <span className="required-marker" aria-hidden="true">*</span></label>
          {guided ? <div className="enrollment-price-input">
            <span aria-hidden="true">{currencyCode === "INR" ? "₹" : currencyCode}</span>
            <input {...attrs(index, "amount")} aria-describedby={[attrs(index, "amount")["aria-describedby"], `${id}-${index}-amount-hint`].filter(Boolean).join(" ")} type="number" inputMode="decimal" min="0.01" step="0.01" value={row.amount} onChange={event => update(index, "amount", event.target.value)} required/>
          </div> : <input {...attrs(index, "amount")} type="number" inputMode="decimal" min="0.01" step="0.01" value={row.amount} onChange={event => update(index, "amount", event.target.value)} required/>}
          {guided && <small id={`${id}-${index}-amount-hint`}>Enter the amount actually received.</small>}
          {feedback(index, "amount")}
        </div>
        <div className="field"><label htmlFor={`${id}-${index}-method`}>Method <span className="required-marker">*</span></label>{guided ? <DropdownSelect label="Method" value={row.method} options={paymentMethods.map(method => ({ value: method, label: formatPaymentMethod(method) }))} onChange={method => update(index, "method", method)} triggerProps={attrs(index, "method")}/> : <select {...attrs(index, "method")} value={row.method} onChange={event => update(index, "method", event.target.value)}>{paymentMethods.map(method => <option key={method} value={method}>{formatPaymentMethod(method)}</option>)}</select>}{feedback(index, "method")}</div>
        <div className="field"><label htmlFor={`${id}-${index}-paid_on`}>Payment date <span className="required-marker">*</span></label><input {...attrs(index, "paid_on")} type="date" value={row.paid_on} onChange={event => update(index, "paid_on", event.target.value)} required/>{showFormattedDates && row.paid_on && <small><time dateTime={row.paid_on}>{formatDisplayDate(row.paid_on)}</time></small>}{feedback(index, "paid_on")}</div>
        <div className="field"><label htmlFor={`${id}-${index}-reference`}>Reference (optional)</label><input {...attrs(index, "reference")} placeholder={guided ? row.method === "upi" ? "UPI transaction ID" : row.method === "bank_transfer" ? "Bank reference or UTR" : "Receipt or payment reference" : undefined} value={row.reference} maxLength={200} onChange={event => update(index, "reference", event.target.value)}/>{feedback(index, "reference")}</div>
      </div>
      {!guided && removeButton(index)}
    </fieldset>)}
    {!rows.length && <p className="muted">{required ? "Add a payment to collect the balance." : "No payment received now. The membership balance will remain outstanding."}</p>}
    {guided ? <div className="payment-entry-actions">
      {addPaymentButton}
      <small className="muted">For split payments, add one entry per amount and method.</small>
    </div> : addPaymentButton}
    {showTotals && <div className="payment-entry-totals">
      <div className="payment-entry-amounts" aria-live="polite">
        <span>Total paid <strong>{formatInr(total, currencyCode)}</strong></span>
        <span className={guided && remaining > 0 ? "payment-balance-due" : undefined}>Remaining balance
          <strong>{formatInr(remaining, currencyCode)}</strong>
          {guided && total === balancePaise && !Object.keys(errors).length && <small className="payment-balance-clear">No balance due</small>}
        </span>
      </div>
      {followUp}
    </div>}
    {errors.total && <p className="field-error" role="alert">{errors.total}</p>}
  </div>;
}
