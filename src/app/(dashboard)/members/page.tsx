import Link from "next/link";
import Image from "next/image";
import { Plus, RefreshCw } from "lucide-react";
import { Feedback } from "@/components/feedback";
import { MemberExportButton } from "@/components/member-export-button";
import { MemberRowMenu } from "@/components/member-row-menu";
import { MemberSearchFilters } from "@/components/member-search-filters";
import { MemberFilterError, memberFilterRpcArgs, parseMemberFilters, serializeMemberFilters } from "@/lib/member-filters";
import { Pagination } from "@/components/pagination";
import { SortableTableHeader, type SortOrder } from "@/components/sortable-table-header";
import { TopbarActions } from "@/components/topbar-actions";
import { requirePermission } from "@/lib/auth";
import { businessDate, formatDisplayDate, formatInr, normalizeCurrencyCode } from "@/lib/domain";
import { signedMemberPhotoUrls } from "@/lib/member-photo";
import { canAccess } from "@/lib/permissions";

const pageSize = 10;
type MemberDirectoryRow = {
  id: string;
  member_code: string;
  old_member_id: string | null;
  name: string;
  phone: string;
  email: string | null;
  profile_photo_path: string | null;
  is_archived: boolean;
  membership_id: string | null;
  plan_name: string | null;
  starts_on: string | null;
  expires_on: string | null;
  membership_status: string;
  balance_paise: number;
  follow_up_on?: string | null;
  total_count: number;
  created_at?: string;
};
export default async function Members({ searchParams }: PageProps<"/members">) {
  const params = await searchParams;
  const { supabase, gym, viewer } = await requirePermission("members.view");
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  let filters;
  try { filters = parseMemberFilters(params); }
  catch (error) {
    if (!(error instanceof MemberFilterError)) throw error;
    return <><Feedback error={error.message}/><Link className="button secondary" href="/members">Reset search and filters</Link></>;
  }
  const { sort, order } = filters;
  const showFollowUp = filters.payment === "due";
  let page = filters.page;
  const today = businessDate(gym.timezone);
  const [{ data, error: loadError }, { data: planRows, error: planError }] = await Promise.all([
    supabase.rpc("search_members", memberFilterRpcArgs(filters, today, pageSize)),
    supabase.rpc("list_member_filter_plans"),
  ]);
  if (loadError) throw loadError;
  if (planError) throw planError;
  let result = data as { rows: MemberDirectoryRow[]; total: number };
  const total = Number(result.total);
  // Count is returned even for an out-of-range page (for example after archival).
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  if (page > lastPage) {
    page = lastPage;
    const { data, error } = await supabase.rpc("search_members", memberFilterRpcArgs({ ...filters, page }, today, pageSize));
    if (error) throw error;
    result = data as typeof result;
  }
  const rows = result.rows;
  const photoUrls = await signedMemberPhotoUrls(supabase, rows.map((member) => member.profile_photo_path));
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const success = typeof params.success === "string" ? params.success : undefined;
  const error = typeof params.error === "string" ? params.error : undefined;
  const queryFor = ({ targetPage, nextSort, nextOrder }: { targetPage?: number; nextSort?: string; nextOrder?: SortOrder } = {}) => {
    return serializeMemberFilters({ ...filters, page: targetPage ?? 1, sort: (nextSort ?? sort) as typeof sort, order: nextOrder ?? order });
  };
  const hrefForSort = (field: string, firstOrder: SortOrder) => {
    if (sort === field && order !== firstOrder) return `/members?${queryFor({ nextSort: "created_at", nextOrder: "desc" }).toString()}`.replace(/\?$/, "");
    const nextOrder = sort === field ? (order === "asc" ? "desc" : "asc") : firstOrder;
    return `/members?${queryFor({ nextSort: field, nextOrder }).toString()}`;
  };
  const pageHref = (targetPage: number) => `/members?${queryFor({ targetPage }).toString()}`.replace(/\?$/, "");
  const exportQuery = queryFor();
  const currentQuery = queryFor();
  const refreshHref = `/members?${currentQuery.toString()}`.replace(/\?$/, "");

  return <>
    <h1 className="sr-only">Members</h1>
    <TopbarActions>
      <a className="button secondary small" href={refreshHref}><RefreshCw size={16} aria-hidden="true"/> Refresh</a>
      {canAccess(viewer, "exports.members", "csv_exports") && <MemberExportButton href={`/api/exports/members?${exportQuery.toString()}`}/>}
      {canAccess(viewer, "members.create") && <Link className="button small" href="/members/new"><Plus size={17} aria-hidden="true"/> Add member</Link>}
    </TopbarActions>
    <Feedback success={success} error={error}/>
    <MemberSearchFilters filters={filters} plans={(planRows ?? []).map((row: { plan_name: string }) => row.plan_name)} total={total}/>
    <div className="card table-wrap members-table-card">
      <table className={showFollowUp ? "table member-table-with-follow-up" : "table"}>
        <colgroup><col className="member-column-id"/><col className="member-column-old-id"/><col className="member-column-name"/><col className="member-column-contact"/><col className="member-column-plan"/><col className="member-column-expiry"/><col className="member-column-balance"/>{showFollowUp && <col className="member-column-follow-up"/>}<col className="member-column-status"/><col className="member-column-actions"/></colgroup>
        <thead><tr><SortableTableHeader label="FitKiro ID" href={hrefForSort("member_code", "asc")} active={sort === "member_code"} order={order}/><SortableTableHeader label="Member ID" href={hrefForSort("old_member_id", "asc")} active={sort === "old_member_id"} order={order}/><SortableTableHeader label="Member" href={hrefForSort("name", "asc")} active={sort === "name"} order={order}/><th>Contact</th><th>Plan</th><SortableTableHeader label="Plan End Date" href={hrefForSort("expires_on", "asc")} active={sort === "expires_on"} order={order}/><SortableTableHeader label="Due Amount" href={hrefForSort("balance", "desc")} active={sort === "balance"} order={order}/>{showFollowUp && <SortableTableHeader label="Follow-up date" href={hrefForSort("follow_up_on", "asc")} active={sort === "follow_up_on"} order={order}/>}<SortableTableHeader label="Status" href={hrefForSort("status", "asc")} active={sort === "status"} order={order}/><th>Actions</th></tr></thead>
        <tbody>{rows.map((member) => {
          const outstandingBalance = Number(member.balance_paise);
          const displayStatus = member.is_archived ? "archived" : member.membership_status;
          const photoUrl = photoUrls.get(member.profile_photo_path ?? "") ?? null;
          return <tr key={member.id}>
            <td><Link href={`/members/${member.id}`}><strong>{member.member_code}</strong></Link></td>
            <td>{member.old_member_id || "—"}</td>
            <td><Link className="member-cell" href={`/members/${member.id}`} title="Open member profile" aria-label={`Open profile for ${member.name}`}><span className="member-avatar small">{photoUrl ? <Image src={photoUrl} alt="" width={38} height={38} unoptimized/> : member.name.slice(0, 1).toUpperCase()}</span><span className="member-name-copy"><strong>{member.name}</strong></span></Link></td>
            <td><span className="member-contact-phone">{member.phone}</span>{member.email && <small className="muted member-contact-email" title={member.email}>{member.email}</small>}</td>
            <td><span className="member-plan-name" title={member.plan_name ?? undefined}>{member.plan_name ?? "—"}</span></td>
            <td>{formatDisplayDate(member.expires_on)}</td>
            {outstandingBalance > 0
              ? <td>{formatInr(outstandingBalance, currencyCode)}</td>
              : <td className="member-no-amount-due">—</td>}
            {showFollowUp && <td className="member-follow-up-date">{formatDisplayDate(member.follow_up_on)}</td>}
            <td><span className={`badge ${displayStatus}`}>{displayStatus.replaceAll("_", " ")}</span></td>
            <td>
              <div className="member-row-actions">
                {!member.is_archived && member.membership_id && (displayStatus === "expiring" || displayStatus === "expired") && (
                  <Link className="button secondary small" href={`/members/${member.id}/renew`} aria-label={`Renew membership for ${member.name}`}>Renew</Link>
                )}
                <MemberRowMenu memberId={member.id} memberName={member.name} archived={member.is_archived}/>
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table>
      {!rows.length && <div className="empty">No members match this view.</div>}
    </div>
    <Pagination page={page} pages={pages} total={total} label="members" pageSize={pageSize} hrefForPage={pageHref}/>
  </>;
}
