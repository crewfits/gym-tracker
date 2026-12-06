"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BadgeIndianRupee, Dumbbell, Info, UserRound } from "lucide-react";
import { MemberPhotoField } from "@/components/member-photo-field";
import { DropdownSelect } from "@/components/dropdown-select";
import { memberValidationErrors, type CreateMemberResult, type MemberFieldErrors } from "@/lib/new-member-validation";
import { calculateExpiry, calculatePaymentFollowUpDate, formatDisplayDate, formatInr } from "@/lib/domain";
import { PaymentEntries } from "@/components/payment-entries";
import { Feedback } from "@/components/feedback";
import { usePaymentRows } from "@/components/use-payment-rows";
import { paymentRowsErrors, paymentRowsTotal } from "@/lib/split-payments";
import type { CurrencyCode, Plan, StaffHandlerOption } from "@/lib/types";

type Props = { plans: Plan[]; handlers?: StaffHandlerOption[]; defaultHandlerId?: string; today: string; currencyCode?: CurrencyCode; error?: string; action: (formData: FormData) => Promise<CreateMemberResult> };
type EnrollmentSection = "profile" | "plan" | "payment";
const sectionFields: Record<EnrollmentSection, string[]> = {
  profile: ["name", "phone", "email", "old_member_id", "notes", "shared_phone", "profile_photo_data_url"],
  plan: ["plan_id", "starts_on", "expires_on", "subtotal", "discount", "gst_rate"],
  payment: ["amount_paid", "paid_on", "method", "reference", "due_on"],
};

function toPaise(value: string) { return Math.max(0, Math.round((Number(value) || 0) * 100)); }
function moneyFromPaise(value: number) { return (value / 100).toFixed(2); }
function planEndDate(plan: Plan | undefined, startDate: string) { return plan && startDate ? calculateExpiry(startDate, plan.duration_value, plan.duration_unit) : ""; }
function sectionForField(name: string): EnrollmentSection {
  if (["plan_id", "starts_on", "expires_on", "subtotal", "discount", "gst_rate"].includes(name)) return "plan";
  if (["payments", "amount_paid", "paid_on", "method", "reference", "due_on", "handled_by_gym_user_id"].includes(name)) return "payment";
  return "profile";
}

export function NewMemberForm({ plans, handlers = [], defaultHandlerId = "", today, currencyCode = "INR", error, action }: Props) {
  const router = useRouter();
  const submitting = useRef(false);
  const requestId = useRef("");
  const [pending, setPending] = useState(false);
  const [values, setValues] = useState<Record<string, unknown>>({ name: "", phone: "", email: "", old_member_id: "", notes: "", reference: "", paid_on: today, method: "cash" });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<MemberFieldErrors>({});
  const [formError, setFormError] = useState(error);
  const [reactivateUrl, setReactivateUrl] = useState<string>();
  const [activeSection, setActiveSection] = useState<EnrollmentSection>("profile");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [handlerId, setHandlerId] = useState(defaultHandlerId);
  const initialFee = plans[0] ? (plans[0].default_fee_paise / 100).toFixed(2) : "0.00";
  const [subtotal, setSubtotal] = useState(initialFee);
  const [discount, setDiscount] = useState("0");
  const [gstRate, setGstRate] = useState("0");
  const [startDate, setStartDate] = useState(today);
  const selectedPlan = plans.find((plan) => plan.id === planId);
  const calculatedEndDate = planEndDate(selectedPlan, startDate);
  const [endDate, setEndDate] = useState(calculatedEndDate);
  const [followUpDate, setFollowUpDate] = useState(calculatePaymentFollowUpDate(today));
  const totals = useMemo(() => {
    const price = toPaise(subtotal);
    const discountPaise = Math.min(toPaise(discount), price);
    const taxable = price - discountPaise;
    const tax = Math.round(taxable * Math.max(0, Number(gstRate) || 0) / 100);
    const total = taxable + tax;
    return { price, discount: discountPaise, tax, total };
  }, [subtotal, discount, gstRate]);
  const { rows, changeRows } = usePaymentRows(totals.total, today);
  const paid = paymentRowsTotal(rows);
  const amountPaid = moneyFromPaise(paid);
  const paymentErrors = paymentRowsErrors(rows, totals.total);

  function clearSelectionError(field: string) {
    setTouched(previous => ({ ...previous, [field]: true }));
    setServerErrors(previous => {
      const next = { ...previous };
      delete next[field];
      return next;
    });
    setFormError(undefined);
  }

  function selectPlan(id: string) {
    setPlanId(id);
    clearSelectionError("plan_id");
    const plan = plans.find((item) => item.id === id);
    if (!plan) return;
    const fee = (plan.default_fee_paise / 100).toFixed(2);
    setSubtotal(fee);
    setDiscount("0");
    setGstRate("0");
    setEndDate(planEndDate(plan, startDate));
  }

  function changeStartDate(value: string) {
    setStartDate(value);
    setEndDate(planEndDate(selectedPlan, value));
    setFollowUpDate(value ? calculatePaymentFollowUpDate(value) : today);
  }

  const validationErrors = memberValidationErrors({ ...values, plan_id: planId, starts_on: startDate, expires_on: endDate, due_on: followUpDate, subtotal, discount, gst_rate: gstRate, amount_paid: amountPaid });
  const blockingErrors = { ...validationErrors, ...serverErrors };
  const firstBlockedField = Object.keys(blockingErrors)[0] ?? (Object.keys(paymentErrors).length ? "payments" : undefined);
  const blockedSection = firstBlockedField ? sectionForField(firstBlockedField) : null;
  const blockedStepLabel = blockedSection === "plan" ? "Membership" : blockedSection === "profile" ? "Profile" : "Payment";
  const showActivationShortcut = firstBlockedField && blockedSection && blockedSection !== activeSection && plans.length > 0 && !pending;
  const visibleErrors = { ...Object.fromEntries(Object.entries(validationErrors).filter(([key]) => touched[key])), ...serverErrors };
  function fieldProps(name: string, hintId?: string) {
    const description = [hintId, visibleErrors[name] && `member-${name}-error`].filter(Boolean).join(" ");
    return { id: `member-${name}`, "aria-invalid": Boolean(visibleErrors[name]), "aria-describedby": description || undefined };
  }
  function fieldError(name: string) {
    return visibleErrors[name] ? <small className="field-error" id={`member-${name}-error`} aria-live="polite">{visibleErrors[name]}</small> : null;
  }
  function goToNextSection(current: EnrollmentSection, next: EnrollmentSection) {
    const names = sectionFields[current];
    setTouched(previous => ({ ...previous, ...Object.fromEntries(names.map(name => [name, true])) }));
    const firstInvalid = names.find(name => validationErrors[name] || serverErrors[name]);
    if (firstInvalid) {
      window.requestAnimationFrame(() => (document.getElementById(`member-${firstInvalid}`) as HTMLElement | null)?.focus?.());
      return;
    }
    setActiveSection(next);
  }
  function handleChange(event: FormEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    setValues(Object.fromEntries(new FormData(event.currentTarget)));
    setTouched(previous => ({ ...previous, [target.name]: true }));
    setServerErrors(previous => {
      const next = { ...previous };
      delete next[target.name];
      if (target.name === "phone") delete next.shared_phone;
      return next;
    });
    if (target.name === "phone") setReactivateUrl(undefined);
    setFormError(undefined);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const errors = { ...memberValidationErrors(Object.fromEntries(data)), ...(Object.keys(paymentErrors).length ? { payments: "Check payment entries." } : {}) };
    requestId.current ||= crypto.randomUUID();
    data.set("request_id", requestId.current);
    setTouched(Object.fromEntries(Object.keys(errors).map(key => [key, true])));
    const firstError = Object.keys(errors)[0];
    if (firstError) {
      setActiveSection(sectionForField(firstError));
      return;
    }
    submitting.current = true;
    setPending(true);
    setFormError(undefined);
    try {
      const result = await action(data);
      if (result.ok) {
        router.push(result.location);
        return;
      }
      setServerErrors(result.fieldErrors);
      setFormError(result.error);
      setReactivateUrl(result.reactivateUrl);
      const firstField = Object.keys(result.fieldErrors)[0];
      if (firstField) {
        setActiveSection(sectionForField(firstField));
        window.requestAnimationFrame(() => (document.getElementById(`member-${firstField}`) ?? form.querySelector<HTMLElement>(`[name="${CSS.escape(firstField)}"]:not([type="hidden"])`))?.focus());
      }
    } catch {
      setFormError("Could not activate membership. Your details and photo are still here. Please try again.");
    }
    submitting.current = false;
    setPending(false);
  }

  return <form onSubmit={submit} onChange={handleChange} onBlur={event => {
    if (activeSection === "profile") return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) setTouched(previous => ({ ...previous, [target.name]: true }));
  }} noValidate className="enrollment-grid" aria-busy={pending}>
    <input type="hidden" name="amount_paid" value={amountPaid}/><input type="hidden" name="paid_on" value={today}/><input type="hidden" name="method" value="cash"/><input type="hidden" name="reference" value=""/>
    <Feedback key={formError ?? "new-member-feedback"} error={formError}/>
    {!plans.length && !formError && <Feedback error="Create an active plan first."/>}
    <div className="enrollment-main">
      <nav className="enrollment-steps" aria-label="New member sections">
        <button type="button" className={activeSection === "profile" ? "active" : ""} aria-current={activeSection === "profile" ? "step" : undefined} onClick={() => setActiveSection("profile")}><span>1</span><strong>Profile</strong><small>Name, contact and photo</small></button>
        <button type="button" className={activeSection === "plan" ? "active" : ""} aria-current={activeSection === "plan" ? "step" : undefined} onClick={() => setActiveSection("plan")}><span>2</span><strong>Membership</strong><small>Plan, dates and total</small></button>
        <button type="button" className={activeSection === "payment" ? "active" : ""} aria-current={activeSection === "payment" ? "step" : undefined} onClick={() => setActiveSection("payment")}><span>3</span><strong>Payment</strong><small>Collection and method</small></button>
      </nav>

      <section className="form-section enrollment-panel" id="member-profile" hidden={activeSection !== "profile"}>
        <div className="form-section-head"><span className="form-step"><UserRound size={17}/></span><div><h2>Personal details</h2></div></div>
        <div className="enrollment-profile-layout">
          <div className="form-grid enrollment-profile-fields">
              <div className="field"><label htmlFor="member-name">Full name <span className="required-marker" aria-hidden="true">*</span></label><input name="name" {...fieldProps("name")} autoComplete="name" required placeholder="Member name"/>{fieldError("name")}</div>
            <div className="field">
              <div className="enrollment-phone-label">
                <label htmlFor="member-phone">Phone <span className="required-marker" aria-hidden="true">*</span></label>
                <span className="enrollment-phone-help">
                  <Info size={15} aria-hidden="true"/>
                  <small id="member-phone-hint" role="tooltip">Include country code if outside India.</small>
                </span>
              </div>
              <input name="phone" {...fieldProps("phone", "member-phone-hint")} type="tel" autoComplete="tel" required placeholder="e.g. 98765 43210"/>
              {fieldError("phone")}
            </div>
            <div className="field"><label htmlFor="member-email">Email <span className="enrollment-optional">(optional)</span></label><input name="email" {...fieldProps("email", "member-email-hint")} type="email" autoComplete="email" placeholder="name@example.com"/><small id="member-email-hint">Used for receipts and QR pass emails.</small>{fieldError("email")}</div>
              <div className="field"><label htmlFor="member-old_member_id">Member ID <span className="enrollment-optional">(optional)</span></label><input name="old_member_id" {...fieldProps("old_member_id", "member-id-hint")} maxLength={100} placeholder="e.g. 1042"/><small id="member-id-hint">Use the ID from your existing register or system.</small>{fieldError("old_member_id")}</div>
            <div className="field enrollment-profile-remarks"><label htmlFor="member-notes">Remarks <span className="enrollment-optional">(optional)</span></label><input name="notes" {...fieldProps("notes")} placeholder="Add a note for staff"/>{fieldError("notes")}</div>
          </div>
          <section className="enrollment-profile-photo" aria-labelledby="member-photo-heading">
            <h3 id="member-photo-heading">Profile photo <span className="enrollment-optional">(optional)</span></h3>
            <MemberPhotoField memberName={typeof values.name === "string" ? values.name : undefined} submissionPending={pending} onPhotoChange={() => setServerErrors(previous => {
              const next = { ...previous }; delete next.profile_photo_data_url; return next;
            })}/>
            {fieldError("profile_photo_data_url")}
          </section>
        </div>
        {reactivateUrl && <Link href={reactivateUrl} className="button secondary small">Open archived member to reactivate</Link>}
        <div className="enrollment-panel-actions enrollment-profile-footer">
          <div className="enrollment-profile-options">
            <label className="enrollment-profile-check"><input type="checkbox" name="generate_qr" defaultChecked aria-describedby="member-generate-qr-hint"/><span>Generate QR pass<small id="member-generate-qr-hint">Open the new member QR after activation.</small></span></label>
            <div>
              <label className="enrollment-profile-check"><input type="checkbox" name="shared_phone" {...fieldProps("shared_phone", "member-shared-phone-hint")}/><span>Shared phone number<small id="member-shared-phone-hint">Up to 3 members</small></span></label>
              {fieldError("shared_phone")}
            </div>
          </div>
          <button type="button" className="button" onClick={() => goToNextSection("profile", "plan")}>Continue to membership</button>
        </div>
      </section>

      <section className="form-section enrollment-panel" id="member-plan" hidden={activeSection !== "plan"}>
        <div className="form-section-head"><span className="form-step"><Dumbbell size={17}/></span><div><h2>Plan and pricing</h2></div></div>
        <div className="enrollment-guide-stack">
          <fieldset className="enrollment-field-group enrollment-plan-group">
            <legend>Plan and dates</legend>
            <div className="form-grid enrollment-plan-grid">
              <div className="field enrollment-plan-picker">
                <label htmlFor="member-plan_id">Membership plan <span className="required-marker" aria-hidden="true">*</span></label>
                <input type="hidden" name="plan_id" value={planId}/>
                <DropdownSelect label="Membership plan" value={planId} options={plans.map(plan => ({ value: plan.id, label: `${plan.name} · ${plan.duration_value} ${plan.duration_unit}` }))} onChange={selectPlan} triggerProps={{ ...fieldProps("plan_id", "member-plan-hint"), disabled: pending || !plans.length }}/>
                <small id="member-plan-hint">Sets the standard price and end date.</small>
                {fieldError("plan_id")}
              </div>
              <div className="field">
                <label htmlFor="member-starts_on">Start date <span className="required-marker" aria-hidden="true">*</span></label>
                <input type="date" name="starts_on" {...fieldProps("starts_on")} value={startDate} onChange={(event) => changeStartDate(event.target.value)} required/>
                {fieldError("starts_on")}
              </div>
              <div className="field">
                <label htmlFor="member-expires_on">Plan end date <span className="required-marker" aria-hidden="true">*</span></label>
                <input type="date" name="expires_on" {...fieldProps("expires_on", "member-plan-end-hint")} value={endDate} onChange={(event) => setEndDate(event.target.value)} required/>
                <small id="member-plan-end-hint">{endDate ? <span className="enrollment-date-source">{endDate === calculatedEndDate ? "Calculated from plan" : "Custom end date"}</span> : "Choose an end date."}</small>
                {fieldError("expires_on")}
              </div>
            </div>
          </fieldset>
          <fieldset className="enrollment-field-group enrollment-pricing-group">
            <legend>Pricing</legend>
            <div className="form-grid enrollment-pricing-grid">
              <div className="field">
                <label htmlFor="member-subtotal">Base plan price <span className="sr-only">({currencyCode})</span><span className="required-marker" aria-hidden="true">*</span></label>
                <div className="enrollment-price-input"><span aria-hidden="true">{currencyCode === "INR" ? "₹" : currencyCode}</span><input type="number" name="subtotal" {...fieldProps("subtotal")} min="0" step="0.01" value={subtotal} onChange={(event) => setSubtotal(event.target.value)} required/></div>
                {fieldError("subtotal")}
              </div>
              <div className="field">
                <label htmlFor="member-discount">Member discount <span className="sr-only">({currencyCode})</span></label>
                <div className="enrollment-price-input"><span aria-hidden="true">{currencyCode === "INR" ? "₹" : currencyCode}</span><input type="number" name="discount" {...fieldProps("discount")} min="0" max={subtotal} step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)}/></div>
                {fieldError("discount")}
              </div>
              <div className="field">
                <label htmlFor="member-gst_rate">GST rate <span className="sr-only">(percent)</span></label>
                <div className="enrollment-price-input"><input type="number" name="gst_rate" {...fieldProps("gst_rate", "member-gst-hint")} min="0" max="100" step="0.01" value={gstRate} onChange={(event) => setGstRate(event.target.value)}/><span aria-hidden="true">%</span></div>
                {fieldError("gst_rate")}
              </div>
            </div>
            <p id="member-gst-hint" className="muted enrollment-pricing-hint">GST is applied after the discount.</p>
          </fieldset>
        </div>
        <div className="enrollment-panel-actions"><button type="button" className="button secondary" onClick={() => setActiveSection("profile")}>Back to profile</button><button type="button" className="button" onClick={() => goToNextSection("plan", "payment")}>Continue to payment</button></div>
      </section>

      <section className="form-section enrollment-panel" id="member-payment" hidden={activeSection !== "payment"}>
        <div className="form-section-head"><span className="form-step"><BadgeIndianRupee size={17}/></span><div><h2>Initial payment</h2></div></div>
        <div className="enrollment-guide-stack">
        <div className="enrollment-payment-details">
          <PaymentEntries guided rows={rows} onChange={next => { changeRows(next); setServerErrors(previous => { const updated = { ...previous }; delete updated.payments; delete updated.amount_paid; return updated; }); }} balancePaise={totals.total} today={today} currencyCode={currencyCode} disabled={pending} followUp={totals.total > paid && (
            <div className="field payment-follow-up-field enrollment-payment-follow-up">
              <label htmlFor="member-due_on">Balance follow-up date</label>
              <input {...fieldProps("due_on", "member-due-hint")} type="date" name="due_on" min={startDate} value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} required/>
              <small id="member-due-hint">QR access stays open through this date and is blocked afterward if a balance remains.</small>
              {fieldError("due_on")}
            </div>
          )}/>
        </div>
        {totals.total <= paid && <input type="hidden" name="due_on" value={followUpDate}/>}
        {fieldError("payments")}{fieldError("amount_paid")}{fieldError("handled_by_gym_user_id")}
        </div>
        <div className="enrollment-panel-actions">
          {showActivationShortcut && <div className="enrollment-payment-blocker">
            <p>{firstBlockedField === "phone" ? "Check the phone number in Profile." : `Review ${blockedStepLabel} before activating.`}</p>
            <button className="button secondary small" type="button" onClick={() => {
              setActiveSection(blockedSection);
              setTouched(previous => ({ ...previous, [firstBlockedField]: true }));
              window.requestAnimationFrame(() => document.getElementById(`member-${firstBlockedField}`)?.focus());
            }}>Go to {blockedStepLabel}</button>
          </div>}
          <button type="button" className="button secondary" onClick={() => setActiveSection("plan")}>Back to membership</button>
          <button type="submit" className="button" disabled={pending || !plans.length || Boolean(firstBlockedField)}>{pending ? "Activating membership…" : "Activate membership"}</button>
        </div>
      </section>
    </div>

    <aside className="card enrollment-summary">
      <div className="summary-hero">
        <p className="eyebrow">Membership total</p>
        <div className="summary-total">{formatInr(totals.total, currencyCode)}</div>
        <span>{selectedPlan?.name ?? "Choose a plan"}{selectedPlan ? ` · ${selectedPlan.duration_value} ${selectedPlan.duration_unit}` : ""}</span>
      </div>
      <div className="summary-lines">
        <div className="summary-group">
          <div className="summary-line"><span>Start date</span><strong>{formatDisplayDate(startDate)}</strong></div>
          <div className="summary-line"><span>Plan end date</span><strong>{formatDisplayDate(endDate)}</strong></div>
        </div>
        <div className="summary-group">
          <div className="summary-line"><span>Base price</span><strong>{formatInr(totals.price, currencyCode)}</strong></div>
          <div className="summary-line"><span>Discount</span><strong>− {formatInr(totals.discount, currencyCode)}</strong></div>
          <div className="summary-line"><span>GST ({Number(gstRate) || 0}%)</span><strong>{formatInr(totals.tax, currencyCode)}</strong></div>
        </div>
        <div className="summary-group">
          <div className="summary-line"><span>Paid today</span><strong>{formatInr(paid, currencyCode)}</strong></div>
          <div className={totals.total > paid ? "summary-line outstanding" : "summary-line"}><span>Balance to recover</span><strong>{formatInr(Math.max(0, totals.total - paid), currencyCode)}</strong></div>
          {totals.total > paid && <div className="summary-line"><span>Follow-up date</span><strong>{formatDisplayDate(followUpDate)}</strong></div>}
        </div>
      </div>
      <div className="summary-actions">
        {handlers.length > 0 && <div className="field enrollment-handler-picker" hidden={activeSection !== "payment"}>
          <label htmlFor="member-handled_by_gym_user_id">Handled by <span className="required-marker" aria-hidden="true">*</span></label>
          <input type="hidden" name="handled_by_gym_user_id" value={handlerId}/>
          <DropdownSelect label="Handled by" value={handlerId} options={handlers.map(handler => ({ value: handler.id, label: handler.display_name }))} onChange={id => { setHandlerId(id); clearSelectionError("handled_by_gym_user_id"); }} triggerProps={{ ...fieldProps("handled_by_gym_user_id", "member-handler-hint"), disabled: pending }}/>
          <small id="member-handler-hint">Select who handled the enrollment.</small>
        </div>}
        <button type="submit" className="button" disabled={pending || Object.keys(paymentErrors).length > 0 || !plans.length || Object.keys(validationErrors).length > 0 || Object.keys(serverErrors).length > 0}>{pending ? "Activating membership…" : "Activate membership"}</button>
      </div>
    </aside>
  </form>;
}
