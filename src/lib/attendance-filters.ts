import type { AttendanceDirection } from "@/lib/types";

export const attendanceViews = ["today", "inside", "missed", "history", "denied"] as const;
export const attendanceSorts = ["occurred_at", "member_name"] as const;
export type AttendanceFilters = { q: string; view: typeof attendanceViews[number]; direction: AttendanceDirection | null; from: string; to: string; sort: typeof attendanceSorts[number]; order: "asc" | "desc"; page: number };
type Params = URLSearchParams | Record<string, string | string[] | undefined>;

function one(params: Params, key: string) { return params instanceof URLSearchParams ? params.get(key) ?? "" : typeof params[key] === "string" ? params[key] : ""; }
function date(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return "";
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : "";
}

export function parseAttendanceFilters(params: Params): AttendanceFilters {
  const requestedPage = Number(one(params, "page") || "1");
  const view = one(params, "view");
  const sort = one(params, "sort");
  const order = one(params, "order");
  const from = date(one(params, "from"));
  const to = date(one(params, "to"));
  return {
    q: one(params, "q").trim().slice(0, 100), view: attendanceViews.includes(view as typeof attendanceViews[number]) ? view as AttendanceFilters["view"] : "today",
    direction: one(params, "direction") === "entry" ? "entry" : one(params, "direction") === "exit" ? "exit" : null,
    from: from && to && from <= to ? from : "", to: from && to && from <= to ? to : "",
    sort: attendanceSorts.includes(sort as typeof attendanceSorts[number]) ? sort as AttendanceFilters["sort"] : "occurred_at",
    order: order === "asc" ? "asc" : "desc", page: Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1,
  };
}

export function serializeAttendanceFilters(filters: AttendanceFilters) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.view !== "today") params.set("view", filters.view);
  if (filters.direction && filters.view !== "denied") params.set("direction", filters.direction);
  if (filters.from && filters.to) { params.set("from", filters.from); params.set("to", filters.to); }
  if (filters.sort !== "occurred_at") params.set("sort", filters.sort);
  if (filters.order !== "desc") params.set("order", filters.order);
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}
