"use client";

import { useState } from "react";
import Link from "next/link";
import { DropdownSelect } from "@/components/dropdown-select";
import { Feedback } from "@/components/feedback";
import { PaymentEntries } from "@/components/payment-entries";
import { usePaymentRows } from "@/components/use-payment-rows";
import { usePaymentSubmit } from "@/components/use-payment-submit";
import { formatInr } from "@/lib/domain";
import { paymentRowsErrors, paymentRowsTotal, type SplitPaymentResult } from "@/lib/split-payments";
import type { CurrencyCode, StaffHandlerOption } from "@/lib/types";

export function CollectPaymentForm({
  memberId, chargeId, balancePaise, planTotalPaise, paidPaise, planName, planPeriod,
  today, currencyCode = "INR", handlers = [], defaultHandlerId = "", action,
}: {
  memberId: string;
  chargeId: string;
  balancePaise: number;
  planTotalPaise: number;
  paidPaise: number;
  planName: string;
  planPeriod: string;
  today: string;
  currencyCode?: CurrencyCode;
  handlers?: StaffHandlerOption[];
  defaultHandlerId?: string;
  action: (data: FormData) => Promise<SplitPaymentResult>;
}) {
  const { rows, changeRows } = usePaymentRows(balancePaise, today);
  const { submit, pending, error } = usePaymentSubmit(action);
  const [handlerId, setHandlerId] = useState(defaultHandlerId);
  const collectingPaise = paymentRowsTotal(rows);
  const remainingPaise = Math.max(0, balancePaise - collectingPaise);
  const invalid = Object.keys(paymentRowsErrors(rows, balancePaise, true)).length > 0;

  return <form onSubmit={submit} className="collect-payment-form" aria-busy={pending}>
    <input type="hidden" name="member_id" value={memberId}/>
    <input type="hidden" name="charge_id" value={chargeId}/>
    <section className="card enrollment-panel collection-payment-fields" aria-labelledby="collection-payment-heading">
      <h2 id="collection-payment-heading">Payment details</h2>
      <Feedback key={error ?? "collection-feedback"} error={error}/>
      <PaymentEntries rows={rows} onChange={changeRows} balancePaise={balancePaise} today={today} currencyCode={currencyCode} required disabled={pending} guided showFormattedDates showTotals={false}/>
      <div className="field">
        <label htmlFor="collection-notes">Notes <span className="enrollment-optional">(optional)</span></label>
        <textarea id="collection-notes" name="notes" rows={2} maxLength={2000} placeholder="Add a note for staff"/>
      </div>
    </section>
    <aside className="card enrollment-summary collection-summary" aria-labelledby="collection-summary-heading">
      <div className="summary-hero">
        <p className="eyebrow" id="collection-summary-heading">Outstanding balance</p>
        <div className="summary-total">{formatInr(balancePaise, currencyCode)}</div>
        <strong>{planName}</strong>
        <small>{planPeriod}</small>
      </div>
      <div className="summary-lines">
        <div className="summary-group">
          <div className="summary-line"><span>Plan total</span><strong>{formatInr(planTotalPaise, currencyCode)}</strong></div>
          <div className="summary-line"><span>Already paid</span><strong>{formatInr(paidPaise, currencyCode)}</strong></div>
        </div>
        <div className="summary-group" aria-live="polite">
          <div className="summary-line"><span>Collecting now</span><strong>{formatInr(collectingPaise, currencyCode)}</strong></div>
          <div className={`summary-line${remainingPaise > 0 ? " outstanding" : ""}`}><span>Balance after payment</span><strong>{formatInr(remainingPaise, currencyCode)}</strong></div>
        </div>
      </div>
      <div className="summary-actions">
        {handlers.length > 0 && <div className="field enrollment-handler-picker">
          <label htmlFor="collection-handler">Handled by <span className="required-marker">*</span></label>
          <input type="hidden" name="handled_by_gym_user_id" value={handlerId}/>
          <DropdownSelect label="Handled by" value={handlerId} onChange={setHandlerId} options={handlers.map((handler) => ({ value: handler.id, label: handler.display_name }))} triggerProps={{ id: "collection-handler", disabled: pending }}/>
        </div>}
        <button type="submit" className="button" disabled={pending || invalid || (handlers.length > 0 && !handlerId)}>{pending ? "Recording payments…" : "Record payments & issue receipts"}</button>
        <Link className="button secondary" href={`/members/${memberId}?view=history`}>Cancel</Link>
      </div>
    </aside>
  </form>;
}
