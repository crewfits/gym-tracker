import { AppShell } from "@/components/app-shell";
import { requireGym } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { supabase, gym, user, viewer } = await requireGym();
  const { data: gymUser } = await supabase.from("gym_users").select("display_name").eq("gym_id", gym.id).eq("user_id", user.id).maybeSingle();
  const currentUserName = gymUser?.display_name?.trim() || "Owner";
  return <AppShell gymName={gym.name} currentUserName={currentUserName} viewer={viewer}>{children}</AppShell>;
}
