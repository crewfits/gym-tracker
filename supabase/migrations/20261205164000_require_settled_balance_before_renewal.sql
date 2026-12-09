create or replace function public.create_membership_charge(
  p_member_id uuid,
  p_plan_id uuid,
  p_starts_on date,
  p_expires_on date,
  p_date_overridden boolean,
  p_subtotal_paise bigint,
  p_discount_paise bigint,
  p_gst_rate_basis_points integer,
  p_tax_paise bigint,
  p_total_paise bigint,
  p_due_on date
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  g_id uuid;
  selected_plan public.plans;
  membership_id uuid;
begin
  g_id := public.current_gym_id();
  select * into selected_plan from public.plans where id = p_plan_id and gym_id = g_id and is_active;
  if selected_plan.id is null then raise exception 'Active plan not found'; end if;
  -- Serialize membership creation for the same member across renewal and enrollment callers.
  perform 1 from public.members where id = p_member_id and gym_id = g_id and not is_archived for update;
  if not found then raise exception 'Member not found'; end if;
  if exists (
    select 1
    from public.memberships ms
    join public.charge_balances cb on cb.membership_id = ms.id and cb.gym_id = ms.gym_id
    where ms.gym_id = g_id and ms.member_id = p_member_id
      and ms.reverted_at is null and cb.balance_paise > 0
  ) then
    raise exception 'Clear all outstanding membership balances before renewing.';
  end if;
  if p_expires_on < p_starts_on then raise exception 'Invalid membership dates'; end if;
  if p_due_on is null then raise exception 'Payment due date is required'; end if;
  if p_subtotal_paise < 0 or p_discount_paise < 0 or p_discount_paise > p_subtotal_paise or p_gst_rate_basis_points not between 0 and 10000 or p_tax_paise < 0 or p_total_paise != p_subtotal_paise - p_discount_paise + p_tax_paise or p_tax_paise != round(((p_subtotal_paise - p_discount_paise) * p_gst_rate_basis_points)::numeric / 10000) then raise exception 'Invalid charge'; end if;

  insert into public.memberships(gym_id, member_id, plan_id, plan_name, duration_value, duration_unit, starts_on, expires_on, date_overridden)
  values(g_id, p_member_id, selected_plan.id, selected_plan.name, selected_plan.duration_value, selected_plan.duration_unit, p_starts_on, p_expires_on, p_date_overridden)
  returning id into membership_id;

  insert into public.charges(gym_id, membership_id, subtotal_paise, discount_paise, gst_rate_basis_points, tax_paise, total_paise, due_on)
  values(g_id, membership_id, p_subtotal_paise, p_discount_paise, p_gst_rate_basis_points, p_tax_paise, p_total_paise, p_due_on);
  return membership_id;
end;
$$;
