import { TopbarActions, TopbarInfo } from "@/components/topbar-actions";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { recordAttendance } from "@/app/actions/attendance";
import { Feedback } from "@/components/feedback";
import { requireGym } from "@/lib/auth";
import { attendanceLabel, businessDate, calculatePaymentFollowUpDate, formatDisplayDate, formatDisplayDateLong, formatDisplayDateTime, formatMembershipDuration, membershipRemainingDays, nextAttendanceDirection } from "@/lib/domain";
import { signedMemberPhotoUrl } from "@/lib/member-photo";
import { SubmitButton } from "@/components/submit-button";
import { isShortQrCode, verifyQrToken, type QrTokenPayload } from "@/lib/qr-token";

type Query = { success?: string; error?: string };

export default async function ScanPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Query> }) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const { supabase, gym } = await requireGym();

  let payload: QrTokenPayload | null = null;
  let credential: { version: number; enabled: boolean } | null = null;

  if (isShortQrCode(token)) {
    const { data } = await supabase.from("member_qr_credentials").select("member_id,version,enabled").eq("public_code", token).eq("gym_id", gym.id).maybeSingle();
    if (data) {
      payload = { gymId: gym.id, memberId: data.member_id, version: data.version };
      credential = { version: data.version, enabled: data.enabled };
    }
  } else {
    const verifiedPayload = verifyQrToken(token);
    payload = verifiedPayload;
    if (verifiedPayload && verifiedPayload.gymId === gym.id) {
      const { data } = await supabase.from("member_qr_credentials").select("version,enabled").eq("member_id", verifiedPayload.memberId).eq("gym_id", gym.id).maybeSingle();
      credential = data;
    }
  }

  if (!payload) notFound();
  if (payload.gymId !== gym.id) notFound();
  const today = businessDate(gym.timezone);
  const [{ data: member }, { data: membership }, { data: lastEvent }, { data: expiredMembership }] = await Promise.all([
    supabase.from("members").select("id,member_code,name,phone,email,profile_photo_path,is_archived").eq("id", payload.memberId).eq("gym_id", gym.id).maybeSingle(),
    supabase.from("memberships").select("id,plan_name,starts_on,expires_on").eq("member_id", payload.memberId).eq("gym_id", gym.id).is("reverted_at", null).lte("starts_on", today).gte("expires_on", today).order("expires_on", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("attendance_events").select("direction,occurred_at").eq("member_id", payload.memberId).eq("gym_id", gym.id).is("voided_at", null).order("occurred_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("memberships").select("id,expires_on").eq("member_id", payload.memberId).eq("gym_id", gym.id).is("reverted_at", null).lt("expires_on", today).order("expires_on", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!member) notFound();
  let activeCharge: { balance_paise: number; due_on: string } | null = null;
  if (membership) {
    const { data, error } = await supabase.from("charge_balances").select("balance_paise,due_on").eq("membership_id", membership.id).eq("gym_id", gym.id).maybeSingle();
    if (error) throw error;
    activeCharge = data;
  }
  const photoUrl = await signedMemberPhotoUrl(supabase, member.profile_photo_path);

  const qrValid = credential?.enabled && credential.version === payload.version && !member.is_archived;
  const paymentDue = Number(activeCharge?.balance_paise ?? 0) > 0;
  const followUpDate = activeCharge?.due_on ?? null;
  const paymentOverdue = paymentDue && followUpDate !== null && followUpDate < today;
  const paymentDueSoon = paymentDue && !paymentOverdue && followUpDate !== null && followUpDate <= calculatePaymentFollowUpDate(today);
  const allowed = qrValid && Boolean(membership) && !paymentOverdue;
  const lastEventDate = lastEvent ? businessDate(gym.timezone, new Date(lastEvent.occurred_at)) : null;
  const suggestedDirection = nextAttendanceDirection(lastEvent?.direction ?? null, lastEventDate, today);
  const directions = ["entry", "exit"] as const;
  const membershipDaysRemaining = membership ? membershipRemainingDays(membership.expires_on, today) : expiredMembership ? membershipRemainingDays(expiredMembership.expires_on, today) : null;
  const remainingLabel = membershipDaysRemaining === null ? null : membershipDaysRemaining < 0 ? `Expired ${formatMembershipDuration(expiredMembership!.expires_on, today)} ago` : membershipDaysRemaining === 0 ? "Expires today" : `${formatMembershipDuration(membership!.expires_on, today)} remaining`;
  const accessMessage = !qrValid
    ? "QR disabled or replaced"
    : membership && paymentOverdue
      ? "Entry unavailable — please contact the gym."
      : membership
      ? `${paymentDueSoon && followUpDate ? "Balance due by " + formatDisplayDate(followUpDate) + " · entry allowed · " : ""}${membership.plan_name} · ${remainingLabel} · valid through ${formatDisplayDateLong(membership.expires_on)}`
      : expiredMembership
        ? `${remainingLabel ?? "Membership expired"} · ended ${formatDisplayDateLong(expiredMembership.expires_on)}`
      : `No active membership for ${formatDisplayDate(today)}`;
  const lastMovement = lastEvent
    ? `${attendanceLabel(lastEvent.direction)} · ${formatDisplayDateTime(lastEvent.occurred_at, gym.timezone)}${lastEventDate !== today ? " · today starts with Check-in" : ""}`
    : "No attendance recorded yet";

  return <>
    <h1 className="sr-only">Scan result</h1>
    <TopbarInfo><span className="topbar-context">Review access and record attendance</span></TopbarInfo>
    <TopbarActions><Link className="button secondary small" href={`/members/${member.id}`}>Open member</Link></TopbarActions>
    <Feedback success={query.success} error={query.error}/>
    <div className="scan-layout">
      <section className={`card scan-card ${paymentDueSoon && qrValid ? "warning" : allowed ? "allowed" : "denied"}`}>
        <div className="scan-status">
          <span className="member-avatar scan">{photoUrl ? <Image src={photoUrl} alt="" width={96} height={96} unoptimized/> : member.name.slice(0, 1).toUpperCase()}</span>
          <span className={`scan-pill ${paymentDueSoon && qrValid ? "warning" : allowed ? "allowed" : "denied"}`}>{paymentDueSoon && qrValid ? "Balance due soon · entry allowed" : allowed ? "Access allowed" : "Access denied"}</span>
          <h2>{member.name}</h2>
          <p>{member.member_code} · {member.phone}</p>
        </div>
        <div className={`scan-access-note ${paymentDueSoon && qrValid ? "warning" : allowed ? "allowed" : "denied"}`}>
          <strong>{paymentOverdue && qrValid ? "Entry unavailable" : paymentDueSoon && qrValid ? "Balance due soon — entry allowed" : allowed ? "Membership active" : "Do not admit with this QR"}</strong>
          <span>{accessMessage}</span>
        </div>
        {allowed && <div className="scan-actions">
          {directions.map((direction) => <form action={recordAttendance} key={direction}>
            <input type="hidden" name="token" value={token}/><input type="hidden" name="direction" value={direction}/><input type="hidden" name="request_id" value={randomUUID()}/>
            <SubmitButton className={`button scan-action ${direction} ${direction === suggestedDirection ? "suggested" : "secondary"}`} pendingLabel={`Recording ${attendanceLabel(direction)}…`}>{attendanceLabel(direction)}</SubmitButton>
          </form>)}
        </div>}
        {qrValid && ((paymentOverdue && membership) || (!membership && expiredMembership)) && <form action={recordAttendance} className="scan-actions">
          <input type="hidden" name="token" value={token}/>
          <input type="hidden" name="direction" value="entry"/>
          <input type="hidden" name="denied_only" value="true"/>
          <input type="hidden" name="request_id" value={randomUUID()}/>
          <SubmitButton className="button danger" pendingLabel="Logging attempt…">Log denied attempt</SubmitButton>
          <p className="muted">Records the attempted visit only. Access remains denied.</p>
        </form>}
        <p className="scan-context"><span>Last movement</span><strong>{lastMovement}</strong></p>
      </section>
    </div>
  </>;
}
