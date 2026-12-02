import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, ArrowRight, IndianRupee, LogIn, RefreshCw, ScanLine, Sparkles, TrendingUp, UserPlus, WalletCards } from "lucide-react";
import { DashboardViewSelector } from "@/components/dashboard-view-selector";
import { DashboardLiveRefresh } from "@/components/dashboard-live-refresh";
import { Pagination } from "@/components/pagination";
import { requireGym } from "@/lib/auth";
import { canAccess } from "@/lib/permissions";
import { businessDate, formatCompactMoney, formatDisplayDate, formatInr, memberOperationalView, normalizeCurrencyCode } from "@/lib/domain";
import type { CurrencyCode } from "@/lib/types";

type DashboardSummary = { active_members: number; expiring_members: number; expired_members: number; total_members: number; new_members_month: number; outstanding_paise: number; overdue_paise: number; pending_accounts: number; today_collected_paise: number; today_payment_count: number; month_collected_paise: number; month_payment_count: number; renewals_month: number; attendance_entries_today: number; attendance_exits_today: number; attendance_inside_now: number; method_cash_paise: number; method_upi_paise: number; method_card_paise: number; method_bank_transfer_paise: number };
type ExpiringMember = { id: string; member_code: string; name: string; plan_name: string | null; expires_on: string | null; membership_status: string };
type DashboardMembershipRow = { id: string; plan_name: string; starts_on: string; expires_on: string; created_at: string; reverted_at: string | null };
type DashboardMemberRow = { id: string; member_code: string; name: string; is_archived: boolean; memberships: DashboardMembershipRow[] | null };
type PaymentFollowUp = { id: string; due_on: string; balance_paise: number; memberships: { member_id: string; plan_name: string; members: { name: string; member_code: string } } };
type MonthlyTrend = { month_start: string; new_members: number; collected_paise: number; payment_count: number; renewals: number };
type EngagementEvent = { member_id: string; occurred_at: string };

const followupPageSize = 5;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string; expiringPage?: string; paymentFollowupPage?: string }> }) {
  const { view, expiringPage: expiringPageParam, paymentFollowupPage: paymentFollowupPageParam } = await searchParams;
  const { supabase, gym, viewer } = await requireGym();
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const showFinancials = canAccess(viewer, "payments.view");
  const selectedView = view === "trends" && showFinancials ? "trends" : "current";
  const today = businessDate(gym.timezone);
  const weekStart = startOfWeek(today);
  const previousWeekStart = addDays(weekStart, -7);
  const previousWeekEnd = addDays(weekStart, -1);
  const requestedPaymentFollowupPage = positivePage(paymentFollowupPageParam);
  const paymentFollowupPageSize = 5;
  const loadPaymentFollowUps = (page: number) => supabase.from("charge_balances").select("id,due_on,balance_paise,memberships!inner(member_id,plan_name,reverted_at,members!inner(name,member_code,is_archived))", { count: "exact" }).eq("gym_id", gym.id).gt("balance_paise", 0).lte("due_on", today).is("memberships.reverted_at", null).eq("memberships.members.is_archived", false).order("due_on", { ascending: true }).order("id").range((page - 1) * paymentFollowupPageSize, page * paymentFollowupPageSize - 1).returns<PaymentFollowUp[]>();
  const loadPaymentFollowupPage = async () => {
    const result = await loadPaymentFollowUps(requestedPaymentFollowupPage);
    if (requestedPaymentFollowupPage > 1 && (result.status === 416 || (!result.error && !result.data?.length))) {
      return { ...(await loadPaymentFollowUps(1)), page: 1 };
    }
    return { ...result, page: requestedPaymentFollowupPage };
  };
  const [{ data: summaryData, error: summaryError }, { data: statusMembersData, error: statusMembersError }, { data: trendsData, error: trendsError }, { data: engagementData, error: engagementError }, { data: paymentFollowUpsData, error: paymentFollowUpsError, count: paymentFollowUpsCount, page: paymentFollowupPage }] = await Promise.all([
    supabase.rpc("get_dashboard_summary", { p_today: today }),
    selectedView === "current" ? supabase.from("members").select("id,member_code,name,is_archived,memberships(id,plan_name,starts_on,expires_on,created_at,reverted_at)").eq("gym_id", gym.id).eq("is_archived", false) : Promise.resolve({ data: [], error: null }),
    supabase.rpc("get_dashboard_monthly_trends", { p_today: today, p_months: selectedView === "trends" ? 6 : 2 }),
    selectedView === "current" ? supabase.from("attendance_events").select("member_id,occurred_at").eq("gym_id", gym.id).eq("direction", "entry").is("voided_at", null).gte("occurred_at", `${addDays(previousWeekStart, -1)}T00:00:00.000Z`).lte("occurred_at", `${addDays(today, 2)}T00:00:00.000Z`) : Promise.resolve({ data: [], error: null }),
    selectedView === "current" && showFinancials ? loadPaymentFollowupPage() : Promise.resolve({ data: [], error: null, count: 0, page: 1 }),
  ]);
  if (summaryError) throw summaryError;
  if (statusMembersError) throw statusMembersError;
  if (trendsError) throw trendsError;
  if (engagementError) throw engagementError;
  if (paymentFollowUpsError) throw paymentFollowUpsError;

  const statusViews = ((statusMembersData ?? []) as DashboardMemberRow[]).map((member) => {
    const operational = memberOperationalView((member.memberships ?? []).filter((membership) => !membership.reverted_at), today);
    return {
      id: member.id,
      member_code: member.member_code,
      name: member.name,
      plan_name: operational.membership?.plan_name ?? null,
      expires_on: operational.membership?.expires_on ?? null,
      membership_status: operational.status,
    };
  });
  const summary = selectedView === "current" ? {
    ...(summaryData as DashboardSummary),
    active_members: statusViews.filter((member) => member.membership_status === "active" || member.membership_status === "expiring").length,
    expiring_members: statusViews.filter((member) => member.membership_status === "expiring").length,
    expired_members: statusViews.filter((member) => member.membership_status === "expired").length,
    total_members: statusViews.length,
  } : (summaryData as DashboardSummary);
  const allExpiring = statusViews.filter((member) => member.membership_status === "expiring").sort(byExpiry);
  const expiringPages = Math.max(1, Math.ceil(allExpiring.length / followupPageSize));
  const expiringPage = Math.min(positivePage(expiringPageParam), expiringPages);
  const expiring = allExpiring.slice((expiringPage - 1) * followupPageSize, expiringPage * followupPageSize);
  const paymentFollowupTotal = paymentFollowUpsCount ?? 0;
  const paymentFollowupPages = Math.max(1, Math.ceil(paymentFollowupTotal / paymentFollowupPageSize));
  const paymentFollowUps = (paymentFollowUpsData ?? []) as PaymentFollowUp[];
  const trends = (trendsData ?? []) as MonthlyTrend[];
  const engagementEvents = (engagementData ?? []) as EngagementEvent[];

  return <>
    <div className="page-head dashboard-hero">
      <div>
        <p className="eyebrow">Today · {formatDisplayDate(today)}</p>
        <h1>Dashboard</h1>
        <p className="muted">{selectedView === "current" ? "Today's membership, collection, attendance, and follow-up picture." : "Compare member growth, renewals, and collections over the last six months."}</p>
      </div>
      <div className="dashboard-hero-actions">{showFinancials && <DashboardViewSelector value={selectedView}/>}<Link className="button" href="/members/new"><UserPlus size={16}/> Add member</Link></div>
    </div>
    {selectedView === "trends" ? <TrendDashboard trends={trends} currencyCode={currencyCode}/> : <CurrentDashboard summary={summary} statusViews={statusViews} expiring={expiring} paymentFollowUps={paymentFollowUps} expiringTotal={allExpiring.length} paymentFollowupTotal={paymentFollowupTotal} expiringPage={expiringPage} paymentFollowupPage={paymentFollowupPage} expiringPages={expiringPages} paymentFollowupPages={paymentFollowupPages} trends={trends} engagementEvents={engagementEvents} weekStart={weekStart} previousWeekStart={previousWeekStart} previousWeekEnd={previousWeekEnd} today={today} gymName={gym.name} timezone={gym.timezone} currencyCode={currencyCode} showFinancials={showFinancials}/>}
  </>;
}

function CurrentDashboard({ summary, statusViews, expiring, paymentFollowUps, expiringTotal, paymentFollowupTotal, expiringPage, paymentFollowupPage, expiringPages, paymentFollowupPages, trends, engagementEvents, weekStart, previousWeekStart, previousWeekEnd, today, gymName, timezone, currencyCode, showFinancials }: { summary: DashboardSummary; statusViews: ExpiringMember[]; expiring: ExpiringMember[]; paymentFollowUps: PaymentFollowUp[]; expiringTotal: number; paymentFollowupTotal: number; expiringPage: number; paymentFollowupPage: number; expiringPages: number; paymentFollowupPages: number; trends: MonthlyTrend[]; engagementEvents: EngagementEvent[]; weekStart: string; previousWeekStart: string; previousWeekEnd: string; today: string; gymName: string; timezone: string; currencyCode: CurrencyCode; showFinancials: boolean }) {
  const healthTotal = Math.max(1, Number(summary.active_members) + Number(summary.expiring_members) + Number(summary.expired_members));
  const activeAngle = (Number(summary.active_members) / healthTotal) * 360;
  const expiringAngle = activeAngle + (Number(summary.expiring_members) / healthTotal) * 360;
  const activeRoster = Math.max(1, Number(summary.active_members));
  const currentTrend = trends.at(-1) ?? { month_start: "", new_members: 0, collected_paise: 0, payment_count: 0, renewals: 0 };
  const previousTrend = trends.at(-2) ?? currentTrend;
  const engagementRosterIds = new Set(statusViews.filter((member) => member.membership_status === "active" || member.membership_status === "expiring").map((member) => member.id));
  const currentWeekVisitorIds = visitorSet(engagementEvents, weekStart, undefined, timezone, engagementRosterIds);
  const previousWeekVisitorIds = visitorSet(engagementEvents, previousWeekStart, previousWeekEnd, timezone, engagementRosterIds);
  const currentWeekVisitors = currentWeekVisitorIds.size;
  const previousWeekVisitors = previousWeekVisitorIds.size;
  const engagementRate = Math.min(100, Math.round((currentWeekVisitors / activeRoster) * 100));
  const previousEngagementRate = Math.min(100, Math.round((previousWeekVisitors / activeRoster) * 100));
  const slippingMembers = Math.max(0, Number(summary.active_members) - currentWeekVisitors);
  const priorityAreaCount = [Number(summary.expiring_members), Number(summary.expired_members), showFinancials ? Number(summary.pending_accounts) : 0].filter(Boolean).length;
  const followupHref = (kind: "expiring" | "payments", targetPage: number) => {
    const query = new URLSearchParams();
    const nextExpiringPage = kind === "expiring" ? targetPage : expiringPage;
    const nextPaymentFollowupPage = kind === "payments" ? targetPage : paymentFollowupPage;
    if (nextExpiringPage > 1) query.set("expiringPage", String(nextExpiringPage));
    if (nextPaymentFollowupPage > 1) query.set("paymentFollowupPage", String(nextPaymentFollowupPage));
    return `/?${query.toString()}`.replace(/\?$/, "");
  };

  return <div className="dashboard-sections">
    <div className="dashboard-command-grid">
      <section className="gym-pulse-card">
        <div className="gym-pulse-top"><span className="live-label"><i/> Live floor</span><div className="live-floor-actions"><DashboardLiveRefresh/><Link href="/attendance">View attendance <ArrowRight size={15}/></Link></div></div>
        <div className="gym-pulse-main">
          <div className="gym-pulse-copy"><span className="dashboard-kicker">{gymName} · today</span><h2>{insideNowHeadline(Number(summary.attendance_inside_now))}</h2><p>The live floor is ready. Every QR movement appears here as it happens.</p></div>
          <div className="pulse-visual" aria-hidden="true"><span className="pulse-ring pulse-ring-one"/><span className="pulse-ring pulse-ring-two"/><span className="pulse-core"><Activity size={28}/></span></div>
        </div>
        <div className="gym-pulse-stats">
          <Link href="/attendance"><span className="pulse-stat-icon entry"><LogIn size={18}/></span><span><strong>{summary.attendance_entries_today}</strong><small>Check-ins</small></span></Link>
          <Link href="/attendance?direction=exit"><span className="pulse-stat-icon exit"><ScanLine size={18}/></span><span><strong>{summary.attendance_exits_today}</strong><small>Check-outs</small></span></Link>
          {showFinancials && <Link href="/transactions?range=today"><span className="pulse-stat-icon cash"><IndianRupee size={18}/></span><span><strong title={formatInr(Number(summary.today_collected_paise), currencyCode)}>{formatCompactMoney(Number(summary.today_collected_paise), currencyCode)}</strong><small>Collected today</small></span></Link>}
        </div>
      </section>

      <section className="insight-card momentum-card">
        <div className="insight-head"><div><span className="dashboard-kicker">Momentum</span><h2>This month</h2></div><span className="spark-icon"><Sparkles size={18}/></span></div>
        <div className="momentum-list">
          <Momentum icon={<UserPlus/>} label="New members" value={signedNumber(Number(summary.new_members_month))} detail={percentChangeLabel(Number(currentTrend.new_members), Number(previousTrend.new_members))} href="/members"/>
          {showFinancials && <Momentum icon={<RefreshCw/>} label="Renewals" value={String(summary.renewals_month)} detail={countChangeLabel(Number(currentTrend.renewals), Number(previousTrend.renewals))} href="/transactions?range=month"/>}
          {showFinancials && <Momentum icon={<TrendingUp/>} label="Collections" value={formatCompactMoney(Number(summary.month_collected_paise), currencyCode)} detail={percentChangeLabel(Number(currentTrend.collected_paise), Number(previousTrend.collected_paise))} href="/transactions?range=month"/>}
        </div>
      </section>
    </div>

    <div className="dashboard-insight-grid">
      <section className="insight-card membership-health-card">
        <div className="insight-head"><div><span className="dashboard-kicker">Priority queue</span><h2>{priorityAreaCount ? `${priorityAreaCount} items need you` : "Access is clear"}</h2></div><Link href="/reminders">Open follow-up <ArrowRight size={14}/></Link></div>
        <div className="health-content">
          <div className="health-ring" style={{ background: `conic-gradient(#18a66a 0deg ${activeAngle}deg, #f5a524 ${activeAngle}deg ${expiringAngle}deg, #e45858 ${expiringAngle}deg 360deg)` }}><div><strong>{summary.total_members}</strong><span>Total</span></div></div>
          <div className="health-legend">
            <HealthItem href="/members?status=active" tone="green" label="Active" value={summary.active_members}/>
            <HealthItem href="/reminders?filter=expiring" tone="amber" label="Expiring soon" value={summary.expiring_members}/>
            <HealthItem href="/reminders?filter=expired" tone="red" label="Already expired" value={summary.expired_members}/>
          </div>
        </div>
        {showFinancials && <Link href="/members?status=outstanding" className="priority-account-callout">
          <span><IndianRupee size={17}/> Account recovery</span>
          <strong>{summary.pending_accounts}</strong>
          <small>{summary.pending_accounts === 1 ? "member has an open balance" : "members have open balances"}</small>
          <ArrowRight size={15}/>
        </Link>}
      </section>

      <section className="card engagement-health-card"><div className="section-head"><div className="section-head-copy"><span className="eyebrow">Weekly member engagement</span><h2>Engagement health</h2><span className="muted">Active and expiring members counted together.</span></div><Link className="text-link" href="/attendance?view=history">View attendance <ArrowRight size={15}/></Link></div>
        <div className="engagement-board">
          <EngagementRow href="/members?status=visited_this_week" tone="green" label="Visited this week" value={`${currentWeekVisitors}/${summary.active_members}`} detail={`${engagementRate}% of active/expiring roster`}/>
          <EngagementRow href="/members?status=slipping" tone="amber" label="Slipping" value={`${slippingMembers}`} detail="No visit recorded this week"/>
          <EngagementRow href="/members?status=visited_last_week" tone="blue" label="Last week" value={`${previousWeekVisitors}/${summary.active_members}`} detail={`${previousEngagementRate}% visited last week`}/>
          <EngagementRow href="/members?status=visited_this_week" tone="violet" label="Trend" value={engagementDeltaValue(engagementRate, previousEngagementRate)} detail="Compared with last week"/>
        </div>
      </section>
    </div>

    <div className="dashboard-overview">
      <div className={`dashboard-followup-grid${showFinancials ? "" : " single"}`}>
        <section className="card">
          <div className="section-head">
            <div className="section-head-copy"><span className="eyebrow">Member follow-up</span><h2>Expiring in 7 days</h2><span className="muted">Open an individual reminder before the membership ends.</span></div>
            <Link className="text-link" href="/reminders?filter=expiring">Open reminders <ArrowRight size={15}/></Link>
          </div>
          <div className="table-wrap">
            <table className="table"><thead><tr><th>Member</th><th>Plan</th><th>Plan end</th><th>Status</th></tr></thead><tbody>{expiring.map((item) => <tr key={item.id}><td><Link href={`/members/${item.id}`}><strong>{item.name}</strong><br/><small className="muted">{item.member_code}</small></Link></td><td>{item.plan_name ?? "—"}</td><td>{formatDisplayDate(item.expires_on)}</td><td><span className={`badge ${item.membership_status}`}>{statusLabel(item.membership_status)}</span></td></tr>)}</tbody></table>
            {!expiring.length && <div className="empty">No memberships expire in the next 7 days.</div>}
          </div>
          <Pagination page={expiringPage} pages={expiringPages} total={expiringTotal} label="expiring memberships" pageSize={followupPageSize} hrefForPage={(targetPage) => followupHref("expiring", targetPage)}/>
        </section>

        {showFinancials && <section className="card">
          <div className="section-head">
            <div className="section-head-copy"><span className="eyebrow">Payment recovery</span><h2>Payment follow-ups</h2><span className="muted">Outstanding balances due today or overdue.</span></div>
            <Link className="text-link" href="/reminders?filter=payments">Open follow-ups <ArrowRight size={15}/></Link>
          </div>
          <div className="table-wrap">
            <table className="table"><thead><tr><th>Member</th><th>Plan</th><th>Outstanding</th><th>Follow-up</th></tr></thead><tbody>{paymentFollowUps.map((item) => <tr key={item.id}><td><Link href={`/members/${item.memberships.member_id}`}><strong>{item.memberships.members.name}</strong><br/><small className="muted">{item.memberships.members.member_code}</small></Link></td><td>{item.memberships.plan_name}</td><td><strong>{formatInr(Number(item.balance_paise), currencyCode)}</strong></td><td><strong>{formatDisplayDate(item.due_on)}</strong><br/><span className={`badge ${item.due_on < today ? "expired" : "expiring"}`}>{item.due_on < today ? "Overdue" : "Due today"}</span></td></tr>)}</tbody></table>
            {!paymentFollowUps.length && <div className="empty">No outstanding payments need follow-up today.</div>}
          </div>
          <Pagination page={paymentFollowupPage} pages={paymentFollowupPages} total={paymentFollowupTotal} label="payment follow-ups" pageSize={5} hrefForPage={(targetPage) => followupHref("payments", targetPage)}/>
        </section>}
      </div>
    </div>
  </div>;
}

function TrendDashboard({ trends, currencyCode }: { trends: MonthlyTrend[]; currencyCode: CurrencyCode }) {
  const current = trends.at(-1) ?? { month_start: "", new_members: 0, collected_paise: 0, payment_count: 0, renewals: 0 };
  const previous = trends.at(-2) ?? current;
  const collectionMax = Math.max(1, ...trends.map((item) => Number(item.collected_paise)));
  const memberMax = Math.max(1, ...trends.map((item) => Number(item.new_members)));
  const renewalMax = Math.max(1, ...trends.map((item) => Number(item.renewals)));
  const totalCollected = trends.reduce((sum, item) => sum + Number(item.collected_paise), 0);
  const totalNewMembers = trends.reduce((sum, item) => sum + Number(item.new_members), 0);

  return <div className="dashboard-sections trend-dashboard trend-dashboard-modern">
    <section className="trend-command-card">
      <div className="trend-command-copy"><span className="dashboard-kicker">Six-month momentum</span><h2>{monthLabel(current.month_start)} Performance Pulse</h2><p>Track growth, collections, renewals and payment volume from one operating view.</p></div>
      <div className="trend-command-total"><span>Total collected</span><strong title={formatInr(totalCollected, currencyCode)}>{formatCompactMoney(totalCollected, currencyCode)}</strong><small>{totalNewMembers} new members across this period</small></div>
      <div className="trend-kpi-grid">
        <Comparison icon={<UserPlus/>} label="New members" value={String(current.new_members)} change={change(Number(current.new_members), Number(previous.new_members))}/>
        <Comparison icon={<IndianRupee/>} label="Amount collected" value={formatCompactMoney(Number(current.collected_paise), currencyCode)} change={change(Number(current.collected_paise), Number(previous.collected_paise))}/>
        <Comparison icon={<RefreshCw/>} label="Renewals" value={String(current.renewals)} change={change(Number(current.renewals), Number(previous.renewals))}/>
        <Comparison icon={<WalletCards/>} label="Payments" value={String(current.payment_count)} change={change(Number(current.payment_count), Number(previous.payment_count))}/>
      </div>
    </section>
    <div className="trend-visual-grid">
      <TrendChart title="Monthly collections" detail="Net collections after reversals." trends={trends} max={collectionMax} value={(item) => Number(item.collected_paise)} format={(value) => formatCompactMoney(value, currencyCode)} tone="lime"/>
      <TrendChart title="New member growth" detail="Profiles added each month." trends={trends} max={memberMax} value={(item) => Number(item.new_members)} format={String} tone="blue"/>
      <TrendChart title="Renewal rhythm" detail="Renewals completed by month." trends={trends} max={renewalMax} value={(item) => Number(item.renewals)} format={String} tone="violet"/>
    </div>
  </div>;
}

function EngagementRow({ href, tone, label, value, detail }: { href: string; tone: string; label: string; value: string; detail: string }) { return <Link href={href} className={`engagement-row ${tone}`}><span><strong>{label}</strong><small>{detail}</small></span><b>{value}</b></Link>; }
function HealthItem({ href, tone, label, value }: { href: string; tone: string; label: string; value: number }) { return <Link href={href} className="health-item"><i className={tone}/><span>{label}</span><strong>{value}</strong></Link>; }
function Momentum({ href, icon, label, value, detail }: { href: string; icon: ReactNode; label: string; value: string; detail: string }) { return <Link href={href} className="momentum-item"><span>{icon}</span><div><small>{label}</small><strong>{value}</strong><em>{detail}</em></div><ArrowRight size={15}/></Link>; }
function Comparison({ icon, label, value, change: delta }: { icon: ReactNode; label: string; value: string; change: number | null }) { return <div className="comparison-card"><span className="comparison-icon">{icon}</span><span className="metric-label">{label}</span><div className="metric">{value}</div><span className={`trend-change ${delta !== null && delta < 0 ? "down" : "up"}`}>{delta === null ? "New baseline" : `${delta >= 0 ? "+" : ""}${delta}% vs last month`}</span></div>; }
function TrendChart({ title, detail, trends, max, value, format, tone }: { title: string; detail: string; trends: MonthlyTrend[]; max: number; value: (item: MonthlyTrend) => number; format: (value: number) => string; tone: string }) { return <section className={`card trend-chart trend-chart-modern ${tone}`}><div className="section-head"><div><h2>{title}</h2><span className="muted">{detail}</span></div></div><div className="trend-bars">{trends.map((item) => { const amount = value(item); return <div className="trend-bar-item" key={item.month_start}><div className="trend-bar-value">{format(amount)}</div><div className="trend-bar-track"><span style={{ height: `${Math.max(amount ? 8 : 2, (amount / max) * 100)}%` }}/></div><strong>{shortMonth(item.month_start)}</strong></div>; })}</div></section>; }
function change(current: number, previous: number) { return previous === 0 ? (current === 0 ? 0 : null) : Math.round(((current - previous) / previous) * 100); }
function monthLabel(date: string) { return new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)); }
function shortMonth(date: string) { return new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)); }
function statusLabel(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
function byExpiry(left: ExpiringMember, right: ExpiringMember) { return (left.expires_on ?? "").localeCompare(right.expires_on ?? ""); }
function signedNumber(value: number) { return value > 0 ? `+${value}` : String(value); }
function percentChangeLabel(current: number, previous: number) {
  if (!previous) return current ? "New baseline this month" : "No change vs last month";
  const delta = Math.round(((current - previous) / previous) * 100);
  return `${delta >= 0 ? "↑" : "↓"} ${Math.abs(delta)}% vs last month`;
}
function countChangeLabel(current: number, previous: number) {
  const delta = current - previous;
  if (!delta) return "No change vs last month";
  return `${delta > 0 ? "↑" : "↓"} ${Math.abs(delta)} vs last month`;
}
function engagementDeltaValue(current: number, previous: number) {
  const delta = current - previous;
  if (!delta) return "Steady";
  return `${delta > 0 ? "+" : "-"}${Math.abs(delta)}%`;
}
function insideNowHeadline(count: number) {
  if (count === 0) return <>No members inside now</>;
  return <><strong>{count}</strong> {count === 1 ? "member is" : "members are"} inside now</>;
}
function visitorSet(events: EngagementEvent[], from: string, to: string | undefined, timezone: string, allowedMemberIds: Set<string>) {
  return new Set(events.filter((event) => {
    if (!allowedMemberIds.has(event.member_id)) return false;
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(event.occurred_at));
    return localDate >= from && (!to || localDate <= to);
  }).map((event) => event.member_id));
}
function startOfWeek(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  const day = parsed.getUTCDay() || 7;
  parsed.setUTCDate(parsed.getUTCDate() - day + 1);
  return parsed.toISOString().slice(0, 10);
}
function addDays(date: string, days: number) {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}
function positivePage(value: string | undefined) {
  const page = Number(value ?? "1");
  return Number.isInteger(page) && page > 0 ? page : 1;
}
