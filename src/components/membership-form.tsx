"use client";

import { useState } from "react";
import { Dumbbell, Tag } from "lucide-react";
import type { CurrencyCode, Plan, StaffHandlerOption } from "@/lib/types";
import { calculateExpiry, calculatePaymentFollowUpDate, calculateRenewalStart, formatDisplayDate, formatInr } from "@/lib/domain";
import { PaymentEntries } from "@/components/payment-entries";
import { DropdownSelect } from "@/components/dropdown-select";
import { Feedback } from "@/components/feedback";
import { usePaymentRows } from "@/components/use-payment-rows";
import { usePaymentSubmit } from "@/components/use-payment-submit";
import { paymentRowsErrors, paymentRowsTotal, type SplitPaymentResult } from "@/lib/split-payments";

function planEndDate(plan: Plan | undefined, startDate: string) {
  return plan && startDate ? calculateExpiry(startDate, plan.duration_value, plan.duration_unit) : "";
}
function formatPlanLabel(plan: Plan) {
  const unit = plan.duration_value === 1 ? plan.duration_unit.slice(0, -1) : plan.duration_unit;
  return `${plan.name} · ${plan.duration_value} ${unit}`;
}

function toPaise(value: string) { return Math.max(0, Math.round((Number(value) || 0) * 100)); }

export function MembershipForm({ memberId, plans, handlers = [], defaultHandlerId = "", action, today, currencyCode = "INR", renew = false, embedded = false, currentExpiry, defaultPlanId, previousPricing, error, returnPath }: { memberId: string; plans: Plan[]; handlers?: StaffHandlerOption[]; defaultHandlerId?: string; action: (data: FormData) => Promise<SplitPaymentResult>; today: string; currencyCode?: CurrencyCode; renew?: boolean; embedded?: boolean; currentExpiry?: string; defaultPlanId?: string | null; previousPricing?: { planName: string; subtotalPaise: number; discountPaise: number }; error?: string; returnPath?: string }) {
  const initialPlan = plans.find((plan) => plan.id === defaultPlanId) ?? plans[0];
  const [planId, setPlanId] = useState(initialPlan?.id ?? "");
  const [handlerId, setHandlerId] = useState(defaultHandlerId);
  const [subtotal, setSubtotal] = useState(initialPlan ? (initialPlan.default_fee_paise / 100).toFixed(2) : "0.00");
  const [discount, setDiscount] = useState("0");
  const [gstRate, setGstRate] = useState("0");
  const [startDate, setStartDate] = useState(today);
  const effectiveStartDate = startDate ? renew ? calculateRenewalStart(currentExpiry ?? null, startDate) : startDate : "";
  const selectedPlan = plans.find((plan) => plan.id === planId);
  const [endDate, setEndDate] = useState(planEndDate(selectedPlan, effectiveStartDate));
  const [followUpDate, setFollowUpDate] = useState(() => calculatePaymentFollowUpDate(effectiveStartDate || today));
  const taxable = Math.max(0, toPaise(subtotal) - toPaise(discount));
  const taxPaise = Math.round(taxable * (Number(gstRate) || 0) / 100);
  const totalPaise = taxable + taxPaise;
  const { rows, changeRows } = usePaymentRows(totalPaise, today);
  const paidPaise = paymentRowsTotal(rows);
  const balancePaise = Math.max(0, totalPaise - paidPaise);
  const { submit, pending, error: submissionError } = usePaymentSubmit(action);
  const invalidPayments = Object.keys(paymentRowsErrors(rows, totalPaise)).length > 0;
  const guided = renew && embedded;
  const previousDiscount = previousPricing?.discountPaise ?? 0;
  const previousDiscountFits = previousDiscount <= toPaise(subtotal);
  const previousDiscountApplied = toPaise(discount) === previousDiscount;

  function selectPlan(id: string) {
    setPlanId(id);
    const plan = plans.find((item) => item.id === id);
    if (plan) {
      setSubtotal((plan.default_fee_paise / 100).toFixed(2));
      setEndDate(planEndDate(plan, effectiveStartDate));
    }
  }

  function changeStartDate(value: string) {
    setStartDate(value);
    const nextStart = value ? renew ? calculateRenewalStart(currentExpiry ?? null, value) : value : "";
    setEndDate(planEndDate(selectedPlan, nextStart));
    setFollowUpDate(nextStart ? calculatePaymentFollowUpDate(nextStart) : today);
  }

  const followUpField = balancePaise > 0 && <div className={`field payment-follow-up-field${guided ? " renewal-follow-up" : ""}`}>
    <label htmlFor="membership-due-on">Balance follow-up date</label>
    <input id="membership-due-on" type="date" name="due_on" min={effectiveStartDate} value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} required aria-describedby="membership-due-hint"/>
    {guided && followUpDate && <small><time dateTime={followUpDate}>{formatDisplayDate(followUpDate)}</time></small>}
    <small id="membership-due-hint">Access stays allowed through this date. If a balance remains afterward, QR entry is denied.</small>
  </div>;
  const paymentEntries = <PaymentEntries guided={guided} showTotals={!guided} showFormattedDates={guided} rows={rows} onChange={changeRows} balancePaise={totalPaise} today={today} currencyCode={currencyCode} disabled={pending}/>;

  const planOptions = plans.map(plan => ({ value: plan.id, label: formatPlanLabel(plan) }));
  const planField = <div className={guided ? "field enrollment-plan-picker" : "field"}>
    <label htmlFor="membership-plan">{guided ? "Membership plan" : "Plan"} *</label>
    {guided ? <>
      <input type="hidden" name="plan_id" value={planId}/>
      <DropdownSelect label="Membership plan" value={planId} options={planOptions} onChange={selectPlan} triggerProps={{ id: "membership-plan", "aria-describedby": "membership-plan-hint", disabled: pending || !plans.length }}/>
      <small id="membership-plan-hint">Sets the standard price and end date.</small>
    </> : <select id="membership-plan" name="plan_id" value={planId} onChange={event => selectPlan(event.target.value)} required>
      {planOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>}
  </div>;
  const priceInput = <input id="membership-price" type="number" name="subtotal" min="0" step="0.01" value={subtotal} onChange={(event) => setSubtotal(event.target.value)} required/>;
  const priceField = <div className="field"><label htmlFor="membership-price">{guided ? "Base plan price" : "Plan price"} ({currencyCode}) *</label>{guided ? <div className="enrollment-price-input"><span aria-hidden="true">{currencyCode === "INR" ? "₹" : currencyCode}</span>{priceInput}</div> : priceInput}</div>;
  const startField = <div className="field"><label htmlFor="membership-start">{renew ? "Renewal date" : "Start date"} *</label><input id="membership-start" type="date" name={renew ? "renewal_date" : "starts_on"} value={startDate} onChange={(event) => changeStartDate(event.target.value)} required/>{guided && startDate && <small><time dateTime={startDate}>{formatDisplayDate(startDate)}</time></small>}{renew && effectiveStartDate !== startDate && <small>Membership starts {formatDisplayDate(effectiveStartDate)} after the current plan ends.</small>}</div>;
  const endField = <div className="field"><label htmlFor="membership-end">Plan end date *</label><input id="membership-end" type="date" name="expires_on" min={effectiveStartDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} required/>{guided && endDate && <small><time dateTime={endDate}>{formatDisplayDate(endDate)}</time> · <span className="enrollment-date-source">{endDate === planEndDate(selectedPlan, effectiveStartDate) ? "Calculated from plan" : "Custom end date"}</span></small>}</div>;
  const handlerField = handlers.length > 0 && <div className="field"><label htmlFor="membership-handler">Handled by *</label><select id="membership-handler" name="handled_by_gym_user_id" value={handlerId} onChange={(event) => setHandlerId(event.target.value)} required>{handlers.map((handler) => <option key={handler.id} value={handler.id}>{handler.display_name}</option>)}</select><small>Who is handling this {renew ? "renewal" : "enrollment"}.</small></div>;
  const discountInput = <input id="membership-discount" type="number" name="discount" min="0" max={subtotal} step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)}/>;
  const discountField = <div className="field"><label htmlFor="membership-discount">{guided ? "Member discount" : "Discount"} ({currencyCode})</label>{guided ? <div className="enrollment-price-input"><span aria-hidden="true">{currencyCode === "INR" ? "₹" : currencyCode}</span>{discountInput}</div> : discountInput}</div>;
  const gstInput = <input id="membership-gst" type="number" name="gst_rate" min="0" max="100" step="0.01" value={gstRate} onChange={(event) => setGstRate(event.target.value)}/>;
  const gstField = <div className="field"><label htmlFor="membership-gst">GST rate (%)</label>{guided ? <div className="enrollment-price-input">{gstInput}<span aria-hidden="true">%</span></div> : gstInput}</div>;

  const fields = <>
    {guided ? <>
      <fieldset className="enrollment-field-group enrollment-plan-group">
        <legend>Plan and dates</legend>
        <div className="form-grid enrollment-plan-grid">{planField}{startField}{endField}</div>
      </fieldset>
      <fieldset className="enrollment-field-group">
        <legend>Pricing</legend>
        <div className="form-grid enrollment-pricing-grid">{priceField}{discountField}{gstField}</div>
        <p className="muted enrollment-pricing-hint">GST is applied after the discount.</p>
        {previousPricing && previousDiscount > 0 && <div className="renewal-previous-pricing">
          <div>
            <strong><Tag size={14} aria-hidden="true"/> {formatInr(previousDiscount, currencyCode)} previous discount</strong>
            <p>{previousPricing.planName} was {formatInr(previousPricing.subtotalPaise - previousDiscount, currencyCode)} before GST.</p>
            {!previousDiscountFits && <p>The previous discount exceeds the current plan price.</p>}
          </div>
          <button type="button" className="button secondary small" disabled={pending || !previousDiscountFits || previousDiscountApplied} onClick={() => setDiscount((previousDiscount / 100).toFixed(2))}>
            {previousDiscountApplied ? "Previous discount applied" : "Apply previous discount"}
          </button>
        </div>}
        {previousPricing && previousDiscount === 0 && <p className="renewal-no-previous-discount">No discount on the previous membership.</p>}
      </fieldset>
    </> : <>
      <div className="form-grid">{planField}{priceField}{startField}{endField}{handlerField}</div>
      <details className="membership-adjustments">
        <summary>Discount & tax{Number(discount) > 0 || Number(gstRate) > 0 ? ` · ${formatInr(toPaise(discount), currencyCode)} discount · ${gstRate}% GST` : ""}</summary>
        <div className="form-grid">{discountField}{gstField}</div>
      </details>
    </>}
    {guided ? <section className="enrollment-payment-details" aria-labelledby="renewal-payment-heading">
      <h3 id="renewal-payment-heading">Renewal payment</h3>
      {paymentEntries}
      {followUpField}
    </section> : <>{paymentEntries}{followUpField}</>}
  </>;
  const submitButton = <button type="submit" className="button" disabled={pending || invalidPayments || !selectedPlan || !subtotal || !startDate || !endDate || endDate < effectiveStartDate || Number(discount) > Number(subtotal)}>{pending ? "Saving…" : renew ? "Renew membership" : "Create membership"}</button>;

  return <form onSubmit={submit} aria-busy={pending} className={guided ? "form member-renewal-form enrollment-panel" : embedded ? "form member-renewal-form" : "card form"} style={embedded ? undefined : { maxWidth: 800 }} onInvalid={(event) => {
    const disclosure = (event.target as HTMLElement).closest("details");
    if (disclosure) disclosure.open = true;
  }}>
    <input type="hidden" name="member_id" value={memberId}/>
    {returnPath && <input type="hidden" name="return_path" value={returnPath}/>}
    {balancePaise === 0 && <input type="hidden" name="due_on" value={followUpDate}/>}
    <Feedback key={submissionError || error || "membership-feedback"} error={submissionError || error}/>
    {guided && <div className="form-section-head">
      <span className="form-step"><Dumbbell size={17} aria-hidden="true"/></span>
      <h2>Renew membership</h2>
    </div>}
    {guided ? <div className="renewal-editor">
      <div className="renewal-editor-fields">{fields}</div>
      <aside className="card enrollment-summary renewal-price-summary" aria-labelledby="renewal-summary-heading">
        <div className="summary-hero">
          <p className="eyebrow" id="renewal-summary-heading">Renewal total</p>
          <div className="summary-total">{formatInr(totalPaise, currencyCode)}</div>
          {selectedPlan && <span>{formatPlanLabel(selectedPlan)}</span>}
        </div>
        <div className="summary-lines">
          <div className="summary-group">
            <h3>Membership</h3>
            <div className="summary-line"><span>{effectiveStartDate === startDate ? "Renewal date" : "Membership start"}</span><strong>{formatDisplayDate(effectiveStartDate)}</strong></div>
            <div className="summary-line"><span>Plan end date</span><strong>{formatDisplayDate(endDate)}</strong></div>
          </div>
          <div className="summary-group">
            <h3>Payment breakdown</h3>
            <div className="summary-line"><span>Plan price</span><strong>{formatInr(toPaise(subtotal), currencyCode)}</strong></div>
            <div className="summary-line"><span>Discount</span><strong>− {formatInr(toPaise(discount), currencyCode)}</strong></div>
            <div className="summary-line"><span>GST ({Number(gstRate) || 0}%)</span><strong>{formatInr(taxPaise, currencyCode)}</strong></div>
            <div className="summary-line renewal-paid-line"><span>Total paid</span><strong>{formatInr(paidPaise, currencyCode)}</strong></div>
            <div className={balancePaise > 0 ? "summary-line outstanding" : "summary-line"}><span>Remaining balance</span><strong>{formatInr(balancePaise, currencyCode)}</strong></div>
          </div>
        </div>
        <div className="summary-actions">
          {handlerField && <div className="enrollment-handler-picker">{handlerField}</div>}
          {submitButton}
        </div>
      </aside>
    </div> : <>
      {fields}
      <div className="membership-form-footer">
        <div><span className="muted">Total</span><strong>{formatInr(totalPaise, currencyCode)}</strong></div>
        {submitButton}
      </div>
    </>}
    {!plans.length && <p className="alert error">Create an active plan before enrolling this member.</p>}
  </form>;
}
