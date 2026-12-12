import { TopbarActions } from "@/components/topbar-actions";
import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CalendarDays, Check, ChevronDown, CircleAlert, Clock, CreditCard, History, Plus, ReceiptText, RefreshCw, Share2, UserRound } from "lucide-react";
import { correctMembershipHistory, reactivateMember, removeMistakenRenewal, updateChargeDueDate, updateMember } from "@/app/actions/core";
import { renewWithPayments } from "@/app/actions/split-payments";
import { FollowUpDatePopover } from "@/components/follow-up-date-popover";
import { Feedback } from "@/components/feedback";
import { MemberContactFields } from "@/components/member-contact-fields";
import { MemberPhotoField } from "@/components/member-photo-field";
import { MembershipCorrectionForm, type MembershipCorrectionPlan } from "@/components/membership-correction-form";
import { MembershipForm } from "@/components/membership-form";
import { MemberWorkspace } from "@/components/member-workspace";
import { RemoveRenewalButton } from "@/components/remove-renewal-button";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { businessDate, formatDisplayDate, formatDisplayDateTime, formatInr, memberOperationalView, membershipRemainingDays, membershipStatus, normalizeCurrencyCode, paymentStatus } from "@/lib/domain";
import { signedMemberPhotoUrl } from "@/lib/member-photo";
import { hasPermission } from "@/lib/permissions";
import { loadStaffHandlers, roleLabel } from "@/lib/staff-handlers";
import type { Plan } from "@/lib/types";

type PaymentReversalRow = { id: string; amount_paise: number; reason: string; created_at: string };
type HandlerRow = { display_name: string | null; role: string };
function handlerName(handler: HandlerRow | HandlerRow[] | null) {
  const row = Array.isArray(handler) ? handler[0] : handler;
  return row ? row.display_name || roleLabel(row.role) : null;
}
type PaymentRow = { id: string; charge_id: string; amount_paise: number; method: string; paid_on: string; receipt_number: string; voided_at: string | null; void_reason: string | null; created_at: string; handled_by_gym_user_id: string | null; handled_by: HandlerRow | HandlerRow[] | null; payment_reversals: PaymentReversalRow[] };
type ChargeRow = { id: string; subtotal_paise: number; discount_paise: number; gst_rate_basis_points: number; tax_paise: number; total_paise: number; due_on: string; payments: PaymentRow[] };
type MembershipRow = { id: string; plan_id: string | null; plan_name: string; starts_on: string; expires_on: string; date_overridden: boolean; reverted_at: string | null; handled_by: HandlerRow | HandlerRow[] | null; charges: ChargeRow | null };
export default async function MemberDetail({ params, searchParams }: PageProps<"/members/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { supabase, gym, user, role } = await requirePermission("members.view");
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const [{ data }, { data: plans }, { data: correctionPlans }, handlerData, { data: lastVisit, error: lastVisitError }] = await Promise.all([
    supabase.from("members").select("*, memberships(*, handled_by:gym_users!memberships_handled_by_gym_user_fk(display_name,role), charges(*, payments(*, handled_by:gym_users!payments_handled_by_gym_user_fk(display_name,role), payment_reversals(*))))").eq("id", id).eq("gym_id", gym.id).single(),
    supabase.from("plans").select("*").eq("gym_id", gym.id).eq("is_active", true).order("name"),
    role === "owner" ? supabase.from("plans").select("id,name,duration_value,duration_unit,default_fee_paise,is_active").eq("gym_id", gym.id).order("is_active", { ascending: false }).order("name") : Promise.resolve({ data: [] }),
    loadStaffHandlers(supabase, gym.id, user.id),
    supabase.from("attendance_events").select("occurred_at").eq("member_id", id).eq("gym_id", gym.id).eq("direction", "entry").is("voided_at", null).order("occurred_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!data) notFound();

  const member = data as typeof data & { memberships: MembershipRow[] };
  const photoUrl = await signedMemberPhotoUrl(supabase, member.profile_photo_path);
  const allMemberships = [...(member.memberships ?? [])].sort((left, right) => right.expires_on.localeCompare(left.expires_on));
  const memberships = allMemberships.filter((membership) => !membership.reverted_at);
  const payments = allMemberships.flatMap((membership) => membership.charges?.payments ?? []).sort((left, right) => right.created_at.localeCompare(left.created_at));
  const today = businessDate(gym.timezone);
  const memberSince = memberships.reduce<string | undefined>((earliest, { starts_on }) =>
    starts_on <= today && (!earliest || starts_on < earliest) ? starts_on : earliest, undefined);
  const reversedFor = (payment: PaymentRow) => payment.payment_reversals.reduce((sum, reversal) => sum + Number(reversal.amount_paise), 0);
  const netFor = (payment: PaymentRow) => payment.voided_at ? 0 : Number(payment.amount_paise) - reversedFor(payment);
  const enriched = memberships.map((membership) => {
    const charge = membership.charges;
    const paid = payments.filter((payment) => payment.charge_id === charge?.id).reduce((sum, payment) => sum + netFor(payment), 0);
    return { ...membership, charge, paid, balance: Number(charge?.total_paise ?? 0) - paid };
  });
  const latest = enriched[0];
  const effective = memberOperationalView(enriched, today);
  const currentMembership = enriched.find(({ starts_on, expires_on }) => starts_on <= today && expires_on >= today);
  const historyMemberships = [...enriched].sort((left, right) =>
    Number(right.id === currentMembership?.id) - Number(left.id === currentMembership?.id)
    || right.starts_on.localeCompare(left.starts_on));
  const displayedMembership = currentMembership ?? effective.membership;
  const planStatus = displayedMembership && membershipStatus(displayedMembership.starts_on, displayedMembership.expires_on, today);
  const planDays = displayedMembership ? membershipRemainingDays(planStatus === "upcoming" ? displayedMembership.starts_on : displayedMembership.expires_on, today) : 0;
  const isPlanExpired = planStatus === "expired";
  const daysSinceExpiry = Math.abs(planDays);
  const planDaysLabel = planDays === 1 ? "1 day" : `${planDays} days`;
  const planTiming = planStatus === "expired" ? "Expired" : planStatus === "upcoming" ? `Starts in ${planDaysLabel}` : planDays === 0 ? "Ends today" : `${planDaysLabel} remaining`;
  const remainingPercent = currentMembership
    ? Math.min(100, 100 * planDays / Math.max(1, membershipRemainingDays(currentMembership.expires_on, currentMembership.starts_on)))
    : 0;
  const scheduledExpiry = latest && latest.starts_on > today && latest.id !== displayedMembership?.id ? latest.expires_on : undefined;
  const totalOutstanding = enriched.reduce((sum, membership) => sum + membership.balance, 0);
  const unpaidMemberships = enriched.filter((membership) => membership.charge && membership.balance > 0)
    .sort((left, right) => left.starts_on.localeCompare(right.starts_on));
  const hasUnpaidMemberships = unpaidMemberships.length > 0;
  const hasNoOutstandingBalance = !hasUnpaidMemberships && totalOutstanding === 0;
  const showRenewalBlocker = !member.is_archived && hasUnpaidMemberships;
  const hasMultipleUnpaidMemberships = unpaidMemberships.length > 1;
  const singleUnpaidMembership = unpaidMemberships.length === 1 ? unpaidMemberships[0] : undefined;
  const followUpCharge = singleUnpaidMembership?.charge;
  const canUpdateFollowUp = hasPermission({ role }, "reminders.manage");
  const canViewReceipts = hasPermission({ role }, "receipts.view");
  const settlementHref = hasUnpaidMemberships && !hasMultipleUnpaidMemberships
    ? `/members/${id}/pay?charge=${unpaidMemberships[0].charge!.id}`
    : "#outstanding-payments";
  const settlementLabel = hasMultipleUnpaidMemberships ? "View unpaid plans" : "Collect payment";
  const success = typeof query.success === "string" ? query.success : undefined;
  const error = typeof query.error === "string" ? query.error : undefined;
  const rejectedFields = typeof query.invalid_profile_fields === "string" ? query.invalid_profile_fields.split(",") : [];
  const emailError = rejectedFields.includes("email");
  const memberIdError = rejectedFields.includes("old_member_id");
  const showReactivation = member.is_archived && query.reactivate === "1";
  const selectedMemberView = query.view === "history" ? "history" : query.view === "membership" || query.view === "renew" ? "renew" : "profile";
  const canCorrectMembershipHistory = role === "owner";

  return <>
    <Feedback success={success} error={error}/>
    {showReactivation && <div className="alert reactivation-alert">
      <div><strong>This phone belongs to an archived member.</strong><br/><span>Reactivate this profile to preserve its membership, payment and attendance history. Its previous QR will remain invalid.</span></div>
      <form action={reactivateMember}>
        <input type="hidden" name="member_id" value={id}/>
        <SubmitButton className="button" pendingLabel="Reactivating...">Reactivate member</SubmitButton>
      </form>
    </div>}

    <TopbarActions>{!member.is_archived && <Link className="button small member-manage-qr" href={`/members/${id}/qr`}><Share2 size={16}/> QR pass & receipts</Link>}</TopbarActions>
    <div className="member-manage-page">
      <section className="member-overview" aria-label="Member overview">
        <div className="member-overview-layout">
          <header className="member-manage-head">
            <div>
              <h1>{member.name}</h1>
              <div className="member-manage-meta">
                <span className="member-overview-code">{member.member_code}</span>
                <span className={`badge ${member.is_archived ? "expired" : effective.status}`}>{member.is_archived ? "Archived" : statusLabel(effective.status)}</span>
              </div>
              <div className="member-overview-metadata">
                <p>
                  <Clock size={13} aria-hidden="true"/>
                  {lastVisit ? <span>Last visit: <time dateTime={lastVisit.occurred_at}>{formatDisplayDateTime(lastVisit.occurred_at, gym.timezone)}</time></span> : <span>{lastVisitError ? "Last visit unavailable" : "No visits recorded"}</span>}
                </p>
                {memberSince && <p>
                  <CalendarDays size={13} aria-hidden="true"/>
                  <span>Member since <time dateTime={memberSince}>{formatDisplayDate(memberSince)}</time></span>
                </p>}
              </div>
            </div>
          </header>
          <div className="member-summary-strip">
            <div className="member-summary-group">
              <div className="member-plan-overview">
                <dl>
                  <div>
                    <dt>{currentMembership || !displayedMembership ? "Current plan" : displayedMembership.starts_on > today ? "Upcoming plan" : "Last plan"}</dt>
                    <dd>{displayedMembership?.plan_name ?? "No active plan"}</dd>
                    {displayedMembership && <dd className="member-summary-detail">
                      <time dateTime={displayedMembership.starts_on}>{formatDisplayDate(displayedMembership.starts_on)}</time>
                      {" – "}
                      <time dateTime={displayedMembership.expires_on}>{formatDisplayDate(displayedMembership.expires_on)}</time>
                    </dd>}
                    {!currentMembership && planStatus && <dd className="member-summary-detail"><span className={`badge ${planStatus}`}>{planTiming}</span></dd>}
                  </div>
                  {scheduledExpiry && <div><dt>Scheduled renewal ends</dt><dd><time className="member-overview-tag member-overview-date" dateTime={scheduledExpiry}><CalendarDays size={13} aria-hidden="true"/>{formatDisplayDate(scheduledExpiry)}</time></dd></div>}
                </dl>
                {(currentMembership || isPlanExpired) && <div
                  className={`member-plan-ring${isPlanExpired ? " member-plan-ring-expired" : ""}`}
                  role="img"
                  aria-label={isPlanExpired ? `Expired ${daysSinceExpiry} ${daysSinceExpiry === 1 ? "day" : "days"} ago` : planTiming}
                  style={{ "--plan-remaining": `${remainingPercent}%` } as CSSProperties}
                >
                  <strong>{isPlanExpired ? daysSinceExpiry : planDays}</strong>
                  <span>{isPlanExpired ? (daysSinceExpiry === 1 ? "Day ago" : "Days ago") : (planDays === 1 ? "Day left" : "Days left")}</span>
                </div>}
              </div>
              {!member.is_archived && <Link className="button secondary small member-overview-renew" href={latest ? `/members/${id}/renew` : `/members/${id}/enroll`}>
                {latest ? <RefreshCw size={14}/> : <Plus size={14}/>}
                {latest ? hasUnpaidMemberships ? "Review renewal" : "Renew membership" : "Start membership"}
                {latest && hasUnpaidMemberships && <ArrowRight className="member-renew-arrow" size={14} aria-hidden="true"/>}
              </Link>}
            </div>
            <div className={`member-summary-group${hasUnpaidMemberships ? " member-summary-balance-due" : hasNoOutstandingBalance ? " member-summary-balances-clear" : ""}`}>
              <dl>
                <div className="member-overview-balance-details">
                  <dt>Outstanding balance</dt>
                  <dd className={`member-overview-amount ${totalOutstanding > 0 ? "member-balance-due" : "member-balance-settled"}`}>{formatInr(totalOutstanding, currencyCode)}</dd>
                  {hasNoOutstandingBalance && <dd className="member-summary-detail">
                    <span className="member-overview-no-balance"><Check size={14} aria-hidden="true"/> No outstanding balance</span>
                  </dd>}
                  {singleUnpaidMembership?.charge && <dd className="member-summary-detail member-overview-paid">
                    <strong>{formatInr(singleUnpaidMembership.paid, currencyCode)}</strong> paid of {formatInr(singleUnpaidMembership.charge.total_paise, currencyCode)}
                    {singleUnpaidMembership.charge.total_paise > 0 && <progress
                      className="member-payment-progress"
                      aria-label="Share of membership charge paid"
                      value={Math.max(0, singleUnpaidMembership.paid)}
                      max={singleUnpaidMembership.charge.total_paise}
                    />}
                  </dd>}
                  {hasMultipleUnpaidMemberships && <dd className="member-summary-detail"><span className="member-overview-tag member-overview-follow-up">{unpaidMemberships.length} unpaid periods</span></dd>}
                  {followUpCharge && <dd className="member-summary-detail member-overview-follow-up-detail">
                    {canUpdateFollowUp ? <FollowUpDatePopover key={followUpCharge.id} memberId={id} chargeId={followUpCharge.id} dueOn={followUpCharge.due_on}/> : followUpCharge.due_on && <span className="member-overview-tag member-overview-follow-up">
                      <CalendarDays size={13} aria-hidden="true"/>
                      <span>Follow-up <time dateTime={followUpCharge.due_on}>{formatDisplayDate(followUpCharge.due_on)}</time></span>
                    </span>}
                  </dd>}
                </div>
              </dl>
              {hasUnpaidMemberships && <Link className="button small" href={settlementHref}><CreditCard size={14}/>{settlementLabel}</Link>}
            </div>
          </div>
        </div>
      </section>
      {hasMultipleUnpaidMemberships && <section className="member-outstanding-section" id="outstanding-payments" aria-labelledby="outstanding-heading">
        <h2 id="outstanding-heading">Outstanding payments</h2>
        <div className="member-outstanding-list">{unpaidMemberships.map((membership) => <div className="member-outstanding-row" key={membership.id}>
          <div className="member-outstanding-plan"><strong>{membership.plan_name}</strong><span className="muted">{formatDisplayDate(membership.starts_on)} - {formatDisplayDate(membership.expires_on)}</span><small className="muted">Paid {formatInr(membership.paid, currencyCode)} of {formatInr(Number(membership.charge!.total_paise), currencyCode)}</small></div>
          <div className="member-outstanding-amount"><span className="muted">Remaining</span><strong>{formatInr(membership.balance, currencyCode)}</strong></div>
          <Link className="button small" href={`/members/${id}/pay?charge=${membership.charge!.id}`} aria-label={`Collect ${formatInr(membership.balance, currencyCode)} for ${membership.plan_name}, ${formatDisplayDate(membership.starts_on)} to ${formatDisplayDate(membership.expires_on)}`}><CreditCard size={14}/> Collect payment</Link>
        </div>)}</div>
      </section>}
      <MemberWorkspace key={selectedMemberView} initialView={selectedMemberView} renewal={
        <section className={`member-renewal-section${showRenewalBlocker ? " member-renewal-blocked" : ""}`}>
          {(member.is_archived || !latest || showRenewalBlocker) && <div className="member-renewal-heading">
            <h2>{latest ? "Renew membership" : "Start membership"}</h2>
            {showRenewalBlocker && <span className="badge partial">Payment pending</span>}
          </div>}
          {showRenewalBlocker && <div className="member-renewal-balance-note">
            <h3><CircleAlert size={17} aria-hidden="true"/> Outstanding balance needs attention</h3>
            <p>Please clear the outstanding balance to proceed with membership renewal.</p>
            <dl><dt>Amount due</dt><dd>{formatInr(totalOutstanding, currencyCode)}</dd></dl>
            <Link className="button small" href={settlementHref}><CreditCard size={14}/>{settlementLabel}</Link>
          </div>}
          {!member.is_archived && latest && !hasUnpaidMemberships && <MembershipForm memberId={id} plans={(plans ?? []) as Plan[]} action={renewWithPayments} today={today} currencyCode={currencyCode} renew embedded currentExpiry={latest.expires_on} defaultPlanId={latest.plan_id} previousPricing={latest.charge ? { planName: latest.plan_name, subtotalPaise: Number(latest.charge.subtotal_paise), discountPaise: Number(latest.charge.discount_paise) } : undefined} handlers={handlerData.handlers} defaultHandlerId={handlerData.defaultHandlerId} returnPath={`/members/${id}?view=renew`}/>}
          {!member.is_archived && !latest && <Link className="button" href={`/members/${id}/enroll`}><Plus size={16}/> Start plan</Link>}
          {member.is_archived && <p className="muted">Reactivate this member before renewing their membership.</p>}
        </section>
      } history={
        <section className="member-history-section">
          <header className="form-section-head membership-history-heading">
            <span className="form-step"><History size={17} aria-hidden="true"/></span>
            <div>
              <h2>Membership history</h2>
              <p>{enriched.length} membership {enriched.length === 1 ? "period" : "periods"}</p>
            </div>
          </header>
          <div className="membership-list">
            {historyMemberships.map((membership) => {
              const status = membershipStatus(membership.starts_on, membership.expires_on, today);
              const charge = membership.charge;
              const paidStatus = charge && paymentStatus(Number(charge.total_paise), membership.paid);
              const handler = handlerName(membership.handled_by);

              return <details className="membership-record" data-current={membership.id === currentMembership?.id} key={membership.id}>
                <summary>
                  <span className="membership-record-main">
                    <strong>{membership.plan_name}</strong>
                    <span className="muted">{formatDisplayDate(membership.starts_on)} – {formatDisplayDate(membership.expires_on)}{membership.date_overridden ? " · Custom expiry" : ""}</span>
                  </span>
                  <span className="membership-record-meta">
                    {charge && <strong className="membership-record-amount">{formatInr(Number(charge.total_paise), currencyCode)}</strong>}
                    <span className={`badge ${status}`}>{statusLabel(status)}</span>
                    {paidStatus && <span className={`badge ${paidStatus}`}>{statusLabel(paidStatus)}</span>}
                  </span>
                  <ChevronDown className="membership-record-chevron" size={17} aria-hidden="true"/>
                </summary>
                <div className="membership-record-body">
                  {charge && <div className="charge-breakdown membership-history-breakdown">
                    <div>
                      <h3>Pricing</h3>
                      <span>Base price<strong>{formatInr(Number(charge.subtotal_paise), currencyCode)}</strong></span>
                      <span>Discount<strong>− {formatInr(Number(charge.discount_paise), currencyCode)}</strong></span>
                      <span>GST ({Number(charge.gst_rate_basis_points) / 100}%)<strong>{formatInr(Number(charge.tax_paise), currencyCode)}</strong></span>
                    </div>
                    <div>
                      <h3>Payment</h3>
                      <span>Total price<strong>{formatInr(Number(charge.total_paise), currencyCode)}</strong></span>
                      <span>Collected<strong>{formatInr(membership.paid, currencyCode)}</strong></span>
                      <span>Balance<strong>{formatInr(membership.balance, currencyCode)}</strong></span>
                    </div>
                  </div>}
                  {(handler || Boolean(charge?.payments.length) || membership.balance > 0) && <div className="membership-history-payment-details">
                    {(handler || Boolean(charge?.payments.length)) && <div className="membership-payment-audit">
                      <h3>{charge?.payments.length ? "Receipts" : "Staff"}</h3>
                      {handler && <small className="muted">Handled by {handler}</small>}
                      {Boolean(charge?.payments.length) && <ul className="membership-history-receipts">
                        {charge?.payments.map((payment: PaymentRow) => {
                          const collector = handlerName(payment.handled_by);
                          return <li key={payment.id}>
                            <ReceiptText size={16} aria-hidden="true"/>
                            <div>
                              {canViewReceipts ? <Link href={`/receipts/${payment.id}`} className="qr-receipt-number" target="_blank" rel="noreferrer">{payment.receipt_number}</Link> : <strong>{payment.receipt_number}</strong>}
                              <small className="muted"><time dateTime={payment.paid_on}>{formatDisplayDate(payment.paid_on)}</time>{collector ? ` · Collected by ${collector}` : ""}</small>
                            </div>
                          </li>;
                        })}
                      </ul>}
                    </div>}
                    {charge && membership.balance > 0 && <div className="membership-history-follow-up">
                      <form key={charge.due_on} action={updateChargeDueDate} className="inline-date-form">
                        <input type="hidden" name="member_id" value={id}/>
                        <input type="hidden" name="charge_id" value={charge.id}/>
                        <label>Follow-up date <input type="date" name="due_on" defaultValue={charge.due_on} required aria-describedby={`history-follow-up-hint-${charge.id}`}/></label>
                        <SubmitButton className="button secondary small" pendingLabel="Updating...">Update</SubmitButton>
                      </form>
                      <small className="muted" id={`history-follow-up-hint-${charge.id}`}>Temporary QR access continues through this date. If a balance remains, entry is blocked the following day.</small>
                      <Link className="button small" href={`/members/${id}/pay?charge=${charge.id}`}><CreditCard size={14}/> Collect {formatInr(membership.balance, currencyCode)}</Link>
                    </div>}
                  </div>}
                  {canCorrectMembershipHistory && charge && <details className="membership-history-edit">
                    <summary>Correct membership record<ChevronDown size={14} aria-hidden="true"/></summary>
                    <MembershipCorrectionForm
                      action={correctMembershipHistory}
                      memberId={id}
                      membershipId={membership.id}
                      currentPlanId={membership.plan_id}
                      startsOn={membership.starts_on}
                      expiresOn={membership.expires_on}
                      subtotalPaise={Number(charge.subtotal_paise)}
                      discountPaise={Number(charge.discount_paise)}
                      gstRateBasisPoints={Number(charge.gst_rate_basis_points)}
                      paidPaise={membership.paid}
                      today={today}
                      plans={(correctionPlans ?? []) as MembershipCorrectionPlan[]}
                      currencyCode={currencyCode}
                    />
                  </details>}
                  {membership.id !== enriched.at(-1)?.id && <RemoveRenewalButton membershipId={membership.id} memberId={id} action={removeMistakenRenewal}/>}
                </div>
              </details>;
            })}
            {!enriched.length && <div className="empty">No training plan has been activated yet.</div>}
          </div>
        </section>
      } profile={<form id="member-details" action={updateMember} className="form member-profile-form">
          <input type="hidden" name="id" value={id}/>
          <div className="enrollment-profile-layout">
            <div className="form-section-head">
              <span className="form-step"><UserRound size={17} aria-hidden="true"/></span>
              <div>
                <h2>Personal details</h2>
                <p>Basic information and contact details</p>
              </div>
            </div>
            <div className="form-grid enrollment-profile-fields">
              <MemberContactFields key={rejectedFields.join(",")} name={member.name} phone={member.phone} rejectedFields={rejectedFields}/>
              <div className="field"><label htmlFor="member-email">Email address <span className="enrollment-optional">(optional)</span></label><input id="member-email" type="email" name="email" autoComplete="email" defaultValue={member.email ?? ""} placeholder="name@example.com" aria-invalid={emailError} aria-describedby={emailError ? "member-email-error" : undefined}/>{emailError && <small id="member-email-error" className="field-error">Enter a valid email address.</small>}</div>
              <div className="field"><label htmlFor="member-old-member-id">Member ID <span className="enrollment-optional">(optional)</span></label><input id="member-old-member-id" name="old_member_id" maxLength={100} defaultValue={member.old_member_id ?? ""} placeholder="e.g. 1042" aria-invalid={memberIdError} aria-describedby={memberIdError ? "member-old-member-id-hint member-old-member-id-error" : "member-old-member-id-hint"}/><small id="member-old-member-id-hint">Use the ID from your existing register or system.</small>{memberIdError && <small id="member-old-member-id-error" className="field-error">Use 100 characters or fewer.</small>}</div>
              <div className="field member-field-wide"><label htmlFor="member-notes">Remarks <span className="enrollment-optional">(optional)</span></label><textarea id="member-notes" name="notes" rows={3} defaultValue={member.notes ?? ""} placeholder="Add a note for staff"/></div>
            </div>
            <div className="enrollment-profile-photo">
              <h3>Profile photo <span className="enrollment-optional">(optional)</span></h3>
              <MemberPhotoField existingUrl={photoUrl} memberName={member.name}/>
            </div>
          </div>
          {rejectedFields.some(field => field === "notes" || field === "is_archived") && <p className="field-error">Review the member details and try saving again.</p>}
          <div className="member-profile-footer">
            <div id="member-archive" className="member-preferences">
              <label><input type="checkbox" name="is_archived" defaultChecked={member.is_archived}/> Archive member</label>
            </div>
            <SubmitButton className="button" pendingLabel="Saving details...">Save member details</SubmitButton>
          </div>
        </form>}/>
    </div>
  </>;
}

function statusLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
