# FitKiro V1 architecture

> Current operating mode (2026-09-22): WhatsApp reminders are owner-triggered only. Transactional email uses Cloudflare Email Sending for QR/receipt delivery and membership-expiry email reminders.

Last reviewed: 2026-08-23

This document describes only the architecture required for the contracted first-client application. Ideas that are not part of V1 are intentionally kept outside the active documentation set.

## Product boundary

FitKiro V1 is a single-gym, single-location, owner-operated application for:

1. member and package management;
2. manual payment tracking and individual payment reminders;
3. QR-based entry and exit logging.

The client has approximately 300 active members and 1,500 total current/historical member records. This is a small workload for the existing application and database.

## System overview

```text
Owner's browser or phone
          |
    Next.js application
      |           |
Server Components Server Actions
      |           |
      +----- Supabase Auth
      +----- PostgreSQL + RLS
      +----- Cloudflare Email Sending (receipts, QR pass email, expiry reminders)
```

The system remains a modular monolith. There is one Next.js deployment and one Supabase project. No microservices, job queue, analytics warehouse, or separate mobile backend is required.

## Current code structure

```text
src/app/                 Routes, Server Components and Server Actions
src/components/          Reusable UI and client interactions
src/lib/                 Authentication, domain rules, QR signing and Supabase clients
supabase/migrations/     Authoritative ordered database schema
docs/                    Current product, architecture and operating documentation
```

Important modules:

- `src/lib/auth.ts` resolves the authenticated gym owner.
- `src/app/actions/core.ts` handles existing member/settings/correction actions. `src/app/actions/split-payments.ts` handles activation, enrollment, renewal and collection through one transactional RPC.
- `src/app/actions/attendance.ts` handles QR lifecycle and attendance writes.
- `src/lib/qr-token.ts` keeps backward compatibility for older signed QR tokens and identifies the current short QR-code format.
- `src/lib/receipt-token.ts` creates signed bearer links for member-readable payment receipts.
- `supabase/migrations/001_initial_schema.sql` contains the main operational schema and RLS.
- `supabase/migrations/002_create_member_with_enrollment.sql` makes onboarding transactional.
- `supabase/migrations/005_qr_attendance.sql` contains QR credential and attendance persistence.
- `supabase/migrations/006_owner_access_member_directory.sql` disables interactive gym bootstrap and adds the paginated member directory contract.
- `supabase/migrations/007_manual_whatsapp_reminders.sql` adds due dates, manual reminder history, and due/expiry queues.
- `supabase/migrations/008_attendance_operations.sql` adds timezone-aware attendance operations.
- `supabase/migrations/009_controlled_member_import.sql` exposes the service-role-only atomic onboarding import.
- `supabase/migrations/010_transaction_directory.sql` and `011_dashboard_summary.sql` keep financial/history views accurate past API row limits.
- `supabase/migrations/012_partial_payment_reminder_window.sql` adds the upcoming outstanding-payment queue.
- `supabase/migrations/013_disable_qr_when_member_archived.sql` enforces QR invalidation when a member is archived.
- `supabase/migrations/014_reactivate_archived_member.sql` restores an archived profile transactionally while keeping the previous QR invalid.
- `supabase/migrations/015_short_qr_public_codes.sql` adds first-party short QR codes for WhatsApp-friendly pass links.
- `supabase/migrations/016_member_profile_photos.sql` adds private member profile-photo storage.
- `supabase/migrations/017_qr_share_tracking.sql` adds manual QR share tracking and member-list QR share filters.
- `supabase/migrations/20260902090000_atomic_scanner_attendance.sql` atomically selects scanner direction and suppresses any rapid member rescan for 30 seconds.
- `supabase/migrations/20260902103000_attendance_event_corrections.sql` adds audited latest-event undo and sequence-safe manual replacement.
- `supabase/migrations/20260829120000_dashboard_monthly_trends.sql` adds month-level dashboard aggregates.
- `supabase/migrations/20260913150000_remove_automated_whatsapp_reminders.sql` removes the automated WhatsApp scheduler, delivery ledger, and Meta Cloud API settings while keeping manual reminder handoffs.
- `supabase/migrations/20260922120000_email_delivery_events.sql` adds an email delivery audit/idempotency ledger for Cloudflare Email sends.
- `supabase/migrations/20261010130733_owner_membership_financial_corrections.sql` introduced the owner-only membership/charge correction and audited excess-payment reversal primitive.
- `supabase/migrations/20261010170953_owner_membership_correction_payments.sql` adds idempotent correction-plus-payment operations. An increase must collect the exact corrected balance in the same transaction; its payment operation is tagged so owner, public, and emailed receipts render a consolidated final view of every net payment on that membership without reassigning historical payment rows.
- `supabase/migrations/20261112090000_payment_followup_qr_access.sql` applies payment follow-up dates to QR access, logs overdue-payment scan denials separately from attendance, and audits follow-up date changes. `20261116090000_selectable_payment_followup_dates.sql` allows activation, enrollment, and renewal to save an owner-selected date while retaining the seven-day default for older callers.

## Member directory search

`search_members` is a security-invoker, gym-scoped RPC shared by the member directory and CSV export. It validates allowlisted fields and filter values, applies combined criteria, attendance predicates, sorting and pagination in PostgreSQL, and returns a count even for an empty page. Attendance uses gym-local week boundaries and excludes voided events. Membership and plan selection preserve the renewal-aware displayed period; balances include all non-reverted periods. `list_member_filter_plans` supplies current and historical plan names. The URL contract translates legacy dashboard status links and keeps the former active-roster restriction for attendance shortcuts. Apply migration `20261121143133_member_directory_filters.sql` before deploying the application.

## Authentication and data isolation

The owner account is provisioned by us. Public account creation is not part of V1.

Every operational record is scoped by `gym_id`. Server-side queries resolve the authenticated owner's gym and PostgreSQL RLS independently enforces the same boundary. Route parameters and form values are never sufficient authorization.

V1 started with this relationship:

```text
Supabase auth user
        |
        `-- one gyms row through owner_id
```

Staff access extends that model with `gym_users` rather than role-specific tables:

```text
auth.users
  |-- gyms.owner_id
  `-- gym_users(gym_id, user_id, role, status)
```

Roles are `owner`, `receptionist`, `trainer`, and internal `admin`. `gym_feature_flags` stores per-gym feature availability plus `admin_enabled` preview access. Application UI visibility is derived from the viewer role and feature flags; protected server routes still enforce permissions directly. CSV exports are owner/admin-only even if a receptionist or trainer reaches the URL manually.

Required authentication states:

- valid provisioned owner → dashboard;
- signed-out user → login;
- authenticated user without a provisioned gym → access-not-configured message;
- archived/disabled owner account → access denied.

## Data model

```text
gyms
  |-- members
  |     |-- memberships
  |     |     `-- charges
  |     |           `-- payments
  |     |-- member_qr_credentials
  |     `-- attendance_events
  |-- plans
  `-- manual_reminder_events
```

### Members

- A member belongs to the gym and receives a stable member code.
- Old members are archived, never permanently deleted through normal UI.
- Archived members retain membership, payment, and attendance history.
- Archived members cannot receive reminders or use QR access.
- Phone numbers should be normalized and duplicates reported, while intentional shared family numbers remain possible. A duplicate belonging to an archived profile routes the owner to reactivation so its history is preserved.

### Packages and memberships

- Plans are reusable templates.
- Membership rows snapshot the applied plan name, duration, start date, and expiry date.
- Renewals create a new membership period and preserve earlier history. Apply `20261205164000_require_settled_balance_before_renewal.sql` before deploying the renewal UI. The shared `create_membership_charge` function locks the member and checks for positive charge balances on non-reverted periods before inserting a new membership. This covers transactional renewals and existing-member enrollment callers. Completed payment operation retries return the original result before attempting creation. Existing unpaid charges remain individually collectible.
- Saved membership corrections are owner-only and require a reason. The browser uses the selected plan template to update its fee and calculate the inclusive expiry date, while the database function remains the authorization, tenant-isolation, charge-validation, payment, reversal, and idempotency boundary. The owner enters one final amount paid for the corrected membership; the database records only a positive difference, reverses any excess internally, and leaves any shortfall as the ordinary outstanding balance. `payment_operations.payload.reason` retains the correction reason; `list_transactions` exposes it internally from either that operation or the associated reversal audit so it remains searchable. Customer-facing and emailed receipts use ordinary payment language and omit correction and reversal audit details.
- Active access is determined from membership dates in the gym timezone. 12

### Charges and payments

- Money is stored as integer minor units.
- `gyms.currency_code` controls display currency across owner screens, receipts, reminders, and exports. Stored integer amounts remain minor-unit values; changing the display currency does not perform exchange-rate conversion or rewrite historical payment amounts.
- Each membership has a charge with subtotal, discount, tax, total, paid, and outstanding values.
- Payments are manual records tied to a charge.
- Incorrect payments are voided with a reason instead of deleted.
- Each charge keeps a follow-up date for reminder queries and QR access. Activation, enrollment, and renewal default it to seven days after the effective membership start; when a balance remains, the owner can set the agreed date during the operation or update it later.

- `20260911100000_atomic_split_payments.sql` adds `submit_payment_operation` and owner-readable `payment_operations`. The RPC derives the active gym from authentication, locks its counter row, validates member/charge ownership, and saves zero to ten payments (at least one for collection) with membership creation in one transaction. Each stored payment row keeps its method/date/reference audit detail and uses `record_payment` outstanding-balance checks.
- The client preserves a request UUID across failures. The database returns the stored result for an identical retry and rejects changed payloads under an already committed UUID. Receipt IDs remain stable; retries do not extend membership or rotate QR again. A fresh page starts a new operation, so owners should review history before manually repeating an uncertain collection after reloading.
- Each payment links to its operation using a composite `(gym_id, operation_id)` foreign key. Existing payments remain valid with a null operation. Owner-facing and public receipt pages group sibling payments from the same operation into one customer receipt, using the first payment row as the signed receipt anchor while showing method-level payment lines, total paid, and balance due. Owner-only `/payments/[id]` summarizes one receipt per operation, net amounts after reversals, and the current charge balance. Public receipt links remain signed bearer links.
- Optional activation QR issuance occurs in the transaction. Photo upload follows the successful financial save; storage failure returns a completed enrollment with a warning and must never invite another activation. Backups include the operation ledger.

### Reminder activity

V1 reminders are owner-initiated WhatsApp click-to-chat handoffs.

- The application prepares a payment or renewal message and opens WhatsApp.
- The owner reviews and sends it from their own account.
- Manual handoffs record `opened` or `prepared`, never `sent` or `delivered`.
- Archived members are excluded.
- Renewal reminders use membership expiry; partial-payment and overdue reminders use the charge follow-up date.
- There is no cron route, scheduled job, delivery ledger, Meta Cloud API token, or member opt-in column for automated WhatsApp sending in V1.
- Email reminders are separate from WhatsApp: Cloudflare cron calls `/api/jobs/email-reminders` when `EMAIL_REMINDER_JOB_SECRET` is configured, sending one automated renewal email for memberships inside the seven-day expiry window and one expired-membership email on the first day after expiry. `email_delivery_events` prevents duplicate automated reminders for the same membership/kind. Manual resends require an owner confirmation and are audited separately. QR handoff emails attach a generated QR pass PDF and, when relevant, a generated receipt PDF instead of putting QR/receipt links in the email body. QR pass PDFs, receipt PDFs, email bodies, and attachments are never stored in Supabase.

## QR access and attendance

The QR image is generated on demand and is not stored. The database stores the current short public code, enabled state, credential version, and lifecycle metadata.
Membership renewal does not rotate the QR credential by default; the existing enabled credential becomes valid for the renewed membership and can be re-shared by email with the renewal receipt. Explicit owner regeneration remains the only action that invalidates previously shared QR copies.

```text
code = 12-character non-sequential public code
pass = /p/{code}
scan = /s/{code}
```

Current QR links use a first-party short code instead of exposing member IDs or relying on a third-party URL shortener. The verifier remains backward-compatible with older signed/encrypted tokens until the owner regenerates that member's QR. Regeneration replaces the short code, increments the credential version, and invalidates old copies. Archiving or explicitly disabling the credential denies all scans until a new version is issued.

Attendance rules:

- Opening a QR URL with GET never records attendance by itself. The authenticated `/scanner` PWA reads the code locally and invokes a server-side POST action that records the suggested movement without opening a new tab. It prefers the native `BarcodeDetector` API and falls back to the bundled ZXing decoder where that browser API is unavailable, such as Windows Chrome and Edge.
- The scanner shows the member identity and recorded result after the write. The direct `/s/{code}` route retains explicit movement confirmation as a fallback.
- The write transaction revalidates the gym, member, QR version, archive state, and active membership.
- First recorded movement in a business day is Check-in; the next is Check-out (`entry`/`exit` in storage).
- A missed prior-day Check-out does not turn today's first movement into a Check-out.
- Automatic scanner direction selection and the 30-second rapid-rescan cooldown are enforced atomically in PostgreSQL; request UUIDs also make retries idempotent.
- During the scanner's 30-second result, an immediate correction appends the opposite movement.
- After that result window, only a member's latest non-undone event from the current business day can be undone. The database serializes correction and scan writes on the member row, records the reason/operator/time on the original event, and can atomically insert the next valid movement as a manual replacement.
- A replacement must preserve the daily alternating sequence; for example, a Check-out following a Check-in cannot be replaced by another Check-in. Undo-only leaves the member at the prior valid state.
- Undone events remain in the audit ledger but are excluded from scanner direction, occupancy, dashboard totals, operational attendance history, member history, and CSV exports.

With 300 active members, even two scans per member every day would be about 219,000 events annually, which PostgreSQL handles comfortably with the existing indexes and paginated attendance view.

V1 does not automatically delete attendance. The selected three-year client term can remain online at this volume. A future purge is allowed only after the client approves a retention period and an implementation includes export/backup verification, bounded batches, and an audit record; silent or scheduled deletion is not enabled by default.

## Public signed receipt links

The owner receipt route stays authenticated. WhatsApp and Cloudflare receipt email use a separate `/r/{token}` bearer link containing only a payment UUID and a domain-separated HMAC. The server validates the signature before a service-role read and returns only receipt-facing fields—never the member phone/email, internal notes, or transaction reference. Public receipts are marked `noindex`.

## Initial data import

Initial onboarding uses a one-time controlled CSV import performed by us, not a customer-facing import feature.

1. Obtain the client's member list and field definitions.
2. Validate and normalize names, phone numbers, package names, dates, balances, and active status.
3. Produce a duplicate/invalid-row report for approval.
4. Take a pre-import backup.
5. Import approximately 300 active records with available current commercial data.
6. Import old records as expired or archived based on supplied information.
7. Do not invent missing payment or attendance history.
8. Reconcile counts and totals with the client after import.

## Operational safeguards

- Default member views should focus on active/expiring/outstanding records.
- Expired, archived, and all-record views must remain available.
- Operational directories must apply allowlisted sorting in PostgreSQL before pagination; sorting only the visible browser page is not valid. Stable tie-breakers prevent rows moving between pages, and the member directory defaults to `created_at DESC` for the enrollment-to-QR workflow.
- Payment and attendance history must be paginated as it grows.
- Sensitive actions require server-side validation and clear confirmation.
- Secrets stay server-only and must not use `NEXT_PUBLIC_` names.
- Supabase sessions are cookie-backed and refreshed in the request proxy. They persist for the same browser and hostname; a new device, private window, or changed tunnel hostname requires authentication.
- Application and provider logs must not contain secrets or unnecessary personal data.
- Database migrations are append-only after deployment.
- CSV export and a tested backup/restore process are launch requirements.

## V1 rollout boundary

The required application paths are implemented in the repository. Rollout still requires environment-specific evidence: hosted signup disabled, migrations applied without drift, initial client CSV approved/imported, monitoring configured, and a restore rehearsal completed. The source of truth is [V1_ROLLOUT_CHECKLIST.md](V1_ROLLOUT_CHECKLIST.md); anything outside the approved scope requires explicit approval.

## Verification

Every commit runs:

```bash
npm run check:commit
```

Release or deployment handoff runs:

```bash
npm run check:release
```

Migration changes additionally require Supabase linting and tenant-isolation checks.

## Expired-membership access attempts (2026-09-10)

Expired members with a current, enabled QR remain denied, but the owner scanner logs every attempted visit. Reusing the same request ID stays idempotent, but separate scans are persisted without the normal attendance cooldown so owners can see repeated expired-membership access attempts. Active memberships (including expiry day) retain normal attendance; invalid, disabled, replaced, archived, and upcoming-only/no-history cases do not create expired-attempt records.

The separate `denied_access_attempts` ledger never contributes to attendance or occupancy. Attendance → Denied attempts provides search, date filters, pagination and CSV; backups include the ledger. Direct scan-page visits remain read-only until the owner confirms **Log denied attempt**. Apply migration `20260910100000_expired_qr_access_attempts.sql` before deploying. See [QR attendance architecture](qr-attendance-architecture.md#expired-membership-access-attempts-2026-09-10) for database guarantees and verification.
