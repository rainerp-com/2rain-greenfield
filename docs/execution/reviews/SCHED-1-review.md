VERDICT: FIX

Read: origin/packet/SCHED-1 a60088b2 (4 commits, 8 files) against base 5ea65f0f (origin/packet/TRAIN-3 is now ecbee4cc; merges
clean). AGENTS.md, the record, design note section 2.1/5/6/7/8, the design read with the ruling and owner addendum, 0073, and
origin/packet/SCHED-2a 741b6c38 (the first caller) for the wiring only. Paths below are under packages/canonical-model/src/.
Executed in an archived tree with node directly: the test file 15/15 (with the barrel import stubbed: the laptop's installed zod
is 4.1.12, the branch pins 4.6.6, so index.ts does not load here; not a branch defect). C8, C9, C10 mutations applied by hand:
each reds its named test with the declared text, and the file restores byte-identical.
Scope note: this packet is the pure calendar function only. It has no permission, robot-account, SQL or money code, so the
owner's robot-account ruling (D2/D3) is not exercised here; that is SCHED-3a. No money arithmetic exists to check.

FINDINGS

1. calendar-recurrence.ts:309-313 and :530-532 (also :108-117, :207-209) - a calendar version is looked up by its number alone,
   but 0073 numbers versions per calendar (PK (calendar_id, version)), and the first caller passes the tenant default plus the
   company override in one list (SCHED-2a 0141 schedule_calendar_rows; schedules.ts:45 carries calendarId). Default v1 and
   override v1 are both "version 1"; `versions.find(entry.version === ...)` on the latest-first list returns the override.
   Failing example (run): calendar [{version 1, effectiveFrom null, America/Toronto, weekStart 1}, {version 1, effectiveFrom
   2027-03-01T08:00Z, America/Vancouver, weekStart 7}].
   (a) Every 2 weeks on Sun, start 2027-01-02: with the default alone the keys are 01-03, 01-17, 01-31; with the future override
       present they become 01-10, 01-24. A company override saved in March moves a running biweekly schedule to the other weeks
       in January. This contradicts the record's decision "a later week_start edit cannot shift parity" and claim 5.
   (b) Daily 08:00, preview at 2027-02-25T20:00Z prints "Next: Fri 26 Feb 05:00, Sat 27 Feb 05:00, Sun 28 Feb 05:00" while
       calendarRecurrence fires them at 13:00Z = 08:00 Toronto. The preview shows the wrong hour (claim 7).
   (c) Every returned occurrence says calendarVersion 1 on both sides of the change, so the design's "re-derive next_* when the
       stored calendar_version differs" (section 6) cannot see default v1 -> override v1.
   (a) is silent harm (AGENTS section 4: a schedule fires on the wrong dates). No test passes two versions with the same number.
   Fix inside this packet, signature unchanged: occurrenceOn keeps the governing ResolvedVersion object and anchorWeekStart and
   the preview use that object instead of re-finding it by number; this alone cures (a) and (b). Add the two-calendar case to
   tests 5 and 10 and to the preview test. For (c) the orchestrator rules, since it changes the section 2.1 signature that
   SCHED-2a builds on: add calendarId to CalendarVersion and to each occurrence (SCHED-2a's ScheduleCalendarVersion already has
   it) and refuse a repeated (calendarId, version).

2. test/unit/calendar-recurrence.test.ts:622-639 - test 15 fails as soon as SCHED-2a is on the same tree. It refuses any file
   under packages/*/src outside canonical-model containing the text "calendarRecurrence"; SCHED-2a 741b6c38 adds
   packages/runtime/src/schedule-work.ts, which has it at lines 6, 35, 76, 83, 97, 100 (a parameter name and comments, not
   an import). Run: with that one file copied into the SCHED-1 tree, test 15 is "not ok", offender
   packages/runtime/src/schedule-work.ts. It announces itself (CI red on the train), so it is a one-line fix, not harm. Both are wave-1 packets for the same train, and package.json plus test/helpers/reachability-producers.ts also
   conflict between the two branches (git merge-tree; regen-shared resolves those). Fix: match an import of the module
   (from '...calendar-recurrence' or the named import from the package), or list the allowed first caller, so the test still
   proves claim 8 without going red on the packet the record itself names as the first caller.

3. calendar-recurrence.ts:108-117, :143-151, :178-192 - the input contract does not match what 0073 or the first caller holds,
   and each mismatch comes back as the wrong refusal, "calendar.undeclared" ("Set your company's time zone"), for a company
   that has a calendar. Run: businessDayBoundary '06:00:00.5' -> undeclared (0073's column is `time`, fractions allowed;
   workflow-schedule.ts:208 accepts them); effectiveFrom '2027-01-01 00:00:00+00' (PostgreSQL text) -> undeclared;
   effectiveFrom as a Date (what SCHED-2a's port yields, schedules.ts:37-48) -> undeclared. The Date case should be a type error
   when SCHED-2a binds the real function (string | null against Date | null; by reading, not compiled), so it needs an adapter
   there, not a change here; behind a cast it would stop every company with a dated calendar version from firing. SCHED-1's
   part: accept a fractional boundary, state the accepted forms in the CalendarVersion doc, and return a code other than
   "undeclared" for a malformed calendar row. Filed for SCHED-2a: its amendment-16 parity test must run the real function over
   rows read from PostgreSQL, not the dailyAtRecurrence stand-in.

4. calendar-recurrence.ts:385 against :528 - one day before every version refuses the whole call, and the preview hides it.
   Run: a single version effective 2026-06-01T00:00Z (Vancouver), daily rule starting 2026-05-30: calendarRecurrence ->
   {refused: 'calendar.undeclared'} for after = null and for any cursor before the gap, permanently; calendarRecurrencePreview ->
   "Next: Mon 1 Jun 08:00, Tue 2 Jun 08:00, Wed 3 Jun 08:00". The person is promised runs that the worker refuses. Same when the
   calendar is declared at 10:00 and the schedule starts that day at 08:00. Unreachable while the list always begins with the
   tenant default at -infinity, so this is latent; but the two functions must agree. Fix: the preview returns the "Set your
   company's time zone" sentence when calendarRecurrence would refuse (or both skip undeclared days and say so in claim 6), with
   a test.

5. calendar-recurrence.ts:222-228 - monthly rules use Date.UTC, which reads years 0-99 as 1900-1999 (date-time-field.ts:284-288
   documents this and provides utcWallMs). Run: {monthly, day 1, everyMonths 1, start '0050-01-01'} -> first key '1950-01-01';
   the weekly path gives '0050-01-01'. Not reachable from a sane form. Fix: use utcWallMs, or bound `start` in the schema
   (for example year >= 1970), which also bounds the catch-up scan.

6. calendar-recurrence.ts:147-151 and :507-512 - loose edges, no harm today: `through` '2027-02-30T00:00:00Z' is accepted
   (Date.parse rolls it to 2 March) although an `after` of '2027-02-30' is refused; the preview's `count` is unchecked (0 prints
   "No more runs." for a live rule). Fix: round-trip check on the instant; clamp count to 1-10.

7. docs/execution/packets/SCHED-1.md:16-18 (claim 6) and the rule at calendar-recurrence.ts:291-300 - "latest effective_from at
   or before the due instant" equals 0073's business_calendar_at only if the caller has already cut the tenant default at the
   override's first version (0073 puts the override first whenever it has a version in force, whatever the default's later
   versions say). SCHED-2a's SQL does that cut; the record and the CalendarVersion doc do not say the caller must. Run: default
   v2 effective 2027-01-01 plus override v1 effective 2026-06-01 passed whole -> February 2027 is resolved in the default's zone;
   0073 says the override's. Fix: one sentence in the doc comment and claim 6, or do the cut inside using calendarId (finding 1).

Checked and found true: claims 1-5 on a single calendar (signature, closed schema, civil-date key, localWallInstant reused
unchanged, clamp, anchors); count/until; paging and `next`; no clock or I/O in the file; nothing else in the tree imports it at
this SHA; no file outside the eight in the record-claim changed; record 74 lines; hygiene inventory and producer order match.
C8 here proves the key format and the resume cursor only, as the record says; "never twice" is SCHED-2a's PK control.
Not run here: typecheck, eslint, prettier, the full unit suite, expected-red.mjs validate (plausible, unverified). The record's
CI tier is "full (pending)" with no PR run URL; AGENTS section 5 makes that ineligible for the queue until the train run is named.

FOR THE OWNER
The calendar rule works for a company with one calendar, but once a company has its own time-zone setting on top of the default, an every-two-weeks schedule can shift to the wrong weeks and the "Next:" line can show the wrong hour; a small fix is needed now.
Nothing in this piece touches permissions, money or existing companies; the robot-account rule you approved will be built and checked in SCHED-3a.

## Orchestrator ruling (2026-12-11)
FIX: all seven findings. (1) Blocking: calendar versions are keyed by (scope, version), never by number alone; the default-v1 plus company-override-v1 case is a test and a control. (2) Match imports, not text, so SCHED-2a does not red it. (3) Malformed calendar rows refuse with a calendar-invalid refusal, not calendar.undeclared. (4) The preview and the call agree on days before every version. (5) Use the wall-clock helper or bound the start year. (6) Refuse impossible dates; validate the preview count. (7) Put the pre-cut rule into the contract, with a test. Reviewer: Fable 5.2.
