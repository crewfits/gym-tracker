"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { FilterCategories, type FilterCategory, type FilterSelection } from "@/components/filter-categories";
import { serializeAttendanceFilters, type AttendanceFilters } from "@/lib/attendance-filters";

export function AttendanceSearchFilters({ filters, total, today }: { filters: AttendanceFilters; total: number; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [scheduled, setScheduled] = useState(false);
  const filterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loading = scheduled || pending;
  const [query, setQuery] = useState(filters.q);
  const [draft, setDraft] = useState(filters);
  const [editingRange, setEditingRange] = useState<Pick<AttendanceFilters, "from" | "to"> | null>(null);
  const [dateWarningDismissed, setDateWarningDismissed] = useState(false);
  useEffect(() => {
    // Restore the controls after browser navigation or a server-rendered URL change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuery(filters.q); setDraft(filters); setEditingRange(null);
  }, [filters]);
  useEffect(() => () => {
    if (filterTimer.current !== null) clearTimeout(filterTimer.current);
  }, []);

  function update(next: AttendanceFilters, debounce = false) {
    setDraft(next);
    setEditingRange(null);
    setDateWarningDismissed(false);
    const search = serializeAttendanceFilters({ ...next, page: 1 }).toString();
    if (filterTimer.current !== null) clearTimeout(filterTimer.current);
    filterTimer.current = null;
    const navigate = () => {
      filterTimer.current = null;
      setScheduled(false);
      startTransition(() => router.push(search ? `/attendance?${search}` : "/attendance", { scroll: false }));
    };
    if (debounce) {
      setScheduled(true);
      filterTimer.current = setTimeout(navigate, 400);
    } else {
      navigate();
    }
  }
  const range = editingRange ?? draft;
  const hasFutureDate = range.from > today || range.to > today;
  const categories: FilterCategory[] = [
    { key: "movement", label: "Movement", options: [{ value: "entry", label: "Check-in" }, { value: "exit", label: "Check-out" }], selection: { values: draft.direction ? [draft.direction] : [] } },
    { key: "date", label: "Date range", dateRangeValue: "custom", maxDate: today, help: hasFutureDate && !dateWarningDismissed ? "Choose dates on or before today." : undefined, onDismissHelp: () => setDateWarningDismissed(true), options: [{ value: "custom", label: "Custom date range" }], selection: { values: editingRange || (draft.from && draft.to) ? ["custom"] : [], from: range.from, to: range.to } },
  ];
  function apply(key: string, selection: FilterSelection) {
    if (key === "movement") {
      const direction = selection.values[0] as AttendanceFilters["direction"] | undefined;
      update({ ...draft, direction: direction ?? null }, true);
      return;
    }
    setDateWarningDismissed(false);
    if (!selection.values.includes("custom")) {
      if (draft.from || draft.to) update({ ...draft, from: "", to: "" }, true);
      else setEditingRange(null);
      return;
    }
    const from = selection.from ?? "";
    const to = selection.to ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to || from > today || to > today) {
      setEditingRange({ from, to });
      return;
    }
    update({ ...draft, view: draft.view === "denied" ? "denied" : "history", from, to }, true);
  }
  const views: { value: AttendanceFilters["view"]; label: string }[] = [{ value: "today", label: "Today" }, { value: "inside", label: "Inside now" }, { value: "missed", label: "Missing check-outs" }, { value: "history", label: "History" }, { value: "denied", label: "Denied attempts" }];
  return <section className="attendance-search-filters" aria-label="Search and filter attendance" aria-busy={loading}>
    <div className="attendance-view-tabs" role="tablist" aria-label="Attendance views">{views.map((item) => { const active = draft.view === item.value; return <button key={item.value} type="button" role="tab" aria-selected={active} className={`${active ? "active" : ""}${active && item.value === "missed" && total > 0 ? " attention" : ""}${active && item.value === "denied" && total > 0 ? " denied" : ""}`} onClick={() => update({ ...draft, view: item.value, direction: item.value === "denied" ? null : draft.direction, from: item.value === "history" || item.value === "denied" ? draft.from : "", to: item.value === "history" || item.value === "denied" ? draft.to : "" })}>{item.label}</button>; })}</div>
    <form className="member-search-row" onSubmit={(event) => { event.preventDefault(); update({ ...draft, q: query }); }}><label className="member-search-input"><span className="sr-only">Search attendance</span><Search size={18}/><input value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} placeholder="Search member, FitKiro ID or phone"/></label><button className="button secondary" type="submit" disabled={pending}>Search</button><span className="filter-result-summary" role="status">{loading ? "Updating attendance…" : `${total.toLocaleString()} event${total === 1 ? "" : "s"}`}</span></form>
    <div className="member-filter-row">{draft.view !== "denied" ? <FilterCategories categories={categories} onChange={apply} onClear={() => update({ ...draft, direction: null, from: "", to: "" })}/> : <FilterCategories categories={[categories[1]]} onChange={apply} onClear={() => update({ ...draft, from: "", to: "" })}/>}</div>
  </section>;
}
