import { TopbarActions } from "@/components/topbar-actions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";
import { Feedback } from "@/components/feedback";
import { emailReceipt, reversePayment } from "@/app/actions/core";
import { ReversePaymentForm } from "@/components/reverse-payment-form";
import { PrintButton, ShareReceiptButton } from "@/components/print-button";
import { SubmitButton } from "@/components/submit-button";
import { requestAppOrigin } from "@/lib/app-origin";
import { requirePermission } from "@/lib/auth";
import { formatDisplayDate, formatInr, formatPaymentMethod, normalizeCurrencyCode } from "@/lib/domain";
import { canAccess } from "@/lib/permissions";
import { customerReceiptSummary, outstandingReceiptBalance, previousReceiptPayments, groupPaymentsByReceipt, isConsolidatedCorrectionReceipt } from "@/lib/receipt-scope";

type HandlerRelation = { display_name: string | null; role: string } | Array<{ display_name: string | null; role: string }> | null;
type ReceiptPayment = {
  id: string;
  amount_paise: number;
  method: string;
  reference: string | null;
  paid_on: string;
  receipt_number: string;
  voided_at: string | null;
  void_reason: string | null;
  operation_id: string | null;
  created_at: string;
  handled_by: HandlerRelation;
  payment_reversals: { amount_paise: number; reason?: string | null; created_at?: string | null }[];
};
function paymentNet(payment: ReceiptPayment) {
  const reversed = payment.payment_reversals.reduce((sum, reversal) => sum + Number(reversal.amount_paise), 0);
  return payment.voided_at ? 0 : Math.max(0, Number(payment.amount_paise) - reversed);
}
import { createReceiptToken } from "@/lib/receipt-token";

export default async function ReceiptPage({ params, searchParams }: PageProps<"/receipts/[id]">) {
  const [{ id }, query, origin] = await Promise.all([params, searchParams, requestAppOrigin()]);
  const { supabase, gym, viewer } = await requirePermission("receipts.view");
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const { data: payment } = await supabase.from("payments").select("*, handled_by:gym_users!payments_handled_by_gym_user_fk(display_name,role), payment_reversals(amount_paise,reason,created_at), charges!inner(*, memberships!inner(*, handled_by:gym_users!memberships_handled_by_gym_user_fk(display_name,role), members!inner(*)))").eq("id", id).eq("gym_id", gym.id).single();
  if (!payment) notFound();
  const charge = payment.charges;
  const membership = charge.memberships;
  const member = membership.members;
  const consolidatedCorrection = await isConsolidatedCorrectionReceipt(supabase, payment.operation_id, gym.id);
  const operationQuery = supabase.from("payments")
    .select("id,amount_paise,method,reference,paid_on,receipt_number,voided_at,void_reason,operation_id,created_at,handled_by:gym_users!payments_handled_by_gym_user_fk(display_name,role),payment_reversals(amount_paise,reason,created_at)")
    .eq("gym_id", gym.id).eq("charge_id", payment.charge_id);
  const { data: operationPayments, error: operationError } = payment.operation_id
    ? await (consolidatedCorrection ? operationQuery : operationQuery.eq("operation_id", payment.operation_id)).order("created_at", { ascending: true }).returns<ReceiptPayment[]>()
    : { data: null, error: null };
  if (operationError) throw operationError;
  const receiptPayments = operationPayments?.length ? operationPayments : [payment as ReceiptPayment];
  const { data: chargePayments, error: chargePaymentsError } = await supabase.from("payments").select("id,amount_paise,method,reference,paid_on,receipt_number,voided_at,void_reason,operation_id,created_at,handled_by:gym_users!payments_handled_by_gym_user_fk(display_name,role),payment_reversals(amount_paise,reason,created_at)").eq("gym_id", gym.id).eq("charge_id", payment.charge_id).order("created_at", { ascending: true }).returns<ReceiptPayment[]>();
  if (chargePaymentsError) throw chargePaymentsError;
  const primaryPayment = consolidatedCorrection ? payment as ReceiptPayment : receiptPayments[0];
  const previousPayments = previousReceiptPayments(chargePayments ?? [], receiptPayments);
  const allChargePayments = chargePayments?.length ? chargePayments : receiptPayments;
  const receiptHistory = groupPaymentsByReceipt(allChargePayments);
  const customerReceipt = customerReceiptSummary(receiptPayments, consolidatedCorrection);
  const totalReceivedPaise = customerReceipt.totalReceivedPaise;
  const balanceDuePaise = outstandingReceiptBalance(Number(charge.total_paise), [...previousPayments, ...receiptPayments]);
  const currentBalancePaise = outstandingReceiptBalance(Number(charge.total_paise), allChargePayments);
  const remainingPaise = paymentNet(payment as ReceiptPayment);
  const success = typeof query.success === "string" ? query.success : undefined;
  const error = typeof query.error === "string" ? query.error : undefined;
  const publicUrl = `${origin}/r/${createReceiptToken(primaryPayment.id)}`;
  const paidOn = formatDisplayDate(primaryPayment.paid_on);
  return <div className="receipt-page">
    <Feedback success={success} error={error}/>
    <div className="receipt-page-layout">
      <aside className="receipt-sidebar no-print" aria-label="Receipt summary and actions">
        {!consolidatedCorrection && <section className="receipt-payment-context" aria-labelledby="receipt-history-heading">
          <h2 id="receipt-history-heading">Payment history</h2>
          <ol className="receipt-context-history">
            {receiptHistory.map((group) => {
              const current = group.some((entry) => entry.id === primaryPayment.id);
              const receipt = current ? primaryPayment : group[0];
              const amount = current ? totalReceivedPaise : group.reduce((sum, entry) => sum + paymentNet(entry), 0);
              return <li key={receipt.id} aria-current={current ? "true" : undefined}>
                <div>
                  {current ? <strong>{receipt.receipt_number}</strong> : <Link className="qr-receipt-number" href={`/receipts/${receipt.id}`}>{receipt.receipt_number}</Link>}
                  <time dateTime={receipt.paid_on}>{formatDisplayDate(receipt.paid_on)}</time>
                </div>
                <div>
                  <strong>{formatInr(amount, currencyCode)}</strong>
                  {current && <small>Viewing</small>}
                </div>
              </li>;
            })}
          </ol>
          <div className={currentBalancePaise > 0 ? "receipt-context-due" : "receipt-context-settled"}>
            <span>Current balance</span>
            <strong>{formatInr(currentBalancePaise, currencyCode)}</strong>
            {currentBalancePaise !== balanceDuePaise && <small className="muted">The selected receipt shows the balance at the time of that payment.</small>}
          </div>
        </section>}
        <TopbarActions>
          <PrintButton/>
          <form action={emailReceipt} data-analytics-email-type="receipt">
            <input type="hidden" name="payment_id" value={primaryPayment.id}/>
            <SubmitButton className="button secondary small" pendingLabel="Emailing…"><Mail size={16} aria-hidden="true"/> Email receipt</SubmitButton>
          </form>
          <ShareReceiptButton receiptNumber={primaryPayment.receipt_number} url={publicUrl}/>
        </TopbarActions>
        <div className="receipt-action-footer no-print">
          <Link className="button secondary" href={`/members/${member.id}`}><ArrowLeft size={16} aria-hidden="true"/> Back to member</Link>
          {canAccess(viewer, "payments.manage") && receiptPayments.length === 1 && remainingPaise > 0 && <ReversePaymentForm paymentId={payment.id} memberId={member.id} remainingPaise={remainingPaise} currencyCode={currencyCode} action={reversePayment}/>}
        </div>
      </aside>
      <div className="receipt-document-column">
        <article className="receipt">
          <div className="receipt-head"><div><p className="eyebrow">Payment receipt</p><h1>{gym.name}</h1><div className="muted">{gym.address}<br/>{gym.phone} {gym.email}</div></div><div className="receipt-number"><strong>{primaryPayment.receipt_number}</strong><br/><span className="muted">{paidOn}</span>{gym.gstin && <><br/><span>GSTIN {gym.gstin}</span></>}</div></div>
          <div className="form-grid"><div><span className="metric-label">Received from</span><h2 style={{ marginTop: 6 }}>{member.name}</h2><p className="muted">{member.member_code} · {member.phone}</p></div><div><span className="metric-label">For</span><h2 style={{ marginTop: 6 }}>{membership.plan_name} membership</h2><p className="muted">{formatDisplayDate(membership.starts_on)} — {formatDisplayDate(membership.expires_on)}</p></div></div>
          <table className="table receipt-table"><tbody><tr><td>Plan price</td><td>{formatInr(Number(charge.subtotal_paise), currencyCode)}</td></tr><tr><td>Discount</td><td>− {formatInr(Number(charge.discount_paise), currencyCode)}</td></tr>{Number(charge.gst_rate_basis_points) > 0 && <tr><td>GST ({Number(charge.gst_rate_basis_points) / 100}%)</td><td>{formatInr(Number(charge.tax_paise), currencyCode)}</td></tr>}<tr><td><strong>Total amount</strong></td><td><strong>{formatInr(Number(charge.total_paise), currencyCode)}</strong></td></tr>{previousPayments.length > 0 && <><tr className="receipt-history-heading"><td colSpan={2}><strong>Previous payments</strong></td></tr>{previousPayments.map(previous => <tr key={previous.id}><td><Link href={`/receipts/${previous.id}`}><strong>{previous.receipt_number}</strong></Link><br/><small className="muted">{formatDisplayDate(previous.paid_on)} · {formatPaymentMethod(previous.method)}</small></td><td><strong>{formatInr(paymentNet(previous), currencyCode)}</strong></td></tr>)}</>}{customerReceipt.lines.map(item => <tr key={item.id}><td><strong>{item.method ? `Payment received in this receipt via ${formatPaymentMethod(item.method)}` : "Payment received in this receipt"}</strong>{item.reference && <><br/><small className="muted">Reference: {item.reference}</small></>}</td><td><strong>{formatInr(item.amountPaise, currencyCode)}</strong></td></tr>)}{!consolidatedCorrection && customerReceipt.lines.length > 1 && <tr><td><strong>Total paid in this receipt</strong></td><td><strong>{formatInr(totalReceivedPaise, currencyCode)}</strong></td></tr>}<tr><td><strong>Balance due</strong></td><td><strong>{formatInr(balanceDuePaise, currencyCode)}</strong></td></tr></tbody></table>
        </article>
      </div>
    </div>
  </div>;
}
