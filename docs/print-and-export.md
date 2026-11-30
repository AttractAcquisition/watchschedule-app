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
