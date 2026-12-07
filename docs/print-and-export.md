# Views, print formats and calendar export — approved 30 November 2026

Captain feedback, forwarded on 29 November 2026:

> "How do I print as a calendar and not a list?" · "Can we make sure the print out has our branding on it too" · "He transferred all the data onto his own calendar because he didn't like the format … the crew names were just letters" · "Think we need to offer a couple of view formats" · "Export it in a format that could be imported into a Windows/Apple calendar."

Owner decisions:
1. Choose the print format: calendar, list, and so on.
2. Watch Schedule branding, kept subtle.
3. Full names on the print-out and in the calendar.
4. A few views, behind a "View as" switch.
5. Export to Apple, Outlook and Google Calendar.

A phone's month grid shows first names, and the full name is one tap away. The live subscription link is wanted. The calendar print is landscape, one month per page.

Each change shipped as its own PR, live before the next merged.

Everything here is **arrangement and formatting of the canonical rota the calendar already shows**: the assignments `useDashboardData` resolves under the per-date winner rule. Nothing computes or re-derives a rota.

## 1. Full names and "View as" (PR 1)

- **Full names in the calendar** (`WatchCalendar.tsx`). Cells show `crew_members.full_name` and wrap rather than truncate.
  - The month grid on a phone has roughly 39px per day, so below `sm` it shows the **first name** at 9px. Tapping the day opens it, which names the person in full.
  - The leave marker follows the same rule.
  - `shortName` ("Firstname.X") is no longer used on the calendar.
- **View as** — a four-way switch in the calendar header:
  - **Month:** the grid, editable as before.
  - **Week:** seven columns from `sm` up, with the days stacked on a phone; full names and per-lane labels; editable.
  - **List:** one row per rostered day, with charter pauses and gaps named. Read-only.
  - **By crew:** each watch-keeping crew member with their watches and leave for the month. Read-only.
- **The choice is remembered** per browser (`localStorage` key `ws.rotaView`). Storage failing is never an error; the view then lasts for the visit.
- **Navigation:** Previous / Today / Next step by a week in Week and by a month otherwise.
  - Switching view keeps the date on screen.
  - A week that straddles two months belongs to the month of its **Thursday**, as ISO weeks do.
- **Shared arrangement** — `rotaViews.ts` (`listRows`, `crewRows`, `datesBetween`, `firstName`). It is pure and props-only, and is reused by the print formats so the screen and the paper cannot disagree about a day.

## 2. Print formats and subtle branding (PR 2)

- **The print dialog chooses a format** (`PrintScheduleDialog.tsx`):
  - **Calendar** (default): a month grid per page, printed **A4 landscape**, with full names; Friday, weekend, charter pauses, leave starts and gaps are marked.
  - **List:** the existing table, one row per day.
  - **By crew:** one block per person, never split across a page, so each crew member can be handed their own watches.
- **Period:** a month, or a **date range** of at most three months (92 days). A range prints one calendar page per month it touches, and days outside the range are left blank.
- **Landscape is scoped to the Calendar print.** It is set by an inline `@page { size: A4 landscape }` that exists only while that document is mounted, so List, By crew and the fairness print stay portrait.
- **Branding, kept subtle** (owner decision 2):
  - the Watch Schedule mark (`public/watch-schedule-icon.png`, ~3.5mm, muted) with the words "Watch Schedule" in the header corner;
  - a footer reading "Made with Watch Schedule · watchschedule.com · generated …".
  - It appears on every print, the fairness report included. The vessel name stays the headline.
- **Same data as the screen:** the formats read `rotaViews.ts` and the canonical assignments, the same source as the screen views. Printing re-derives nothing. "Save as PDF" is still chosen in the browser's own print dialog.

## 3. Add to calendar: Apple, Outlook, Google (PR 3)

- **One file format serves all three.** Apple Calendar, Outlook and Google Calendar import an iCalendar (`.ics`, RFC 5545) file, so this is one export. The dialog gives a line of instructions per app:
  - **Apple:** open the file; on an iPhone, "Add All".
  - **Outlook:** open the file, or Add calendar → Upload from file.
  - **Google:** on a computer, Settings → Import & export → Import.
- **"Add to calendar…"** sits in the dashboard's ⋯ menu, beside Print. It offers:
  - **Whose watches:** the whole vessel, or one crew member's own;
  - **Period:** a month, or a date range of up to a year;
  - **Include charter pauses:** each charter as one all-day "Charter · label (rotation paused)" event.
- **Every watch is an all-day event.**
  - The vessel file uses "Watch · Full Name (Lane)", with the lane shown only on multi-lane vessels.
  - A personal file uses "On watch · Lane"; the calendar is named after the person and the vessel.
  - Events are `TRANSP:TRANSPARENT`, so a watch doesn't mark the day as busy.
- **Stable identifiers.** `UID = <scope>-<lane id>-<yyyymmdd>@watchschedule.com`, where the scope is `vessel` or `crew-<id>`.
  - Importing again after a regenerate updates the same events instead of duplicating them. Apple and Outlook honour this; Google mostly does.
  - A watch removed since an import is not deleted from the calendar by a file. That is what the live subscription link (§4) is for.
- **Builder:** `app/src/lib/icalendar.ts`, pure and dependency-free.
  - It escapes TEXT, folds lines at 75 octets without splitting a character, uses CRLF line endings, and gives deterministic output for the same input. `calendarExport.ts` adapts the canonical rota to it.
  - Watches on charter-paused days are left out, as on the calendar.
  - Verified with an independent parser (Python `icalendar`).

## 4. Live subscription link (PR 4)

Owner decision B. A downloaded `.ics` is a snapshot. A **subscription** is a link that is added to the calendar app once and **re-fetched by the app on its own schedule**, so regenerations, manual changes and removed watches follow automatically.

**Refresh speed is set by the calendar app, not by us:**
- Apple and Outlook re-check every few hours. The feed suggests 4 hours (`REFRESH-INTERVAL`).
- Google can take 8–24 hours.

**Where it lives:** in the "Add to calendar…" dialog, under the download, for the scope chosen there (the whole vessel or one crew member):
- **Create subscription link**, after which:
  - **Subscribe in Apple Calendar / Outlook** (a `webcal://` link);
  - **Copy link (for Google)** (Other calendars → + → From URL);
  - **Reset link…**, with a confirm step, because the old link stops working;
  - **Turn off**.
- It shows when a calendar last fetched the link.

**The link is the key.** Anyone holding it can read that rota, which is how every calendar subscription works. Hence:
- 244 random bits;
- one link per scope;
- reset and turn-off available at any time.

**Server side:**
- Table `calendar_feeds`, the RPCs `create_calendar_feed` and `revoke_calendar_feed`, and the Edge Function `calendar-feed` (`verify_jwt = false`, vessel derived from the token). See [backend.md](backend.md) §6.10.
- It runs on the existing Supabase project; there is no separate service to host.

**Same rota and the same builder as the download:**
- `_shared/icalendar.ts` is byte-identical to `app/src/lib/icalendar.ts`, and a test fails if they drift.
- The feed serves the canonical rota from 90 days back onwards.

## Amendment — 7 Dec 2026: print clean-up

Captain feedback on the printed sheet. Applies to every print format (Calendar, List, By crew) and the fairness print.

- **Highlight:** special days and holidays are shaded exactly like weekends (`bg-ws-print-weekend`). The set comes from the vessel's special days (`DashboardData.specialDays`, [special-days.md](special-days.md)), matched by month/day (every year, or one year).
- **Removed from print:** leave starts (🌙 in the calendar, the leave lines in By crew), the "⚠ gap — no eligible crew" marker and its legend entry, the header mark "Watch Schedule", and the Solo/Dual/Triple watch badge. A day with no watch prints blank (`—` in List).
- **Footer:** the generated date and time stay, left. Centred at the bottom: "Made with" on one line, "watchschedule.com" on the next.
- The screen calendar is unchanged; this is print only.
