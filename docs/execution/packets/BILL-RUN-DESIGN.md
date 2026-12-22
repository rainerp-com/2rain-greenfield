# BILL-RUN-DESIGN — bills made each day without a person having to remember, and sent to the customer: designed, not built

Status: BUILT (design only)
CI tier: pending quick
Design only: no code, migration, grant or test. Critical paths touched: none. Base `origin/packet/BATCH-254` `abe1ec436`. Note: [BILL-RUN](../../design-notes/BILL-RUN.md).

## What exists, what is missing
- Exists: a once-a-day calendar with catch-up and retry (SCHED-1, 2a, 2b), a private inbox channel (SCHED-4a), a Generate that cannot charge the same thing twice, sealed connection keys and one guarded way out.
- Missing: the robot account's authority (SCHED-3a), a host outside the demo, a yes that outlasts 15 minutes, every part of outgoing email above the transport, and any page where a customer simply opens an invoice.

## What the note decides or proposes
1. One setting per price rule, off by default: prepare; and issue; and send. Kept beside the rule, not in the release, so Off is immediate.
2. The shared block is "every day, for each record where X is due, do Y": the existing schedule plus one table of items. Billing is only its first use.
3. First slice: a "Ready to send" list with "Mark as sent". No robot, no email, no owner's yes.
4. Email with the PDF is recommended over a link. No provider is chosen; no key is typed into chat or git; tests cannot send.
5. Ten slices with migration, grant and yes named; eight owner questions in one place (note, section 6).

## Findings the orchestrator should know
- **Even making a draft unattended needs the owner's yes.** Generate is `humanRequired` (`billing-binding.ts:629`), and the SCHED-3a design read (amendment 7) says a robot never meets such a step.
- Issue needs a named human and a yes at most 15 minutes old (`0076_open_items.sql:115`), so level (b) changes the money path.
- **A voided invoice would be billed again next morning**, because Void frees its charges. The design puts the record on hold.
- Pausing a schedule does not stop a running worker, and only the person who saved it may pause it (`0162_schedule_lifecycle.sql:330-362`). Stop must end the authority.
- The brief cites ADR-0095 decisions 4 and 5; that ADR was never accepted. The same limit binds through the plan (`:282`, `:3398-3403`).
- ADR-0080:271 already names a first mail provider. The note treats the choice as open (Q7).
- Several rules on one record type share one Generate, so the lowest setting among them applies.
- The calendar runs once a day: a period ending on day 28 is billed the next morning unless a person presses (Q5).

## Join notes
- BILL-AT-CAP-1 owns "due" and the "Ready to bill" list; slice 1 and slice 4 read them. Its branch held no commit of its own when this was written, so its names are from its brief.
- CREDIT-PART-1 must also set the hold of slice 4.

## Gates
- `scripts/check-records.sh` ran (report-only in build mode). Note: 120 lines (limit 120).

## Not verified
- No product test, type check, production build or PostgreSQL run: nothing executable changed. No design read yet; one is owed before slice 2 (Critical).
- Sizes of slices are estimates.

## Test it yourself (five minutes)
1. Read the first page of the note ("In plain words, for the owner").
2. Take one hire you know: out 4 May 10:00, price reached 19 May at 14:00. Under (a) you should expect a draft on the morning of 20 May; under (b) an issued invoice; under (c) an email.
3. Answer section 6. Slice 1 needs none of the answers.
