# FitKiro product overview

> Current operating mode (2026-09-22): WhatsApp reminders are owner-triggered only. Transactional email uses Cloudflare Email Sending for QR/receipt delivery and membership-expiry email reminders.

Last reviewed: 2026-08-23

This document defines the intended product boundary. Update it whenever a major user flow, product decision, or scope boundary changes.

## Product direction

FitKiro is currently a minimal, owner-operated gym management application for the first contracted client. It manages members/packages, manual payments/reminders, and QR attendance.

The V1 client has approximately 300 active members and 1,500 total current/historical member records. The existing modular monolith and PostgreSQL database are more than sufficient for this workload.

## Primary actors

- **Gym owner** — the provisioned administrator who manages members, packages, payments, reminders, attendance, exports, settings, staff access, and feature flags.
- **Receptionist** — an optional front-desk user who can handle daily member, reminder, receipt-sharing, and attendance operations without transaction, payment-collection, CSV-export, or settings access.
- **Trainer** — an optional staff user who can scan attendance and view member access allowed by the enabled role model.
- **Admin** — an internal support role used by FitKiro to preview admin-enabled feature flags and test role-gated flows before the gym receives them.
- **Member** — a gym customer managed by the owner; members do not sign in to V1.

## Current core flows

### Member onboarding

1. An owner signs in and creates a member with contact details, optional remarks, and an optional Member ID from a physical register or previous system. The Member ID remains visible beside the generated FitKiro ID and is included in member-directory search.
2. The owner selects a plan, start date, calculated editable end date, charge, discount/tax, and optional initial payment entries. New-member validation appears under the relevant field, and activation is disabled until required inputs are valid. Failed enrollment keeps the entered data and selected photo. Intentional shared phones require confirmation and allow up to three member records; archived duplicates offer reactivation.
3. The database creates the member, membership, charge, optional QR, and all initial payment entries transactionally. Photo storage is handled afterward; a failed photo upload does not undo or repeat the financial operation.
4. QR issuance is optional. When the activation creates a QR, the operator lands on the QR handoff screen immediately; otherwise payment-capable roles see the collection summary. Mixed payment entries are presented as one customer receipt with method-level payment lines.

### QR access and attendance

1. FitKiro generates a compact first-party QR URL using a short random code stored on the QR credential row. The QR image itself is not stored.
2. The owner shares the pass PNG manually, including through WhatsApp; email handoffs attach a generated QR pass PDF and, when relevant, the generated receipt PDF. Receipt history is collapsed below the pass, with pagination and individual sharing for older payments, including clearly labelled reversed receipts. Membership expiry blocks scans without replacing the QR; an enabled pass works again when a renewed membership becomes active and can be reshared with the renewal receipt.
3. An authenticated operator uses the installed Android PWA camera scanner, which reads the QR without navigating to a new browser tab.
4. FitKiro validates tenant ownership, QR version, member state, active membership, outstanding balance, and follow-up date on the server.
5. An unpaid active membership remains allowed through the inclusive charge follow-up date. Scans stay green until seven days before that date, then show an amber “Balance due by [date] — entry allowed” warning while recording normal attendance. After that date, scans are denied with a generic message and logged as payment-overdue attempts, separate from attendance. Full collection restores normal access on the same QR; an owner may explicitly move the follow-up date, which extends access.
6. A valid camera scan automatically records Check-in or Check-out and shows a colour-coded result for 30 seconds with sound/vibration feedback. The operator can close it sooner after removing the QR from view. A database-enforced 30-second member cooldown prevents an early close, app refresh, or second device from immediately recording the opposite movement. Directly opening a scan URL remains a confirmation-based fallback and never records attendance on GET.
7. The first scan of a gym business day is a Check-in. Later movements alternate. An immediate correction records the opposite movement as a new audited event rather than rewriting attendance history.
8. After the 30-second result window, Attendance Logs can undo only that member's latest event from the current business day. The original direction and time remain stored with the correction reason, operator, and time. The owner may also create the next sequence-safe movement as a manual replacement.

The installed scanner PWA limits its navigation to Scanner, Attendance, and Sign out. Opening FitKiro as a normal website retains the complete owner dashboard and management navigation.

### Membership and payment operations

- Manage member details and memberships in separate views of the same member page. Profile editing is the default, with separate tabs for renewal and membership history. The shared summary provides direct renewal and collection actions. For one unpaid period, the summary shows Collect payment next to the outstanding balance. For multiple unpaid periods, View unpaid plans opens the itemized list above the tabs, with separate balances and collection buttons ordered oldest first. Collection shows the member, membership period, total, paid amount, and remaining balance after the entered payment; it records another payment against that period and opens receipt sharing. Clear all unpaid membership charges before renewing. The renewal tab shows the balance and links directly to collection for one unpaid charge or to the itemized list for several. After all balances are settled, the renewal form is available again. A new renewal may still be partially paid or unpaid. Renewals start at the selected plan’s current standard price. When the previous membership had a discount, staff can explicitly apply that amount to the new period if it fits the current price.
- Let only the gym owner correct a genuinely mistaken saved membership. Selecting a different plan immediately applies that plan's current standard fee and recalculates the inclusive end date from the saved start date; the owner may then correct the start date, custom end date, discount, or GST before confirming a reason. The owner enters one final amount paid for the corrected membership. The database records only a positive difference, reverses any excess internally, and leaves any shortfall in the existing outstanding-balance workflow. The internal transaction ledger shows and searches the correction reason for affected payments, while customer-facing and emailed receipts use ordinary payment language and never expose correction or reversal audit terminology.
- Record up to 10 manual payment entries together, including mixed UPI and cash. Show the summed collection and remaining balance before saving. Remove all rows for an unpaid activation/enrollment/renewal; balance collection requires at least one positive entry. Each row retains its method, date, reference, and independent reversal history; customer-facing receipts are grouped per payment operation. Failed saves retain form inputs and photos; retries of the same request do not duplicate memberships or receipts.
- Use the selected charge follow-up date for outstanding-payment reminders; default it to seven days after the effective membership start and let the owner set an agreed date during activation, enrollment, or renewal.
- Produce immutable receipt numbers and signed, member-readable receipt links for owner-reviewed sharing flows; email sharing sends a generated receipt PDF attachment.
- Reverse incorrect payments with a reason from the authenticated receipt page instead of deleting them. Renewal creation and all payment rows commit together; a failure rolls back the entire operation.
- Open owner-reviewed WhatsApp payment/renewal reminders and record only that the handoff was opened.
- Automatically email activation and renewal handoffs when the member has an email address, attaching the current active QR pass PDF and the relevant receipt PDF when a payment was recorded. Send automated member email reminders once when a membership is inside the seven-day expiry window and once on the first day after expiry; automated sends are deduplicated per membership/reminder kind. Manual resends are allowed only after the owner confirms the prior send.
- Reminders opens on Payment follow-ups (due today and overdue balances), followed by All renewals, Expiring, and Expired membership queues. The dashboard surfaces the same due-and-overdue payment queue beside expiring memberships; renewal follow-up remains email-first.

### Daily operations and reporting

- The member directory supports search across all searchable fields or a selected name, phone, FitKiro ID, or Member ID. Record scope is independent of compact Membership, Payment, Attendance, Plan, Expiry date, and QR pass filters. Filter selections update the directory automatically after a short delay; a custom expiry range applies once both dates are valid. Selected values within a multi-select category match any value; categories combine together. The displayed plan and expiry include a scheduled renewal when present. Balance includes non-reverted membership periods. Attendance uses valid check-ins in the gym timezone, with weeks beginning Monday. Search and filters also apply to CSV export; legacy dashboard links retain their original active-roster attendance scope.
- Member, payment, attendance, and reminder lists are filtered, allowlist-sorted, and paginated in PostgreSQL rather than loading the full gym history into a browser request. The member directory defaults to newest-created first so recently enrolled members remain immediately available for QR sharing.
- The dashboard uses database aggregates, so counts remain accurate beyond the Data API row cap.
- The outstanding Members view shows and sorts by the earliest follow-up date among each member's unpaid charges on non-reverted memberships.
- Attendance shows today, current occupancy, yesterday's missing Check-outs, and searchable/exportable history.
- Member, payment, and attendance CSV exports are owner-authenticated and reflect the selected operational view.
- Initial client data uses a validated, pre-backed-up, atomic operator-run import rather than a public import screen.
- Staff-role features are gym-feature-flagged. UI sections, tabs, dashboard financial cards, and buttons are rendered from the viewer's role and enabled gym features, while export APIs enforce owner/admin permission server-side.

## Product invariants

- Every operational record must remain scoped to the provisioned gym.
- Money is stored as integer minor units; the gym currency setting controls display labels and symbols but does not convert historical values.
- Applied plans, prices, and membership terms are snapshotted for historical accuracy.
- Attendance and financial activity are append-only or corrected through audited actions. An undone attendance event remains stored but is excluded from operational status, totals, and exports.
- Manual WhatsApp handoffs are never represented as sent or delivered, and QR share tracking records only owner confirmation. Cloudflare email sends are recorded separately in the email delivery audit log.
- Public QR pages expose the minimum information required for the pass.
- Frontend visibility is never the authorization boundary.

## Deliberately out of scope for the current MVP

- Online payment gateways and automatic refunds.
- Bulk WhatsApp campaigns, marketing automation, inbound messaging, and webhook-based delivered/read tracking.
- Full staff invitation/RBAC implementation.
- Multiple physical locations.
- Platform subscription billing and feature entitlements.
- Offline access-control devices.
- Trainer access to personal workout details.
- Microservices, queues, and a general event bus.
- Workout Tracker integration and the multi-tenant organization migration.

## Product source-of-truth documents

- [First-client V1 scope](CLIENT_V1_SCOPE.md)
- [Architecture](ARCHITECTURE.md)
- [QR attendance architecture](qr-attendance-architecture.md)
- [RBAC and feature flags](RBAC_AND_FEATURE_FLAGS.md)
- [Development and commit checks](DEVELOPMENT.md)

## Expired-membership access attempts (2026-09-10)

Expired members with a current, enabled QR remain denied, but the owner scanner logs every attempted visit. Reusing the same request ID stays idempotent, but separate scans are persisted without the normal attendance cooldown so owners can see repeated expired-membership access attempts. Active memberships (including expiry day) retain normal attendance; invalid, disabled, replaced, archived, and upcoming-only/no-history cases do not create expired-attempt records.

The separate `denied_access_attempts` ledger never contributes to attendance or occupancy. Attendance → Denied attempts provides search, date filters, pagination and CSV; backups include the ledger. Direct scan-page visits remain read-only until the owner confirms **Log denied attempt**. Apply migration `20260910100000_expired_qr_access_attempts.sql` before deploying. See [QR attendance architecture](qr-attendance-architecture.md#expired-membership-access-attempts-2026-09-10) for database guarantees and verification.
