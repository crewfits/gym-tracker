import { Pencil, ShieldCheck, ToggleLeft, UserPlus } from "lucide-react";
import { createStaffUser, updateFeatureFlag, updateStaffUser } from "@/app/actions/staff";
import { Feedback } from "@/components/feedback";
import { SettingsSelectField } from "@/components/settings-select-field";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { canAccess } from "@/lib/permissions";
import { roleLabel } from "@/lib/staff-handlers";

type StaffRow = { id: string; role: "owner" | "receptionist" | "trainer" | "admin"; status: "active" | "disabled"; display_name: string; phone: string | null; created_at: string };
type FlagRow = { key: string; enabled: boolean; admin_enabled: boolean; config_json: Record<string, unknown> };

const staffRoles = [
  { value: "trainer", label: "Trainer" },
  { value: "receptionist", label: "Receptionist" },
  { value: "admin", label: "Admin" },
];
const staffStatuses = [
  { value: "active", label: "Active" },
  { value: "disabled", label: "Disabled" },
];

const featureLabels: Record<string, string> = {
  staff_roles: "Staff roles",
  csv_exports: "CSV exports",
};

const featureDescriptions: Record<string, string> = {
  staff_roles: "Staff login model and staff access limits.",
  csv_exports: "CSV downloads for roles that are allowed to export.",
};

export default async function StaffSettingsPage({ searchParams }: PageProps<"/settings/staff">) {
  const [params, { supabase, gym, viewer }] = await Promise.all([searchParams, requirePermission("staff.manage")]);
  const showFeatureFlags = canAccess(viewer, "feature_flags.manage");
  const showInternalAdmins = showFeatureFlags;
  const roleOptions = showInternalAdmins ? staffRoles : staffRoles.filter(({ value }) => value !== "admin");
  const staffQuery = supabase.from("gym_users").select("id,role,status,display_name,phone,created_at").eq("gym_id", gym.id).order("role").order("display_name");
  const [{ data: staff }, { data: flags }] = await Promise.all([
    showInternalAdmins ? staffQuery : staffQuery.neq("role", "admin"),
    showFeatureFlags ? supabase.from("gym_feature_flags").select("key,enabled,admin_enabled,config_json").eq("gym_id", gym.id).neq("key", "trainer_assignment").order("key") : Promise.resolve({ data: [] }),
  ]);
  const success = typeof params.success === "string" ? params.success : undefined;
  const error = typeof params.error === "string" ? params.error : undefined;

  return <>
    <div className="page-head">
      <div><p className="eyebrow">Access control</p><h1>{showFeatureFlags ? "Staff and feature flags" : "Staff access"}</h1><p className="muted">{showFeatureFlags ? "Create staff logins, disable access, and preview feature-gated UI before enabling it for the gym." : "Create staff logins and disable staff access for this gym."}</p></div>
    </div>
    <Feedback success={success} error={error} warning={success?.includes("password setup email") ? "The staff member must use the link in the email to choose a password before signing in. The link expires according to the Supabase Auth email-link settings." : undefined}/>

    <div className="settings-top-grid staff-settings-grid">
      <section className="card settings-card" aria-labelledby="staff-roster-heading">
        <div className="settings-section-head">
          <span><ShieldCheck size={18} aria-hidden="true"/></span>
          <div><h2 id="staff-roster-heading">Staff directory</h2><p className="muted">Manage staff details and sign-in access.</p></div>
        </div>
        <ul className="staff-roster">
          {((staff ?? []) as StaffRow[]).map((person) => {
            const isOwner = person.role === "owner";
            const summary = <>
              <strong>{person.display_name || "Owner"}</strong>
              <span className={`badge ${isOwner ? "active" : person.role === "admin" ? "upcoming" : ""}`}>{roleLabel(person.role)}</span>
              <span className={`badge ${person.status === "active" ? "paid" : "expired"}`}>{person.status === "active" ? "Active" : "Disabled"}</span>
              {person.phone && <span className="muted">{person.phone}</span>}
            </>;

            return <li className="staff-roster-entry" key={person.id}>
              {isOwner ? <div className="staff-roster-summary">{summary}<span className="muted">Protected</span></div> :
                <details>
                  <summary className="staff-roster-summary">
                    {summary}
                    <span className="staff-edit-label"><Pencil size={14} aria-hidden="true"/> Edit</span>
                  </summary>
                  <form action={updateStaffUser} className="staff-row-form" aria-label={`Edit ${person.display_name}`}>
                    <input type="hidden" name="id" value={person.id}/>
                    <div className="field">
                      <label htmlFor={`staff-name-${person.id}`}>Name</label>
                      <input id={`staff-name-${person.id}`} name="display_name" defaultValue={person.display_name} required/>
                    </div>
                    <div className="field">
                      <label htmlFor={`staff-phone-${person.id}`}>Phone</label>
                      <input id={`staff-phone-${person.id}`} type="tel" name="phone" defaultValue={person.phone ?? ""} placeholder="Optional"/>
                    </div>
                    <SettingsSelectField key={person.role} label="Role" name="role" defaultValue={person.role} options={roleOptions}/>
                    <SettingsSelectField key={person.status} label="Status" name="status" defaultValue={person.status} options={staffStatuses}/>
                    <SubmitButton className="button secondary" pendingLabel="Saving…">Save</SubmitButton>
                  </form>
                </details>}
            </li>;
          })}
        </ul>
      </section>
      <section className="card form settings-card" aria-labelledby="staff-create-heading">
        <div className="settings-section-head"><span><UserPlus size={18} aria-hidden="true"/></span><div><h2 id="staff-create-heading">Create staff login</h2><p className="muted">The staff member receives an email to set their password.</p></div></div>
        <form action={createStaffUser} className="staff-create-form">
          <div className="form-grid">
            <div className="field"><label htmlFor="staff-create-email">Email</label><input id="staff-create-email" type="email" name="email" required placeholder="staff@example.com"/></div>
            <div className="field"><label htmlFor="staff-create-display_name">Name</label><input id="staff-create-display_name" name="display_name" required placeholder="Staff name"/></div>
            <div className="field"><label htmlFor="staff-create-phone">Phone</label><input id="staff-create-phone" type="tel" name="phone" placeholder="Optional"/></div>
            <SettingsSelectField label="Role" name="role" defaultValue="trainer" options={roleOptions}/>
          </div>
          <SubmitButton className="button" pendingLabel="Creating staff...">Create staff login</SubmitButton>
        </form>
      </section>
    </div>

    {showFeatureFlags && <section className="card form settings-card staff-feature-card">
        <div className="settings-section-head"><span><ToggleLeft size={18}/></span><div><h2>Feature flags</h2><p className="muted">Gym enabled controls live access. Admin preview lets internal admins test a feature before rollout.</p></div></div>
        <div className="feature-flag-list table-wrap">
          <div className="feature-flag-table-head"><span>Feature</span><span>Gym enabled</span><span>Admin preview</span><span>Action</span></div>
          {((flags ?? []) as FlagRow[]).map((flag) => <form action={updateFeatureFlag} className="feature-flag-row" key={flag.key}>
            <input type="hidden" name="key" value={flag.key}/>
            <div><strong>{featureLabels[flag.key] ?? flag.key.replaceAll("_", " ")}</strong><span className="muted">{featureDescriptions[flag.key] ?? "Feature access for this gym."}</span>{Object.keys(flag.config_json ?? {}).length > 0 && <small className="muted">{configSummary(flag.config_json)}</small>}</div>
            <label className="toggle-label"><span className="toggle"><input name="enabled" type="checkbox" defaultChecked={flag.enabled} aria-label={`${featureLabels[flag.key] ?? flag.key} gym enabled`}/><span/></span></label>
            <label className="toggle-label"><span className="toggle"><input name="admin_enabled" type="checkbox" defaultChecked={flag.admin_enabled} aria-label={`${featureLabels[flag.key] ?? flag.key} admin preview`}/><span/></span></label>
            <SubmitButton className="button secondary small" pendingLabel="Saving...">Save</SubmitButton>
          </form>)}
        </div>
    </section>}
  </>;
}

function configSummary(config: Record<string, unknown>) {
  const entries = Object.entries(config).map(([key, value]) => `${key.replace(/([A-Z])/g, " $1").toLowerCase()}: ${String(value)}`);
  return entries.join(" · ");
}
