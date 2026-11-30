> Rota V2 amendment (22 September 2026): [rota-v2.md](./rota-v2.md) supersedes older department limits, disjoint grouping, per-lane fairness and generation persistence described below.

<!-- WatchSchedule spec set — v2 (cross-referenced & seam-verified). Document 2 of 6: frontend. Conforms to backend.md contracts. -->
# frontend.md — WatchSchedule Frontend Architecture

> Account security (6 November 2026): `/forgot-password` requests a neutral Supabase recovery email; `/reset-password` is a public auth route that waits for SDK initialization and verified `PASSWORD_RECOVERY` before showing recovery fields. Legacy root callbacks route there ahead of the ordinary gate. The implicit SDK flow alone consumes callback credentials. Settings Account shares password validation/forms, supports Supabase reauthentication, and uses Auth's current email (pending changes remain separate). Profile name and unique username remain in `profiles`, loaded and updated only by authenticated user ID. See [account-recovery.md](./account-recovery.md).

> **Purpose.** Complete specification of the WatchSchedule client application: a React + TypeScript single-page application served as static files from GitHub Pages at `app.watchschedule.com`. This tells Claude Code exactly what to build on the client — stack, routing, the auth->payment->onboarding gate, every screen, state management, tier behaviour, and the contract with the Supabase backend. Pair with `backend.md` (server side), `branding.md` (visual system — LOCKED palette), `fairness.md` and `schedule.md` (the engines). Where this document and `backend.md` disagree on a payload shape, **`backend.md` wins**.

---

## 1. Stack & Tooling

- **Framework:** React 18 + TypeScript (`strict: true`).
- **Build:** Vite.
- **Styling:** Tailwind CSS, themed entirely from `branding.md`. Every `--ws-*` token is declared in a global `tokens.css` AND mapped into `tailwind.config.js` (`theme.extend.colors / fontFamily / spacing / borderRadius`) so they are usable as utilities (`bg-ws-navy`, `text-ws-gold`, `border-ws-line`). **No raw hex values in components — ever.**
- **Routing:** React Router v6+, `BrowserRouter`. **GitHub Pages SPA caveat:** Pages has no server rewrite, so deep links 404. Ship the standard fix — a `404.html` that redirects into `index.html` preserving the path, plus the matching restore script in `index.html`. (`HashRouter` is an acceptable fallback only if the redirect proves fragile; prefer clean URLs.)
- **Supabase client:** `@supabase/supabase-js` v2 — one shared instance in `src/lib/supabase.ts`, initialised with project URL + anon key (public, injected at build).
- **Server state / data fetching:** TanStack Query (React Query) for all server data (crew, settings, schedule, fairness, subscription). Local UI state via hooks/context. **No Redux** — the app is small.
- **Forms:** React Hook Form + Zod (onboarding settings, crew edits).
- **Icons:** Lucide React (stroke 1.5, per `branding.md`).
- **Dates:** `date-fns` for display/navigation math only. **Authoritative schedule generation is server-side** — the client never computes the rota.

### Environment variables (Vite, build-time, public only)
```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
VITE_APP_URL=https://app.watchschedule.com
```
No secret keys in the frontend, ever. Stripe secret, Supabase service-role, and Claude API keys live only in Edge Functions (`backend.md`).

---

## 2. The Core Gate (Auth -> Payment -> Onboarding -> App)

The spine of the app. On every load (and on auth-state change) a top-level `<AuthGate>` resolves the user's state and routes them to exactly one place.

### Resolution sequence
1. **Get session** (`supabase.auth.getSession()`). No session -> `/login`.
2. **Session exists** -> fetch the user's profile row (see `backend.md` schema) carrying `payment_status`, `product_tier`, and onboarding progress.
3. **Branch on `payment_status`:**
   - unpaid -> `/payment-required`
   - active -> check onboarding.
4. **Branch on `onboarding_complete`:**
   - false -> `/onboarding` (resume at the correct step — section 5)
   - true -> `/dashboard`

```
                         +-------------+
   load / auth change -> | getSession  |
                         +------+------+
                    no session  |  session
                  +-------------+-------------+
                  v                           v
              /login                 fetch profile row
                                              |
                       payment_status=unpaid  |  active
                      +-----------------------+----------+
                      v                                  v
              /payment-required               onboarding_complete?
                      |                        +---------+--------+
             (Stripe checkout)          false  v                  v  true
                      |                   /onboarding         /dashboard
       webhook flips payment_status            |
                      +-------------------------+
                 (realtime/refetch -> re-resolve gate)
```

### Gate rules (non-negotiable)
- **The frontend never trusts itself for access control.** RLS in Supabase is the real gate (`backend.md`). Client routing is UX only — the database refuses another vessel's data regardless of what the client does.
- **`payment_status` is written only by the Stripe webhook**, server-side. After Stripe Checkout the client lands on `/payment-processing` and **waits via Supabase Realtime (or polls) for `payment_status` to flip**, then advances. The client never writes its own payment status.
- **`product_tier`** also arrives from Stripe via the webhook and is **read-only** on the client. It drives onboarding settings, scheduling lanes, and feature gating.

---

## 3. Route Map

| Path | Screen | Guard |
|---|---|---|
| `/login` | Auth (sign in / sign up) | Public; if already authed, resolve gate |
| `/payment-required` | Plan selection + Stripe checkout launch | Authed + unpaid |
| `/payment-processing` | "Confirming your subscription..." (realtime/poll) | Authed, returned from Stripe |
| `/onboarding` | 3-step wizard (single route, internal step state) | Authed + paid + not onboarded |
| `/dashboard` | Fairness + watch calendar + chatbot + regenerate | Authed + paid + onboarded |
| `/settings` | Crew management + watch settings + billing | Authed + paid + onboarded |
| `*` | Resolve gate | — |

Top-bar nav exposes **only Dashboard and Settings**. Payment and onboarding are flow states, not nav items.

---

## 4. Screens — Detailed Specs

### 4.1 `/login` — Authentication
- Supabase Auth: email/password at minimum (`signInWithPassword` / `signUp`); OAuth providers (e.g. Google) via `signInWithOAuth` if configured. The brief calls this "simple Supabase OAuth to log in / sign up."
- Visual: full-bleed yacht/bridge-at-night photo with navy overlay (`branding.md`), centred card with logo, form, single primary CTA, sign-in/sign-up toggle.
- On success -> `<AuthGate>` resolves and routes onward.
- Errors in the interface voice ("That email is already registered. Sign in instead." — never raw codes).

### 4.2 `/payment-required` — Plan Selection
- Shown to authenticated users without an active subscription.
- Three tiers (from the marketing site / `branding.md`):
  - **Solo Watch** — EUR 39/mo (EUR 390/yr)
  - **Dual Watch** — EUR 99/mo (EUR 990/yr) — *Most Popular*
  - **Triple Watch** — EUR 199/mo (EUR 1990/yr)
  - Annual toggle (two months free). Copy: billed per watch structure the vessel runs.
- Each card has a "Start [tier]" primary button. Clicking calls the **`create-checkout-session`** Edge Function with `{ tier, interval }`, receives a Stripe Checkout URL, and redirects (`window.location.href = checkoutUrl`).
- The selected tier is encoded in the Checkout session metadata so the webhook writes the correct `product_tier`.

### 4.3 `/payment-processing` — Confirmation Wait
- Stripe `success_url` returns here.
- Calm "Confirming your subscription..." state.
- Subscribe to the profile row via **Supabase Realtime** (poll every ~2s as fallback) until `payment_status -> active`, then route to `/onboarding`.
- ~60s timeout -> friendly "still processing, refresh shortly / contact support" (never claim failure; the webhook may be delayed).
- Stripe `cancel_url` -> back to `/payment-required`, non-judgemental note.

### 4.4 `/onboarding` — The 3-Step Wizard
One route, internal stepper, progress persisted to the backend so refresh resumes (section 5). Progress header: **1 Crew · 2 Settings · 3 Generate**. Each step validates before advancing. Gated to paid, non-onboarded users.

> **Settings parity (important):** the settings rendered in **Step 2 are exactly the same settings shown on the `/settings` page** — one shared schema, one shared `WatchSettingsForm` component, rendered in both places. Build it once.

#### Step 1 — Build the crew list
- Two input paths (captain picks either):
  - **(a) Snap/upload crew list image** -> upload to a Supabase Storage bucket -> call **`parse-crew-list`** (OCR + position/department detection, `backend.md`). Returns `[{ name, position, department }]`.
  - **(b) Manual entry** -> repeatable rows: name + position. Entering a position auto-detects department (shared classification with the OCR path; client maps known positions -> departments with server confirmation). Captain can override.
- Both paths converge on an **editable review table** (name, position, department dropdown). Add / edit / remove rows before saving. **Nothing is trusted blindly — the captain confirms.**
- Departments: **Deck, Interior, Engineering, Officer** (the four watch-eligible departments referenced by the watch modes). A "Command/Captain" role may exist in the list but is typically not in a watch pool — eligibility is controlled per-member (section 4.6).
- On confirm -> persist crew to `crew_members` (RLS-scoped to this vessel). Advance to Step 2.

#### Step 2 — Watch settings (tier-specific) — SHARED WITH /settings
Render the shared `WatchSettingsForm`. Available controls depend on `product_tier`:

- **Solo Watch:** one watch lane. The watch pool is **every crew member toggled eligible, regardless of department** — there is no department selection. One person per day.
- **Dual Watch:** up to two concurrent lanes per day. The captain **selects 1–2 departments** (B5 — floor of 1) on watch, chosen from **{ Deck, Engineering, Officer, Interior }**. Each selected department is its own lane with its own rotation and its own fairness ledger.
- **Triple Watch:** up to three concurrent lanes per day. The captain **selects 1–3 departments** from the same set. Same per-lane rotation + per-lane fairness as Dual.
- **Department count & combinations (B2 item 6 + B5):** the picker allows **every** valid combination of the four departments, at **1..N by tier (floor of 1)** — Dual = any 1 or 2; Triple = any 1, 2, or 3 (B5 relaxed the original exactly-N). The count rule (floor 1, max N selected departments) is enforced by the Zod schema + the DB CHECK, never the engine.
- **Watch Groups (C4) — combine departments into a shared lane.** Below the department toggles, a **"Watch lanes"** group builder lets the captain assign each selected department to a **Lane** (a per-department lane selector); departments sharing a lane are **pooled into one combined rotation** (e.g. *Deck & Engineering* as a single lane). Default = each department its own lane (**groups-of-one** = today's behaviour; existing vessels render unchanged). Disjointness is structural (each department is in exactly one lane via the selector) and DB-enforced (`lane_departments` `unique(vessel_id, department)`). A live summary shows the resulting lanes. On save, the form reconciles desired groups (department-sets) against active lanes (carry unchanged / new lane for changed → **resets to even at formation, honestly** / retire+free the rest). A department in no lane simply isn't on watch (partial coverage). Persisted to `watch_lanes` + `lane_departments` (client-RW).
- **Vessel name (B2 item 1):** the form opens with an editable **vessel name** field, persisted to `vessels.name` (owner-scoped RLS; no migration). It is surfaced here **and** on `/settings` (one shared form), flows to the top bar, and feeds shared exports.

**Universal settings (all tiers):**
- **Generation window (26 October 2026)** — *how much* to generate, in whichever shape the captain thinks in, **capped at ~3 months** in every shape (`schedule.md` §5.1). A mode selector offers:
  - **Weeks** (`weeks`, default) — the original rolling horizon, 1–13 weeks forward, plus the schedule start date and the **"Suggest fairest horizon"** action (which compares 1–13 weeks, so it is shown **only** in this mode).
  - **Month** (`month`) — a single month picker; the form fills the concrete 1st and last day for the engine.
  - **Date range** (`range`) — explicit start and end dates.
  - The panel always shows the **effective range** it will generate ("Generates Mon 26 Oct – Sat 31 Oct · 6 days"), because a window that has already begun is clamped to today — picking the current month late in it is a short run, not a rewrite of days already stood. The collapsed summary chip reads `8 weeks`, `Nov 2026` or `26 Oct – 14 Nov` accordingly.
  - Validation mirrors the DB check: end on or after start, span ≤ 91 days, and the window must not have already passed (end ≥ today). A window that **starts** in the future is allowed — planning next month in advance is a supported use.
- **Schedule start date / watch start day.**
- **Advanced rotation anchors** — collapsed by default, with a **"?" help tooltip** (B2 item 2; keyboard-focusable + hover, `prefers-reduced-motion` respected) explaining that anchors only set the rotation's starting crew member on a brand-new schedule before any history exists; once schedules have been generated, fairness takes over and anchors no longer apply, so most vessels leave them at default.
- Weekday vs weekend handling is **enforced by the engine** (Mon–Fri and Sat–Sun are separate rotations — `schedule.md`); surface only the user-tunable parts (e.g. whether weekends are scheduled at all, rotation start point).
- **Weekend coverage (B6 — `weekend_structure`):** a control offering *one person per day* (`per_day`, default), *one person covers Sat+Sun* (`sat_sun_block`), or *one person covers Fri+Sat+Sun* (`fri_sat_sun_block`). **Shown ONLY when `include_weekends` is on** (block modes are moot without weekends). It's a scheduling-structure choice — the calendar then shows the same crew across the block days (assignments are still stored per day), and fairness counts each covered day (scoring unchanged).
  - Like every setting, it reaches the engine **only on the next generation** — saving alone never rewrites the live schedule. The captain therefore needs an affordance that saves **and** regenerates in one action (§4.6) and, failing that, a dashboard prompt that the saved configuration has not been applied yet (§4.5). Without both, a captain who changes the coverage mode sees an unchanged rota and reads it as the setting being ignored.
- The precise settings schema is defined alongside `schedule.md`; this form binds controls to it and validates with Zod.

On confirm -> persist to `watch_settings`. Advance to Step 3.

#### Step 3 — Generate
- Primary action: one prominent **"Generate watch schedule"** button.
- **Past-schedule upload — Dual & Triple only:** an optional uploader above the button. Uploading previous schedules (image/file) calls **`parse-past-schedule` / `seed-fairness`** (`backend.md` + `fairness.md`): it extracts who has already stood watch, computes each crew member's starting fairness ledger **per lane/department**, and seeds the persistent fairness state so the first generated rota is fairness-aware rather than cold.
  - **Solo does NOT see this uploader.**
  - Copy: "Upload past schedules so the first rotation accounts for who's already stood watch."
- Pressing Generate calls **`generate-schedule`** (`schedule.md`), which writes the schedule + fairness scores to the database.
- "Generating" state per `branding.md` (calm computing state + skeleton grid).
- On success -> mark `onboarding_complete = true` (server-side, as part of the generate flow) -> route to `/dashboard`.

### 4.5 `/dashboard` — The Product
Top bar (`branding.md`), then two primary regions plus actions.

> **Export matrix (additions A1 + B3).** Both product surfaces export read-only over already-displayed data — no recompute, no backend service, no secret:
>
> | Surface | WhatsApp / clipboard | PDF | Print |
> |---|---|---|---|
> | Schedule (calendar) | ✅ A1 | ✅ B3 | ✅ B3 |
> | Fairness (per-crew balance) | ✅ B3 | ✅ B3 | ✅ B3 |
>
> PDF + Print both use the **browser print pipeline** (a print stylesheet + light-themed print documents portaled to `<body>`), not a document service or a new dependency: "Download PDF" prompts the browser's *Save as PDF*; "Print" goes to a printer. The print documents are authored **light and on-brand** from a dedicated `--ws-print-*` token palette (white paper, navy ink, gold accent) so paper gets a clean captain-ready sheet, never the dark screen UI. WhatsApp/clipboard stays the A1 copy-to-text pattern (no WhatsApp API).

- **Fairness panel.** One **fairness score chip per crew member** (mono %, gauge bar coloured by the fairness scale). Grouping reflects the tier's fairness scope:
  - **Solo** -> single ungrouped list (one shared pool).
  - **Dual** -> grouped by the two selected department lanes.
  - **Triple** -> grouped by the three selected department lanes.
  - Clicking a member expands a breakdown (total watches, weekends, Fridays, last-on-watch, consecutive exposure) — the same data the chatbot uses. See `fairness.md`.
  - **Export trio (B3):** the panel header carries **WhatsApp** (plain-text fairness summary — crew + score + key counts, grouped like the panel), **PDF**, and **Print**. Read-only over the displayed `fairness_ledger`.
- **Watch calendar.** Calendar view of the generated schedule, **toggleable Week / Month** (segmented control).
  - Lanes depend on tier and selection: Solo -> one lane; Dual -> 1–2 department lanes; Triple -> 1–3 department lanes (B5: floor of 1).
  - Cells show the assigned crew member as **first name + surname initial** — `Alexander.T` (B2 item 3; mono, parsed from `crew_members.full_name`). Long names truncate with ellipsis inside the cell; the hover title still shows the **full name + position**.
  - **Friday cells** and **weekend cells** visually distinguished per `branding.md` (Friday = higher-weight marker; Sat/Sun = separate-rotation background).
  - **Charter (paused) dates** (B7) render a distinct **"Paused"** cell (title: *"Charter · resumes {end+1}"*) sourced from booked `charter_periods` — visually separate from a `no_eligible_crew` gap (`⚠`). Legend includes a Paused entry.
  - **Manual override** (26 October 2026, [manual-override.md](./manual-override.md)) — every cell of the **current** schedule's own days is a button: clicking it opens `AssignmentEditor`, which lists the crew with the rules each would break (server-computed by `override-assignment`; the client holds no rota rules) and applies the change once **each** broken rule is individually ticked. A hand-changed cell carries a gold inset ring and a "changed by hand" hover note, with a legend entry. Days before a planned-ahead start, charter-paused days and unscheduled days are not editable. The dialog states plainly that fairness updates immediately and that regenerating replaces manual changes.
  - **Fixed watches** (27 October 2026, [fixed-watches.md](./fixed-watches.md)) — set in **Settings → Watch configuration → Advanced** (`FixedWatches.tsx`), not on the calendar: a pin is an input to generation, not an edit of it. The captain picks a crew member, a lane and a date; the panel shows each pin's server-evaluated status (`generate-schedule` with `preview_pins`) — the block it covers, whether it will be applied, and anything it breaks — and ticking a rule records consent in `watch_pins.acknowledged`. The client evaluates **no** rules and renders only what the server returned. `RegenerateButton` presents the pins falling inside the window before the captain commits, and stays disabled while any still needs consent, because generation would refuse.
  - Week view: 7-day detailed grid. Month view: compact, active week highlighted.
- **Actions:**
  - **Regenerate schedule** — calls `generate-schedule` again, recomputing from current crew + settings + the **up-to-date persistent fairness ledger** (regeneration stays fair, never random). Confirm dialog if a schedule already exists ("Regenerate from today forward?"). Show generating state.
  - **Chatbot (Claude)** — docked panel/modal where the user asks natural-language questions about the schedule: *"Why is Alex on watch on Friday?"*, *"Who has the most weekends this month?"*, *"Is the rotation fair?"*. Calls **`schedule-chat`** (`backend.md`), which holds the schedule + fairness data as context and answers via Claude (key server-side only). Render per `branding.md`; cite schedule data in mono. **Assistant replies are rendered as markdown** (B2 item 4) — headings, lists, emphasis, and inline `code` (the cited dates/initials/scores, kept mono/gold) — via `react-markdown`, plus `remark-gfm` so tables render as tables (28 Nov 2026 — the two dependencies added since the freeze; `remark-gfm` only extends the markdown parser and adds no HTML path). It builds a React element tree with **no raw-HTML passthrough** (no `rehype-raw`, no `dangerouslySetInnerHTML`) and the default url-transform strips dangerous link protocols, so there is **no HTML-injection / XSS path**.
  - **Copy for WhatsApp** (additions.md A1) — a one-tap action beside Regenerate that formats the **current** schedule into day-keyed plain text and writes it to the clipboard (with a success confirmation; falls back to a selectable text area if the clipboard API is blocked). Pure client-side presentation over the assignments + crew already read for the dashboard — no backend call, recomputes no fairness. Format: a header line (vessel + date range), then one line per scheduled day — Solo `Mon 6 — Tom`; Dual/Triple grouped with lane labels `Mon 6 — Deck: Tom | Interior: Luke`. Plain text only (no markdown/emoji).
  - **Download PDF / Print** (B3) — schedule export actions on the calendar surface. Both render the **current** schedule (vessel name + date range + tier; one column per active lane; Friday gold-accented + bold, weekend rows sand-tinted; gap legend) through the light print document and the browser print pipeline. Read-only over the already-read assignments — recomputes nothing.
  - **Schedule history** (additions.md A2) — a read-only "History" action that opens a list of past **generated** schedules for the vessel (ordered by `generated_at`, most recent first, with a derived version index `v1, v2, …` and the current one marked). Each entry is openable read-only to view that version's assignments (the historical `watch_assignments` persist intact — regeneration flips `is_current=false`, never deletes). Reads via the existing SELECT-only vessel-scoped RLS — **no schema change, no new policy, no approval/lock lifecycle** (the audit confirmed none exists; schedules are generated, not approved). **No** editing, regenerate-from-history, or revert/restore.
- **Edge states:** no schedule yet (shouldn't happen post-onboarding) -> invite generation.
- **A current schedule that has not started yet** (26 October 2026 — possible once a window may be planned ahead, `schedule.md` §5.1). This is a planned state, **not** an error, and must read differently from an *expired* schedule:
  - Only an ended window raises a notice: "Current schedule covered `<range>` — regenerate to cover today." A future window raises **none** (28 November 2026 — the "Watch schedule starts `<date>` — N days away" banner was removed at the owner's request; the calendar itself shows the earlier rota up to the start date).
  - **The superseded rota stays on the calendar.** The previous schedule's rows persist (`is_current = false`), so the dashboard shows them for dates the planned window does not cover. Planning December in October must never blank out November's rota. See **§4.5a** — this is one case of the general rule, not a special case of its own.

#### §4.5b Views and full names (30 November 2026)

The calendar shows **full names** and has a **View as** switch: Month, Week, List and By crew. Month and Week are editable; List and By crew are read-only. A phone's month grid shows first names. See [print-and-export.md](print-and-export.md) §1. These are arrangements of the same canonical rota (§4.5a); none of them re-derives one.

#### §4.5a The calendar reads every generation, not just the current one (24 November 2026)

Regeneration **never deletes** the rota it replaces: `publish_rota` flips `is_current = false` and inserts a new `schedules` row, leaving the superseded row's `watch_assignments` intact. Those watches were stood, they still count towards fairness (`canonicalHistory` replays them), and the captain must still be able to see them.

So the dashboard reads the **canonical union of all schedule versions**, resolved by one winner per date, and not the current schedule alone. `useDashboardData` fetches every `schedules` row and every `watch_assignments` row for the vessel (paged past the row cap) and resolves them through `app/src/lib/canonicalRota.ts`.

**The winner rule is the engine's rule, verbatim** — the newest generation that **actually covers** the date (`supabase/functions/_shared/rota_v2.ts` → `canonicalHistory`). This is a **seam**: the two implementations must stay equivalent, or the calendar and the fairness scores will disagree about the same day. A date no generation covers is owned by nobody.

Narrowing a window therefore re-plans only the days inside it: regenerate 5–15 November over a 1–30 November schedule and 16–30 November keep the older generation's plan, on the calendar and on the ledger alike (`schedule.md` §7.2).

Three ways the previous, current-schedule-only read lost history, all fixed by this:

1. **Generating from today.** A window starting today is not "planned ahead", so the interim backfill never fired and every earlier day in the month vanished.
2. **More than one prior generation.** Only the single schedule covering today was ever loaded, so a vessel with Sept/Oct/Nov schedules showed November at best.
3. **Reconfigured lanes.** `save_watch_configuration` mints a **new lane uuid** when a lane is added and deactivates removed ones, so a pre-reconfiguration schedule references lane ids the live rota no longer has. Matching on lane id alone dropped that history silently.

For (3) a historical assignment is placed by **lane position** recorded in its own version's snapshot when its lane id is no longer live, so the watchkeeper still appears in the right row. A row that matches its lane id outright always wins the lane-day; history whose position no longer exists is dropped rather than misfiled. Exact per-version viewing remains the job of Schedule History (A2).

**History is read-only.** Only the current schedule's own days stay clickable — the `editable` gate in `WatchCalendar` is unchanged, and `override-assignment` still refuses anything outside the current schedule (`docs/manual-override.md`).

**Exports are not affected.** `scheduledDates()` stays scoped to the current schedule, because a WhatsApp paste or a printed rota is the rota in force, not the vessel's whole history.

- **Upload past watches** (24 November 2026) — a control to the **left of Regenerate** opening a dialog with two routes: type watches in (a crew picker and a date per row) or upload a CSV with a downloadable template. The picker lists **every** crew member, eligible or not, so a departed colleague's watches can still be credited. The client holds no parsing or matching rules: it posts raw rows or raw CSV text to `import-watch-history` and renders what comes back, including unmatched names and per-line file errors. On success the dashboard query is invalidated and the fairness toast fires. See `history-import.md`.

- **Unapplied-change banner.** Settings and crew edits only reach the schedule on generation, so the dashboard must say when the live schedule is behind the saved configuration. One gentle banner covers both sources, each detected by comparing a timestamp against `schedules.generated_at` for the current schedule:
  - **Crew** — the newest `crew_members.updated_at`; copy "Crew has changed since the last generation — regenerate to update the schedule."
  - **Watch configuration** — `watch_settings.updated_at` (every save through `save_watch_configuration` rewrites that row, so lane/department/horizon/weekend-structure changes are all covered); copy "Watch settings have changed since the last generation — …".
  - Both at once -> "Crew and watch settings have changed since the last generation — …".
  - **Dismissal is independent per source:** crew via `vessels.crew_change_warning_dismissed_at`, configuration via `vessels.settings_change_warning_dismissed_at` (`backend.md` §2). Dismissing the banner stamps only the sources currently showing, so a later change of the other kind still surfaces it. A newer change of the same kind re-surfaces it (its timestamp beats the dismissal), and regenerating clears it naturally (the new `generated_at` is newest).

### 4.6 `/settings` — Crew & Watch Management
The captain's control surface. Sections:

- **Crew management (CRUD):**
  - List all crew (name, position, department, eligibility).
  - **Add** (name + position -> auto department, override allowed).
  - **Edit** (name, position, department, **available-from date**).
  - **Available from (C1):** each crew member shows an **"Available from {date}"** line and an **optional, editable** date in the row editor. It is set **automatically** on add (DB default = insertion date, every path — OCR onboarding, settings-upload OCR, manual), so the captain **enters nothing**; they *may* correct it (e.g. someone who joined before setup) but are never required to. Additive groundwork — nothing behaves differently until C2 makes fairness consume it. Tokens only, unobtrusive.
  - **Delete** (destructive button per `branding.md`; confirm).
  - **"Not eligible for watch" toggle** per member, with an optional reason (leave, sickness, role exemption, training/junior). Ineligible crew are excluded from the next generation's watch pool but stay in the list. Marked visually (status dot + label).
  - **Crew leave (C3) — the dated mechanism, alongside the toggle.** A **Leave** section (`LeaveManager`, client-RW vessel-scoped) books **dated** per-crew leave (add / cancel-soft / restore / delete). On booked leave days a crew member isn't scheduled **and** those days drop out of their fairness denominator — **standing preserved** (a few days off don't reset or count against their service). **Composition with the toggle:** the eligibility toggle is the **blanket** "off the watch bill for the whole next generation" (all dates); leave is the **dated-period** exclusion (specific dates). Both just remove the crew from the relevant eligible pools; a candidate must be *eligible* AND *not on leave that date*. The dashboard calendar marks days with crew on leave distinctly (a "🌙 N" away indicator in the week header, with a tooltip) — separate from a charter-Paused cell and from a no-eligible-crew gap.
  - Make the timing explicit: "Changes apply when you regenerate the schedule."
  - **Upload / photo (B2 item 5):** an "Upload / photo" action opens a modal that re-mounts the **same proven crew-OCR flow** as onboarding Step 1 — upload an image **or take a photo** (`capture`), the existing **`parse-crew-list`** Edge Function (Claude OCR) returns candidates, an **editable review table** lets the captain correct rows, and confirm **appends** them to the vessel's `crew_members` (RLS-scoped). No new backend, no new function — a second mount of an existing capability.
- **Watch settings:** the **same shared `WatchSettingsForm`** from onboarding Step 2 — the editable **vessel name** (B2 item 1) + tier-specific lanes/department selection + generation horizon + start date. Editing does not auto-regenerate; offer a "Save & regenerate" affordance, otherwise the captain regenerates from the dashboard.
  - **"Save & regenerate" is a submit of the form, never a bare regenerate.** It persists the current form values through `save_watch_configuration` and calls `generate-schedule` **only after that save succeeds**; a failed save (or failed validation) must regenerate nothing. A regenerate control that does not submit the form is forbidden here: the form stays editable, so it would silently discard the captain's pending edit and regenerate the previously saved values — indistinguishable, on the dashboard, from the engine ignoring the setting.
  - The plain **"Save settings"** submit remains available as the secondary action (save without regenerating), and the form is the single owner of both submits so neither can run on unsaved state. A standalone regenerate action on this page is allowed only for the already-saved case and must be labelled as a regenerate ("Regenerate now"), never as a save.
  - **Upgrade reconciliation prompt (B4):** if `product_tier` (gate truth) is ahead of `watch_settings.tier` — i.e. the captain has upgraded but not yet re-configured — a **soft, non-blocking** banner appears above this section ("Your plan is now *dual* — choose your 2 watch departments below and save to finish the upgrade; your current schedule keeps working until you do"). It is **not** a gate: `onboarding_complete` is untouched, the old lane/schedule keeps working, and saving the form rebuilds the new-tier lanes and retires the old one (`active=false`, never deleted). The banner clears when `watch_settings.tier` catches up.
- **Charters (B7 — Charter Mode):** a `CharterManager` section to **add / cancel / restore / delete** charter periods (`charter_periods`, **client-RW vessel-scoped** — captain config). A booked charter **pauses** the rotation for its date range; the schedule resumes from the correct crew afterward (fairness preserved — no burden accrues while paused). **Soft-cancel** (`status='cancelled'`) keeps history but doesn't affect generation. Changes apply on the next regeneration; booked charters show on the dashboard calendar as **Paused**.
- **Subscription / account:** current tier, **"Manage billing"** → **`create-billing-portal-session`** (the full Stripe portal — payment-method update, invoice history, cancellation, enabled in B4), and **"Upgrade plan"** (B4) → tier comparison at the B1 prices (€39 / €99 / €199) → confirm → **`upgrade-subscription`** (sends only the target tier; never writes `product_tier`) → watch the profile via **Realtime + poll + calm timeout** (the PaymentProcessing pattern, on `product_tier`) until the webhook flips the tier → the reconciliation prompt above takes over. Upgrades only (Solo→Dual→Triple); a proration-charge failure surfaces as `past_due` on the same wait surface. Sign out also here.

---

## 5. Onboarding Resumption & Progress Persistence
- Current step + partial progress persisted server-side (`profiles.onboarding_step` or equivalent, plus existence of crew/settings/schedule rows). On reload mid-onboarding, resume at the furthest completed step:
  - Crew saved, no settings -> Step 2.
  - Settings saved, no schedule -> Step 3.
- Keeps the gate deterministic and prevents refresh from losing progress.

---

## 6. Data Contracts (client <-> server)
Two channels:

1. **Direct table reads/writes via `supabase-js`**, governed by RLS: crew list, settings, reading the generated schedule + fairness rows. The client **reads** schedule/fairness; it does not compute them.
2. **Edge Function calls** (`supabase.functions.invoke(name, { body })`, JWT passed automatically) for anything privileged/compute-heavy:
   - `create-checkout-session` — start Stripe checkout for a tier.
   - `create-billing-portal-session` — open Stripe customer portal.
   - `parse-crew-list` — OCR + classify an uploaded crew list image.
   - `parse-past-schedule` / `seed-fairness` — seed fairness from uploaded past schedules (Dual/Triple).
   - `generate-schedule` — generate/regenerate the watch schedule + fairness scores.
   - `schedule-chat` — Claude-powered Q&A over the schedule.
   - (The Stripe `stripe-webhook` function is server-to-server; never called by the client.)

**Exact request/response shapes live in `backend.md`** — the frontend conforms to those.

---

## 7. Component Architecture (suggested structure)
```
src/
  lib/
    supabase.ts            # client init
    queryClient.ts         # React Query
    api/                   # typed wrappers around edge-function invokes
  auth/
    AuthGate.tsx           # session + profile resolution, routing
    useSession.ts
    useProfile.ts          # payment_status, product_tier, onboarding state
  routes/
    Login.tsx
    PaymentRequired.tsx
    PaymentProcessing.tsx
    Onboarding/
      Onboarding.tsx       # stepper shell
      StepCrew.tsx
      StepSettings.tsx     # renders shared WatchSettingsForm
      StepGenerate.tsx     # past-schedule uploader (Dual/Triple) + generate
    Dashboard/
      Dashboard.tsx
      FairnessPanel.tsx
      FairnessChip.tsx
      WatchCalendar.tsx    # week/month toggle, tier lanes
      RegenerateButton.tsx
      ScheduleChat.tsx     # Claude chatbot panel
    Settings/
      Settings.tsx
      CrewManager.tsx
      CrewRow.tsx
      WatchSettingsForm.tsx  # SHARED with onboarding Step 2
  components/
    ui/                    # Button, Card, Input, Select, StatusDot, Eyebrow, GaugeBar, Modal, Tooltip, SegmentedControl
    layout/
      TopBar.tsx
      AppShell.tsx
  styles/
    tokens.css             # all --ws-* custom properties (from branding.md)
    index.css
  types/
    db.ts                  # generated Supabase row types
    domain.ts              # CrewMember, WatchSettings, ScheduleEntry, FairnessScore, ProductTier, Department
```

- Generate types from the schema: `supabase gen types typescript` -> `types/db.ts`.
- `ProductTier = 'solo' | 'dual' | 'triple'`. `Department = 'deck' | 'interior' | 'engineering' | 'officer'`.
- Use `ProductTier` and the selected-departments setting to drive lanes, fairness grouping, and the past-schedule uploader.

---

## 8. Tier-Gating Rules (client-side UX, enforced server-side)
| Capability | Solo | Dual | Triple |
|---|---|---|---|
| Watch lane(s) | 1 (all eligible crew, no dept) | up to 2 (captain-selected depts) | up to 3 (captain-selected depts) |
| Department selection in settings | — | choose 1–2 of {Deck, Eng, Officer, Interior} (B5: floor 1) | choose 1–3 of the same (B5: floor 1) |
| Per-lane / per-department fairness ledgers | single pool | per selected dept | per selected dept |
| Past-schedule upload (fairness seeding) in Step 3 | — | yes | yes |
| Fairness grouping on dashboard | single list | by lane | by department |
| Coverage analytics | — | basic | yes |

The client hides/shows by tier, but the **server independently enforces** it (a Solo vessel calling a Triple-only capability must be rejected by the Edge Function / RLS). Client hiding is never security.

---

## 9. Hosting & Deployment (GitHub Pages)
- `vite build` -> static `dist/` -> GitHub Pages, custom domain `app.watchschedule.com` (CNAME).
- **SPA routing fix** (404 -> index redirect) as in section 1.
- Build-time env injects the public anon key only.
- All dynamic/privileged behaviour is in Supabase Edge Functions (`backend.md`), called over HTTPS — fully compatible with Pages serving static files.
- Set Supabase Auth **redirect URLs** and Stripe **success/cancel URLs** to the `app.watchschedule.com` origin.

---

## 10. What the Frontend Must NOT Do (guardrails)
- **Never** compute the watch schedule or fairness scores client-side — those are server engines (`schedule.md`, `fairness.md`). The client displays results.
- **Never** write `payment_status` or `product_tier` from the client — webhook-only.
- **Never** hold the Stripe secret key, Supabase service-role key, or Claude API key — anon key only.
- **Never** treat client-side route guards as security — they are UX; RLS is the gate.
- **Never** hardcode colours/fonts — use `branding.md` tokens via the Tailwind theme.

---

## 11. Build Order (frontend internal)
1. Scaffold (Vite + TS + Tailwind + `tokens.css` from `branding.md`), Supabase client, React Query, Router with Pages 404 fix.
2. UI primitives (`components/ui`) per `branding.md`.
3. `AuthGate` + session/profile resolution + route map (mock profile states first).
4. `/login`.
5. `/payment-required` + `/payment-processing` (wire to `create-checkout-session` once `backend.md` exists).
6. `/onboarding` (Crew -> shared Settings form -> Generate, with Dual/Triple past-schedule uploader).
7. `/dashboard` (FairnessPanel + WatchCalendar week/month + Regenerate + ScheduleChat).
8. `/settings` (CrewManager + the SAME WatchSettingsForm + billing portal link).
9. Polish: empty/edge/error states, reduced-motion, accessibility pass, responsive (iPad portrait).

> The frontend is the instrument's screen. The intelligence lives on the server. Keep this layer thin, typed, fast, and faithful to `branding.md`.
