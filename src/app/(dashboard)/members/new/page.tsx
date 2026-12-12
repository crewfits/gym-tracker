import { TopbarActions, TopbarInfo } from "@/components/topbar-actions";
import Link from "next/link";
import { activateWithPayments } from "@/app/actions/split-payments";
import { NewMemberForm } from "@/components/new-member-form";
import { requirePermission } from "@/lib/auth";
import { businessDate, normalizeCurrencyCode } from "@/lib/domain";
import { loadStaffHandlers } from "@/lib/staff-handlers";
import type { Plan } from "@/lib/types";

export default async function NewMember({ searchParams }: PageProps<"/members/new">) {
  const [params, { supabase, gym, user }] = await Promise.all([searchParams, requirePermission("members.create")]);
  const [{ data }, handlerData] = await Promise.all([
    supabase.from("plans").select("*").eq("gym_id", gym.id).eq("is_active", true).order("name"),
    loadStaffHandlers(supabase, gym.id, user.id),
  ]);
  const today = businessDate(gym.timezone);
  const error = typeof params.error === "string" ? params.error : undefined;
  return <>
    <h1 className="sr-only">Add and enroll member</h1>
    <TopbarInfo><span className="topbar-context">Set up a profile, membership and first payment</span></TopbarInfo>
    <TopbarActions><Link className="button danger small enrollment-cancel" href="/members">Cancel</Link></TopbarActions>
    <NewMemberForm plans={(data ?? []) as Plan[]} handlers={handlerData.handlers} defaultHandlerId={handlerData.defaultHandlerId} today={today} currencyCode={normalizeCurrencyCode(gym.currency_code)} error={error} action={activateWithPayments}/>
  </>;
}
