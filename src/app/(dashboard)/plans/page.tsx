import Link from "next/link";
import { Info, Pencil } from "lucide-react";
import { createPlan, togglePlan } from "@/app/actions/core";
import { Feedback } from "@/components/feedback";
import { PlanDurationUnitField } from "@/components/plan-duration-unit-field";
import { SortableTableHeader, type SortOrder } from "@/components/sortable-table-header";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { formatInr, normalizeCurrencyCode, planDurationDays } from "@/lib/domain";

const planSorts = new Set(["default", "name", "duration", "fee", "status"]);

export default async function Plans({ searchParams }: PageProps<"/plans">) {
  const params = await searchParams;
  const { supabase, gym } = await requirePermission("plans.manage");
  const currencyCode = normalizeCurrencyCode(gym.currency_code);
  const { data: plans } = await supabase.from("plans").select("*").eq("gym_id", gym.id).order("is_active", { ascending: false }).order("name");
  const sort = typeof params.sort === "string" && planSorts.has(params.sort) ? params.sort : "default";
  const order: SortOrder = params.order === "asc" || params.order === "desc" ? params.order : "asc";
  const sortedPlans = [...(plans ?? [])].sort((left, right) => {
    if (sort === "default") {
      const statusDifference = Number(right.is_active) - Number(left.is_active);
      if (statusDifference) return statusDifference;
      const durationDifference = planDurationDays(right) - planDurationDays(left);
      if (durationDifference) return durationDifference;
      return left.name.localeCompare(right.name);
    }
    const direction = order === "asc" ? 1 : -1;
    const difference = sort === "name" ? left.name.localeCompare(right.name)
      : sort === "duration" ? planDurationDays(left) - planDurationDays(right)
      : sort === "fee" ? Number(left.default_fee_paise) - Number(right.default_fee_paise)
      : Number(left.is_active) - Number(right.is_active);
    return difference ? difference * direction : left.name.localeCompare(right.name);
  });
  const activeCount = sortedPlans.filter((plan) => plan.is_active).length;
  const success = typeof params.success === "string" ? params.success : undefined;
  const error = typeof params.error === "string" ? params.error : undefined;
  const hrefForSort = (field: string, firstOrder: SortOrder) => {
    if (sort === field && order !== firstOrder) return "/plans";
    const nextOrder = sort === field ? (order === "asc" ? "desc" : "asc") : firstOrder;
    return `/plans?sort=${field}&order=${nextOrder}`;
  };

  return <>
    <h1 className="sr-only">Membership plans</h1>
    <Feedback success={success} error={error}/>
    <div className="plans-layout">
      <section className="card plans-table-card">
        <div className="plans-table-head">
          <div className="plans-table-heading">
            <h2>Plan catalogue</h2>
            <p className="page-info-note"><Info size={14} aria-hidden="true"/> Plan changes apply only to future enrollments and renewals.</p>
          </div>
          <span>{activeCount} active · {sortedPlans.length - activeCount} archived</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><SortableTableHeader label="Plan" href={hrefForSort("name", "asc")} active={sort === "name"} order={order}/><SortableTableHeader label="Duration" href={hrefForSort("duration", "asc")} active={sort === "duration"} order={order}/><SortableTableHeader label="Fee" href={hrefForSort("fee", "desc")} active={sort === "fee"} order={order}/><SortableTableHeader label="Status" href={hrefForSort("status", "desc")} active={sort === "status"} order={order}/><th>Actions</th></tr></thead>
            <tbody>{sortedPlans.map((plan) => <tr key={plan.id}>
              <td><strong>{plan.name}</strong></td>
              <td>{plan.duration_value} {plan.duration_value === 1 ? plan.duration_unit.slice(0, -1) : plan.duration_unit}</td>
              <td><strong>{formatInr(Number(plan.default_fee_paise), currencyCode)}</strong></td>
              <td><span className={`badge ${plan.is_active ? "active" : ""}`}>{plan.is_active ? "Active" : "Archived"}</span></td>
              <td><div className="inline-actions">
                <Link className="button secondary small" href={`/plans/${plan.id}/edit`}><Pencil size={14}/> Edit</Link>
                <form action={togglePlan}>
                  <input type="hidden" name="id" value={plan.id}/>
                  <input type="hidden" name="active" value={String(!plan.is_active)}/>
                  <SubmitButton className={`button small ${plan.is_active ? "danger" : "secondary plan-reactivate"}`} pendingLabel={plan.is_active ? "Archiving…" : "Reactivating…"}>{plan.is_active ? "Archive" : "Reactivate"}</SubmitButton>
                </form>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!plans?.length && <div className="empty">Create your first membership plan.</div>}
      </section>

      <form action={createPlan} className="card form enrollment-panel plans-create-card">
        <div>
          <h2>Add plan</h2>
          <p className="muted">Create a reusable plan for new members and renewals.</p>
        </div>
        <div className="field"><label htmlFor="new-plan-name">Name <span className="required-marker" aria-hidden="true">*</span></label><input id="new-plan-name" name="name" required placeholder="Monthly"/></div>
        <div className="form-grid">
          <div className="field"><label htmlFor="new-plan-duration">Duration <span className="required-marker" aria-hidden="true">*</span></label><input id="new-plan-duration" type="number" name="duration_value" min="1" defaultValue="1" required/></div>
          <PlanDurationUnitField/>
        </div>
        <div className="field">
          <label htmlFor="new-plan-fee">Standard fee ({currencyCode}) <span className="required-marker" aria-hidden="true">*</span></label>
          <div className="enrollment-price-input">
            <span aria-hidden="true">{currencyCode === "INR" ? "₹" : currencyCode}</span>
            <input id="new-plan-fee" type="number" name="fee" min="0" step="0.01" required/>
          </div>
        </div>
        <SubmitButton className="button" pendingLabel="Creating plan...">Create plan</SubmitButton>
      </form>
    </div>
  </>;
}
