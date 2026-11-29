# Clearing and restoring the rota — approved 24 November 2026

Three operations, all reversible, none of which deletes a watch.

| | what it does |
|---|---|
| **Clear all watches** | hides every generation from the calendar and stops it counting towards fairness |
| **Restore cleared watches** | lifts that marker |
| **Make this the live schedule** | copies an older generation forward as the new current one |

The third reverses the "no revert/restore" exclusion in `additions.md` A2 for the schedule-history surface. The captain asked for it directly. The rest of that exclusion stands: no approval lifecycle, no locking, no diff tracking, no crew-initiated edits.

## Clearing is a marker, not a delete

`vessels.calendar_cleared_at` hides generations at or before that moment. The watches stay in `watch_assignments`, Schedule History still lists every version, and **Restore cleared watches** puts them all back.

**Fairness follows the calendar.** Clearing sets `fairness_reset_at` to the *same timestamp* and empties `vessel_fairness`. Scores that describe watches nobody can see are worse than no scores, and the next regeneration would otherwise balance against invisible history.

That shared timestamp is how a restore knows what to undo: it nulls `fairness_reset_at` **only** when it still equals `calendar_cleared_at`. A fairness reset the captain made separately and earlier, through "Clear fairness history", is left alone — restoring the calendar must not resurrect a season they deliberately ended.

`loadGlobalBase` takes the later of the two markers. Each only ever moves the cut-off forward.

**The calendar honours `calendar_cleared_at` itself.** This is not optional and not implied by the engine change: the dashboard resolves the rota client-side from its own read of `schedules`, so a marker honoured only in `loadGlobalBase` empties the fairness panel while every watch stays on screen. `useDashboardData` filters versions to `generated_at > calendar_cleared_at` before resolving, and exposes `calendarCleared` so the calendar can say it is cleared rather than reading as a vessel that never generated. It does **not** filter on `fairness_reset_at`: that reset deliberately keeps the rota visible.

This is the display seam again (CLAUDE.md §4): any rule the engine applies to which versions count must be applied to which versions show, or the two surfaces describe different rotas.

## Restoring a version copies it forward

A restore does **not** flip `is_current` on the old row. The per-date winner rule ranks versions by `generated_at`, so an old row could only win its dates again by having its timestamp rewritten — which would falsify the audit trail and make Schedule History lie about when work was planned.

Instead the chosen version is **copied** into a new current version: same dates, same snapshot, same assignments, `restored_from` pointing at the original. The copy wins its dates honestly because it genuinely is the newest generation. The original is untouched and stays in the list, as does the schedule the restore displaced. A `version_restored` row lands in `fairness_events`.

Manual overrides made since the restored version was generated are **not** carried over — they live on their own versions, and the UI says so before confirming.

A restore also lifts any clear marker, since a restored schedule the captain cannot see would be pointless.

## Fairness is always the ordinary replay

`restore-rota` computes scores with `loadGlobalBase` + `globalScores` — the same two functions generation uses — and hands them to the RPC. There is no second formula in SQL.

Pricing a change before it is written needed one addition: `RotaPatch.liftCalendarClear`, which replays as if the marker were already gone. The alternative was to null the marker in the database, compute, and put it back — which loses the marker outright if the call fails in between. A restore also uses `RotaPatch.versions` to price the copy under a pending id, the same mechanism the past-watch import uses.

A clear sends no scores at all, because there is nothing left to score; the RPC empties `vessel_fairness` instead.

## Seams

- **Edge Function `restore-rota`** (11th canonical) — `{ action: 'clear_calendar' | 'restore_calendar' | 'restore_version', source_schedule_id? }`. Re-derives `vessel_id` from the JWT; requires an active subscription; refuses restoring the version that is already live.
- **RPC `apply_rota_restore(p_vessel, p_revision, p_plan)`** — service-role only, migration `20261124030000`. One transaction behind the same revision check `publish_rota` uses.
- **`vessels.calendar_cleared_at`**, **`schedules.restored_from`** — migration `20261124030000`.
- **`_shared/rota_data.ts`** — `RotaPatch.liftCalendarClear`; `loadGlobalBase` honours the later of the two markers.
- **Client** — `Settings/CalendarReset.tsx` (Account tab, beneath "Clear fairness history") and the "Make this the live schedule" action in `Dashboard/ScheduleHistory.tsx`. Both raise the "Fairness score has been updated" toast.

Invariants unchanged: RLS is the access gate, the schedule and fairness tables are written only by server functions through service-role, and generation stays deterministic.

Verification: `app/src/routes/Settings/CalendarReset.test.tsx` (clear is two-step and says nothing is deleted, cancelling changes nothing, restore needs no confirm, a server refusal is not reported as success).

## A hidden generation owns nothing (24 November 2026)

The clear marker has to be honoured by **everything that resolves which version owns a date**, not only by the replay and the calendar. `import-watch-history` and `override-assignment` both ranked versions straight from `schedules`, so with a cleared calendar they would resolve a date to a hidden generation and amend it — the watch would be written into a version nobody can see and vanish on arrival.

`visibleVersions(admin, vesselId, rows)` in `_shared/rota_data.ts` is now the single place that answers "which generations does the rota consist of", and both functions go through it. A fairness reset is deliberately *not* a reason to hide a version: that reset keeps the rota on screen and only restarts the scores.


## Remove a window (28 November 2026)

Captain's request: *"I generated January, now I want to delete the January schedule only."* Settings → Account → **Remove watches** offers the three window shapes from the regenerate dialog (weeks ahead, a month, a date range; `GenerationWindowPicker` with `purpose="remove"`), with the same caps: at most **91 days**, and a begun window **starts today**, because a watch already stood is history (Clear all watches, or a past-watch record, handles that).

It is a fourth `restore-rota` action and is no more a delete than the others:

```
{ action: 'remove_range', start_date, end_date }   -> writes an EMPTY version over the window
{ action: 'undo_removal', source_schedule_id }      -> drops that empty version again
```

- **Mechanism.** `apply_rota_restore` (migration `20261128050000`) inserts a `schedules` row covering exactly the window, with no assignments, `is_current = false` and `rota_snapshot = { removed: true, removed_watches, lanes: [], scheduled_dates: [], opportunities: [] }`. Under the per-date winner rule it is the newest generation covering those days, so they read as **unscheduled everywhere**: the calendar (`resolveRota`), the fairness replay (`canonicalHistory`), a later generation's retained tail, override and import ownership (`visibleVersions`). Days outside the window are untouched, and so is the version it hides: its watches stay in `watch_assignments` and in Schedule History.
- **Fairness** is the ordinary replay, priced with the pending empty version in `RotaPatch.versions` before anything is written.
- **Regenerating** the window later simply wins it back, because the new generation is newer.
- **Undo** deletes the empty row, which is the only row this RPC ever deletes. It is refused if watches have since been recorded on it (a past-watch import amends whichever version owns the date). The days then fall back to whatever owned them before, or to anything generated over them since.
- **Not live.** A removal is never `is_current`: the live schedule, its lanes and exports stay as they were. Schedule History labels it "Watches removed" and does not offer "Make this the live schedule" for it.
- **Refused** only when the window holds no visible watches. A clear marker does **not** block it (corrected 29 Nov 2026): a clear hides only generations made *before* it, so anything generated since is on the calendar and removable. Production showed the original guard wrong on day one — a vessel cleared on 24 Nov had generated December and January since, and the panel refused with "Restore it first". The removal counts only visible watches (`visibleVersions`), and the empty version it writes post-dates the marker, so it is visible too.
- **The clear panel names its date.** With a marker set, Settings → Account says "You cleared the calendar on <date>. Watches generated before then are hidden; anything generated since is on the calendar as normal." It offers Restore for those watches, and still offers "Clear all watches" for anything generated since. It no longer claims every stored watch is hidden.
- **Schedule assistant.** `schedule-chat` hides the current schedule's watches on removed days and labels those days `removed_by_captain`. Like a charter pause, that is never called a gap.
