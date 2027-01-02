# BATCH-315 — The first choices of the engines: how a booking is made, and how stock is corrected

Status: BUILT. Each piece has its own independent read.
CI tier: pull request

## For the owner

How a booking is made, and what a correction of stock asks, are now put together
from small choices instead of one fixed way. What a company uses today is one of
those combinations and does the same as before. New combinations can be set up
in Customize. In the real sign-in they stay closed until you say yes.

## Pieces

| Piece | Record | Migration |
| --- | --- | --- |
| PICK-1, booking and stock | `PICK-1.md` | 0562, 0563 |
| Nine older deliberate breaks | below | None |
| The database tests packed by their real time | below | None |

## Nine deliberate breaks that no longer named the right place

All 239 breaks of batches 312 to 314 ran at c457f8e1d1. Nine did not go red as
written. Each test still holds; the texts are put right here and ran again.

- `going-out-own-company-bills` stayed green. Batch 312 asks for the company earlier on the same path, in `suppliedBills`, so the older condition in `bills-paid-fact.ts` is never reached with another company's bill. The break now takes out the one that decides, and the test goes red. The older condition stays as a second lock that no test shows by itself.
- `adopt-yes-that-ended`, `workflow-yes-lapsed-not-applied` and `workflow-yes-pushes-nothing-off` broke a sentence that a later migration (0538, 0509, 0507) exchanges, so the database could not be built. They break the later sentence now, and are pinned by hand in `expected-red-live-target.test.ts`, because it stands in a DO block.
- `workflow-yes-asked-again` named a case by its old title.
- `change-act-asking-closed` left out one case that goes red too. `described-repairable-authority` listed every kind of change, so each new kind made it wrong; it now lets one kind that may be repaired and one that may not change places.
- `ch1-money-ends-unsaid` and `history-rule-taken-off` go red at a check that says it in other words.

## The database tests, packed by their real time

GitHub lists at most 1,000 files of a run, and a run stood at the 960 that the
repository allows. The seconds of each file are measured now from three whole
runs (53220113231, 53226757211, 53233116897): in 2,536 of 2,725 groups from the
time between the files' own lines in the log, in the others by share. The
written estimates were a fifth too high in sum, and too low for some. Packed
again with the same limits (480 s for a group), 2,193 files need 784 groups and
not 916. No test, limit or required check is changed.

`whole-shop-rental.test.ts` keeps its written 1,068 s: it is one single test,
took 1,118 s in the median, and the ceiling for one file is 1,100 s. It sets
how short a whole run can be, and is the next one to make faster.

## Recovery of the full run

Full run 53266420953 had five underlying failed jobs (the reachability and CI
gates failed downstream). The derived lists, manual control pins and booking
refusal classification were corrected and checked locally; the remaining
large-list failure read 100,003 rows at 46f035b50d. The independently accepted
list-planning change 3f91e94b5f retains the existing read and snapshot rules;
its full focused PostgreSQL file passed 11/11, reading one matching row in the
same 100,000-record test. Booking fixture isolation and the time-total control
re-pin were independently accepted at b63d95634c and 6c9d8052a0. At 6c9d8052a0
normal booking PostgreSQL passed 6/6. The exact length and time-total controls
are still running on GitHub at 53273856134 and 53273673722. The next full CI
run and its gate are required before queuing this request.

Full run 53274382106 at 0a416ced passed quality, both architecture suites, all
unit and browser jobs, and all other database suites. Shard 775 found a test's
no-price regexp matching `200` in an opaque random chooser identifier; the
actual answer said no price. Keep the no-price assertion on every other word
and value, exclude only valid opaque UUIDs and the answer's volatile time,
and require no total. Shard 525 timed out at 30 minutes: its first file passed
but took 1,098 s. Assign that file its own shard with the existing 1,068 s
maximum estimate (the 1,100 s ceiling includes shard steps), and keep the
remaining two files together. No test or time limit is relaxed. Both fixes
need current-head proof; the full gate remains required.

Full run 53280340091 on the same reviewed tree at eb5c5c0f was cancelled with
three failed database shards and one unit timeout. The older standing-yes
assertion also matched `200` in a random opaque identifier; its full words
check remains, and only valid ask/record UUIDs and recorded-time fields are
excluded from the amount check. The lost-says statement was cancelled, and
work-plan measured 3,323 ms; no timeout or performance threshold was relaxed.
Diagnostic retry of that exact commit: shards 15, 102 and 710 passed.
Unit part 6 timed out after 864 passes; split 82 files (1,211/1,207 estimated s).
Run 53287687413: 834 jobs passed; only fixed join suite assertion red (now 14,
focus 12/12), then reachability/gate refused. All 876 unit files run unchanged.
