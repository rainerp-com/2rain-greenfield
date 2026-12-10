# SHIFTS-DESIGN — work shifts, breaks and time off designed as generic Customize building blocks

Status: AMENDED

CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48460665621

- Design: [`docs/design-notes/SHIFTS.md`](../../design-notes/SHIFTS.md). Docs only; no product code, no migration written. Base `origin/main` `506750fd`.
- Amended: design read [`SHIFTS-design-read.md`](../reviews/SHIFTS-design-read.md) BUILD WITH AMENDMENTS; A1-A15, F1-F9, C13-C22 and doors D1-D8 folded (note §17).
- Narrative-only packet: declares no executable paths, so it owes no `record-claim` block.

## Claims (on paper)

- **Shift patterns** are a release member `declareShiftPattern` (cycle of 1-56 days, wall-time shifts, planned unpaid break), with form and drafter (SH01-SH03).
- **Schedules** are a member `addWorkSchedule` on any worker-like record type (X6 worker target or a bookable resource type). Assignments and exceptions are runtime, append-only rows written by `schedule_apply` (M1). Each assignment freezes its pattern and allows one live schedule per worker per date.
- **Breaks** are a tenant-wide `setBreakRules` (`none | clockOut | autoDeduct`). Each deduction is a derived, labelled day line: paid = union worked − max(0, required − taken). The rules never write a time-entry revision. The deduction is frozen at TIME-CLOCK slice-5 approval.
- **Time off** is an ordinary Customize record type plus lifecycle. It reuses `declareBookingSlot` (role "Time off" on the worker's diary) and `requireApproval`. It adds `addBookingOnMove`: Approve books and Cancel cancels the record's own role in the move's transaction, through move-only `book` / `moveCancel` writer commands on a move-only slot (A1, A4).
- **Dispatch** refuses approved time off through the existing diary exclusion (`0088:80-82`) on every channel. It warns for pending time off and for off-shift time, on every channel (A12).
- **`declareResourceBlock` was rejected for time off**, with citations: it is an undated predicate on the resource's own enum (`0090:1-42`). It stays the tool for undated statuses.
- **Overtime classification, accrual balances, and holiday calendars are out of scope.**

## Storage

- **M1** work schedules: tables, heads exclusion, writer, and windows read.
- **M2** booking on move: a Critical `booking_apply` change (`moveOnly`, `book`, `moveCancel`).
- **M3** day-summary read.
- All three are Critical (`db/migrations/**`).
- No change to the `booking_commitments` table or `time_entry_revisions`.

## Controls (silent-harm only; design §12)

- C1 entries never rewritten
- C2 no double deduction
- C3 union, not sum
- C4 approved time off blocks every channel, with a race test
- C5 approve is atomic
- C6 cancel frees the diary
- C7 booked fields locked
- C8 no cross-company detail
- C9 one live schedule per date
- C10 DST from instants
- C11 frozen pattern
- C12 the requester never approves
- C13-C22 from the design read (move-only, atomic book, whole days, midnight offsets, decision runs move, merged windows, warnings everywhere, every way out cancels, started time off, billed slot)

## Test it yourself (per slice, each under 10 minutes; design §13)

1. Add a 4x10 pattern (form) and a days/nights rotation (drafter). Put Bea on 4x10 and add an extra Friday shift. Open My shifts at 390 px.
2. On the desk, Bea's off-shift hours are shaded. Hold her on a Saturday: you get a warning, the hold succeeds, and the bar shows "Outside shift".
3. Request Tue-Thu vacation; it shows a pending warning. Approve it: a Wednesday hold is now refused with its sentence. Cancel it: the hold succeeds. Approve over a held job: refused, and the refusal names R-204.
4. Bea cannot approve her own request; the lead decides it from the worklist.
5. Set auto-deduct after 6 h and clock 08:00-15:00. The day shows "−0:30 unpaid break, Paid 6:30"; the entry still reads 7:00.
6. After TIME-CLOCK slice 5: approve a week, export it, and check paid, deducted and vacation hours.

## One-way doors (owner; design §14)

1. Shared diary: time off in company A blocks company B.
2. DST rule for wall times.
3. The paid-time formula.
4. Patterns are frozen per schedule.
5. Deduction allocation to a job entry.
6. Time-off hours = scheduled hours.
7. D1-D8 from the design read (whole day, past time off, move-only slots, one schedule tenant-wide, hours freeze, ended time off, threshold cliff, permanent ids).

A recommendation is given for each.

## Decisions

- Off-shift time and pending time off warn; only approved time off refuses (Q1, Q2).
- Breaks are tenant-wide because the person is tenant-wide (TIME-CLOCK §5.2 precedent).
- Payroll worked time is the union of intervals; per-entry `seconds` stays the job-cost basis.
- Started time off books the diary from the approval instant on; the 31-day backdate is withdrawn (A2, Q9).
- Approval (slice 4) follows a permission-guarded Approve (slice 3), so the diary block ships before the X30 path work.
- Not verified, left to the slices (design §16):
  - a field-lock declaration
  - a background band in resource rows
  - the Party worker page as a Customize page
