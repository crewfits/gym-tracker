import Link from "next/link";
import { CheckCircle2, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { businessDate, formatDisplayDate, normalizeCurrencyCode } from "@/lib/domain";
import { collectPayments } from "@/app/actions/split-payments";
import { CollectPaymentForm } from "@/components/collect-payment-form";
import { Feedback } from "@/components/feedback";
import { loadStaffHandlers } from "@/lib/staff-handlers";

export default async function Pay({ params, searchParams }: PageProps<"/members/[id]/pay">) {
  const [{ id }, p] = await Promise.all([params, searchParams]);
  if (!p.charge || typeof p.charge !== "string") notFound();

  const { supabase, gym, user } = await requirePermission("payments.manage");
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const error = typeof p.error === "string" ? p.error : undefined;
  const [{ data: charge, error: chargeError }, { data: member, error: memberError }, handlerData] = await Promise.all([
    supabase.from("charges")
      .select("*, memberships!inner(member_id,plan_name,starts_on,expires_on,reverted_at)")
      .eq("id", p.charge).eq("gym_id", gym.id).single(),
    supabase.from("members").select("name,member_code").eq("id", id).eq("gym_id", gym.id).maybeSingle(),
    loadStaffHandlers(supabase, gym.id, user.id),
  ]);
  if (chargeError && chargeError.code !== "PGRST116") throw chargeError;
  if (memberError) throw memberError;
  if (!charge || !member || charge.memberships.member_id !== id || charge.memberships.reverted_at) notFound();

  const { data: payments, error: paymentsError } = await supabase.from("payments")
    .select("amount_paise,payment_reversals(amount_paise)")
    .eq("charge_id", charge.id).eq("gym_id", gym.id).is("voided_at", null);
  if (paymentsError) throw paymentsError;

  const paid = (payments ?? []).reduce(
    (sum, payment) => sum + Number(payment.amount_paise) - payment.payment_reversals.reduce((reversed, item) => reversed + Number(item.amount_paise), 0),
    0,
  );
  const balance = Number(charge.total_paise) - paid;
  const today = businessDate(gym.timezone);

  return <div className="member-collection-page">
    <header className="collection-page-header form-section-head">
      <span className="form-step"><UserRound size={17} aria-hidden="true"/></span>
      <div>
        <h1>{member.name}</h1>
        <span className="member-overview-code">{member.member_code}</span>
      </div>
    </header>
    <Feedback error={error}/>
    {balance > 0 ? <CollectPaymentForm
      memberId={id}
      chargeId={charge.id}
      balancePaise={balance}
      planTotalPaise={Number(charge.total_paise)}
      paidPaise={paid}
      planName={charge.memberships.plan_name}
      planPeriod={`${formatDisplayDate(charge.memberships.starts_on)} – ${formatDisplayDate(charge.memberships.expires_on)}`}
      today={today}
      currencyCode={currencyCode}
      handlers={handlerData.handlers}
      defaultHandlerId={handlerData.defaultHandlerId}
      action={collectPayments}
    /> : <section className="card collection-settled">
      <CheckCircle2 size={20} aria-hidden="true"/>
      <div><strong>This membership is fully paid.</strong><p className="muted">{charge.memberships.plan_name} · {formatDisplayDate(charge.memberships.starts_on)} – {formatDisplayDate(charge.memberships.expires_on)}</p></div>
      <Link className="button secondary small" href={`/members/${id}/qr`}>View receipts</Link>
    </section>}
  </div>;
}
