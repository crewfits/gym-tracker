import { Building2, ReceiptText, Save } from "lucide-react";
import { updateSettings } from "@/app/actions/core";
import { Feedback } from "@/components/feedback";
import { SettingsSelectField } from "@/components/settings-select-field";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { normalizeCurrencyCode, supportedCurrencies } from "@/lib/domain";

const currencyOptions = supportedCurrencies.map(({ code, label }) => ({ value: code, label }));
const timezoneOptions = ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York"]
  .map((timezone) => ({ value: timezone, label: timezone }));

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const params = await searchParams;
  const { gym } = await requirePermission("settings.manage");
  const success = typeof params.success === "string" ? params.success : undefined;
  const error = typeof params.error === "string" ? params.error : undefined;
  const currencyCode = normalizeCurrencyCode(gym.currency_code);

  return <>
    <Feedback success={success} error={error}/>

    <form action={updateSettings} className="settings-page-form">
      <div className="settings-top-grid">
        <section className="card form settings-card" aria-labelledby="settings-business-heading">
          <div className="settings-section-head">
            <span><Building2 size={18} aria-hidden="true"/></span>
            <div><h2 id="settings-business-heading">Business profile</h2><p className="muted">Gym identity and contact details.</p></div>
          </div>
          <div className="field"><label htmlFor="settings-name">Gym name</label><input id="settings-name" name="name" defaultValue={gym.name} required/></div>
          <div className="form-grid">
            <div className="field"><label htmlFor="settings-phone">Phone</label><input id="settings-phone" type="tel" name="phone" defaultValue={gym.phone ?? ""}/></div>
            <div className="field"><label htmlFor="settings-email">Email</label><input id="settings-email" type="email" name="email" defaultValue={gym.email ?? ""}/></div>
          </div>
          <div className="field"><label htmlFor="settings-address">Address</label><textarea id="settings-address" name="address" defaultValue={gym.address ?? ""} rows={3}/></div>
        </section>

        <section className="card form settings-card" aria-labelledby="settings-receipt-heading">
          <div className="settings-section-head">
            <span><ReceiptText size={18} aria-hidden="true"/></span>
            <div><h2 id="settings-receipt-heading">Receipts and locale</h2><p className="muted">Receipt numbering, currency, and local time.</p></div>
          </div>
          <div className="form-grid">
            <div className="field"><label htmlFor="settings-gstin">GSTIN</label><input id="settings-gstin" name="gstin" defaultValue={gym.gstin ?? ""}/></div>
            <div className="field"><label htmlFor="settings-receipt_prefix">Receipt prefix</label><input id="settings-receipt_prefix" name="receipt_prefix" defaultValue={gym.receipt_prefix} maxLength={8}/></div>
          </div>
          <div className="form-grid">
            <SettingsSelectField key={currencyCode} label="Currency" name="currency_code" defaultValue={currencyCode} options={currencyOptions}/>
            <SettingsSelectField key={gym.timezone} label="Timezone" name="timezone" defaultValue={gym.timezone} options={timezoneOptions}/>
          </div>
        </section>
      </div>

      <div className="settings-save"><SubmitButton className="button" pendingLabel="Saving settings…"><Save size={16} aria-hidden="true"/> Save settings</SubmitButton></div>
    </form>
  </>;
}
