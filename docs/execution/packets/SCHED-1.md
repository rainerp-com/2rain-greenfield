# SCHED-1 — the shared scheduler's calendar rule: one pure function from a repeat rule to dated occurrences

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Design `docs/design-notes/SCHEDULER-SHARED.md` §2.1, §7, §8 (on `packet/SCHEDULER-SHARED-DESIGN`), design read GO with
amendments 6, 16, 26 (SCHED-1/All) and the orchestrator ruling of 2026-12-11. Base `origin/packet/TRAIN-3` `5ea65f0f`.
No migration, no SQL, no PostgreSQL file, no Critical path. Stops: none.

## Claims

1. `calendarRecurrence(rule, calendar, after, through, limit ≤ 400)` (`packages/canonical-model/src/calendar-recurrence.ts`)
   returns `{ occurrences: { key, dueAt, calendarVersion }[], next }` or `{ refused: 'recurrence.invalid' |
   'calendar.undeclared' | 'calendar.zoneUnknown' }`, exactly the §2.1 signature. Pure: no clock, no I/O.
2. Rule `calendar-recurrence/v1` (`CalendarRecurrenceRuleSchema`, closed, ≤ 2 KiB canonical JSON, lives in the new file,
   not `schemas.ts`, amendment 6): weekly (ISO weekdays, sorted unique; everyWeeks 1-4) or monthly (day 1-31 | last;
   everyMonths 1/2/3/6/12); `at` `HH:MM` or `businessDayStart`; `start`; optional `until` (inclusive) or `count` 1-999.
3. The occurrence key is the civil date in the company zone; a DST fold fires once, at the earlier instant (C8).
4. `dueAt` is the existing `localWallInstant` (`workflow-schedule.ts`, ADR-0083 A1): a gap time fires at the first valid
   instant after it (2027-03-14 02:30 Toronto → 03:00 EDT, C9). No second DST rule; nothing in workflow-schedule changed.
5. Day 29-31 falls on the month's last day; yearly Feb 29 → Feb 28 (C10). everyMonths anchors at the start month;
   everyWeeks counts weeks from the start in the calendar's `week_start` (amendment 6).
6. The governing calendar version of a day is the latest one whose `effective_from` ≤ that day's due instant in its own
   zone; each occurrence names it. A day before every version refuses `calendar.undeclared`.
7. Words: `calendarRecurrencePreview` ("Next: Mon 14 Dec 08:00, Mon 21 Dec 08:00, Mon 28 Dec 08:00"),
   `describeCalendarRecurrence`, `calendarRecurrenceProblem` ("Pick at least one day.", "A schedule runs at most once a day.").
8. No change for existing companies: nothing outside `canonical-model` imports it (test 15 scans `packages/*/src`,
   `apps/*/src`); no SQL, release, migration, snapshot, composition root or worker registration changed. The
   scheduler switch (ADR-0073, LOCAL_DEMO only) is untouched; SCHED-2a is the first caller.

## Decisions

- `count` counts the rule's dates from `start`; a skipped or paused occurrence uses up its place (amendment 6 asks).
- `zoneOffsetSeconds` was already exported (`date-time-field.ts`); nothing was added to `workflow-schedule.ts`.
- Reused: `localWallInstant`, `civilDayNumber`/`civilDateText` (date-maths), `canonicalize`. No recurrence code existed
  (grep: recurrence/rrule/everyMonths/daysInMonth: none).
- everyWeeks' week start is taken from the version governing `start`, so a later week_start edit cannot shift parity.
- `next` is the first occurrence not returned (past `through` or past `limit`), so a worker pages with `after = last key`.
- Amendment 16 parity test (SQL stores TS keys, checks only increase) is owed by SCHED-2a, the first SQL; none here.
- Amendment 26: no PostgreSQL file, so no shard joined; compile not touched (no declared record or drafter kind).

## Controls (`test/evidence/SCHED-1.expected-red.json`, all three reproduced and restored with `expected-red.mjs run`)

- `sched-1-c8-civil-date-key`: key = instant → C8 test red "occurrence keys are civil dates, not instants" (claim 3).
- `sched-1-c9-dst-gap`: offset after the day in place of `localWallInstant` → gap fires 01:30 EST, red (claim 4).
- `sched-1-c10-day-clamp`: no clamp → Feb 31 rolls to 3 Mar, red "February 2027 lands on the 28th" (claim 5).
- C8 scope: here it proves the key and the resume cursor; the second-insert half is SCHED-2a's PK control (C1).

## Gates (local, at head)

- typecheck, `eslint .`, `prettier --check .`: green. `node scripts/regen-shared.mjs` registered the test
  (`package.json` test:unit, hygiene inventory, reachability producers); `--check` current.
- `test/unit/calendar-recurrence.test.ts` 15/15 (1.8 s; property test 2026-2030 × Etc/UTC, Toronto, Vancouver,
  Lord_Howe against an Intl oracle, > 10 000 occurrences). `test:unit`: see the next line.
- `test:unit` 1557/1557 (after unshallowing the clone: a first run went 21 red only on `git show <old sha>`).
  rental-customize-discovery 52/52, every sandbox compile inside the unchanged 90 s wall clock (file 93.6 s alone).
- `expected-red.mjs validate`: 1915 entries in 151 manifests name live text. Full CI rides a train (not run here).

## Test it yourself (two minutes)

```sh
node --import tsx --test test/unit/calendar-recurrence.test.ts          # 15 pass
node --import tsx -e "import('./packages/canonical-model/src/calendar-recurrence.ts').then(m => console.log(m.calendarRecurrencePreview({pattern:{kind:'weekly',weekdays:[1],everyWeeks:1},at:'08:00',start:'2026-01-01'},[{version:1,effectiveFrom:null,timeZone:'America/Toronto',businessDayBoundary:'00:00',weekStart:1}],'2026-12-11T04:00:00Z')))"
```

Expect `Next: Mon 14 Dec 08:00, Mon 21 Dec 08:00, Mon 28 Dec 08:00`. Nothing changes in the app.

## Filed

- Three DST resolvers exist (`localWallInstant`, `wallTimeInstant`, `CivilCalendar.resolveBoundary`); this packet uses
  the one the design names. Unifying them is X7's existing note, not this packet.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SCHED-1", "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "ab61bb6cfd5368da6da483ed23cb1da24d2157db", "changedPaths": ["package.json", "packages/canonical-model/src/calendar-recurrence.ts", "packages/canonical-model/src/index.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/SCHED-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/unit/calendar-recurrence.test.ts"], "symbols": [{"path": "packages/canonical-model/src/calendar-recurrence.ts", "name": "calendarRecurrence"}, {"path": "packages/canonical-model/src/calendar-recurrence.ts", "name": "CalendarRecurrenceRuleSchema"}, {"path": "packages/canonical-model/src/calendar-recurrence.ts", "name": "parseCalendarRecurrence"}, {"path": "packages/canonical-model/src/calendar-recurrence.ts", "name": "calendarRecurrencePreview"}, {"path": "packages/canonical-model/src/calendar-recurrence.ts", "name": "describeCalendarRecurrence"}, {"path": "packages/canonical-model/src/calendar-recurrence.ts", "name": "calendarRecurrenceProblem"}]}
```
