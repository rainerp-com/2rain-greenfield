Verdict: REVISE
a97f0d5f2f4135c7b2d567563b4039cecff2fe45

Design verdict: **GO WITH CHANGES** (line 1 uses the only other word the publishing script accepts). Read only; nothing was run. Read against the note's own tree and `packet/SCHEDULER-SHARED-DESIGN` `f6ad86b2b`. BILL-AT-CAP-1 had no commit of its own yet (tip `844167145`), so its list was judged from its brief. `P/` = `packages/postgres-provider/src/`, `M/` = `db/migrations/`.

The shape is right: one daily list, one item per record, the existing Generate and Issue, a robot on behalf of a person, off by default. The money lock holds. But five things would go wrong silently if built as written: the robot overwrites a draft a person corrected (3), a voided invoice made by a person is billed again (5), a credit wrongly stops later bills (6), the robot can give itself a person's yes (13), and "next morning" breaks the owner's 28 days (22). Two more would simply not work: the robot is refused by the price lookup in SQL (10), and a made draft has no invoice date, so it cannot be issued (19).

## 1. What the note says exists or is missing
Correct where opened: no caller of `scheduleWorkRegistration`; demo-only host; 5-second pass; three leases; UUID-only request key; Generate `humanRequired` (`billing-binding.ts:629`); 15-minute approval (`M/0076:115`); own-schedule pause (`M/0162:330-362`); connector transport unused by product code and demo-only; ADR-0095 never accepted; 24-hour contact link; no typed email field.
Wrong or incomplete:
- **"Void or credit ... frees the charges."** Only Void does (`M/0082`, `open_item_mark_supplied`). A credit leaves the line billed (CREDIT-PART-1, claim 6).
- **"At the exact revision it left"** is not enough: adding, editing or removing an invoice **line** does not move the header's revision (`writeSuppliedDraft` takes the header `FOR SHARE` and never bumps it). Issue also checks `lineSetDigest`.
- **Missing from the table:** SQL functions that look up the caller's own roles; an invoice date; who makes the PDF when nobody is there.

## 2. The four guards, tried
| Tried with | Result |
| --- | --- |
| Two workers; a person pressing Generate at the same moment | Holds. The coverage row is locked before anything is read; the second finds the first's lines |
| The next day, nothing changed | Holds: nothing due |
| The next day, the record was edited | One invoice still, but the draft is redone (change 3) |
| Crash between draft and issue | No second invoice. But next day nothing is due, so nobody comes back to issue it (change 2) |
| A person presses Issue at the same moment | Holds: the header lock lets one through; the robot must read the other as "done", not as a failure (change 4) |
| A person corrected a line of the draft | **Fails.** `edited` lines are stale (`billing-charge-set.ts`, `liveCoverage`): the next run withdraws the correction and writes the old amount back |
| A removed draft | **Fails** without the hold: an archived draft is stale too and is drafted again |
| A voided invoice | **Fails** when a person made or issued it: the note's hold covers "a run's invoice" only |
| The same, by the "Ready to bill" press | **Not decided** in the note: one press for all rows would bill it again |
| The same, price rule replaced meanwhile | Fails if the hold is kept per rule: after a void there is no live charge, so `unknownCoveragePlans` finds nothing to refuse |
| A part credited invoice | Not billed twice. The proposed hold does harm: the next 28 days are not billed until someone presses |

## 3. Required changes
**Never twice, never over a person's work (slices 3 and 4)**
1. The Generate request key is derived from the item (run, record, step), and the record revision read when the item is first tried is stored on it and reused, so that a retry finds its receipt and a new day never gets yesterday's "nothing due".
2. Each run lists the records to look at AND every open draft the robot made that is not yet issued, and at most one unfinished item may exist per company, record and step across all days (partial unique index).
3. The robot skips a record, with the reason on the list, when its open draft was made or touched by a person: any line added, edited or archived, or the header changed; it never withdraws or refreshes such a draft and never adds lines to it.
4. Before every step the robot reads the invoice's state first, and "already issued by a person" finishes the item as done.
5. The hold is worked out, not written: a record is held when any of its charges was issued and then released by a void, or stands on an archived draft, whoever made that invoice and under whatever price rule, until a later "Bill this again" fact or a later Generate pressed by a person on that record.
6. A credit sets no hold; delete it from section 2 and delete the CREDIT-PART-1 join note.
7. The hold sits in the one shared "due" reader, so the "Ready to bill" list shows a held record apart with "Invoice 1042 was voided on 3 June", never picks it by default, and bills it only by "Bill this again"; tell BILL-AT-CAP-1 this now, because its list has the same trap without any robot.
8. The run lists candidate records only and each item works out what is due, because working out charges is limited to 25 records a page (`RUNNING_CHARGE_PAGE_LIMIT`) and will not fit a 5-second pass for a few hundred records.

**Authority (SCHED-3a, slice 2)**
9. The request context gets a third kind of claim beside a person and an AI employee (authority, item or occurrence, lease token, holder, company); `humanActorIssuer` in `serving-gateways.ts` then records AUTOMATION, because today it records every caller without an AI claim as HUMAN, and Issue would take that as the approving person.
10. The transaction names the authority to SQL (as `north_star.ai_issuance_id` does), and one SQL function answers "the holder's live rights ∩ this authority's list ∩ this company"; slice 4 adds it to `billing_has_grant` (`M/0057:31`, which knows no delegation and refuses a caller without a role) and slice 5 to `ledger_may` (`M/0157`), with nothing else widened.
11. The policy gateway reads the robot's decisions live like an AI employee's: never from a shared read, a page snapshot or a memo (`current-policy.ts`, the `agent` branches).
12. The guard on the audit row (`M/0156:407`) refuses, under a `FOR SHARE` lock on the authority and the item, a robot write whose authority has ended, whose operation is not on the authority's list, whose company differs, whose lease token is not current, or which names an approving person; a write naming no company is refused too.
13. The worker never calls `issueConfirmationGrant`; that token is signed with the process's own key and, for Generate, nothing in the database checks it, so a builder who "just makes it work" would forge a person's yes.
14. SCHED-3a checks its lease through one internal function that knows occurrences only, and slice 3 replaces that function to accept an item as well: claimed, current token, not expired, same authority, company and step, and the schedule still active.
15. Pause, End and a suspension also stop waiting items, not only waiting days; today those functions do not know items exist.
16. Turning it on needs the owner's passkey at EVERY level, (a) included (SCHED read, amendment 28), and the person must be an owner and hold each right on the list at that moment; the authority ends when that person stops being an owner, not only when a right is lost.
17. Rights are checked again before each record and each step: a lost right, role, company or account ends the item as "stopped", leaves a finished draft as a draft, and pauses that company's run only; other companies go on.
18. The setting is keyed by company, record type and price rule, one schedule per company and record type, so two owners cannot create two runs; when a new rule without a setting joins the record type, the approval page and the list say that daily bills stop because of it.

**Issue and send (slices 5 and later)**
19. State how the invoice date is set: Generate writes customer, currency and state only (`writeSuppliedDraft`), and Issue refuses a posted invoice without a date (`openItemPost.documentDateMissing`; the billing tests date the draft by hand first, `dateNote`); recommended: the robot's Generate writes the company's business day in the same transaction, and a due date only when the owner declared terms.
20. The robot issues with the header revision, line-set digest, total and posting digest stored when it made the draft, never with values read again at Issue, because reading again would accept a person's half-finished edit.
21. Level (b) gets its own database function that checks the standing yes and the amount limit itself and is granted to the run's login only; the run never receives the approval login (`STAFF_APPROVAL_DATABASE_URL`), whose function accepts any name as approver, and the invoice says "Issued by the daily run under Ann's standing yes of 3 June", never that Ann approved it.
22. Recommend a run late in the evening, company time (for example 23:00), not next morning: a price reached at 14:00 and a period ending at 10:00 on day 28 are then billed the same day; the calendar already takes any time of day, and the drafts are waiting in the morning.
23. Switching on shows how many records are due now and the total, and the first run at (b) or (c) only makes drafts, so that months of unbilled hires are not issued in one night.
24. The run is its own service with its own two logins, not part of the staff worker, which the operations guide calls "as privileged as the installer", waits up to minutes on a go-live, and does not run by default; the ERP page, not the run, says "The daily run has not happened since ...".
25. "First send" is one fact per invoice, whichever way it went: "Mark as sent" and the email use the same unique key, and the sender checks just before sending that the invoice is still issued, not void and not already sent.
26. When slice 9 lifts the demo-only lock, only the send service's own entry file may build the live transport, and it refuses under CI, under the node test runner and for reserved test domains; "refuses under CI" alone does not cover a test on a laptop.
27. Name who makes the PDF at level (c) and with which right; today a person presses "Generate PDF".

## 4. The exception, named exactly (for the owner and the ADR)
The rule today: a robot never meets a step that needs a person (S10, amendment 7; plan `:3398-3403`). The yes of 2026-12-10 was about WHO the robot acts for; it does not cover this. The smallest honest exception is:
> A run may carry out one operation that needs a person, the registered "Generate charges" of the record types on its authority, in one company, while an owner's standing yes for it is live. No approving person is recorded. It covers no other operation, no Issue, no send, no stock, no booking.

It needs an amendment of ADR-0073 with an expected-red control: the same run asking for Issue, a stock move and a booking approval is refused in the database. The owner must be told that a draft marks the time as billed until somebody removes it.

## 5. SCHED-3a today
Buildable now. The owner's yes is given; the schedule store (`M/0143`, `0162`), the inbox (`0144`) and AI-EMPLOYEE-S1 (`0156`) are on main. Changed since the design: `ledger_may` learnt delegation (`0157`), decisions got a shared read per request (change 11), signed-in identity comes from a session row, confirmation tokens can be stored rows, and "is a real person" is now asked in many more functions (`0192`, `0200`, `0207` to `0209`, `0222`, `0223`, `0236`): list them in the record and test that a schedule's principal passes none. It ships with the test-only kind and nothing registered. It is at the edge of one day; if it runs over, split off the AI-routine half of amendment 11 first.

## 6. Slices
| Slice | May start | Waits for |
| --- | --- | --- |
| **1a Mark as sent** (new cut of slice 1): the sent fact and its undo, on any document type that can be issued; "issued, not sent" as a filter on that type's existing list; links to Issue and to the print or PDF the type already has | **Today** | Nothing. Keep out of BILL-AT-CAP-1's list files |
| **2 SCHED-3a**, with 9 to 17 (10 without the billing and ledger edits) | **Today, beside 1a** | Nothing |
| 1b Ready to send: drafts, not sent, "over 28 days unbilled" | | BILL-AT-CAP-1's list |
| 3 DAILY-STEP | | 2; may be built switched off |
| 4 BILL-RUN-A | | 1b, 3 and the owner's yes to question A |
| 5, then 6 to 10 | | Later answers |

Slice 1 is the right first slice, but as written it is more than a day and ties the useful half to another lane; the cut above fixes both. 1a and 2 share no source file; they meet only in migration numbers and generated lists. Slices 1b and 4 share pages with BILL-AT-CAP-1. In slice 6 an address needs no new permission (it follows the customer record's own rights), but a new field type is a change of the canonical language and is the orchestrator's to charter. "Mark as sent" refuses a draft and a voided invoice.

## 7. Plain words, and the questions
Page one reads well. Add two sentences: "A price reached today is billed tonight" (after change 22), and "If the person who switched it on leaves, it stops and you are told". Say "a person's yes" instead of "the program's written rules".
- **Ask now, two questions only.** A: "May the app make draft invoices each evening with nobody pressing, in your real company? Nothing is in the books and nothing is sent." (Q1 and Q2 together.) B: "At what time?" (Q5.)
- **Q1 is mostly a builders' question.** ADR-0073 keeps the scheduler off until "sign-in item 1" is closed; the orchestrator must show in writing that it is. The owner should not be asked to judge it.
- **Q5's "a change to the calendar"** is a builders' remark; drop it.
- **Ask later, when the slice is next:** Q3 with Q4, Q6, Q7, Q8. All four are truly the owner's. The owner's words "generate and send the invoice then" point to (c); say so when asking, and do not read them as the yes.

## Not verified
Nothing was executed. Whether "sign-in item 1" is closed; the time SCHED-3a's checks add per record; BILL-AT-CAP-1's names.
