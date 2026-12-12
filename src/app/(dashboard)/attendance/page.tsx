import { TopbarActions, TopbarInfo } from "@/components/topbar-actions";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { AlertTriangle, ArrowDownToLine, LogIn, LogOut, RefreshCw, UserRoundCheck } from "lucide-react";
import { correctAttendanceLog } from "@/app/actions/attendance";
import { AttendanceCorrectionForm } from "@/components/attendance-correction-form";
import { Feedback } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { requirePermission } from "@/lib/auth";
import { attendanceLabel, businessDate, formatDisplayDate, formatDisplayDateTime } from "@/lib/domain";
import { canAccess } from "@/lib/permissions";
import type { AttendanceDirection } from "@/lib/types";
import { SortableTableHeader, type SortOrder } from "@/components/sortable-table-header";
import { AttendanceSearchFilters } from "@/components/attendance-search-filters";
import { parseAttendanceFilters, serializeAttendanceFilters } from "@/lib/attendance-filters";

const pageSize = 10;

type AttendanceRow = { reason?: string; expires_on?: string; due_on?: string; id: string; member_id: string; member_code: string; member_name: string; membership_id: string | null; plan_name: string | null; direction: AttendanceDirection; qr_version: number | null; source: "qr" | "manual"; occurred_at: string; business_date: string; can_undo: boolean; replacement_direction: AttendanceDirection; total_count: number };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string; direction?: string; view?: string; from?: string; to?: string; sort?: string; order?: string; success?: string; error?: string }> }) {
  const params = await searchParams;
  const { supabase, gym, viewer } = await requirePermission("attendance.view");
  const today = businessDate(gym.timezone);
  const filters = parseAttendanceFilters(params);
  const { page, q, view, direction, from, to, sort, order } = filters;
  const rpc = (selectedView: string, selectedDirection: AttendanceDirection | null, selectedPage = 1, selectedPageSize = pageSize, search = "") => supabase.rpc("list_attendance_events", {
    p_query: search || null,
    p_direction: selectedDirection,
    p_view: selectedView,
    p_from: selectedView === "history" ? from || null : null,
    p_to: selectedView === "history" ? to || null : null,
    p_today: today,
    p_page: selectedPage,
    p_page_size: selectedPageSize,
    p_sort: sort,
    p_order: order,
  });
  const [main, entries, exits, inside, missed] = await Promise.all([
    view === "denied" ? supabase.rpc("list_denied_access_attempts", { p_query: q || null, p_from: from || null, p_to: to || null, p_page: page, p_page_size: pageSize, p_sort: sort, p_order: order }) : rpc(view, direction, page, pageSize, q),
    rpc("today", "entry", 1, 1),
    rpc("today", "exit", 1, 1),
    rpc("inside", null, 1, 1),
    rpc("missed", null, 1, 1),
  ]);
  for (const result of [main, entries, exits, inside, missed]) if (result.error) throw result.error;
  const events = (main.data ?? []) as AttendanceRow[];
  const countOf = (rows: unknown[] | null) => Number((rows?.[0] as AttendanceRow | undefined)?.total_count ?? 0);
  const total = countOf(main.data);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const queryFor = ({ targetPage, nextSort, nextOrder }: { targetPage?: number; nextSort?: string; nextOrder?: SortOrder } = {}) => serializeAttendanceFilters({ ...filters, page: targetPage ?? 1, sort: (nextSort ?? sort) as typeof sort, order: nextOrder ?? order });
  const hrefForSort = (field: string, firstOrder: SortOrder) => {
    if (sort === field && order !== firstOrder) return `/attendance?${queryFor({ nextSort: "occurred_at", nextOrder: "desc" }).toString()}`.replace(/\?$/, "");
    const nextOrder = sort === field ? (order === "asc" ? "desc" : "asc") : firstOrder;
    return `/attendance?${queryFor({ nextSort: field, nextOrder }).toString()}`;
  };
  const currentQuery = queryFor({ targetPage: page });
  const refreshHref = `/attendance?${currentQuery.toString()}`.replace(/\?$/, "");

  return <>
    <h1 className="sr-only">Attendance</h1>
    <TopbarInfo><span className="badge active">Today · {formatDisplayDate(today)}</span></TopbarInfo>
    <TopbarActions><a className="button secondary small" href={refreshHref}><RefreshCw size={16}/> Refresh</a>{canAccess(viewer, "exports.attendance", "csv_exports") && <a className="button secondary small" href={`/api/exports/attendance?${queryFor().toString()}`}><ArrowDownToLine size={16}/> Export this view</a>}</TopbarActions>
    <Feedback success={params.success} error={params.error}/>
    <section className="attendance-command-card"><Metric href="/attendance?view=inside" icon={<UserRoundCheck/>} label="Currently inside" value={countOf(inside.data)} primary/><Metric href="/attendance" icon={<LogIn/>} label="Check-ins today" value={countOf(entries.data)}/><Metric href="/attendance?direction=exit" icon={<LogOut/>} label="Check-outs today" value={countOf(exits.data)}/>{countOf(missed.data) > 0 && <Metric href="/attendance?view=missed" icon={<AlertTriangle/>} label="Missing yesterday's check-out" value={countOf(missed.data)} attention/>}</section>
    <AttendanceSearchFilters filters={filters} total={total} today={today}/>
    {view === "denied" && <p className="muted">Membership expiry and overdue-payment attempts. These are not check-ins and do not affect occupancy.</p>}
    <div className="card table-wrap attendance-log-table"><table className="table"><thead><tr><SortableTableHeader label="Time" href={hrefForSort("occurred_at", "desc")} active={sort === "occurred_at"} order={order}/><SortableTableHeader label="Member" href={hrefForSort("member_name", "asc")} active={sort === "member_name"} order={order}/><th>{view === "denied" ? "Result" : "Attendance"}</th><th>{view === "denied" ? "Message" : "Membership"}</th><th>Actions</th></tr></thead><tbody>{events.map((event) => <tr key={event.id}><td>{formatDisplayDateTime(event.occurred_at, gym.timezone)}</td><td><Link href={`/members/${event.member_id}`}><strong>{event.member_name}</strong><br/><small className="muted">{event.member_code}</small></Link></td><td><span className={`badge ${view === "denied" ? "expired" : event.direction === "entry" ? "active" : "upcoming"}`}>{view === "denied" ? "Access denied" : attendanceLabel(event.direction)}</span>{event.source === "manual" && <><br/><small className="muted">Manual correction</small></>}</td><td>{view === "denied" ? event.reason === "payment_overdue" ? `Entry unavailable — payment follow-up passed${event.due_on ? ` (${formatDisplayDate(event.due_on)})` : ""}.` : `Entry denied — membership expired${event.expires_on ? ` (${formatDisplayDate(event.expires_on)})` : ""}.` : event.plan_name ?? "—"}</td><td>{view === "denied" ? <Link href={`/members/${event.member_id}?view=membership`}>Open member</Link> : event.can_undo ? <AttendanceCorrectionForm action={correctAttendanceLog} eventId={event.id} requestId={randomUUID()} returnPath={refreshHref} direction={event.direction} replacementDirection={event.replacement_direction}/> : <span className="muted">—</span>}</td></tr>)}</tbody></table>{!events.length && <div className="empty">{view === "denied" ? "No denied attempts match this view." : "No attendance records match this view."}</div>}</div>
    <Pagination page={page} pages={pages} total={total} label="events" pageSize={pageSize} hrefForPage={(targetPage) => `/attendance?${queryFor({ targetPage }).toString()}`.replace(/\?$/, "")}/>
  </>;
}

function Metric({ href, icon, label, value, primary = false, attention = false }: { href: string; icon: React.ReactNode; label: string; value: number; primary?: boolean; attention?: boolean }) {
  return <Link href={href} className={`attendance-metric ${primary ? "primary" : ""}${attention ? "attention" : ""}`}><span className="metric-icon">{icon}</span><div><strong>{value}</strong><span>{label}</span></div></Link>;
}
