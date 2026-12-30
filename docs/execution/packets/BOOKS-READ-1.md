# BOOKS-READ-1: what the assistant reads is whole

Status: BUILDING (all owed runs green; two small points of the newest note in work)
CI tier: pending

Branch `packet/BOOKS-READ-1` from `packet/BOOKS-HANDS-1`; merged: `packet/BOOKS-ASK-1` 1573646655 (CODE FINAL AGAIN) and `packet/BOOKS-HANDS-1` e012b682fb (CODE FINAL AGAIN, accepted; since 8920fabe32 only its record and two controls). Design read: `claude/review-BOOKS-READ-1-design`; its four musts and seven rulings are built. No migration, no grant, no block, no page. A company adds nothing for this and sees nothing new.

**RULE ZERO.** Which blocks make this? None is new: the five tools of the assistant read the same lists and reports as a person. Each rule goes by the kind of answer, never by a type, a page or the books. The proof stands on barges, harbours, punts and piers, which only the tests make.

## For the owner
The assistant is told the names of linked records that the person sees on that list, and never more. No new table, function, login or right.

## What changed
| | Before | Now |
|---|---|---|
| A list too big for one answer | cut after its next mark was made: 56 of 62 invoices | the list is asked again for the rows that fit; the mark stands right behind the last one; `given` says "26 to 39 of 62" |
| A mark | a plain number, or the list's own | one kind for every list, search, source, report and contract: the place, and a check over the question and the rows before it. A row that came, went or changed: "begin again" |
| The ledger and the statements | 56,685 letters, each figure twice, the mark out of reach | in the shape of every report: `reads`, `rows` with their figures and currency, `behind`, `given`, `nextCursor` |
| Time and account of a report | dropped without a word beside `recordId` | taken by the words of the report's own form; what it does not know is refused with that form |
| A word nobody knows | `notUsed`, beside an answer to another question | refused, in every kind of query; `notUsed` stays for `selection` |
| A view that goes by a day, by what is open or by a figure | listed every record | the rows of its page; by what the person may not see: refused |
| Whose paper it is | read and thrown away | `links`: ID and name of each linked record, on lists and on the lines of a record |
| What is kept from this person | left out | `keptBack`, by name of the field, never the value; "only their own records" where that holds |
| A wrong shape | "queryId is required" | the same, with a right example made from the operation or query; it stands in the contract too |
| A search at its limit | "100", as if that were all | "of at least 100, there may be more" |

- **Too big alone:** a row is refused by name, with its largest fields and the cursor that goes on behind it.
- **The names** count in what a colleague may not see (`used`), stand under their own field so that the black list of the proof finds them, and are told later only to who may read that record then.
- **The ledger in the proof:** then and now, line by line; only for who may read the books today, and the lists it names.

## First step of the assistant
System prompt 4,600 letters, before and after. Tools 5,181, now 5,180; with jobs over many records 7,503, now 7,502.

## Limits
- How many lines the ledger has is said as "more than 50" until its last page: the number needs a migration.
- A mark holds the rows before it, so each further page of a list reads those again, their IDs in portions of 2,000. Not measured on 10,000 records.
- "Now" of a ledger figure reads at most 40 pages (2,000 lines); of a longer one it says "Cannot be asked again".
- Figures and progress columns of a list come with its saved views, as before; without a view the links and the stored fields.
- An account is asked by its ID, which stands under `behind` in the trial balance and the statements.
- A bank statement as the bank gives it is BANK-LINES-1's.

## Done when, and where
- 300 wide records in pages of 1 to 100: `test/agent/business-map.test.ts`; on PostgreSQL with sizes 1 to 100 and a record with 500 lines: `books-read.test.ts`; a ledger with 500 lines: `books-read-report.test.ts`.
- Rows that came and went, for a list, a source, a report and a search: `books-read-moved.test.ts`. Views: `books-read-views.test.ts`. Rights, colleague and proof: `books-read-proof.test.ts`.
- Every operation's example passes the plan's own check: `business-map.test.ts`.

## Controls (`test/evidence/BOOKS-READ-1.expected-red.json`)
`rd1-moved-rows`, `rd1-view-wider`, `rd1-name-later`, `rd1-name-to-colleague`, `rd1-books-for-all`: each red for its declared reason, and restored.

## What ran
- **On the head with e012b682fb, 30 December, full history:** the 28 PostgreSQL files that were owed (`person-ask`, the ledger, `result-report*`, `staff-chat*`, `workflow-consumer`, `customization-world` and the others of that list), `own-result-doors` again, the six that had been red for want of history, architecture `preflight`, six unit files of the same names: all green. One case of `document-templates` skips itself (it needs `pnpm build`; CI builds). Types of the PostgreSQL project, eslint on the touched file, `check-expected-red`, `regen-shared --check`: green.
- **One red, cured in the test:** three cases of `person-ask`. Its made-up model sent `companyIds`, which the host gives itself; that was dropped in silence before and is refused now, so nothing was read and there was nothing to warn a colleague of. The two calls no longer send it; no expectation changed; 17 of 17.
- **Run again on this head, because BOOKS-HANDS-1's code came in after their last run:** the five controls, each red for its declared reason and restored; and 39 files: `books-ask*`, `books-proof*`, `books-hands`, `-walk`, `agent-*`, `ai-*`, `bulk-*`, `company-budget*`, `by-name-narrows-holders`, `booking-edges-moves`, `count-books-costs`, `address-authority`, three `customization-*` that ask the assistant, and the agent, unit, integration and architecture files that touch the session: all green.
- **Not run again, for only a record and two controls came in since:** the six `books-read*` files beyond what the controls ran, `books-hands-choices`, `business-map`, `source-ask`, `agent-run-talk`, `agent-run-state`, the type project of the rest, the other architecture files.
- **Not checked:** the PostgreSQL files that have nothing to do with the assistant; the full CI run covers them.

## Notes for whoever joins
- `books-ask` and `books-ask-rights`: three expectations follow the ruling on unknown words. `books-hands-walk`: 16 acts stay with a person, because BOOKS-ASK-1 added "Take it back".
- Two refusals of BOOKS-ASK-1's migration had no sentence (`agent.noProof`, `agent.proofKept`), which turned `refusal-words` red; both have one now.

## Test it yourself
In a company with more than 25 invoices ask: "How many invoices do we have, and what do they add up to?" and hold it against the list. Then: "Show me the bank account in the ledger for May", and "Whose are the five oldest open invoices?"
