"use client";

import { useId, useMemo, useState } from "react";
import { DropdownSelect } from "@/components/dropdown-select";
import { Feedback } from "@/components/feedback";
import { SubmitButton } from "@/components/submit-button";
import { usePaymentSubmit } from "@/components/use-payment-submit";
import { calculateCharge, calculateExpiry, formatDisplayDate, formatInr, formatPaymentMethod } from "@/lib/domain";
import { paymentMethods, type SplitPaymentResult } from "@/lib/split-payments";
import type { CurrencyCode, DurationUnit } from "@/lib/types";

export type MembershipCorrectionPlan = {
  id: string;
  name: string;
  duration_value: number;
  duration_unit: DurationUnit;
  default_fee_paise: number;
  is_active: boolean;
};

type Props = {
  action: (formData: FormData) => Promise<SplitPaymentResult>;
  memberId: string;
  membershipId: string;
  currentPlanId: string | null;
  startsOn: string;
  expiresOn: string;
  subtotalPaise: number;
  discountPaise: number;
  gstRateBasisPoints: number;
  paidPaise: number;
  today: string;
  plans: MembershipCorrectionPlan[];
  currencyCode: CurrencyCode;
};

function moneyInput(paise: number) {
  return (paise / 100).toFixed(2);
}

export function correctionValuesForPlan(plan: MembershipCorrectionPlan, startsOn: string) {
  return {
    subtotal: moneyInput(Number(plan.default_fee_paise)),
    expiresOn: calculateExpiry(startsOn, plan.duration_value, plan.duration_unit),
  };
}

function CorrectionCollectionFields({ today, pending }: { today: string; pending: boolean }) {
  const methodId = useId();
  const [method, setMethod] = useState<(typeof paymentMethods)[number]>("cash");
  const [paidOn, setPaidOn] = useState(today);

  return <>
    <div className="field">
      <label htmlFor={methodId}>Payment method</label>
      <input type="hidden" name="method" value={method}/>
      <DropdownSelect label="Payment method" value={method} options={paymentMethods.map((value) => ({ value, label: formatPaymentMethod(value) }))} onChange={setMethod} triggerProps={{ id: methodId, disabled: pending }}/>
    </div>
    <label>Payment date
      <input type="date" name="paid_on" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} required/>
      {paidOn && <small><time dateTime={paidOn}>{formatDisplayDate(paidOn)}</time></small>}
    </label>
    <label>Reference (optional) <input name="reference" maxLength={200} placeholder="Receipt or payment reference"/></label>
  </>;
}

export function MembershipCorrectionForm({
  action,
  memberId,
  membershipId,
  currentPlanId,
  startsOn: initialStartsOn,
  expiresOn: initialExpiresOn,
  subtotalPaise,
  discountPaise,
  gstRateBasisPoints,
  paidPaise,
  today,
  plans,
  currencyCode,
}: Props) {
  const planFieldId = useId();
  const initialPlan = plans.find((plan) => plan.id === currentPlanId) ?? plans[0];
  const [planId, setPlanId] = useState(initialPlan?.id ?? "");
  const [startsOn, setStartsOn] = useState(initialStartsOn);
  const [expiresOn, setExpiresOn] = useState(initialExpiresOn);
  const [subtotal, setSubtotal] = useState(moneyInput(subtotalPaise));
  const [discount, setDiscount] = useState(moneyInput(discountPaise));
  const [gstRate, setGstRate] = useState((gstRateBasisPoints / 100).toString());
  const [amountPaid, setAmountPaid] = useState(moneyInput(paidPaise));
  const selectedPlan = plans.find((plan) => plan.id === planId);
  const correctedTotal = useMemo(() => {
    try {
      return calculateCharge(
        Math.max(0, Math.round((Number(subtotal) || 0) * 100)),
        Math.max(0, Math.round((Number(discount) || 0) * 100)),
        Math.max(0, Math.round((Number(gstRate) || 0) * 100)),
      ).totalPaise;
    } catch {
      return null;
    }
  }, [discount, gstRate, subtotal]);
  const amountPaidPaise = Math.max(0, Math.round((Number(amountPaid) || 0) * 100));
  const outstandingPaise = Math.max(0, (correctedTotal ?? 0) - amountPaidPaise);
  const newCollectionPaise = Math.max(0, amountPaidPaise - paidPaise);
  const amountError = correctedTotal !== null && amountPaidPaise > correctedTotal ? "Amount paid cannot exceed the plan total." : "";
  const { submit, pending, error } = usePaymentSubmit(action);

  function selectPlan(nextPlanId: string) {
    setPlanId(nextPlanId);
    const plan = plans.find((item) => item.id === nextPlanId);
    if (!plan || !startsOn) return;
    const next = correctionValuesForPlan(plan, startsOn);
    setSubtotal(next.subtotal);
    setExpiresOn(next.expiresOn);
  }

  function changeStartDate(nextStart: string) {
    setStartsOn(nextStart);
    if (selectedPlan && nextStart) {
      setExpiresOn(calculateExpiry(nextStart, selectedPlan.duration_value, selectedPlan.duration_unit));
    }
  }

  return <form onSubmit={submit} className="membership-correction-form">
    <input type="hidden" name="member_id" value={memberId}/>
    <input type="hidden" name="membership_id" value={membershipId}/>
    <div className="membership-correction-head">
      <span className="eyebrow">Owner correction</span>
      <p className="muted">Review the plan, pricing and payment before saving the correction.</p>
    </div>
    <fieldset className="enrollment-field-group membership-correction-plan">
      <legend>Plan and dates</legend>
      <div className="membership-correction-grid">
        <div className="field">
          <label htmlFor={planFieldId}>Membership plan</label>
          <input type="hidden" name="plan_id" value={planId}/>
          <DropdownSelect
            label="Membership plan"
            value={planId}
            options={plans.map((plan) => ({
              value: plan.id,
              label: `${plan.name} · ${formatInr(Number(plan.default_fee_paise), currencyCode)}${plan.is_active ? "" : " (archived)"}`,
            }))}
            onChange={selectPlan}
            triggerProps={{ id: planFieldId, "aria-describedby": `${planFieldId}-hint`, disabled: pending || !plans.length }}
          />
          <small id={`${planFieldId}-hint`}>Changing the plan updates its standard price and end date.</small>
        </div>
        <label>Start date
          <input type="date" name="starts_on" value={startsOn} onChange={(event) => changeStartDate(event.target.value)} required/>
          {startsOn && <small><time dateTime={startsOn}>{formatDisplayDate(startsOn)}</time></small>}
        </label>
        <label>Plan end date
          <input type="date" name="expires_on" value={expiresOn} min={startsOn} onChange={(event) => setExpiresOn(event.target.value)} required/>
          {expiresOn && <small><time dateTime={expiresOn}>{formatDisplayDate(expiresOn)}</time></small>}
        </label>
      </div>
    </fieldset>
    <fieldset className="enrollment-field-group">
      <legend>Pricing</legend>
      <div className="membership-correction-grid">
        <label>Plan price ({currencyCode}) <input name="subtotal" inputMode="decimal" value={subtotal} onChange={(event) => setSubtotal(event.target.value)} required/></label>
        <label>Discount ({currencyCode}) <input name="discount" inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} required/></label>
        <label>GST % <input name="gst_rate" inputMode="decimal" value={gstRate} onChange={(event) => setGstRate(event.target.value)} required/></label>
      </div>
    </fieldset>
    <fieldset className="membership-correction-payment">
      <legend>Payment</legend>
      <p className="muted">Amount paid starts with the recorded payment total. Edit it only if you also need to correct the payment.</p>
      <div className="membership-correction-payment-grid">
        <label>Amount paid ({currencyCode}) <input name="amount_paid" inputMode="decimal" value={amountPaid} onChange={(event) => setAmountPaid(event.target.value)} required/>{amountError && <small className="field-error">{amountError}</small>}</label>
        {newCollectionPaise > 0 && <CorrectionCollectionFields today={today} pending={pending}/>}
      </div>
      {correctedTotal !== null && !amountError && <p className={outstandingPaise > 0 ? "membership-correction-outstanding is-due" : "membership-correction-outstanding is-settled"}><span>{outstandingPaise > 0 ? "Outstanding after correction" : "Payment status"}</span><strong>{outstandingPaise > 0 ? formatInr(outstandingPaise, currencyCode) : "Fully paid"}</strong></p>}
    </fieldset>
    <label className="membership-correction-reason">Correction reason
      <textarea name="reason" rows={2} maxLength={240} placeholder="Example: Wrong plan selected during activation" required/>
    </label>
    <Feedback error={error}/>
    <div className="membership-correction-footer">
      {correctedTotal !== null && <p><span className="muted">Corrected total</span><strong>{formatInr(correctedTotal, currencyCode)}</strong></p>}
      <SubmitButton className="button small" disabled={pending || !planId || correctedTotal === null || !startsOn || !expiresOn || expiresOn < startsOn || Boolean(amountError)}>{pending ? "Correcting..." : "Save correction"}</SubmitButton>
    </div>
  </form>;
}
