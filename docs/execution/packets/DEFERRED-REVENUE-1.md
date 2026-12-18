# DEFERRED-REVENUE-1 — Invoice lines recognized month by month from deferred revenue

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/DEFERRED-REVENUE-1` from `claude/batch-240` at `3071170a5`. Critical: `db/migrations/0184_ledger_recognition.sql`, `test/architecture/engines.manifest.json`.
Merge: only after owner approves the rulings below

**Today (before this packet).** The core role `deferred_revenue` and starter account 2200 exist (0071:55, 0074:218); the journal already has kind `recognition` with a recognized-through date (0071:122-147); ADR-0093 §2 names "recognition over [start, end) through a holding role". A line could pick deferred revenue as its role (`counterRoles`, open-item.ts), but nothing ever moved it to revenue: no schedule, no run, no void handling, no Customize choice.
**Built (smallest generic slice).** Any owner-built lined invoice (receivable debit) can declare "recognize lines over time" through the existing Customize change `declareOpenItemPosting` (`recognizeOverTime: endDate | periods`), from the visual builder or the scripted drafter (same schema, no new AI exception). Customize adds "Recognize from" plus "Recognize until" or "Recognition periods" to the lines. At issue a dated line credits deferred revenue instead of its income role, and its monthly schedule is frozen in the issue transaction (the approver's digest covers it). A period run, reviewed then confirmed under the new permission `recognition_run`, posts one `recognition` entry (Dr deferred / Cr income) and records one numbered posting per line-period. A run is reversed by its exact mirror. A void stops recognition; the first run on or after the void moves recognized revenue back.
**Follow-ups (one line each).** REVREC-SURFACE-1: a released "Recognize revenue" operation and signed-in page, and Close refusing while recognition is due (ADR §8). REVREC-CREDIT-1: credit-note lines naming an invoice line reduce its schedule. REVREC-DAYS-1 and REVREC-MILESTONE-1: by-day and by-milestone spreads. PREPAID-EXPENSE-1: the bill-line mirror (not nearly free: payable side flip, stock-line exclusion, own controls). REVREC-CARRYIN-1: carried-in invoices with open deferrals. REVREC-DIMENSIONS-1: cost object and dimensions on recognized revenue. REVREC-REPORT-1: a deferred revenue waterfall read.

## Rulings for the owner
1. Spread: each month in the line's date range gets an equal share, whatever day it starts (recommended). Rejected: share by days, as ADR-0093 §4 words it; approval amends §4, and by-days stays a follow-up option.
2. Rounding: the amount recognized through month k is the line total × k ÷ number of months, rounded half to even; each month takes the difference, so months differ by at most one cent and the last month ends exactly at the line total (recommended). Rejected: the same rounded share every month with the last month taking what is left, which can go negative (5 cents over 8 months leaves −2 cents).
3. Dates: a month's share is booked on the month's last day, or on the invoice date if that is later (recommended). Rejected: booking revenue before the invoice exists in the books.
4. Order: a run for a month refuses while an earlier open month still has shares due; shares of a month that was closed without a run are booked in the next run's month (recommended). Rejected: silently booking an open earlier month's revenue into a later month.
5. Void: voiding stops all further recognition, and revenue already recognized moves back to deferred revenue in the first run dated on or after the void (recommended). Rejected: doing it inside the void, which the ledger cannot (one entry per transaction), or refusing to void after recognition.
6. Credit notes: in this slice a credit note against a deferred invoice reduces income itself and the invoice keeps recognizing its full schedule, so totals are right but timing is not (recommended until REVREC-CREDIT-1). Rejected: guessing which line a credit note reduces.
7. Accounts: deferred revenue goes to the company's deferred revenue account; each month's revenue goes to whatever account the line's income role maps to on the run date (recommended, as every other increase). Rejected: freezing the income account at invoice time.
8. Permission: one new permission, "run revenue recognition", covers running and reversing a run, separate from closing the books (recommended). Rejected: a second permission for reversing.
9. Tax stays recognized at invoice; only the line's net amount is deferred. No variance role or tax treatment is chosen (ADR-0093 lines 431-451 untouched).

## Claims
1. A dated line's amount is credited to deferred revenue at issue, never to its income role; undated lines post as before (`open_item_post_plan`, 0184).
2. The deferred credit equals the frozen schedule, and each line's months sum exactly to the line, checked in the plan and at commit for every issue path (`ledger_recognition_issue_complete`).
3. A line-month is recognized at most once while it stands (`ledger_recognition_posting_order`); a repeated confirmation is refused as changed or nothing due.
4. A voided invoice is never recognized again and its recognized revenue is undone (`ledger_recognition_due`).
5. No run posts into closed books (the unchanged writer, 0155) and each run's entry equals its postings (`ledger_recognition_run_complete`).
6. Only a person whose published role includes `northstar.ledger:permission.recognition_run` may review, run or reverse; the run is company-scoped and confirmed by digest.

## Decisions
- Widened `declareOpenItemPosting` and `counterRole` (optional `recognition`), no new change kind; drafter guidance and targets updated.
- Migration 0184 (next free number) is unavoidable: three append-only tables and wrappers. The writer is not edited; a recognition entry is dated by noon of its day in the company calendar, checked to fall on that day.
- Reader rung 127 (`RECOGNITION_OPERATION_READER`) guards releases that declare recognition.
- Outside topic, minimal: `platform.open_item_post` is wrapped (renamed, not edited); the issue review summary in `open-item-capability-executor.ts` lists each deferred line's months.
- Engine names `ledger_recognition_run`/`_reverse` added to the engines manifest; three tables classified tenant-scoped; a line may span at most 120 months; kernel note gains one row.
- The PostgreSQL test disables only the gateway's trust-receipt trigger, because no released operation reaches the run yet (REVREC-SURFACE-1).

## Controls
`test/evidence/DEFERRED-REVENUE-1.expected-red.json`, all in `test/postgres/ledger-recognition.test.ts`:
revrec-recognized-twice -> claim 3; revrec-total-differs -> claim 2; revrec-after-void -> claim 4; revrec-closed-period -> claim 5.

## Gates
Lane, local PostgreSQL 16: typecheck clean; eslint and prettier clean on touched files; `test/unit/recognition.test.ts` 6/6; 21 related unit files 332 pass, 10 fail only on a shallow-clone `git show` of an old commit; `test/postgres/ledger-recognition.test.ts` 8/8; regression `open-item-posting` 9/9 and `open-item-issue-apply` 36/36; expected-red 4/4 killed and restored; `regen-shared --check` current; `db/schema.snapshot.json` regenerated locally (collation reorder of two unrelated overloads reverted). Architecture files touched pass; `preflight` #8 and the docker-guard tests fail identically on the base.

## Test it yourself
With PostgreSQL (`scripts/dev/fake-docker.sh` on PATH as `docker`):
```
node --import tsx --test test/unit/recognition.test.ts
node --import tsx --test test/postgres/ledger-recognition.test.ts
node test/helpers/expected-red.mjs run --manifest test/evidence/DEFERRED-REVENUE-1.expected-red.json
```
In plain terms: in Customize, open "Issue posting" for an invoice type with lines and choose "Recognize lines over time: from a start date to an end date". Draft an invoice dated 15 January with a 100.00 line from 1 January to 31 March. The issue review says "Deferred 100.00, recognized monthly over 3 periods" and the journal shows 100.00 credited to deferred revenue. Running January moves 33.33, February 33.34, March 33.33; a second January run finds nothing due. Void another such invoice after January: the next run moves January's revenue back and nothing more is recognized.
