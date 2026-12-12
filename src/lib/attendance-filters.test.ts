import { describe, expect, it } from "vitest";
import { parseAttendanceFilters, serializeAttendanceFilters } from "./attendance-filters";

describe("attendance filters", () => {
  it("preserves supported search, history and sorting filters in a URL", () => {
    const filters = parseAttendanceFilters(new URLSearchParams("q=Mira&view=history&direction=entry&from=2026-12-01&to=2026-12-02&sort=member_name&order=asc&page=2"));
    expect(filters).toMatchObject({ q: "Mira", view: "history", direction: "entry", from: "2026-12-01", to: "2026-12-02", sort: "member_name", order: "asc", page: 2 });
    expect(serializeAttendanceFilters(filters).toString()).toBe("q=Mira&view=history&direction=entry&from=2026-12-01&to=2026-12-02&sort=member_name&order=asc&page=2");
  });

  it("falls back safely for invalid views and incomplete date ranges", () => {
    expect(parseAttendanceFilters(new URLSearchParams("view=unexpected&direction=other&from=2026-12-02&to=2026-12-01&page=-1"))).toMatchObject({ view: "today", direction: null, from: "", to: "", page: 1 });
  });
});
