# Qynesis BOS: feature backlog

Features that were planned for BOS but are not built, or are only partly built, as of December 2026. Each item says
why it matters, what exists today, what to build, and how to tell it's done, so it can be scheduled or handed to a
developer as it stands. Deployment and day-to-day running are in [DEPLOYMENT.md](DEPLOYMENT.md).

**Already in BOS** (not on this list): clients and the requirements form (in person and by link), projects with
requirements, team, milestones and a ticket board, tickets with approval and routing, quotations, invoices and money
receipts (PDF and Word, numbering, signatures, share links, WhatsApp and email), the finance ledger with budgets,
staff payouts and dues, daily reports, messages and announcements, notifications, people, roles and access, audit
trail, dashboard, settings, client mode, backups and a system status page.

**Priority**: P1 = first month after launch · P2 = next quarter · P3 = when the business needs it.
**Size** (one developer who knows the code base): S = up to 2 days · M = 3–7 days · L = 2–4 weeks.

## Summary

| # | Feature | Area | Priority | Size | Today |
| --- | --- | --- | --- | --- | --- |
| 1 | [Reset someone's two-step sign-in](#1-reset-someones-two-step-sign-in) | Security | P1 | S | Not built (database workaround in DEPLOYMENT.md) |
| 2 | [Require two-step sign-in for sensitive roles](#2-require-two-step-sign-in-for-sensitive-roles) | Security | P1 | S | Optional for everyone |
| 3 | [Alerts when something breaks](#3-alerts-when-something-breaks) | Operations | P1 | S | Shown on Settings → System only |
| 4 | [Off-site backups built in](#4-off-site-backups-built-in) | Operations | P1 | M | Manual rclone job |
| 5 | [Invoice due dates and payment reminders](#5-invoice-due-dates-and-payment-reminders) | Sales | P1 | M | Paid/partly paid shown; no reminders |
| 6 | [Quotation validity and follow-up](#6-quotation-validity-and-follow-up) | Sales | P1 | S | Dashboard list only |
| 7 | [Attachments on tickets](#7-attachments-on-tickets) | Delivery | P2 | M | Storage ready, no screens |
| 8 | [Attachments in messages](#8-attachments-in-messages) | Communication | P2 | M | Not built |
| 9 | [Files on the requirements form](#9-files-on-the-requirements-form) | Clients | P2 | M | Not built |
| 10 | [Larger uploads straight to storage](#10-larger-uploads-straight-to-storage) | Platform | P2 | S | 4 MB per save |
| 11 | [Finish client mode: issue documents, receipts](#11-finish-client-mode-issue-documents-and-receipts) | Clients | P2 | M | Drafts only; no receipts |
| 12 | [Working week and public holidays](#12-working-week-and-public-holidays) | People | P2 | S | Friday off, fixed in code |
| 13 | [Document studio on phones](#13-document-studio-on-phones) | Sales | P2 | S | Usable, crowded header |
| 14 | [Live messages](#14-live-messages) | Communication | P2 | L | Refreshes every few seconds |
| 15 | [Leave and attendance](#15-leave-and-attendance) | People | P3 | L | Not built |
| 16 | [Monthly payroll](#16-monthly-payroll) | Finance | P3 | L | Salary history and project payouts only |
| 17 | [Expense approvals](#17-expense-approvals) | Finance | P3 | M | Recorded directly |
| 18 | [Reports across currencies](#18-reports-across-currencies) | Finance | P3 | M | One total per currency |
| 19 | [Support targets (SLA)](#19-support-targets-sla) | Delivery | P3 | M | First response time recorded |
| 20 | [Sales pipeline board](#20-sales-pipeline-board) | Sales | P3 | M | Lead status, chance and value on clients |
| 21 | [Client portal accounts](#21-client-portal-accounts) | Clients | P3 | L | Share links only |
| 22 | [WhatsApp Business messages](#22-whatsapp-business-messages) | Communication | P3 | M | Share buttons (wa.me) |
| 23 | [GitHub / GitLab link](#23-github--gitlab-link) | Delivery | P3 | M | Not built |
| 24 | [Installable app and push notifications](#24-installable-app-and-push-notifications) | Platform | P3 | M | Responsive web, email notifications |
| 25 | [Bookkeeping and VAT reports](#25-bookkeeping-and-vat-reports) | Finance | P3 | L | Ledger only |
| 26 | [Purchases and company assets](#26-purchases-and-company-assets) | Operations | P3 | L | Not built |

Decisions for the product owner are at the end: [Open decisions](#open-decisions).

---

## Security and operations

### 1. Reset someone's two-step sign-in
- **Why**: a person who loses their phone and their backup codes can't sign in. Today a server administrator has to
  run a database command.
- **Today**: people turn two-step sign-in on and off themselves (Account and security). HR/CEO can turn a person's
  sign-in off and on, which doesn't touch two-step sign-in.
- **Build**: on People → person → Access, "Reset two-step sign-in" for holders of `employees.manage` (CEO always),
  with a required reason. Removes the person's authenticator and backup codes, signs them out everywhere, emails them
  that it happened, writes an audit row. Nobody can reset their own.
- **Done when**: after a reset the person signs in with their password only and is asked to set it up again (if
  item 2 applies to them); the audit trail shows who reset it and why.
- **Where**: `src/modules/employees/service.ts`, `src/modules/account/`, tables `two_factors` and
  `users.two_factor_enabled`.

### 2. Require two-step sign-in for sensitive roles
- **Why**: CEO, HR and Finance accounts can see salaries and move money; a stolen password alone shouldn't be enough.
- **Build**: a per-role switch "Requires two-step sign-in" (Access → role). A person holding such a role who hasn't
  set it up is sent to Account and security after signing in and can't use anything else until it's on. On by
  default for CEO, HR and Finance.
- **Done when**: a new Finance person is walked through setup on first sign-in; turning the switch off releases them;
  changes are audited.
- **Where**: `src/platform/authz/`, `src/platform/auth/actor.ts` (where each request's person is loaded),
  `src/app/manage/access/`.

### 3. Alerts when something breaks
- **Why**: Settings → System shows problems, but only to someone who looks. A failed backup can go unnoticed for weeks.
- **Build**: the scheduled job (runs every 5 minutes) emails everyone with "Manage settings" when: the last backup
  failed or is over 26 hours old; emails or background tasks have been stuck (parked) for over an hour; storage or
  email checks fail. One email per problem per day, and one "resolved" email. A switch per person in email
  preferences.
- **Done when**: stopping the backup container produces one alert the next day; starting it again produces one
  "resolved" email.
- **Where**: `src/app/api/cron/tick/`, `src/modules/system/`, `src/modules/notifications/`.

### 4. Off-site backups built in
- **Why**: nightly backups are written on the same server. DEPLOYMENT.md explains a manual rclone job, which is easy
  to forget or break.
- **Build**: optional settings `BOS_OFFSITE_*` (an S3-compatible bucket such as Backblaze B2 or Cloudflare R2). After
  each backup the backup container uploads both files there and records the result. Settings → System shows "Last
  copied off the server". Old copies expire by bucket lifecycle rule.
- **Done when**: with the settings filled in, each night's files appear in the bucket; a wrong key shows an error on
  Settings → System and triggers the alert from item 3.
- **Where**: `deploy/docker/backup.sh`, `compose.yaml` (backup service), `src/modules/system/`.

---

## Sales and clients

### 5. Invoice due dates and payment reminders
- **Why**: money owed is the most expensive thing to forget.
- **Today**: invoices carry a due date and show unpaid / partly paid / paid; Finance shows receivables.
- **Build**: "Overdue" status and filter on invoices; a daily job tells the client's account owner (and Finance)
  about invoices due in 3 days and overdue ones; a "Send reminder" button that emails the client a polite reminder
  with the invoice link and PDF (template editable in Settings), recorded on the invoice's history.
- **Done when**: an invoice past its due date appears as overdue on the dashboard and in Finance, its owner is
  notified once per stage, and a reminder email reaches the client with the correct balance.
- **Where**: `src/modules/documents/`, `src/modules/finance/queries.ts`, `src/app/api/cron/tick/`.

### 6. Quotation validity and follow-up
- **Why**: quotations go quiet. A reminder to follow up wins work.
- **Today**: quotations have a "valid for N days" field printed on the PDF; the dashboard lists ones waiting for an
  answer.
- **Build**: "Expired" status once the validity date passes (not accepted, not void); a reminder to the quotation's
  author 3 days before expiry and on expiry; "Mark as lost" with a reason (price, timing, went elsewhere, no reply),
  feeding a win/loss figure on the dashboard. "Extend" issues a new revision with a later date.
- **Done when**: an unanswered quotation turns Expired on its date and its author is reminded once; lost reasons are
  counted on the dashboard.
- **Where**: `src/modules/documents/`, `src/modules/dashboard/`.

### 9. Files on the requirements form
- **Why**: customers often have a brief, sketches or a sample site in a file.
- **Build**: up to 5 files (PDF, images, Word, Excel; 25 MB each) on the requirements form, in client mode and on the
  remote link. Files are visible only to staff with access to the client; they move to the project when it's
  created. Uploads from the public link go straight to storage with a short-lived signed address (item 10) and are
  limited per link.
- **Done when**: a file attached on the remote link appears on the requirement review and later on the project; the
  public form never shows other customers' files.
- **Where**: `src/modules/clients/`, `src/app/p/onboard/`, `src/app/client/onboard/`, `src/platform/storage/`.

### 11. Finish client mode: issue documents and receipts
- **Why**: with a customer in front of you, switching to the internal screen to issue a quotation breaks the moment.
- **Today**: in client mode staff create and edit draft quotations and invoices for that customer; issuing, sharing
  and payments happen on the internal screen. Receipts don't appear in client mode. When an issued document is being
  edited into a new revision, the "changed since issued" banner uses staff wording.
- **Build**: "Issue" in client mode after the staff member re-enters their password (the same check as leaving client
  mode), then show the issued PDF with "Send by email / WhatsApp" to the customer's own contact only. Receipts listed
  and viewable for that customer. Client-friendly banner text ("This is an updated version of quotation …").
- **Done when**: a walk-in customer leaves with an issued quotation in their inbox without staff leaving client mode,
  and nothing internal (cost, margin, notes, other customers) is sent to the client screen at any point.
- **Where**: `src/app/client/`, `src/modules/documents/client-safe.ts`, `src/modules/documents/service.ts`.

### 13. Document studio on phones
- **Why**: managers approve and send quotations from their phones.
- **Today**: works on a 390 px phone, but the header is crowded ("Number assigned when issued" wraps).
- **Build**: compact header on small screens (number and status as one chip, actions in one menu), then a pass over
  the editing panels with a real phone.
- **Done when**: the screen sweep (`pnpm test:e2e`) phone screenshots of the studio show no wrapping header and no
  sideways scroll.
- **Where**: `src/modules/documents/components/studio.tsx`.

### 20. Sales pipeline board
- **Why**: leads, chance to close and expected value are already recorded per client, but there's no single view of
  the pipeline.
- **Build**: a board of leads by stage (New, Talking, Quoted, Won, Lost), drag to move, weighted value per column,
  filter by owner; moving to Quoted links the quotation. Internal only (sales permissions).
- **Done when**: the sales team runs its weekly review from the board; stage changes are audited.
- **Where**: `src/modules/clients/`, `src/modules/dashboard/` (the weighted lead value tile exists).

### 21. Client portal accounts
- **Why**: long-running clients want one place for their quotations, invoices, receipts and project progress
  instead of separate links.
- **Today**: per-document share links and the requirements link.
- **Build**: invite a client contact to a portal (separate sign-in from staff, never the staff workspace) showing
  only that client's issued documents, payment status, milestones marked "Client delivery", and a way to open a
  support request. Uses only the client-safe data already used by share links.
- **Done when**: a client contact signs in and sees only their own company's records; a staff account can't sign in
  to the portal and vice versa.
- **Where**: new area beside `src/app/p/`; reuse `src/modules/documents/client-safe.ts`.

---

## Delivery and communication

### 7. Attachments on tickets
- **Why**: bug reports need screenshots; tasks need briefs.
- **Today**: the storage table can already link a file to a ticket; there are no screens for it.
- **Build**: attach files when opening a ticket and in replies (drag and drop, paste a screenshot), image previews,
  download for anyone who can see the ticket. Files can't be deleted once posted, only hidden by managers with a reason
  (audited).
- **Done when**: a pasted screenshot shows inline on the ticket timeline and someone without access to the project
  can't download it by URL.
- **Where**: `src/modules/work/`, `src/app/manage/tickets/[id]/`, `src/platform/storage/`.

### 8. Attachments in messages
- **Build**: files and images in channels with the same rules as item 7. In formal project channels attachments are
  permanent like the messages and included in the transcript export.
- **Done when**: an image posted in a project channel appears for every member and in the transcript.
- **Where**: `src/modules/messaging/`.

### 12. Working week and public holidays
- **Why**: daily report reminders, streaks and "who hasn't filed" assume only Friday is off. Saturday counts as a
  workday, and public holidays count as missed days.
- **Build**: Settings → Company: weekly days off (default Friday, optionally Saturday) and a holiday list (with
  "repeat every year" for fixed dates). Reminders, streaks, team reports and the dashboard use it.
- **Done when**: on a listed holiday nobody is reminded or marked as missing.
- **Where**: `src/modules/reports/`, `src/platform/lib/dates.ts`, `src/modules/settings/`.

### 14. Live messages
- **Why**: messages arrive within a few seconds today (the screen checks every 4 seconds while open). Live delivery
  feels instant and saves server work.
- **Build**: a push connection (Server-Sent Events or WebSockets) for messages, unread counts and notifications, with
  the current polling kept as the fallback. On Vercel this needs a hosted service (e.g. Ably or Pusher); on the VPS it
  can run in the app.
- **Done when**: a message appears on the other person's screen in under a second, and the screen still works when
  the live connection is blocked.
- **Where**: `src/modules/messaging/transport.ts` (built to be swapped).

### 19. Support targets (SLA)
- **Why**: support tickets should be answered within an agreed time.
- **Today**: tickets of kind Support are routed to a support owner and the first response time is recorded.
- **Build**: response and resolution targets per priority (company-wide, overridable per project/client), a due
  indicator on support tickets, warnings to the owner before a breach and to their manager after one, and a monthly
  "met / missed" figure per project.
- **Where**: `src/modules/work/`, `src/modules/dashboard/`.

### 22. WhatsApp Business messages
- **Why**: most Bangladeshi clients answer WhatsApp before email.
- **Today**: "Share on WhatsApp" opens WhatsApp with the message ready; a person presses send.
- **Build**: the WhatsApp Business Platform (Meta Cloud API) for approved message templates: document shared, invoice
  reminder (item 5), milestone delivered. Needs a verified business number and template approval by Meta. Delivery
  status shown on the document's history.
- **Where**: new channel beside email in `src/platform/mail/` and `src/modules/notifications/`.

### 23. GitHub / GitLab link
- **Build**: connect a project to a repository; a ticket reference (e.g. `P-2026-001-12`) in a commit or pull request
  links it on the ticket; a merged pull request can move the ticket to In review. Read-only access, per-project.
- **Where**: `src/modules/work/`, a webhook route under `src/app/api/`.

### 24. Installable app and push notifications
- **Build**: make BOS installable on phones (web app manifest, icons) and add browser push notifications for
  mentions, ticket assignments and approvals, respecting each person's notification preferences.
- **Done when**: on an Android phone BOS installs to the home screen and a mention arrives as a phone notification.

---

## People and finance

### 15. Leave and attendance
- **Build**: leave types and yearly allowances, requests with approval by the line manager or HR, a team calendar,
  balances; optional daily check-in. Days on approved leave don't count as missed daily reports (with item 12).
- **Where**: new module beside `src/modules/employees/`.

### 16. Monthly payroll
- **Today**: salary history per person (HR-only) and project-based payouts with dues.
- **Build**: a monthly run that lists everyone's salary, lets HR add bonuses and deductions, is approved by the CEO,
  then records the salary expenses in the ledger in one step and produces payslips (PDF) people can see on their own
  page.
- **Done when**: after approval the ledger shows one salary entry per person for the month and nobody can run the
  same month twice.
- **Where**: `src/modules/employees/` (compensation), `src/modules/finance/ledger.ts`, the document renderer.

### 17. Expense approvals
- **Today**: anyone with the "record entries" permission records an expense straight into the ledger.
- **Build**: staff submit expense claims (amount, category, project, receipt photo); approval by the project manager
  up to a limit and by Finance/CEO above it (limits set in Settings); approved claims become ledger entries and
  staff dues until paid.
- **Where**: `src/modules/finance/`.

### 18. Reports across currencies
- **Today**: every report shows one total per currency; nothing is converted.
- **Build**: an exchange-rate table (entered by Finance, or fetched daily), each entry keeps the rate on its date, and
  reports can show a combined BDT figure labelled as converted. The ledger itself stays in the original currency.
- **Where**: `src/platform/money/`, `src/modules/finance/queries.ts`, `src/modules/dashboard/`.

### 25. Bookkeeping and VAT reports
- **Build**: chart of accounts, double-entry journal generated from the ledger, VAT/withholding on invoices and
  bills, period close, and exports an external accountant can use. Large; decide first whether an accounting product
  (exported to monthly) is enough.

### 26. Purchases and company assets
- **Build**: purchase requests and orders with approval, suppliers, and an asset register (laptops, licences) with
  who holds what and renewal reminders.

---

## Testing still to add

- Two-step sign-in end to end (turn on, sign in with a code, use a backup code) in `e2e/`.
- A restore drill that restores the latest backup into a scratch database and checks the ledger integrity, run
  monthly by the backup container, with the result on Settings → System.
- Each feature above should come with unit tests for its rules (`tests/`), database tests for anything that must
  hold under concurrent use (`tests/integration/`), and its screens added to `e2e/screens.spec.ts`.

## Open decisions

- **Feature switches**: the company settings have an unused place for turning modules on and off. Either decide
  which modules should be switchable (and what switching off means for existing data), or remove it.
- **Bookkeeping**: build item 25, or keep BOS as the operational ledger and export to an accounting product?
- **Hosting**: the VPS with Docker is the tested setup. Moving to Vercel needs a managed database and storage, and
  live messages (item 14) need a hosted service there.

## Ground rules for whoever builds these

BOS has rules that keep its records trustworthy. Every new feature must follow them:

1. Every change goes through a service function that receives the signed-in person and checks a named permission on
   the server. Hiding a button is never the protection.
2. Every change writes an audit row in the same database transaction.
3. Finance entries, issued documents, audit rows, ticket history and formal channel messages are never updated or
   deleted (the database refuses). Corrections are new rows that point at the old ones.
4. Side effects in other areas (notifications, emails) go through the outbox, so a failure is retried, not lost.
5. Client-facing screens (`/client/*`, `/p/*`, a future portal) receive only data built for clients. Internal fields
   are removed on the server, never just hidden in the browser.
6. Money is stored as whole minor units (paisa, cents) with its currency. Dates without a time use the Dhaka calendar.
7. Screens are full width, work on a 390 px phone and in both themes, and use plain sentence-case wording. Error
   messages say what happened and how to fix it.
8. Before merging: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:int` and `pnpm test:e2e` pass.
