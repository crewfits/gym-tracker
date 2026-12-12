import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown, Clock, Mail, QrCode as QrCodeIcon, ReceiptText, Settings2, UserRound } from "lucide-react";
import { Feedback } from "@/components/feedback";
import { ConfirmActionForm } from "@/components/confirm-action-form";
import { QrCode, qrPngDataUrl } from "@/components/qr-code";
import { QrShareActions } from "@/components/qr-share-actions";
import { ShareReceiptButton } from "@/components/print-button";
import { SubmitButton } from "@/components/submit-button";
import { emailQrPass, emailReceipt } from "@/app/actions/core";
import { disableMemberQr, issueMemberQr } from "@/app/actions/attendance";
import { requirePermission } from "@/lib/auth";
import { canAccess } from "@/lib/permissions";
import { requestAppOrigin } from "@/lib/app-origin";
import { attendanceLabel, formatDisplayDate, formatDisplayDateTime, formatInr, formatPaymentMethod, normalizeCurrencyCode } from "@/lib/domain";
import { qrUrls } from "@/lib/qr-token";
import { createReceiptToken } from "@/lib/receipt-token";

type Query = { success?: string; error?: string; receipts?: string };
type Credential = { public_code: string; enabled: boolean };
type MemberPayment = {
  id: string;
  operation_id: string | null;
  receipt_number: string;
  amount_paise: number;
  paid_on: string;
  method: string;
  voided_at: string | null;
  payment_reversals: { amount_paise: number }[];
  charges: { memberships: { plan_name: string; starts_on: string; expires_on: string } };
};

export default async function MemberQrPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [{ supabase, gym, viewer }, origin] = await Promise.all([requirePermission("members.manage"), requestAppOrigin()]);
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const requestedPage = Number(query.receipts ?? 1);
  const receiptPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1;
  const pageSize = 8;
  const paymentQuery = () => supabase.from("payments")
    .select("id,operation_id,receipt_number,amount_paise,paid_on,method,voided_at,payment_reversals(amount_paise),charges!inner(memberships!inner(member_id,plan_name,starts_on,expires_on,reverted_at))", { count: "exact" })
    .eq("gym_id", gym.id).eq("charges.memberships.member_id", id)
    .order("created_at", { ascending: false }).order("id", { ascending: false });
  const [{ data: member }, { data: credentialData }, { data: attendance }, { data: paymentData, error: paymentError, count: receiptCount }, { data: latestData, error: latestError }] = await Promise.all([
    supabase.from("members").select("id,member_code,name,phone,is_archived").eq("id", id).eq("gym_id", gym.id).maybeSingle(),
    supabase.from("member_qr_credentials").select("public_code,enabled").eq("member_id", id).eq("gym_id", gym.id).maybeSingle(),
    supabase.from("attendance_events").select("id,direction,occurred_at").eq("member_id", id).eq("gym_id", gym.id).is("voided_at", null).order("occurred_at", { ascending: false }).limit(10),
    paymentQuery().range((receiptPage - 1) * pageSize, receiptPage * pageSize - 1).returns<MemberPayment[]>(),
    paymentQuery().is("charges.memberships.reverted_at", null).is("voided_at", null).limit(1).returns<MemberPayment[]>(),
  ]);
  if (!member) notFound();

  const credential = credentialData as Credential | null;
  const payments = paymentData ?? [];
  const latestPayment = latestData?.[0] ?? null;
  const receiptGroups = [...payments.reduce((groups, payment) => {
    const key = payment.operation_id ?? payment.id;
    const current = groups.get(key) ?? [];
    current.push(payment);
    groups.set(key, current);
    return groups;
  }, new Map<string, MemberPayment[]>()).values()];
  const token = credential?.enabled ? credential.public_code : null;
  const urls = token ? qrUrls(token, origin) : null;
  const qrPng = urls ? await qrPngDataUrl(urls.scanUrl) : null;
  const memberNameSlug = member.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const qrFilename = `${memberNameSlug || "member"}-${member.member_code.toLowerCase()}-gym-pass.png`;
  return <div className="qr-sharing-page">
    <header className="collection-page-header form-section-head">
      <span className="form-step"><UserRound size={17} aria-hidden="true"/></span>
      <div><h1>{member.name}</h1><span className="member-overview-code">{member.member_code}</span></div>
    </header>
    <Feedback success={query.success} error={query.error}/>
    {member.is_archived && <div className="alert error">Archived members cannot receive or use a QR pass.</div>}
    <div className="qr-sharing-content card">
      <section className="qr-sharing-main" aria-labelledby="qr-pass-heading">
        {credential?.enabled && urls ? <>
          <h2 className="qr-history-heading" id="qr-pass-heading"><QrCodeIcon size={17} aria-hidden="true"/> QR pass</h2>
          <div className="qr-preview-panel">
            <div className="qr-manage-image"><QrCode value={urls.scanUrl} label={`Attendance QR for ${member.member_code}`}/></div>
            <p className="muted qr-preview-caption">Scan at gym entry</p>
          </div>
          {qrPng && <QrShareActions
            emailAction={<form action={emailQrPass} className="qr-email-action" data-analytics-email-type="qr_pass">
              <input type="hidden" name="member_id" value={id}/>
              <SubmitButton className="button small" pendingLabel="Sending…"><Mail size={15} aria-hidden="true"/> Email QR pass</SubmitButton>
            </form>}
            filename={qrFilename} gymName={gym.name} memberCode={member.member_code} memberName={member.name} qrPngDataUrl={qrPng}
          />}
          <details className="qr-settings">
            <summary><Settings2 size={15} aria-hidden="true"/> Manage pass <ChevronDown size={15} aria-hidden="true"/></summary>
            <div className="qr-danger-actions">
              <ConfirmActionForm action={issueMemberQr} memberId={id} message="All existing copies of this QR pass will stop working immediately." className="button danger small" disabled={member.is_archived} label="Regenerate QR" pendingLabel="Regenerating…"/>
              <form action={disableMemberQr}><input type="hidden" name="member_id" value={id}/><SubmitButton className="button secondary small" pendingLabel="Disabling…">Disable QR</SubmitButton></form>
            </div>
          </details>
        </> : <div className="empty">
          <h2 className="qr-history-heading" id="qr-pass-heading"><QrCodeIcon size={17} aria-hidden="true"/> No active QR pass</h2>
          <form action={issueMemberQr}><input type="hidden" name="member_id" value={id}/><SubmitButton className="button" disabled={member.is_archived} pendingLabel="Generating QR…">{credential ? "Issue a new QR" : "Generate QR"}</SubmitButton></form>
        </div>}
      </section>
      <section className="qr-history-section" id="receipts" aria-labelledby="qr-receipt-history-heading">
        <h2 className="qr-history-heading" id="qr-receipt-history-heading"><ReceiptText size={17} aria-hidden="true"/> Receipt history <small className="muted">({receiptGroups.length}{(receiptCount ?? 0) > payments.length ? "+" : ""})</small></h2>
        <div className="qr-history-body">
        {paymentError ? <div className="alert error">Receipts could not be loaded. Please refresh this page.</div> : <>
          <div className="qr-receipt-list">{receiptGroups.map((group) => {
            const payment = group[0];
            const amountPaise = group.reduce((sum, item) => {
              const reversed = item.payment_reversals.reduce((total, reversal) => total + Number(reversal.amount_paise), 0);
              return sum + (item.voided_at ? 0 : Number(item.amount_paise) - reversed);
            }, 0);
            const amount = formatInr(amountPaise, currencyCode);
            const url = `${origin}/r/${createReceiptToken(payment.id)}`;
            const methodLabel = group.length === 1 ? formatPaymentMethod(payment.method) : `Split payment · ${group.length} entries`;
            const hasReversal = group.some(item => item.voided_at || item.payment_reversals.length > 0);
            const isLatest = !latestError && latestPayment && (payment.operation_id ?? payment.id) === (latestPayment.operation_id ?? latestPayment.id);
            return <div className="qr-receipt-record qr-receipt-quick-row" data-latest={Boolean(isLatest)} key={payment.operation_id ?? payment.id}>
              <div className="qr-receipt-quick-copy">
                <div className="qr-receipt-quick-title">
                  <Link href={`/receipts/${payment.id}`} className="qr-receipt-number" target="_blank" rel="noreferrer"><strong>{payment.receipt_number}</strong></Link>
                  {hasReversal ? <small className="badge partial">Adjusted</small> : isLatest ? <small className="badge active">Latest</small> : null}
                </div>
                <small className="muted"><time dateTime={payment.paid_on}>{formatDisplayDate(payment.paid_on)}</time> · {payment.charges.memberships.plan_name} · {methodLabel}</small>
              </div>
              <div className="qr-receipt-amount">
                <strong>{amount}</strong>
                <div className="qr-receipt-actions qr-receipt-quick-actions">
                  {canAccess(viewer, "payments.manage") && <form action={emailReceipt} data-analytics-email-type="receipt">
                    <input type="hidden" name="payment_id" value={payment.id}/>
                    <input type="hidden" name="return_member_id" value={id}/>
                    <input type="hidden" name="return_receipt_page" value={receiptPage}/>
                    <SubmitButton className="button secondary small" title="Email receipt" aria-label={`Email receipt ${payment.receipt_number}`} pendingLabel="…"><Mail size={16} aria-hidden="true"/></SubmitButton>
                  </form>}
                  <ShareReceiptButton receiptNumber={payment.receipt_number} url={url} iconOnly/>
                </div>
              </div>
            </div>;
          })}</div>
          {!payments.length && <div className="empty">{receiptPage > 1 ? "No receipts on this page." : "No payments recorded yet."}</div>}
          {(receiptPage > 1 || (receiptCount ?? 0) > pageSize) && <nav className="pagination" aria-label="Receipt pages"><span className="muted">Page {receiptPage}</span><div>
            {receiptPage > 1 && <Link className="button secondary small" href={`/members/${id}/qr?receipts=${receiptPage - 1}#receipts`}>Newer</Link>}
            {receiptPage * pageSize < (receiptCount ?? 0) && <Link className="button secondary small" href={`/members/${id}/qr?receipts=${receiptPage + 1}#receipts`}>Older</Link>}
          </div></nav>}
        </>}
        </div>
      </section>
      <section className="qr-history-section qr-recent-attendance" aria-labelledby="qr-attendance-heading">
        <header className="qr-attendance-header">
          <h2 className="qr-history-heading" id="qr-attendance-heading"><Clock size={17} aria-hidden="true"/> Recent attendance</h2>
          {canAccess(viewer, "attendance.view") && <Link className="qr-receipt-number" href={`/attendance?${new URLSearchParams({ view: "history", q: member.member_code })}`} aria-label="View full attendance">Full log</Link>}
        </header>
        <div className="timeline qr-history-body">
          {(attendance ?? []).map((event) => <div className="timeline-item" data-direction={event.direction} key={event.id}><strong>{attendanceLabel(event.direction)}</strong><br/><small className="muted">{formatDisplayDateTime(event.occurred_at, gym.timezone)}</small></div>)}
          {!attendance?.length && <div className="empty">No attendance recorded yet.</div>}
        </div>
      </section>
    </div>
  </div>;
}
