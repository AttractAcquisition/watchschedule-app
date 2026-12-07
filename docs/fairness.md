> Rota V2 amendment (22 September 2026): [rota-v2.md](./rota-v2.md) supersedes older department limits, disjoint grouping, per-lane fairness and generation persistence described below.

<!-- WatchSchedule spec set — v2 (cross-referenced & seam-verified). Document 4 of 6: fairness. Owns the definition of fairness + candidate selection. Seam with schedule.md: selectCandidate(lane, date, dayType, isFriday, ledger, alreadyAssigned). -->
# fairness.md — WatchSchedule Fairness Engine

> **Purpose.** This document specifies the fairness algorithm — the core differentiator of WatchSchedule. It defines what "fair" means numerically, how the persistent fairness ledger is maintained, how candidates are selected for each watch, and how every decision is recorded so the chatbot can explain it. This is the spec for the fairness logic inside the `generate-schedule` and `seed-fairness` Edge Functions (`backend.md`). The day-by-day generation loop that *calls* this logic is in `schedule.md`; where the two overlap, **fairness.md owns the definition of fairness and candidate selection**, and `schedule.md` owns the iteration/structure.

**Determinism requirement.** Given the same crew, settings, and ledger state, the engine MUST produce the same schedule every time. No randomness. All ties are broken by explicit, ordered rules (section 7). This is what makes the rota defensible to crew and explainable by the chatbot.

> **⚠️ C2 AMENDMENT (2026-06-27 — the one deliberate, approved change to the frozen scoring).** Burden is now a **RATE: watches ÷ opportunities the crew member was AVAILABLE for** (using `crew_members.available_from`, C1), not an absolute lifetime count. This fixes a confirmed bug: the absolute-count model relentlessly dumped watches on a mid-season joiner until their *count* caught longer-serving crew. **Weights/constants are UNCHANGED** (`fairness_constants.ts` byte-identical); the rate divides the existing count-based cost/burden. **Graceful degradation is proven:** with EQUAL availability every crew shares the same opportunity denominator, the divisor cancels, and the schedule + 0–100 scores are **byte-identical** to the pre-C2 engine — so existing same-roster vessels are unaffected. The amendment touches `burden`/`selectionCost`/`computeFairnessScore` + a Step-A availability filter + opportunity counting across seed/replay/run. See the new §9 worked examples (the post-amendment baseline).

---

## 1. Core Principles (the rules, in plain language)

These are the operator-stated rules the math must honour:

1. **Two independent rotations per lane.** Monday–Friday is one rotation; Saturday–Sunday is a separate rotation. Each is balanced on its own. A crew member's weekday load and weekend load are tracked and fairly distributed **separately**.
2. **Friday carries higher weight.** Friday is the most-undesirable weekday watch — we must not let the same person repeatedly draw Friday. Friday is tracked as its own sub-count and weighted more heavily than other weekdays in the fairness score and in selection.
3. **No Monday watch immediately after a weekend watch.** A crew member who stood watch on the immediately preceding Saturday or Sunday is **excluded** from the following Monday's watch. This couples the two rotations as a hard constraint (the weekend rotation constrains the next weekday rotation's Monday).
3b. **No weekend watch immediately after that weekend's Friday (26 October 2026 amendment).** The mirror image of rule 3, closing the other end of the same run: a crew member who stood the **Friday** immediately preceding a weekend is **excluded** from that weekend's Saturday and Sunday. Standing Friday→Sunday is three consecutive days of the two most-undesirable watch kinds, which rule 2 (Friday weight) prices but never forbade. It applies under **every** `weekend_structure` **except `fri_sat_sun_block`**, where one person covering Fri+Sat+Sun is the mode's entire purpose — there the Friday and the weekend are one block, not a run. Under `per_day` it bars the Friday watchkeeper from **both** Sat and Sun; under `sat_sun_block` it bars them from the block. Like rule 3 it is relaxable (section 8), never a silent gap.
4. **Balance is cumulative and persistent.** Fairness is measured over the vessel's whole history (seeded from uploaded past schedules), not just the current generation. Someone who has historically done more watches is owed fewer until the ledger evens out.
5. **Fairness is per lane.** Each lane (Solo = one shared pool; Dual/Triple = one lane per selected department) has its **own** ledger and its **own** balance. A deckhand competes only with other deck-eligible crew in the Deck lane, never against the interior crew.
6. **Consecutive exposure is discouraged.** Long unbroken runs of consecutive watch days are penalised so the rota doesn't grind one person down before rotating.

---

## 2. The Persistent Fairness Ledger

Per `backend.md`, `fairness_ledger` holds one row **per (lane, crew member)**. The counters:

| Field | Meaning |
|---|---|
| `total_watches` | All watches ever stood by this member in this lane (weekday + weekend). |
| `weekday_watches` | Watches on Mon–Fri in this lane. |
| `weekend_watches` | Watches on Sat–Sun in this lane. **Counted PER DAY** — under the B6 weekend-block modes (`sat_sun_block`/`fri_sat_sun_block`) a block-taker accrues one per covered weekend-day (a Sat+Sun block = +2). The block is a `schedule.md` *structure* choice; the scoring weights/formula here are **unchanged**. |

> **Charter Mode (B7) and fairness.** A charter is a *paused* date range — `schedule.md` simply **skips** those dates, so **no burden accrues** (no `updateLedger`, no score recompute — the scoring isn't even called). The ledger is byte-identical across the gap, so the unchanged selector **resumes from the correct next-due crew** automatically. Charter Mode therefore changes **nothing** in this document — pure structure, scoring frozen.

> **Dated per-crew leave (C3) and fairness.** Leave is Charter Mode scoped to one crew member: their booked leave dates are removed from **their** opportunity denominator (they were not "available" then) and they are not a candidate. The post-C2 rate (`watches ÷ opportunities`) is therefore computed over only the days they were actually available — **standing is preserved** (a few days off neither reset nor count against months of service; their rate before and after leave is consistent). This is an INPUT change (fewer opportunities/candidacy for the absent crew) feeding the **unchanged** post-C2 formula — the scoring is frozen, identical to C2.

> **Watch Groups (C4) and fairness.** A group is a lane spanning several departments whose crew are **pooled into one rotation**. This is a pure pool-MEMBERSHIP change: `selectCandidate`/`updateLedger`/`computeFairnessScore` are handed a pool + a per-(lane,crew) ledger and are indifferent to whether that pool came from one department or several — **the scoring is unchanged from C2** (`fairness_engine`/`fairness_constants` byte-identical). When a group is (re)formed, its lane's ledger starts empty, so the post-C2 rate judges the pooled crew on their watches-per-opportunity **since the lane formed** — "regroup resets to even" is automatic and **honest** (no fictional counts; the old count engine would have needed them, which is why groups landed after C2).
| `friday_watches` | Watches specifically on Fridays (subset of weekday) in this lane. |
| `last_watch_date` | Date of their most recent watch in this lane (any day). Also carries the **Friday-to-weekend exclusion** (rule 3b) across a generation boundary: a weekend whose Friday predates the window sees that Friday here. |
| `last_weekend_date` | Date of their most recent **weekend** watch — drives the Monday-exclusion rule. |
| `consecutive_run` | Length of their current unbroken run of consecutive watch days ending at `last_watch_date`. |
| `fairness_score` | Cached 0–100 display score (section 5). Recomputed whenever counters change. |

**Lifecycle:**
- **Seeded** by `seed-fairness` from uploaded history (Dual/Triple). For Solo (no upload) or a vessel with no history, all counters start at 0 — a "cold" but valid state.
- **Incremented** by `generate-schedule` as it assigns each watch (the assignment that the engine makes immediately updates the ledger so the next day's decision sees up-to-date counts — see section 6).
- **Never reset** by normal generation. Resetting is an explicit, separate action.

> **Why weekday/weekend/Friday are separate counts:** because the rules treat them as separate rotations with different desirability. Mixing them into a single number would let someone with many weekend watches be unfairly handed weekday watches too, or vice versa. Tracking them apart is what makes "separate rotation" real.

---

## 3. Weighting

Not all watches are equally burdensome. We convert raw counts into a **weighted burden** using weights. These weights are the tuning knobs of the engine; defaults below are the v1 baseline (store them as named constants so they can be adjusted centrally).

```
W_WEEKDAY   = 1.0    # a normal Mon-Thu watch
W_FRIDAY    = 1.5    # Friday is heavier (extra 0.5 on top of being a weekday)
W_WEEKEND   = 1.3    # a Sat or Sun watch (per day)
W_CONSEC    = 0.25   # added burden per day of consecutive run beyond the first
```

**Weighted burden** for a crew member in a lane:

```
burden = (weekday_watches - friday_watches) * W_WEEKDAY     # non-Friday weekdays
       +  friday_watches                    * W_FRIDAY       # Fridays, heavier
       +  weekend_watches                   * W_WEEKEND       # weekend days
```

Note Friday is counted once, at the Friday weight (not double-counted as weekday + Friday). `weekday_watches` includes Fridays in the count, so we subtract `friday_watches` from the weekday term and add them back at the Friday weight.

> **C2:** this count-based `burden` is retained as the numerator; the fairness measure is now `burden ÷ opportunities` (see §5). The weights above are unchanged — they multiply inside `burden`, and the rate divides the result.

### 3.1 Special days (7 December 2026)

A captain can mark days that cost a crew member more than the day type says — Christmas Day, New Year's Eve, an owner's birthday ([docs/special-days.md](special-days.md)). Each special day carries a **weight** `w` (default `W_SPECIAL_DEFAULT = 1.5`, where 1.0 is a normal weekday watch). A watch stood on a special day adds `w − 1` **on top of** its day-type weight, so a special Friday is `1.5 + 0.5`, a special Saturday `1.3 + 0.5`. The extra is held in two optional ledger fields so the rotations stay independent:

```
special_weekday   # sum of (w - 1) over special-day watches stood Mon-Fri
special_weekend   # sum of (w - 1) over special-day watches stood Sat/Sun

burden            = ... (above) + special_weekday + special_weekend
weekday cost      = baseWeekday + consec + recency + special_weekday   (then / weekday_opportunities)
weekend cost      = weekend_watches*W_WEEKEND + consec + recency + special_weekend   (then / weekend_opportunities)
```

Two special days on one date count once, at the heavier weight. The fields are **derived**, never stored: every replay (generation, manual override, history import, restore) rebuilds them from the assignments and the vessel's special days, so editing the list re-prices history the next time scores are computed. **With no special days the fields are absent and every ledger, cost and rota is byte-identical to before.** No tie-break, constraint or comparator key changes; `fairness_constants.ts` gains only `W_SPECIAL_DEFAULT` and `W_SPECIAL_MAX`.

The consecutive penalty is applied at **selection time** (section 4), not stored in `burden`, because it reflects the *candidate's current run* at the moment of a decision rather than lifetime history.

---

## 4. Candidate Selection (the heart of the engine)

For a given **lane**, on a given **date**, the engine must choose who stands that watch. The procedure:

> **Canonical signature (must match `schedule.md` exactly):**
> `selectCandidate(lane, date, dayType, isFriday, ledger, alreadyAssigned) -> { crew_id, reason_code, detail }`
> where `dayType` is `'weekday' | 'weekend'`, `isFriday` is a boolean, `ledger` is the current per-(lane,crew) `fairness_ledger` state, and `alreadyAssigned` is the set of crew already assigned on this date (across lanes) used by the same-day guard. The companion `updateLedger(lane, crew_id, date, dayType, isFriday)` applies the ledger increments in Step D.

### Step A — Build the eligible candidate set
Start from the lane's pool:
- Solo lane -> all crew with `eligible = true`.
- Dept lane -> all crew with `eligible = true` AND `department = lane.department`.
- **C2 availability filter:** AND `available_from <= date` — a crew member is not a candidate before they joined (and this guarantees their opportunity denominator is ≥ 1, so the rate is well-defined; no divide-by-zero).

Then remove anyone failing a **hard constraint** for this date:
1. **Weekend-to-Monday exclusion.** If the date is a **Monday**, exclude any candidate whose `last_weekend_date` is the immediately preceding Saturday or Sunday (i.e. they stood the weekend that just ended). 
1b. **Friday-to-weekend exclusion (principle 3b).** If the date is a **Saturday or Sunday**, exclude any candidate who stood **that weekend's Friday** — `date - 1` for a Saturday, `date - 2` for a Sunday. Skipped entirely when `weekend_structure = 'fri_sat_sun_block'` (the Friday is part of the same block). "Stood that Friday" is known from the assignments already made in this generation, and for a weekend whose Friday predates the generation window, from the incoming ledger's `last_watch_date`. Under `sat_sun_block` the test is applied **once for the block**, at the block's leading Saturday.
>
> **24 November 2026 — which day the test is applied on.** Since the engine decides a week in scarcity order (`schedule.md` section 5), the weekend is placed *before* its Friday, so this rule is evaluated forward instead of backward: the **Friday** excludes anyone already holding the Saturday or Sunday it leads into. It is the same single constraint over the same pair of days, relaxing on the same terms; only the day it is recorded against changes, and it is now the day that causes the violation.
1c. **Same-week weekday repeat exclusion (24 November 2026 amendment).** If the date is a **weekday (Mon-Fri)**, exclude any candidate who has already stood a **weekday** watch in the **same ISO week** (the Monday-to-Sunday week containing this date). Weekend days are **not** checked and **not** counted: Sat/Sun are their own rotation, so standing a weekend never blocks a weekday and a weekday never blocks a weekend. "Already stood a weekday this week" is known from the assignments already made in this generation, and for the parts of a week the generation window does not cover - days earlier in a week the window begins midway through, or a **retained** tail the window ends before (`schedule.md` section 7.2) - from the stored assignments themselves, which are facts on exactly the footing a pin has (`docs/fixed-watches.md`). The rule therefore looks **both** ways.
>
> **Why an exclusion and not a cost term.** The selection cost is a burden *rate* over the whole horizon and has no concept of a week; `recency_nudge` only ever sees `date - 1`. Totals therefore balance perfectly while a single week doubles up - and because Friday is scored on its own ladder (`W_FRIDAY_SELECT`), the Friday sub-rotation keeps landing on whoever the weekday rotation already used three days earlier. Spacing is a **structural** property of the week, so it belongs in Step A beside the other neighbour rules rather than in the weights, which stay byte-unchanged.
2. **Same-day already assigned.** In multi-lane tiers a crew member belongs to exactly one department, so they can only be in their own lane — but guard anyway: a crew member already assigned on this date (any lane) cannot be assigned again the same date.
3. **(Optional, settings-driven) rest rule.** If a minimum-rest setting is enabled, exclude candidates who stood watch within the configured look-back. (v1 default: only the explicit Monday-after-weekend rule above is enforced; a general rest rule is a later enhancement — leave a hook.)

If the hard constraints empty the candidate set (e.g. everyone did the weekend), relax in a defined order (section 8) and record that relaxation as a `fairness_event`.

### Step B — Score each candidate for THIS decision
For each remaining candidate, compute a **selection cost**. The engine picks the **lowest cost** (the person most "owed" a break from this kind of watch is the *least* likely to be picked; the person who has done the *least* of this kind of watch is the most likely to be picked — lowest cost = fairest to pick now).

The selection cost depends on the **day type** of the date, so that the two rotations stay independent:

**If the date is a weekday (Mon–Fri):**
```
cost = base_weekday_burden(candidate)
     + friday_term
     + consec_penalty(candidate, date)
     + recency_nudge(candidate, date)

where:
  base_weekday_burden = (weekday_watches - friday_watches) * W_WEEKDAY
                      +  friday_watches * W_FRIDAY
        # i.e. how much weekday+friday burden they already carry; more burden -> higher cost -> less likely picked

  friday_term = (date is Friday)
                ?  friday_watches * W_FRIDAY_SELECT      # heavily penalise giving Friday to someone who already has Fridays
                :  0
        # W_FRIDAY_SELECT defaults to 2.0 — stronger than the ledger weight, to actively spread Fridays

  consec_penalty = consecutive_run(candidate, up to date) * W_CONSEC
        # discourage extending a long run

  recency_nudge  = (last_watch_date is very recent) ? small positive : 0
        # tiny tie-shaper so we don't pick the same person two weekdays running when others are equal
```

**If the date is a weekend day (Sat/Sun):**
```
cost = weekend_watches * W_WEEKEND
     + consec_penalty(candidate, date)
     + recency_nudge(candidate, date)
        # weekend rotation is balanced purely on weekend history, independent of weekday load
```

> **24 November 2026 amendment — Friday is a ROTA, so turn-taking is a COUNT.** The formula above adds `friday_term` *on top of* the candidate's whole weekday burden, which made Friday a sub-rotation scored on a **mixed** measure: whoever was lightest on weekdays generally won the Friday even holding one already, so Fridays never cycled. The weekend has always been scored on `weekend_watches` **alone**, which is why it *does* cycle.
>
> The first attempt at symmetry made the Friday cost `friday_watches * W_FRIDAY_SELECT / weekday_opportunities`. **That was wrong, and production showed it:** a rate divides by opportunities, so the longest-serving crew member earns extra Fridays simply for having the largest denominator. With six crew all level on one Friday, `2.0/36` beat `2.0/18` and the Friday went to the person who was **already the most-worked aboard**, because general weekday burden had been removed from the decision entirely.
>
> Turn-taking is a **count**, not a rate, and it belongs in the candidate comparator rather than the cost:
>
> ```
> compare = relaxed  ->  fridayTurn  ->  cost  ->  total  ->  scarce  ->  ...
>            where fridayTurn = friday_watches on a Friday, and 0 on every other day
> ```
>
> A count alone is still not a rota. Production showed the second half within minutes: with every crew member level on one Friday — three earned in December, three carried from November — the count tied, `cost` decided, and the least-worked man aboard took the 18th **and** the 25th. Being owed a watch is not the same as being owed *this* Friday. A rota sends you to the **back of the queue** once you have stood your turn, so a second key follows the count:
>
> ```
> compare = relaxed -> fridayTurn -> fridayQueue -> cost -> total -> scarce -> ...
>
> *28 November 2026:* `adjacent` (§8 rule 2d) now sits between `relaxed` and `fridayTurn`. It is zero for every clean candidate, so this ordering is unchanged wherever no rule bends.
>            fridayQueue = the date of that crew member's last Friday, oldest first;
>            never having stood one sorts ahead of every date. Empty on non-Fridays.
> ```
>
> Derived from the stored assignments (no new ledger column) and carried forward as the run places each Friday.
>
> **29 November 2026 — turns are counted against the Fridays you were aboard for.** A raw cumulative count ignores leave. Production, Legacy 4: Alex goes on leave 15 Dec – 15 Mar. On the raw count he would come back two Fridays "behind" everyone who stood them while he was away, and the count, ranked above everything else, would hand him one Friday after another until he was level. The rest of the engine already measures against availability (the burden rate, the score), so Friday was the one place leave cost someone. Now:
>
> ```
> fridayRate = Σ friday_watches / Σ friday_opportunities          over the run's participants
> fridayTurn = round(friday_watches − friday_opportunities × fridayRate)   on a Friday; 0 otherwise
> ```
>
> `friday_opportunities` is the Fridays each person was available for (leave, charters and joining dates already exclude the rest), so `friday_opportunities × fridayRate` is the share of Fridays their time aboard earns. Rounding to whole turns keeps "a turn behind goes first", and lets level turns fall through to `fridayQueue` as before. **When everyone has been aboard for the same Fridays, the expected share is identical for all and the order is exactly the old raw count**, which is what every vessel without leave or a new joiner gets. Measured over 3–7 crew and all three weekend structures, with two windows back to back:
>
> - **Steady crews:** all 15 configurations are identical, Friday for Friday.
> - **Back from 11 weeks' leave:** the longest run of consecutive Fridays for the returning crew member falls from up to 3 to 1. Their Friday rate falls from roughly 1.5× everyone else's to within a few points of it. The worst crew-wide deviation falls from 7.8 to 3.3 watches, and the sum across configurations from 30.5 to 20.6. Two five-crew configurations end slightly more uneven (by about 1 watch).
> - **A new joiner** is no longer owed every Friday the crew stood before they arrived: back-to-back runs go from 2 to 1.
>
> Still no new ledger column, no migration; `fairness_engine.ts` and `fairness_constants.ts` are unchanged. The rota audit's `friday_concentration` pattern still reads raw cumulative counts.
>
> So: **everyone stands one Friday before anyone stands a second**, then whoever stood one longest ago, and when both are level `cost` decides — which is where "who is carrying least overall" comes back in, as it should. `selectionCost` scores a Friday exactly as it scores any weekday; `W_FRIDAY_SELECT` no longer enters selection (`W_FRIDAY = 1.5` still weights a stood Friday in `burden`).
>
> The count is **cumulative**: a turn taken last month still counts this month, because the ledger persists. The generation horizon therefore stops mattering for Friday balance — whoever missed a Friday in December is first in line in January. A consequence worth stating plainly: **a window read in isolation can look uneven and be perfectly fair.** Eight Fridays across six crew is 2,2,1,1,1,1 and there is no other distribution; `docs/rota-audit.md` judges concentration cumulatively for exactly this reason.
>
> Rotation and weighted balance are **different objectives** and do not always agree: handing someone a second Friday can flatten the burden spread while a colleague is a turn behind. Where they conflict the rotation wins, because it is the fairness a crew actually experiences.

Key point: **weekday decisions look at weekday/Friday counts; weekend decisions look at weekend counts.** That separation is the mechanism behind "Mon–Fri and Sat–Sun are their own schedules." Friday gets an *extra* selection penalty (`W_FRIDAY_SELECT`) so the same person doesn't keep drawing Friday even if their overall weekday count looks balanced.

> **C2 amendment — the cost is a RATE.** The ENTIRE count-based cost above is divided by the candidate's opportunities for that rotation (weekday cost ÷ `weekday_opportunities`, weekend cost ÷ `weekend_opportunities`). The **whole** cost is divided (not just the volume terms) so that with EQUAL availability the common divisor cancels and the ranking is byte-identical to pre-C2 (graceful degradation — verified: dividing only volume would flip picks via `consec`/`recency`). An opportunity = a scheduled watch-date of that rotation in the lane on/after the crew's `available_from`; it is counted for **every available crew on every scheduled date** (not just the one assigned), across seed + replay + the current run, so the denominator stays equal for equal-availability crew. Effect: a mid-season joiner reaches the lane's *rate* after ~their fair share of their own window, instead of being dumped on until their *count* catches longer-serving crew.

### Step C — Pick the lowest cost, break ties deterministically
Choose the candidate with the lowest `cost`. Resolve ties via the ordered tiebreakers in section 7.

### Step D — Assign, update ledger, record reason
- Write the `watch_assignment` (with `is_friday`, `day_type`).
- **Immediately update** that member's `fairness_ledger` row: increment the relevant counters (`total_watches`, `weekday_watches`/`weekend_watches`, `friday_watches` if Friday), set `last_watch_date` (and `last_weekend_date` if weekend), update `consecutive_run` (increment if this date is contiguous with their last watch, else reset to 1), and recompute `fairness_score`.
- Append a `fairness_event` with a `reason_code` and a `detail` JSON snapshot (the candidate costs considered, why this one won). Reason codes include: `lowest_cost`, `friday_spread`, `weekend_balance`, `monday_exclusion_applied`, `friday_exclusion_applied`, `tie_break_<rule>`, `constraint_relaxed_<which>` (`constraint_relaxed_monday_exclusion`, `constraint_relaxed_friday_exclusion`, `constraint_relaxed_week_exclusion`).

This per-decision record is what lets `schedule-chat` answer "why is Alex on Friday" precisely: it reads the event and explains the cost comparison in plain language.

---

## 5. The Fairness Score (0–100, for display)

The dashboard shows a **fairness score per crew member** (per lane). This is a *display* measure of how balanced that member is relative to their lane peers — not the same as selection cost, but derived from the same ledger.

**Definition.** Within a lane, compute each member's weighted `burden` (section 3). Then express fairness as how close a member is to the lane's fair share:

```
fair_share   = mean(burden) over all ACTIVE members in the lane
deviation    = burden(member) - fair_share
spread       = max(stddev(burden over lane), epsilon)   # avoid divide-by-zero on tiny/equal crews

# Normalise deviation into a 0-100 score where 100 = exactly fair, lower = further from fair.
# A member doing MORE than their share and a member doing LESS are both "less balanced",
# but we surface direction in the breakdown (over/under), while the score measures closeness to balance.

z            = deviation / spread
fairness_score(member) = clamp( 100 - (abs(z) * K), 0, 100 )      # K defaults to 12
```

> **C2 amendment — score over the burden RATE.** `burden` above is replaced by a rate measure: `(burden ÷ opportunities_total) × meanOpp_lane`, where `opportunities_total = weekday_opportunities + weekend_opportunities` and `meanOpp_lane` is the lane's average opportunity count. The **relative structure** is the rate (so the score reflects watches-per-availability — a later joiner who has done their share reads ~100, same as a long-tenured peer); multiplying by `meanOpp_lane` restores **count magnitude** so the `EPSILON` spread-floor (a constant, unchanged) calibrates exactly as before. With EQUAL availability `opportunities_total == meanOpp_lane`, so the measure reduces **exactly** to the count `burden` and the 0–100 score is byte-identical to pre-C2. A member with **no opportunities yet** (`opportunities_total = 0`, e.g. just added) is shown **100 / not-owed** and excluded from the lane's spread (no re-introduced dumping).

- `K` is a scaling constant (default 12). The lower scale prevents a one-watch
  integer difference in a short, otherwise even season from appearing as a severe
  failure; the expanded fairness view also shows absolute watches versus the vessel
  average. Tune centrally.
- **Interpretation for the UI** (drives the gauge colour from `branding.md`):
  - **>= 85** -> sea green (`--ws-fair-high`): well balanced.
  - **70–84** -> gold (`--ws-fair-mid`): slightly off balance.
  - **< 70** -> muted red (`--ws-fair-low`): notably over- or under-loaded; needs attention.
- The expandable breakdown shows the **direction and the components**: total watches, weekend count, Friday count, last-on-watch, current consecutive run, and whether they're currently *over* or *under* their fair share. (The chatbot uses the same data.)

> **Why a relative (peer-compared) score rather than absolute:** fairness is inherently comparative — "fair" means "evenly distributed across this crew," which only has meaning relative to the others in the lane. A lone crew member in a lane is trivially 100 (no one to be unfair to). As the ledger evens out over time, everyone's score trends toward 100.

**Vessel-level / dashboard summary metrics** (the `branding.md` dashboard metric colours) are lane/crew aggregates:
- **Watch Balance** (gold): how even `total` weighted burden is across the lane (e.g. `100 - normalised spread`).
- **Weekend Fairness** (sand): same idea computed on `weekend_watches` only.
- **Rotation Continuity** (sea green): a health indicator that the rotation is intact / no hard-constraint violations occurred (drops if relaxations were needed).

---

## 6. Seeding from Past Schedules (Dual/Triple)

`seed-fairness` (`backend.md`) establishes the *starting* ledger so the first generated rota is fairness-aware:

1. Claude vision extracts historical (date, crew, lane) watch records from the uploaded schedule images.
2. Fuzzy-match extracted names to `crew_members` (present the matches; unmatched names are surfaced for the captain to reconcile — do not silently drop).
3. For each (lane, member), aggregate the historical counts into the ledger fields (total/weekday/weekend/friday, last_watch_date, last_weekend_date, best-effort consecutive_run from the trailing history).
4. Compute initial `fairness_score`.
5. This is a **set** operation (idempotent): re-uploading replaces the seed rather than adding to it.

If no history is uploaded (always the case for Solo, optional for Dual/Triple), the ledger starts at zero — the very first schedule is then balanced from a clean slate, which is still fair, just not informed by prior burden.

---

## 7. Tie-Breaking (deterministic order)

When two or more candidates share the lowest selection cost, break ties in this exact order until one remains:

1. **Lower `total_watches`** in the lane (fewer total watches -> picked first).
2. **Lower `weekend_watches`** if the date is a weekend, or **lower `friday_watches`** if the date is a Friday (balance the specific scarce slot).
3. **Earlier `last_watch_date`** (longest since last watched -> picked first; rests the recently-worked).
4. **Lower `consecutive_run`**.
5. **Stable identifier order** (e.g. ascending `crew_id` / created_at) as the final deterministic fallback.

> **28 November 2026 amendment — the captain's "who goes first" order (`watch_settings.rota_priority`).** Rule 5's "stable identifier order" was the crew members' UUIDs: an order a captain could neither see nor change (the numeric rotation anchors only rotated it). Watches rarely divide evenly — 31 days across six crew leaves one over, and likewise weekends and Fridays — so *someone* always carries the remainder, and testers asked to choose who ("the greenest crew", or "me").
>
> The captain may now set an explicit order (Settings → Watch configuration → Advanced → *Who takes the extra watch*; RPC `set_rota_priority`, migration `20261128020000`). When set it does two things: it **replaces rule 5**, and it is ranked **straight after `cost`, ahead of rule 1** (`... -> cost -> priority -> total -> scarce -> ...`). Among crew the fairness cost rates as equally owed, the order decides; it never outranks `cost`, the Friday turn, or any constraint.
>
> *Why ahead of rule 1, measured not assumed:* as a pure replacement for rule 5 it reached the first-listed only **63%** of the time (and left them with the *fewest* watches in 18%), because rule 1 had already spread the remainder by whatever the month's earlier decisions happened to favour. Ahead of rule 1, across 540 month-long rotas (3–7 crew, every weekend structure), the first-listed carries the most in **86%** and the fewest in **2%**. *The honest cost:* within one month it can tilt one watch from the bottom of the list to the top, so the gap can be two where the unordered engine manages one; across six consecutive months the worst cumulative spread is **unchanged (3 either way)** and the first-listed is still the one carrying the extra in 39 of 45 setups. It chooses who stands on the heavy side of the gap the engine already allows — it does not widen it, and it is not a standing bias (per-crew share weighting would be a separate, larger amendment).
>
> Ids no longer aboard are ignored; crew added since the order was saved follow it in id order (the UI lists them alphabetically, flagged "not placed yet"). With no order set the key is zero for everyone and rule 5 stays the anchored id order, so **every existing vessel is byte-for-byte unchanged**. Saving the order bumps `watch_settings.updated_at`, so the dashboard's settings-changed notice prompts a regeneration.

> **28 November 2026 amendment — weekday variety.** Tester feedback: "Giulio on Monday three weeks in a row, Silvio on Thursday…". Production showed it (one December, one lane: Giulio three Mondays, Giuseppe three Tuesdays, Silvio three Thursdays — 8 same-weekday repeats in 16 Mon–Thu slots). The cause is structural: the week is decided in scarcity order (weekend, Friday, **Monday**, Tue, Wed, Thu), each slot to whoever the cost rates most owed, so when the same people stay most owed week after week they are handed the same weekday.
>
> A comparator key `sameWeekday` now ranks straight after `fridayQueue` and before `cost` (`relaxed -> adjacent -> fridayTurn -> fridayQueue -> sameWeekday -> cost -> priority -> total -> ...`): on **Monday–Thursday**, prefer a candidate who does not stand that same weekday in the **two weeks either side** (days this run has placed, Mon–Thu history from the four weeks before the window via `weekdayHistory`, and the retained tail). It is **zero on Friday, the weekend and blocks** (their own rotations), and **zero for any candidate already bending a rule** — when the pool is too small for one weekday each, who takes the forced extra stays a fairness decision. Coverage, every exclusion, back-to-back avoidance and Friday turn order all still come first.
>
> *Measured* (30 scenarios × 6 months: 3–7 crew, every weekend structure, with and without leave): same person on the same weekday two weeks running **550 → 121 (−78%)**, three weeks running **174 → 14 (−92%)**, weekday back-to-backs unchanged (14), summed worst total-watch spread 151 → 152, Friday spread 19 → 21. With a "who goes first" order the worst six-month spread stays **3**, never more than one above the unordered engine (which itself improved on per_day, 2 → 1). A window of ±4 weeks cut repeats harder in isolation but widened the Friday spread and, combined with an order, the total spread (to 5); ±2 weeks with the rule-bending exemption is the measured balance. `fairness_engine.ts`/`fairness_constants.ts` byte-unchanged; determinism unchanged; no migration.

Recording: when a tiebreaker decides, the `fairness_event.reason_code` notes which rule (`tie_break_total`, `tie_break_scarce_slot`, etc.) so the decision remains explainable.

---

## 8. Constraint Relaxation (when the rota is infeasible)

Sometimes hard constraints cannot all be satisfied (e.g. on a small crew, everyone eligible for Monday stood the weekend). Relax in this defined order, recording each relaxation as a `fairness_event` so the captain can see where the rota was forced:

1. Prefer to **shrink the eligible-but-excluded set** by the *least* important constraint first: relax the optional rest rule (if enabled) before the Monday-after-weekend rule.
2. If still infeasible, relax the **Monday-after-weekend exclusion**, choosing among the previously-excluded the one with the **lowest weekend burden** (the least-bad choice), and flag it (`constraint_relaxed_monday_exclusion`). This visibly dents **Rotation Continuity**.
2b. The **Friday-to-weekend exclusion** (rule 1b) relaxes on exactly the same terms as rule 2 and at the same rank — coverage always wins over the rest rule, and the least-bad previously-excluded candidate is chosen by the ordinary selection cost — flagged `constraint_relaxed_friday_exclusion`. The two never compete: a Monday is never a weekend day, so at most one of them is in force on any given date.
2c. The **same-week weekday repeat exclusion** (rule 1c) relaxes on exactly the same terms as rules 2 and 2b and at the same rank, flagged `constraint_relaxed_week_exclusion`. It is the **most** likely of the three to be relaxed, and by design: a week holds five weekday slots, so any lane pool smaller than five must repeat somebody, and on such a crew the rule simply has no clean candidate to prefer. Coverage always wins; the relaxation is recorded, never silent. Rules 2 and 2c can never both be in force on one date (a Monday is the first weekday of its own ISO week, so no weekday precedes it there), but 2b and 2c both can apply to a Friday - the event then names the neighbour rule, the stronger of the two violations.
2d. **Back-to-back days when a rule has to bend (28 November 2026 amendment).** When rules 2, 2b or 2c must relax, the engine prefers a relaxed candidate who would **not** stand the day before or after the day being filled. It is not a new exclusion and it never leaves a day uncovered: it only decides *which* relaxed candidate is chosen, ranking straight after `relaxed` in the comparator (`relaxed -> adjacent -> fridayTurn -> fridayQueue -> cost -> ...`) and after the relaxation count in the multi-lane matching. *Why it is needed:* among relaxed candidates the engine chose by cost alone, and the consecutive-run penalty (`W_CONSEC`) is a tie-shaper that, since days are decided in scarcity order, often cannot see the neighbour at all. Production showed it on 21–24 December 2026: leave cut a Solo pool to four, one weekday repeat was forced, and it landed on **Wed 23 and Thu 24** for the same person while Mon 21 and Thu 24 was free. *Why only relaxed candidates:* rules 1, 1b and 1c between them already forbid every weekday-touching back-to-back a clean candidate could form (Sun→Mon, Fri→Sat, any two weekdays), so a clean pick is never adjacent and normal weeks are byte-for-byte unchanged. **Sat↔Sun is not a neighbour pair**: the weekend is its own rotation, and one watch under the block structures, as is Fri→Sat under `fri_sat_sun_block`. *Facts only:* adjacency is read from days this run has already placed, pins, the incoming ledger's `last_watch_date` for the day before the window, and a retained tail after it — never from days still to be decided, exactly as rules 1, 1b and 1c, so the decision order cannot change the answer and determinism is unchanged. The candidate and the event `detail` carry `back_to_back: true` when the chosen watchkeeper still stands consecutive days (the only remaining option); reason codes are unchanged. *Against the Friday rota:* `adjacent` outranks `fridayTurn`, so among candidates who are already breaking a rule, rest beats turn order — the same precedence rule 1b itself already has. It can change **which** Friday someone stands, never how many: cumulative Friday counts come out the same. A two-person week can still force one: deciding the weekend first can leave no clean arrangement for the weekdays, and repairing that would need look-ahead search, which the engine deliberately does not do. The audit reports any that remain as `back_to_back` (`docs/rota-audit.md`). `fairness_engine.ts` and `fairness_constants.ts` stay byte-unchanged.
3. If a lane has **no eligible crew at all** (everyone toggled ineligible), produce no assignment for that lane/date and surface a clear warning to the captain (the UI shows a gap with an explanation; the chatbot can explain it).

Never silently violate a rule — always record it. The value of the product is trust; visible, explained exceptions preserve trust where silent ones would destroy it.

---

## 9. Worked Example (the post-C2 baseline — regression canary)

C2 changed the math deliberately, so this is the NEW baseline. It has two halves: (a) proves the change **degrades** to the old behaviour when availability is equal; (b) proves it **fixes** the join-timing bug.

### 9(a) No turnover (EQUAL availability) — reproduces the pre-C2 numbers exactly
Crew A, B, C, all available from the lane's start, so each has the same opportunity denominators. Ledger (weekday/friday/weekend): A(6,2,3), B(5,1,2), C(5,2,4).

- **Tuesday** (weekday): count cost A `(6-2)·1.0 + 2·1.5 = 7.0`, B `5.5`, C `6.0`. The rate divides each by the common `weekday_opportunities` → ranking unchanged → **B stands** (exactly as pre-C2).
- **Friday** (with `W_FRIDAY_SELECT=2.0`): count cost A `11.0`, B `7.5`, C `10.0` → ÷ common opp → **B** (exactly as pre-C2).
- **Score:** with equal opportunities the rate measure reduces to the count burden, so the 0–100 scores are byte-identical to pre-C2 (e.g. B ≈ 65). ✅ **degradation: same schedule, same scores.**

### 9(b) Mixed availability (turnover) — the fix
Weekend rotation. A & C aboard long (**30** available weekends each, stood **10**); B joined recently (**3** available weekends) and has stood their share (**1**):

| | A | B (recent joiner) | C |
|---|---|---|---|
| stood / available weekends | 10 / 30 | **1 / 3** | 10 / 30 |
| weekend **rate** (`watches·W_WEEKEND ÷ opp`) | 0.433 | **0.433** | 0.433 |
| **C2** fairness score | **100** | **100** | **100** |
| **C2** next-weekend selection cost | 0.433 | **0.433 (tie — not preferred)** | 0.433 |
| pre-C2 (count) burden | 13.0 | **1.3** | 13.0 |
| pre-C2 score / next pick | 82 | **64, and dumped ~10×** | 82 |

**B, with 1 watch, reads 100 alongside A's 10** — both stood their fair share of the time they were available — and B is **not** preferentially assigned. A 0/3 joiner is picked for ~their fair share of their own window then balances (verified: ≤ ~4 of the next 8 weekends, versus the pre-C2 engine dumping ~8). This is the behaviour the chatbot narrates from honest numbers ("stood 1 of 3 available weekends").

**Following Monday:** unchanged — a crew member who stood the preceding weekend is still hard-excluded from Monday (`monday_exclusion_applied`); rate-fairness applies to the remaining candidates.

---

## 10. Constants Summary (tune centrally)

```
# Ledger burden weights
W_WEEKDAY        = 1.0
W_FRIDAY         = 1.5
W_WEEKEND        = 1.3
W_CONSEC         = 0.25
W_SPECIAL_DEFAULT = 1.5    # default weight of a captain's special day (1.0 = a normal weekday)
W_SPECIAL_MAX    = 3.0     # upper bound the captain may set

# Selection-time extra penalties
W_FRIDAY_SELECT  = 2.0     # extra penalty per existing Friday when assigning a Friday
RECENCY_NUDGE    = 0.1     # tiny tie-shaper for very-recent last_watch_date

# Score scaling
K                = 12      # points lost per 1 std-dev from vessel mean
EPSILON          = 0.5     # spread floor to avoid divide-by-zero
SCORE_HIGH       = 85      # >= -> sea green
SCORE_MID        = 70      # 70-84 -> gold; < -> muted red
```

Store these as named constants in the function (a single `fairness_constants.ts`) so the captain-facing behaviour can be tuned without rewriting logic.

---

## 11. Contract with `schedule.md`
- `schedule.md` owns: iterating dates across the horizon, per-lane looping, weekday/weekend rotation structure, writing the schedule container, and orchestration.
- `fairness.md` (this doc) owns: the eligible-set hard constraints, the selection cost, tie-breaking, ledger updates, the score formula, and the recorded reasons.
- `generate-schedule` calls, for each (lane, date): `selectCandidate(lane, date, dayType, isFriday, ledger, alreadyAssigned)` (this doc) -> returns `{ crew_id, reason_code, detail }`, then writes the assignment and applies `updateLedger(lane, crew_id, date, dayType, isFriday)` (this doc's update rules). **This 6-argument signature is the canonical seam and must match `schedule.md` section 5/11 exactly.**

> Fairness is the product. Make it deterministic, make it explainable, and never let it violate a rule without recording why. Every number on the dashboard and every answer from the chatbot traces back to the ledger and the events defined here.
