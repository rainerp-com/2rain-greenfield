# SCHEDULER-SHARED-DESIGN · One routine/recurrence block for scheduled reports, AI routines and recurring journals, designed

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration written · Critical paths touched: none · stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f` (migration top 0140).
Design note: [`docs/design-notes/SCHEDULER-SHARED.md`](../../design-notes/SCHEDULER-SHARED.md).
Chartered by REPORT-BUILDER design read amendment 21 (RB-10 HELD) and the GL-CLOSE-FX ruling of 2026-12-11 (RECUR-1 waits).

## Summary

One schedule store, one pure `calendarRecurrence` function, one occurrence table (the "fired once" fact, keyed by civil date),
one worker on the existing supervised poll, and four kinds: `report.deliver` (RB-10), `agent.run` (AI S3b), `record.repeat`
(GL RECUR-1, S17 reuses), `notice` (REVREC due reminder). A sessionless run acts as its own AUTOMATION principal (or the AI
employee) for a named holder under a **standing authority**: live holder grants ∩ saved scope ∩ company, checked in SQL in each
call's transaction, refused at the write when revoked. Reports are read as the recipient and delivered only to them. The
scheduler stays off outside the local demo (ADR-0073).

## Claims

1. Existing scheduler, worker, timer, date-trigger, calendar, sessionless-authority, ledger-grant, inbox and file code is cited
   with file and line (note §1), including AI-EMPLOYEE-S1's issuance on its branch.
2. One occurrence per (schedule, civil date) and one effect per (occurrence, recipient or step), held by keys and receipts (§5).
3. A schedule confers no grant; holder loss suspends at the next call; revoke refuses at the next write (§4).
4. DST and zone rules reuse `localWallInstant`; missed runs are recorded and fired per kind policy, never a burst (§6).
5. Fourteen expected-red controls for silent-harm claims (§7).

## Decisions (one line each; Recommended in note §9)

- D1 one block, host-registered kinds · D2 own AUTOMATION principal (AI for routines), holder as initiating human (identity ruling).
- D3 live holder grants ∩ saved scope ∩ company · D4 reports read as the recipient, holder permission as the gate.
- D5 holder loss → suspend + owner takeover by a new authority · D6 expiry setting, Recommended 12 months.
- D7 missed: reports/routines latest only, drafts each · D8 no back-firing · D9 company zone, civil-date key, ≤ once a day.
- D10 inbox gains a channel pointing at a stored result (file on open, receipt then; retention Recommended 30 days).
- D11 email link-only; attachment a setting after counsel · D12 scheduler switch unchanged (ADR-0073).
- D13 SCHED-RUN-1 keeps its run queue, uses `notice`; automatic posting waits for a money ruling · D14 one occurrence table.
- D15 SCHED-3 lands an ADR-0073 amendment (standing authority).

## Slices (about one day each)

SCHED-1 recurrence function (—) · SCHED-2 store + worker, Critical, migration (SCHED-1) · SCHED-3 standing authority, Critical
(SCHED-2, AI-EMPLOYEE-S1 merged) · SCHED-4 inbox channel + `notice`, Critical (SCHED-3) · SCHED-5 screen + drafter (SCHED-4).
Consumers: RECUR-1 (SCHED-3) · RB-10 (SCHED-4, RB-3b, RB-2b) · S3b (SCHED-3, AI S2, S3a) · SCHED-RUN-1 notice (SCHED-4).

## Owner questions

D2/D3 (identity: who a sessionless run acts as) · D6 expiry · D10 retention · D11 email attachment.
Lawyer: emailing customer or staff data to mailboxes (note §9, LAWYER). Accountant: none.

## Gates

Docs only: `scripts/check-records.sh`. No CI dispatched, no PR (routine instruction). Design read owed before SCHED-2.

## Test it yourself (after SCHED-5 and RECUR-1, local demo with the scheduler on)

Books → Journal template "Rent" → Repeat monthly on the 31st → preview shows 28 Feb. Pause it, wait past an occurrence, resume:
nothing is created for the paused month. Remove your Books role as an owner: the schedule shows "Paused: … no longer has access".
