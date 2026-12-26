# LINK-SET-LATER-S3: the customer of a saved order can be changed, and an empty link filled in

Status: BUILDING
CI tier: pending full
Branch `packet/LINK-SET-LATER-S3` from `packet/BATCH-276` 28d053356. Critical: money, stock, permissions. Names and amounts are invented. No question for the owner so far; no new role, permission, account or tax rule.

## What exists and is reused
- The effect `setRelationEffect` with its writer (`prepareLinkSet`): record locked, company pinned, one refusal for unknown, foreign, archived and unreadable targets, validation rules against the new target, one line in the history, always a person's yes. Its write already passes the guards of every writer: billed and collected lines, billed work, agreed records, credit limit, meters, posting rules.
- The closed list `link-set-dependents.ts`, the count of open customer links (0138), the page flow of "Change place" (MOVE-IN-BOOKS-1), the one-request yes of a moved line (`line-cost-for.ts`), "Restrict an action for a role" (`operationRoleNarrowings`), what follows a link (`refillAfterLinkSet`).

## What is new
1. **Customize, `declareLinkLater`** ("May be changed later"): a record type he made, one or several of its links in one change, on or off, the stages (none chosen: wherever the record may be edited), and roles that may not. It writes one `setRelationEffect` for each link, with the edit's own right. Off retires it; on again brings the same one back.
2. **A required link** may go to another record and is never cleared (ruling 2; it replaces §3.4 of the design). The design key `asks` on the effect says so; without it an operation keeps S1's meaning and bytes. A new operation reader rung: an older server refuses the release instead of changing a link it does not check.
3. **What rests on it** (ruling 3). Each path of the closed list gets the KINDS of thing that rest there (`LINK_RESTS`), each kind has its reads in the table below, and a kind without a read does not compile. `asks` is their union, written when the choice is made and worked out again by the compiler. A link used only to show something asks nothing. A link to a customer asks all. Unknown, custody and posted papers stay never.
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
| stock | movements, slips that wait or went out, stock kept for a line | what is not back: 12 out and 5 back leaves 7 |

## Answers to the design review (REVISE at b7b738962)
- **B1** the table; 50.00 held for the order, issued or in draft: refused, "give it back or void it first".
- **B2** the row "booked": 5 x 90.00 = 450.00 not billed: refused, "bill it first". Free is: nothing in the design bills this record type.
- **B3** Raise takes its source `FOR SHARE` under its key and compares the revision there; the issue of held money takes the record it is held for before the hold and the payment. Tests in both orders, a control for each lock.
- **B4** the row "made (from)": refused, named, "cancel this one and make it from the right one". One typed by hand of the same type changes.
- **B5** a paper made before the last change of a link that names its reader is neither offered nor opened through a customer link (`contact_publications`, `contact_version_allowed`); the review tells how many. Inside the company it stays.
- **B6** the page gets a mark keyed with a secret of the server, bound to person, record and time. "You may not see everything that follows" is said by what CAN follow in the design and by rights, never by the values.
- **Build in**: 1 done in `link-later.ts`, first unit test; 2, 3 see 5; 4 the credit limit is asked once, at the end, with the new prices; 5 a link that is only suggested stands on the review with its box ticked, and the yes sets it by its own operation in the same commit; a line's own fields follow here (LINK-START-1 leaves them); 6 said on the review; 7 a used approval stays and the review says so, one not used falls away; 8 the other links are listed; 9 an emptied price is told by line above the button; 11 `stockPlaceRelations` keeps its own page; 12 stands.

## Lock order
As ADR-0094 point 9; here the record first, its lines without waiting (as a change of a header value does), then what rests is read without a lock. Whoever issues, bills, raises, books, signs or ships holds the record before it reads the customer or a price.

## Controls (`test/evidence/LINK-SET-LATER-S3.expected-red.json`), 14, each red for its declared reason and restored
Money: `link-later-ignores-what-stands`, `-forgets-held-money`, `-forgets-who-names-it`, `-limit-forgotten`, `-limit-line-by-line`; `raise-beside-` and `hold-beside-a-change-of-customer`. Bookings: `link-later-forgets-use`. Permissions: `link-later-by-another-door`, `-yes-to-something-else`, `-seal-tells`. Signing: `link-later-moves-what-a-button-made`, `old-paper-offered`, `old-paper-opened`. Another company's record is held by the controls of slice 1. Older ones whose text moved, same claims: `lsl-c5-required`, `pla-told-to-a-role`, `start-costs-the-save`.

## Gates
GATES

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
