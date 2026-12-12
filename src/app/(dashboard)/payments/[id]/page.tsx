import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, QrCode, ReceiptText, UserRound } from "lucide-react";
import { z } from "zod";
import { Feedback } from "@/components/feedback";
import { requirePermission } from "@/lib/auth";
import { formatDisplayDate, formatInr, formatPaymentMethod, normalizeCurrencyCode } from "@/lib/domain";
import { roleLabel } from "@/lib/staff-handlers";

type HandlerRelation = { display_name: string | null; role: string } | Array<{ display_name: string | null; role: string }> | null;

function handlerName(handler: HandlerRelation) {
  const row = Array.isArray(handler) ? handler[0] : handler;
  return row ? row.display_name || roleLabel(row.role) : null;
}

export default async function PaymentCollectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, gym } = await requirePermission("payments.view");
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const { data: operation, error } = await supabase.from("payment_operations").select("result").eq("id", id).eq("gym_id", gym.id).maybeSingle();
  if (error) throw error;
  if (!operation) notFound();
  const result = z.object({ member_id: z.uuid(), charge_id: z.uuid() }).parse(operation.result);
  const [{ data: member, error: memberError }, { data: payments, error: paymentsError }, { data: balance, error: balanceError }] = await Promise.all([
    supabase.from("members").select("name,member_code").eq("id", result.member_id).eq("gym_id", gym.id).single(),
    supabase.from("payments").select("id,receipt_number,amount_paise,method,paid_on,reference,voided_at,handled_by:gym_users!payments_handled_by_gym_user_fk(display_name,role),payment_reversals(amount_paise)").eq("operation_id", id).eq("gym_id", gym.id).order("receipt_number"),
    supabase.from("charge_balances").select("balance_paise").eq("id", result.charge_id).eq("gym_id", gym.id).single(),
  ]);
  if (memberError || paymentsError || balanceError) throw memberError || paymentsError || balanceError;
  const net = (payment: NonNullable<typeof payments>[number]) => payment.voided_at ? 0 : Number(payment.amount_paise) - payment.payment_reversals.reduce((sum, reversal) => sum + Number(reversal.amount_paise), 0);
  const totalCollected = (payments ?? []).reduce((sum, payment) => sum + net(payment), 0);
  const primaryPayment = payments?.[0] ?? null;
  const handlerSummary = [...new Set((payments ?? []).map(payment => handlerName(payment.handled_by)).filter(Boolean))];

  const remainingBalance = Number(balance.balance_paise);
  const fullyPaid = remainingBalance <= 0;

  return <div className="member-collection-page payment-complete-page">
    <Feedback success={typeof query.success === "string" ? query.success : undefined}/>
    <header className="collection-page-header form-section-head">
      <span className="form-step payment-complete-icon"><CheckCircle2 size={18} aria-hidden="true"/></span>
      <div>
        <h1>{member.name}</h1>
        <span className="member-overview-code">{member.member_code}</span>
      </div>
    </header>
    <div className="payment-complete-layout">
      {primaryPayment && <section className="payment-complete-card card" aria-labelledby="payment-receipt-heading">
        <div className="payment-complete-card-head">
          <span className="form-step"><ReceiptText size={17} aria-hidden="true"/></span>
          <div>
            <h2 id="payment-receipt-heading">Receipt details</h2>
            <p className="muted">{primaryPayment.receipt_number} · <time dateTime={primaryPayment.paid_on}>{formatDisplayDate(primaryPayment.paid_on)}</time></p>
          </div>
        </div>
        <dl className="payment-complete-details">
          {(payments ?? []).map((payment) => <div key={payment.id}>
            <dt>{formatPaymentMethod(payment.method)}</dt>
            <dd>{formatInr(net(payment), currencyCode)}</dd>
          </div>)}
          {handlerSummary.length > 0 && <div><dt>Collected by</dt><dd>{handlerSummary.join(", ")}</dd></div>}
        </dl>
        {(payments ?? []).some(payment => net(payment) !== Number(payment.amount_paise)) && <p className="alert">Reversal recorded. Net receipt amount: {formatInr(totalCollected, currencyCode)}.</p>}
      </section>}
      <aside className="card enrollment-summary payment-complete-summary" aria-labelledby="payment-recorded-heading">
        <div className="summary-hero">
          <p className="eyebrow" id="payment-recorded-heading">Payment recorded</p>
          <div className="summary-total">{formatInr(totalCollected, currencyCode)}</div>
        </div>
        <div className="summary-lines">
          <div className={`summary-line ${fullyPaid ? "payment-complete-settled" : "outstanding"}`}>
            <span>Remaining balance</span>
            <strong>{formatInr(remainingBalance, currencyCode)}</strong>
          </div>
        </div>
        <div className="summary-actions payment-complete-actions">
          {primaryPayment && <Link className="button" href={`/receipts/${primaryPayment.id}`}><ReceiptText size={16} aria-hidden="true"/> View receipt</Link>}
          {primaryPayment && <Link className="button secondary" href={`/members/${result.member_id}/qr`}><QrCode size={16} aria-hidden="true"/> Open QR pass & email</Link>}
          <Link className="button secondary" href={`/members/${result.member_id}?view=history`}><UserRound size={16} aria-hidden="true"/> Back to membership</Link>
        </div>
      </aside>
    </div>
  </div>;
}
