# LINK-SET-LATER-S3: the customer of a saved order can be changed, and an empty link filled in

Status: BUILDING (ACCEPT at cce70b7be, what was owed is done; the gates are running)
CI tier: pending full
Branch `packet/LINK-SET-LATER-S3` from `packet/BATCH-276` 28d053356. Critical: money, stock, permissions. Names and amounts are invented. No question for the owner so far; no new role, permission, account or tax rule.

## What exists and is reused
- The effect `setRelationEffect` with its writer (`prepareLinkSet`): record locked, company pinned, one refusal for unknown, foreign, archived and unreadable targets, validation rules against the new target, one line in the history, always a person's yes. Its write already passes the guards of every writer: billed and collected lines, billed work, agreed records, credit limit, meters, posting rules.
- The closed list `link-set-dependents.ts`, the count of open customer links (0138), the page flow of "Change place" (MOVE-IN-BOOKS-1), the one-request yes of a moved line (`line-cost-for.ts`), "Restrict an action for a role" (`operationRoleNarrowings`), what follows a link (`refillAfterLinkSet`).

## What is new
1. **Customize, `declareLinkLater`** ("May be changed later"): a record type he made, one or several of its links in one change, on or off, the stages (none chosen: wherever the record may be edited), and roles that may not. It writes one `setRelationEffect` for each link, with the edit's own right. Off retires it; on again brings the same one back.
2. **A required link** may go to another record and is never cleared (ruling 2; it replaces §3.4 of the design). The design key `asks` on the effect says so; without it an operation keeps S1's meaning and bytes. A new operation reader rung: an older server refuses the release instead of changing a link it does not check.
3. **What rests on it** (ruling 3). Each path of the closed list gets the KINDS of thing that rest there (`LINK_RESTS`), each kind has its reads in the table below, and a kind without a read does not compile. `asks` is their union, written when the choice is made and worked out again by the compiler. A link used only to show something asks nothing. A link to a customer asks all. A link to a record of a type the company deals with anywhere (bills, prices for, sends to, orders from) asks everything, whatever uses it has itself; one that is copied into or starts another link asks also what that one asks. Unknown, custody, an exchange's own links and posted papers stay never.
4. **Asked of the record**, under its row lock, in the write's transaction (`link-rests.ts`, `north_star_internal.link_rests`). The refusal names it only when this person may open it, else its kind, and the way out.
5. **Preview by the same code**: the review runs the write in `rehearseConfirmedSteps`, which no commit can follow. The comparison of the confirmed run stands at the end of the write, after lines and totals.
6. **Record page**: a button for each such link, the search box, old and new, the list of changes by line, customer links and papers that stop (counted), approvals, the other links that stay, and what is worked out only at billing (days to pay, tax).
7. **Doors**: only that page carries the yes. The assistant, an import, an automation, a company rule or a plain call of the operation is refused and told where a person does it.

## Doors and functions that change
`schemas.ts` (effect key `asks`), `link-set.ts`, `link-set-dependents.ts`, `reader-rungs.ts`; compiler `conformance.ts`, `projections.ts`; gateway parser; `prepareLinkSet`, `linkSetRefusal` and the accept callback of the interpreter; new `link-change.ts` (run-scoped yes) and `link-change-gateway.ts` (review, confirm) of the provider; `document-gateway` count as it is; new kind with apply, words for the approver, builder form and drafter text; `surface-runtime.ts`, the component registry, `serving-gateways.ts`. `STAFF_KINDS_AFTER_OWN_REVIEW` names the kind: closed in the real sign-in in worker and SQL.

## Overtaken in the design note
§3.4 (required links) by ruling 2. §4 "never" for a link a booking rule names: stays never. §3.5 "a drafted invoice must be drafted again": refused instead, a draft made out of the record stands there. S4's picker and history line are part of this slice. B3 (which doors) is answered by 7.

## What stands: kind, read, what counts
| Kind | Read | Counts |
|---|---|---|
| made | `docgen_raised_records` of the record and its lines; records a step opened; **every live record that names this one (or a line of it) by its own link and itself names the OLD target** | not archived, not in a stage its design calls off |
| made (from) | this record as target of `docgen_raised_records`, or its filled back link of a button or step that writes THIS link | always (B4) |
| billed | `open_item_supplied_lines` of record and lines, drafts too; papers that name it | not released, not void; one credited in full stands |
| paid | money held for it, drafts too, through "Held for" | not void, not given back |
| posted | `ledger_entries` | no reversal |
| sent | emails handed over, sent or unknown | always |
| signed | signatures that are complete, a customer's approval | not void |
| booked | `booking_commitments`, `record_holds` | not cancelled, no hold past its deadline; one that was used counts while the company bills such a record |
| stock | movements under its name or for it, slips that wait or went out, stock kept for a line, `progress_allocations` of documents that count its lines | what is not back: 12 out and 5 back leaves 7 |

## Answers to the design review (REVISE at b7b738962)
B1 the table. B2 the row "booked": 5 x 90.00 = 450.00 not billed is refused, also where invoices are typed by hand; free is what nothing in the design bills. B3 Raise takes its source `FOR SHARE` under its key; the issue of held money takes the record it is held for before the hold and the payment. B4 the row "made (from)"; the record of an exchange too. B5 the change writes `paper.ended`; a paper or a link of before is neither offered nor opened (`contact_publications`, `contact_version_allowed`, `contact_upload_allowed`), the review counts them, inside the company they stay. B6 the page gets a mark keyed with a secret of the server, bound to person, record and time; "You may not see everything that follows" goes by the design and rights, never by values. Build in: all; 11 `stockPlaceRelations` keeps its own page; 12 stands.

## Answers to the code review (REVISE at 1a813d5fe) and the notes
- **C1** what the record counts for is read before the first write; at the end the limit is asked once if the customer is another one or it counts for more, whichever link it was: 102.00 to 108.00 with 105.00 allowed is refused, to 96.00 not.
- **C2** `progress_allocations`, net of what came back, line by line and measure by measure. Owed at the ACCEPT and done: what is given back is stored below zero and added with its own sign, and SQL sums each line and document, so 6 and 6 on one delivery with 6 back are still 6 out, and 12 and 12 back is free; proved with real return documents.
- **C3** as in "What rests on it" above; exchanges and their records as opened ones, their three own links never.
- **C4** one function, `linesFollowing`, asks the lines of every link that changed, once for each line. It stays at the join: the joined save of batch 277 calls it with all links that changed, for its own loop knows prices by customer only.
- **Build in** hand-typed invoices bill (B2); "send files" links end; LINK-START-1 merged at its accepted head. The review page and the answer of the yes show only what the person's own reads of the record answer with, so no stored words of a field that is kept from them.
- **What the merges could lose:** (1) an order without a starting rule of its own has its lines priced again: 60.00 to 66.00 by another supplier, `link-later-chain`. (2) `linkedAt` read the old link where another one had moved it; it reads `startedLinks` first now, and such lines are asked again (C4). (3) `fillingWhatMayChange` keeps the stop after a refusal, the "Since then" try and the entry for orders where only lines are priced; found on the way: a line's own decimal had lost its "looked up" field, put back. (4) two equal prices refuse, 60.00 stays with its supplier, same test.

## Lock order
As ADR-0094 point 9; here the record first, its lines without waiting (as a change of a header value does), then what rests is read without a lock. Whoever issues, bills, raises, books, signs or ships holds the record before it reads the customer or a price.

## Controls (`test/evidence/LINK-SET-LATER-S3.expected-red.json`), 19, each red for its declared reason and restored
Money: `link-later-` + `ignores-what-stands`, `forgets-held-money`, `forgets-who-names-it`, `limit-forgotten` (C1), `limit-line-by-line`, `leaves-the-old-prices` (C4); `raise-` and `hold-beside-a-change-of-customer`. Stock and bookings: `forgets-counted-deliveries` and `counts-equal-lines-once` (C2), `forgets-use`. Permissions: `by-another-door`, `yes-to-something-else`, `seal-tells`; `old-files-link-goes-on`. Signing: `asks-by-its-own-uses` (C3), `moves-what-a-button-made`; `old-paper-offered`, `old-paper-opened`. Another company's record is held by the controls of slice 1. Older ones whose text moved, same claims: `lsl-c5-required`, `pla-told-to-a-role`, `start-costs-the-save`.

## Gates
GATES

## For the join (batch 278, on top of 277; the review has the reasons)
`contact_version_allowed` from the text of 0349 plus the one line `NOT platform.contact_paper_ended(v)`, else undisclosed linked names open; the paths of PAPER-NAMES-1 (`documentTemplateRevisions[].layout[]...via[].relationId`, columns and lines too) ruled in `LATER_RULES` as `confirm` with `sent` and `signed`; `LINK_LATER_OPERATION_READER` above every other; nothing between `prepareLinkSet` and the limit at the end; the three lock orders side by side; then the migration's number, five controls that name it, the schema picture and the shards.

## Test it yourself (5 minutes)
1. Customize, Orders, "May be changed later": Customer and Salesperson, yes. Publish.
2. Open an order of Maple Farm: 12 pieces at 8.50, 102.00. "Change customer", search Oak Hill.
3. The page says before anything happens: Price 8.50 to 9.00, Amount 102.00 to 108.00, Salesperson Ann to Bob, and what stays. Press "Change customer".
4. Back to Maple Farm: 102.00 and Ann again. The history has both lines, with your name.
5. Bill the order and try again: "It is billed on ... Void that bill first".

## Decisions made here, to read
- A link that a button wrote stays on the records it made, also one that only names somebody (the owner's rule 3 as it is written).
- An issued bill that was credited in full still counts: it is a paper with the old name, made from this order.
- Held money counts from its draft on. A record of the same job that names somebody else does not count.
- A person who edits but may not create such records gets no suggestion for the salesperson.
- What is bound to the yes is a mark of this server process; after a restart the person is asked to look again.

## Filed
- Hours clocked on a job before its customer is put right are not told on the review.
- A link to one record that the person may not open (their right to the type is there) is shown as "a record you cannot open" before and after.
- A purchase order for goods that go straight to the customer, made from the buying list, takes no lock on the order; it counts as soon as it stands.
- Partial returns are proved on the read itself (`link-later-goods`), not by clicking.
