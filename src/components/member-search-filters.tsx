"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Columns3, Info, Search } from "lucide-react";
import { FilterCategories, type FilterCategory, type FilterSelection } from "@/components/filter-categories";
import { DropdownSelect } from "@/components/dropdown-select";
import { parseMemberFilters, serializeMemberFilters, type MemberFilters } from "@/lib/member-filters";

const fields: { value: MemberFilters["field"]; label: string }[] = [{ value: "all", label: "All fields" }, { value: "name", label: "Name" }, { value: "phone", label: "Phone" }, { value: "member_code", label: "FitKiro ID" }, { value: "old_member_id", label: "Member ID" }];
const memberColumnsStorageKey = "fitkiro-member-columns";
const defaultMemberColumns = JSON.stringify({ dueAmount: false, followUpDate: false });
function subscribeMemberColumns(callback: () => void) {
  window.addEventListener("fitkiro-member-columns-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("fitkiro-member-columns-change", callback);
    window.removeEventListener("storage", callback);
  };
}
function getMemberColumnsSnapshot() {
  try { return window.localStorage.getItem(memberColumnsStorageKey) ?? defaultMemberColumns; }
  catch { return defaultMemberColumns; }
}
function getMemberColumnsServerSnapshot() { return defaultMemberColumns; }
function saveMemberColumns(value: { dueAmount: boolean; followUpDate: boolean }) {
  try { window.localStorage.setItem(memberColumnsStorageKey, JSON.stringify(value)); }
  catch { /* The selector still updates for the current page view. */ }
  window.dispatchEvent(new Event("fitkiro-member-columns-change"));
}
export function MemberSearchFilters({ filters, plans, total }: { filters: MemberFilters; plans: string[]; total: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(filters.q);
  const [field, setField] = useState(filters.field);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(filters);
  const [scheduled, setScheduled] = useState(false);
  const memberColumnsSnapshot = useSyncExternalStore(subscribeMemberColumns, getMemberColumnsSnapshot, getMemberColumnsServerSnapshot);
  let memberColumns = { dueAmount: false, followUpDate: false };
  try { memberColumns = { ...memberColumns, ...(JSON.parse(memberColumnsSnapshot) as Partial<typeof memberColumns>) }; }
  catch { /* Use the default hidden optional columns for invalid stored preferences. */ }
  const showDueAmount = memberColumns.dueAmount === true;
  const showFollowUpDate = memberColumns.followUpDate === true;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const columnSelectorRef = useRef<HTMLDetailsElement>(null);
  const latest = useRef(filters);
  const target = useRef<string | null>(null);
  const appliedKey = serializeMemberFilters(filters).toString();
  useEffect(() => {
    const table = document.getElementById("member-directory-table");
    table?.classList.toggle("show-due-amount", showDueAmount);
    table?.classList.toggle("show-follow-up-date", showFollowUpDate);
  }, [appliedKey, showDueAmount, showFollowUpDate]);
  useEffect(() => {
    function closeColumnMenu(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !columnSelectorRef.current?.contains(target) && columnSelectorRef.current?.open) columnSelectorRef.current.open = false;
    }
    document.addEventListener("pointerdown", closeColumnMenu, true);
    return () => document.removeEventListener("pointerdown", closeColumnMenu, true);
  }, []);
  // A later selection must not be overwritten by an earlier server response.
  useEffect(() => {
    if (target.current && target.current !== appliedKey) return;
    if (timer.current) return;
    target.current = null;
    latest.current = filters;
    setDraft(filters);
  }, [appliedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Restore search controls on browser navigation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuery(filters.q); setField(filters.field);
  }, [filters.q, filters.field]);
  const incomplete = draft.expiry === "custom" && (!draft.from || !draft.to || draft.from > draft.to);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("member-filter-updating", { detail: scheduled || pending || incomplete }));
    return () => { window.dispatchEvent(new CustomEvent("member-filter-updating", { detail: false })); };
  }, [scheduled, pending, incomplete]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function navigate(next: MemberFilters) {
    try {
      const validated = parseMemberFilters(serializeMemberFilters({ ...next, page: 1 }));
      setError("");
      const search = serializeMemberFilters(validated).toString();
      target.current = search;
      window.dispatchEvent(new CustomEvent("member-filter-navigation", { detail: { href: `/members${search ? `?${search}` : ""}` } }));
      startTransition(() => router.push(`/members${search ? `?${search}` : ""}`, { scroll: false }));
    } catch (error) { setError(error instanceof Error ? error.message : "Check your filters."); }
  }
  function update(next: MemberFilters, immediate = false) {
    latest.current = next;
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (next.expiry === "custom" && (!next.from || !next.to || next.from > next.to)) {
      setScheduled(false);
      target.current = "incomplete-date";
      if (immediate) {
        const withoutIncompleteRange = { ...next, expiry: filters.expiry, from: filters.from, to: filters.to };
        navigate(withoutIncompleteRange);
        target.current = "incomplete-date";
      }
      return;
    }
    target.current = serializeMemberFilters(parseMemberFilters(serializeMemberFilters({ ...next, page: 1 }))).toString();
    if (serializeMemberFilters({ ...next, page: 1 }).toString() === serializeMemberFilters({ ...filters, page: 1 }).toString() && !pending) { target.current = null; setScheduled(false); return; }
    if (immediate) { setScheduled(false); navigate(next); return; }
    setScheduled(true);
    timer.current = setTimeout(() => { timer.current = null; setScheduled(false); navigate(latest.current); }, 400);
  }
  const categories: FilterCategory[] = [
    { key: "membership", label: "Status", multiple: true, help: "Active and Expiring soon are separate. Expiring soon ends within 7 days without a scheduled renewal.", options: [{ value: "active", label: "Active" }, { value: "expiring", label: "Expiring soon" }, { value: "expired", label: "Expired" }, { value: "upcoming", label: "Upcoming" }, { value: "not_enrolled", label: "Not enrolled" }], selection: { values: draft.membership } },
    { key: "payment", label: "Due Amount", help: "Balance includes all membership periods.", options: [{ value: "due", label: "Balance due" }, { value: "clear", label: "No balance due" }], selection: { values: draft.payment ? [draft.payment] : [] } },
    { key: "attendance", label: "Attendance", help: "Weeks start on Monday in the gym timezone. Only valid check-ins count. Combine with Membership to narrow the roster.", options: [{ value: "this_week", label: "Checked in this week" }, { value: "no_this_week", label: "No check-in this week" }, { value: "last_week", label: "Checked in last week" }], selection: { values: draft.attendance ? [draft.attendance] : [] } },
    { key: "plans", label: "Plan", multiple: true, help: "Matches the plan shown in the list, including a scheduled renewal. Historical plan names are included.", options: [...[...new Set([...plans, ...draft.plans])].sort().map((name) => ({ value: `plan:${name}`, label: name })), { value: "none", label: "No membership" }], selection: { values: [...draft.plans.map((name) => `plan:${name}`), ...(draft.noMembership ? ["none"] : [])] } },
    { key: "expiry", label: "Plan End Date", dateRangeValue: "custom", help: "Next 7/30 days includes today through 7/30 days from today, in the gym timezone.", options: [{ value: "today", label: "Today" }, { value: "next7", label: "Next 7 days" }, { value: "next30", label: "Next 30 days" }, { value: "custom", label: "Custom date range" }], selection: { values: draft.expiry ? [draft.expiry] : [], from: draft.from, to: draft.to } },
    { key: "qr", label: "QR pass", multiple: true, options: [{ value: "not_generated", label: "Not generated" }, { value: "not_shared", label: "Not shared" }, { value: "shared", label: "Shared" }, { value: "disabled", label: "Disabled" }], selection: { values: draft.qr } },
  ];
  function apply(key: string, selection: FilterSelection) {
    const next = { ...latest.current };
    if (key === "membership" || key === "qr") next[key] = selection.values;
    if (key === "plans") { next.plans = selection.values.filter((value) => value.startsWith("plan:")).map((value) => value.slice(5)); next.noMembership = selection.values.includes("none"); }
    if (key === "payment") {
      next.payment = (selection.values[0] ?? "") as MemberFilters["payment"];
      if (next.payment === "due") saveMemberColumns({ dueAmount: true, followUpDate: true });
      else if (latest.current.payment === "due") saveMemberColumns({ dueAmount: false, followUpDate: false });
    }
    if (key === "attendance") next.attendance = (selection.values[0] ?? "") as MemberFilters["attendance"];
    if (key === "expiry") { next.expiry = (selection.values[0] ?? "") as MemberFilters["expiry"]; next.from = selection.from ?? ""; next.to = selection.to ?? ""; }
    update(next);
  }
  function clearFilters() {
    if (latest.current.payment === "due") saveMemberColumns({ dueAmount: false, followUpDate: false });
    update({ ...parseMemberFilters({}), q: latest.current.q, field: latest.current.field, records: latest.current.records, sort: latest.current.sort, order: latest.current.order });
  }
  return <>
  <section className="member-search-filters member-search-card" aria-label="Search members" aria-busy={pending || scheduled}>
    <div className="member-search-heading">
      <div className="member-search-heading-label">
        <strong>Member directory</strong>
        <p className="page-info-note"><Info size={14} aria-hidden="true"/> Select a member to open their profile.</p>
      </div>
      <span className="filter-result-summary" role="status">{incomplete ? "Choose a valid plan end date range to update results." : pending || scheduled ? "Updating members…" : `${total.toLocaleString()} member${total === 1 ? "" : "s"} found`}</span>
    </div>
    <form className="member-search-row" onSubmit={(event) => { event.preventDefault(); update({ ...latest.current, q: query, field }, true); }}>
      <div className="search-field-label"><span className="search-field-caption">Search in</span><DropdownSelect className="search-scope-select" label="Search field" value={field} options={fields} onChange={setField}/></div>
      <label className="member-search-input"><span className="sr-only">Search members</span><Search size={18}/><input name="q" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} placeholder={field === "all" ? "Search name, phone, FitKiro ID or member ID" : `Search by ${fields.find((item) => item.value === field)?.label.toLowerCase()}`}/></label>
      <button className="button" disabled={pending}>Search</button>
      <div className="record-scope"><span>Records</span><DropdownSelect label="Record scope" value={draft.records} options={[{ value: "current", label: "Current records" }, { value: "archived", label: "Archived" }, { value: "all", label: "All records" }]} onChange={(value) => update({ ...latest.current, records: value }, true)}/></div>
    </form>
    {filters.q && <div className="filter-result-summary member-search-match">Matching {fields.find((item) => item.value === filters.field)?.label.toLowerCase()}: “{filters.q}” <button type="button" className="filter-clear" onClick={() => { setQuery(""); update({ ...latest.current, q: "" }, true); }}>Clear search</button></div>}
  </section>
  <div className="member-filter-options-row">
    <section className="member-search-filters member-filter-card" aria-label="Filter members" aria-busy={pending || scheduled}>
      <div className="member-filter-row"><FilterCategories categories={categories} onChange={apply} onClear={clearFilters}/></div>
      {error && <p role="alert" className="error-text">{error}</p>}
    </section>
    <section className="member-search-filters member-columns-card" aria-label="Member table columns">
      <details ref={columnSelectorRef} className="member-column-selector">
        <summary><Columns3 size={15} aria-hidden="true"/> Columns</summary>
        <div className="member-column-selector-panel" role="group" aria-label="Choose visible member columns">
          <label><input type="checkbox" checked={showDueAmount} onChange={(event) => saveMemberColumns({ ...memberColumns, dueAmount: event.target.checked })}/> Due Amount</label>
          <label><input type="checkbox" checked={showFollowUpDate} onChange={(event) => saveMemberColumns({ ...memberColumns, followUpDate: event.target.checked })}/> Follow-up date</label>
        </div>
      </details>
    </section>
  </div>
  </>;
}
