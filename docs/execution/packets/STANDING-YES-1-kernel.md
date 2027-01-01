# STANDING-YES-1: who answers for a posting that nobody pressed

For slices 3 and 4 (stock, bookings, the books, paying). Nothing of this is built. Slice 2 is migration `standing_yes` on this branch. Read from the functions as they stand; the file named is the last one that writes each.

**What changed since the second read** (rulings L1 to L5 and the shoulds): how the database finds what this transaction wrote; `settle` has a row of its own; the rights list also holds the functions that answer empty; the channel is given by one function; the counter is last, and in slice 2 it is built so. Older stock and bookings left with custody, equipment and `row_makes`: **three places, three tables.** An act that comes there all the same is refused with the words of today, and one test says so.

## 1. The one change, in plain words
Where an entry goes into the books, a paper is issued or goods move with a grant, the database looks at the commit, in three places, whether the person who confirmed it is the one the grant names, and undoes everything if not. A program has no such person. **One answer more is let in:** nobody confirmed it, an owner signed for it beforehand, and this very transaction took one use of what was signed. The books then keep three things: the program did it, this owner answers for it, by this use of this standing yes. What is posted, how it is worked out, balanced, locked, numbered and closed is not touched. A stock document always spends a grant, also where only quantities are kept.

## 2. One function that says who answers
`north_star_internal.invocation_answers(i platform.trust_action_invocations) → (person uuid, ask uuid)`, the first arm that fits:
1. `approving_human_id`: a person said yes for somebody else. As today; `ask` empty.
2. `execution_principal_id`, where the kind is `HUMAN`. As today; `ask` empty.
3. **New.** The kind is `AUTOMATION`, `delegation_id` is a standing authority with an `asker`, and there is a row of `standing_yes_asks` of that authority whose proposal was taken by **this** transaction (`taken_xid`) and whose pairs hold this action. Then the person is `delegating_principal_id` (0245 holds it to the holder already), and `ask` is the lease under which `take` took it (kept on the row, `used_lease`). That it is also counted is asked by `standing_yes_kept` at the same commit.

A robot of a schedule, a workflow's own robot, an app and an assistant find nothing in the third arm and are refused as today.

**The three places,** each its own text, each there exactly once (the migration stops otherwise, as in `standing_yes`): `ledger_grant_receipt` (0157, `ledger.receiptUnverified`), `open_item_grant_receipt` (0183, `openItem.receiptUnverified`), `inventory_document_receipt` (0293, `inventory.documentIncomplete`). The expression over `human_id` becomes `(human_id, standing_ask) IS NOT DISTINCT FROM (person, ask)`. **`standing_ask uuid` is a new, empty column** on three tables of grants: ledger, open items, stock documents. Empty means what `human_id` always meant. `stock_legacy_receipt`, `custody_verify_event` and the functions of bookings keep their text.

## 3. The yes of an act, and the grant
**One function gives an act its yes: `issueConfirmationGrant`** (`semantic-operation-gateway.ts`), which every step calls today, also through `issueOrdinaryGrant`, `issueTurnBackGrant` and `prepareIssueConfirmation`. For a person: the token of today. For a run under a leased ask, and only for an operation of that ask's act: a **proof**, of a kind of its own (`sy.…`): authority, proposal, lease, operation, input. For everybody else the refusal of today. A proof never reaches a page (`renderConfirmationGrant` refuses it), and is worth nothing in a request that does not stand under that very lease. `verifyConfirmation` gives the executors `{ grant, human, ask }`; **one function, `whoAnswers(actor, proof)`, takes the place of the own check of `HUMAN`** in `ledger-capability-executor`, `open-item-capability-executor`, `document-stock-executor` and, for a stock document, `inventory-posting-service`. All others keep theirs and refuse a run.
**The channel:** for a run under a leased ask `issueInvocation` gives `SYSTEM`, whatever the caller says. So the callers need no change, and no history says that the owner did it.
- **Callers that an act of slices 3 and 4 reaches,** and which so need no change: `open-item-step-engines` (`issueBill`), `own-money-journal` (`moveMoney`), `journal-turn-back` (`turnBack`), `write-off-step`, `company-act-step` (`postBankLine`, `recognizeOverTime`, `reverseRecognized`), `gathered-cost-step` (`costsWait`, `costsBack`), `settle-rows` (`settle`), `link-change-action` and the two calls in `link-change-gateway` (`changeLink`), `line-fill-action`, `workflow-answers` (`makeSlip`, `billLines`, `billTime`, `moveGoods`, `takeStock`), and the gateway's own `prepareIssueConfirmation`.
- **Not reached, and they keep the refusal of today:** all others that call it (files, merges, statements, tax returns, wear, accounts, numbers, bulk jobs, rows, the assistant, the pages), and the own checks in `stock-adjustment-press`, `custody-capability-executor`, `booking-capability-executor`, `linked-step-runner`, `record-merge`, `document-send` (emails, slice 3b). Goods that come back onto a merged part write a second grant (`#carryOn`): that waits for a person.
- A test reads the catalogue: an act that can stand alone and whose step signs or checks by itself is red.

**The grant** is written by the approval login on another connection and is committed first. `standing_never_a_person` refuses a robot in `principal_id` on these tables; on the three, one exchange: a robot passes only where `standing_ask` is the lease of an ask that is leased now, of the authority of this very robot, `human_id` is its holder, and the operation is one of that act. Beside anybody else than that robot `standing_ask` is refused, by the same trigger. It reads the ask **without a lock and without a foreign key**: the first connection may hold that row. A grant that is left over names a lease that is over, and is worth nothing elsewhere. The three functions that write the grants (`ledger_attest_approval`, `open_item_attest_approval`, `inventory_attest_document`) get the ask as one argument more, empty for everybody else.

**Keys.** `take` writes the pairs. For an act with a derived key (`moveMoney`, `writeOff`) the rule of the key stands once more in SQL, and a test compares both.

## 4. Its rights
`north_star_internal.standing_may(company, permission, resource, actor)`: the caller stands under a live `ask:` lease of that company and is that actor; **an entry of the signed list answers without an operation (a read, a boundary), or with one that is the act's own**: before the taking an operation of the leased ask's act, after it one of its pairs; and the holder has it there today. Taken out of `billing_has_grant` (0291) and `ledger_repeat_may` (0363), which keep their own.
- `OR standing_may(…)` in: `ledger_may` (every act of the books and of issue), `stock_read_held` and `inventory_valued_route_reads` (stock documents), `business_calendar_read` (every stock document, turning back, what a button makes), `tax_granted` (the preview inside the review of a paper with tax: reading only, no tax is decided by it), `booking_require_permission` (asked at the commit of a changed record; a role that is left out stays left out, asked of the holder's roles), `docgen_target_permitted` and `time_holds`.
- **Two that do not refuse but answer nothing:** `contact_open_link_count` and `contact_change_stops`. Without the right the review would say 0 where a person reads “2 open customer links of this record stop working”. They get the same.
- **Of the holder, not of the robot:** `stock_cost_right` asks in every company where the caller works. Under an ask: the holder's companies, and for any other than that of the lease `standing_live_grants` of the holder is asked. `role_press_held` and `role_press_only`, a tick for a person's press: a robot has none, as today. `stock_part_person` is reached by `takeStock` for a lot past its day; it keeps refusing, so that waits for a person.
- The search went from every function that the pages' login may call down to the memberships, by the text of the functions; it covers those that answer empty and those reached through triggers. **The proof is a test for each act: it passes with the signed list alone; its REVIEW as the robot has the words and figures of the holder's; it is refused in another company and for another operation.**

## 5. What is counted, and on which day
| Act | Table and column | Size and sign | In |
|---|---|---|---|
| `issueBill` (plain) | the open item it makes: its total, tax included | above nothing; a credit is a person's | its currency |
| `settle` | the payment it makes | its size; what it uses on the document may not be more, and nothing may be left over | its currency |
| `writeOff` | the note it makes | its size | its currency |
| `moveMoney`, `turnBack`, `costsWait`, `costsBack`, `postBankLine`, `recognizeOverTime`, `reverseRecognized` | `ledger_lines.amount` on the debit side, of **every** entry this transaction wrote in that company | above nothing by its own check, all added up | the signed currency; another one is a person's |
| `billLines`, `billTime`, `fillLines` | the lines it makes, their total | above nothing; into a draft that is there already, what it adds; where that cannot be told, a person | its currency |
| `moveGoods`, `takeStock` | `inventory_movement_facts`, each movement of this transaction | each by its size | the signed unit |
| `makeSlip`, `changeLink` | nothing: the number a day | | |

**What this transaction wrote** is found by `written_xact xid8 NOT NULL DEFAULT pg_current_xact_id()`, new on `ledger_entries` and `inventory_movement_facts` (as 0104 and 0384 have it), and never by `xmin`, which misses what is written under a savepoint.
An act that is not in the table cannot be signed with `total`; one that moves money or stock cannot be signed with `none`. Where goods also book what they cost, the page says that only the quantity is counted.
**The day:** every entry, item and movement of the transaction is dated today, in the company's day, or up to as many days back as the signing says (nothing said: none). Another day is a person's. The company's day is taken once, at the start of the transaction, for this and for the counter.
`becomeEquipment` and `backToStock` leave slice 4 and stay prepared for a person's yes.

## 6. Locks
Release, policy, account, authority, stop, run, proposal; then the act's own in the kernel's order; then every other check that waits for the commit is asked, by the names in the catalogue of the database, all but `standing_yes_kept` (`checkAllConstraintsBut`, built in slice 2; `stock_movement_complete` takes locks there); then `standing_yes_count`, which runs after the act and takes the day's counter, last. After it nothing is locked and nothing written. Such a wait can end in a refusal, and never in a circle through the counter. Section 4 of the design says the same.

## 7. Columns and names
Beside the grants one column of a person opens: `stock_cost_additions.principal_id`, while the caller holds a taken ask: the robot, as who did it. By name closed stay emails, "sent", approvals, limits, choices, clocks, files, equipment, rows.
Who did it is told by one function, from the invocation: “Late fees” by itself; Ona Marsh answers for it. Never “confirmed by” or “approved by”. Writers of a name: `open_item_note_void`, `open_item_credit_free` (`open_item_bill_again` is reached by none). Readers: `ledger_reversal_posted_by`, `stock_difference_read`, `open_item_voids_of`, `open_item_freed_of`, `open_item_lines_let_go`, `journal-reversal.ts` 92 (its words too). What reads the starting person (`field-changed`, `press-told`, the history) was put right in slice 2.

## 8. What a taken-over part could do
| Part | Today | With this |
|---|---|---|
| Page server | posts whatever a person signed in may post, in their name | the same; and for a robot, one leased act of one proposal, inside the numbers, counted by the database |
| Worker | nothing in the books | leases a proposal; it cannot post, take or count |
| Approval login | writes a grant in the name of any person | the same; for a robot only under its live lease. A grant alone posts nothing |
| All three together | everything a person signed in may do | nothing more of that; without anybody signed in, what an owner signed for, up to the sum of the day |

**Cost of an ordinary posting:** the first two arms answer first; `standing_may` is asked only where the ordinary question said no. To be measured on 200 issues before and after.

## 9. Controls, and the refusal that each must reach
1. The third arm without a use of this transaction → `ledger.receiptUnverified`, on a grant and an audit row written past the guards.
2. The third arm takes any delegation → the same words, for a schedule's robot.
3. The insert asks no lease → `standing.notAPerson`, on a grant after the yes ended.
4. `standing_ask` is not compared → a grant of proposal B passes while A was taken; both of one yes, both leased.
5. `standing_may` without the operation → a right signed for one posting answers for another (`ledger.unavailable`).
6. `standing_may` without the holder of today, and `stock_cost_right` with the robot's companies → an act passes in a company, or at a cost, that the holder may not see.
7. The count left out, once for an open item and once for a journal, that one posted inside a savepoint → `standingYes.otherFigure`: 5,000.00 posted and 5.00 counted.
   **As built:** there is no such control for the two books. The check is one trigger on the proposal, whatever was posted, and `sy1-what-was-done-was-counted` (slice 2) proves that one: an act that nobody counted does not commit. The figure itself is read again at that commit by `written_xact`, which is the ID of the whole transaction, also inside a savepoint; its own controls are `sy1-one-post-carries-two-acts`, `sy1-a-paper-of-another-day` and `sy1-a-payment-is-for-this-document`.
And no controls: a robot without a standing yes, an app, an assistant and a run are refused in all three places and at the three inserts, and an act under a standing yes in older stock, bookings and custody, with the words of today; a person's posting leaves the very rows of today in each of them, `standing_ask` empty; two acts at once on one item, one book and one day.

## 10. ADR-0073, the two sentences that change
"No confirmation token is signed for work with nobody present, and no approval grant names a robot." becomes: "No confirmation token is signed for work with nobody present. An approval grant names a robot in one case: as who carries out one act that an owner signed for beforehand (STANDING-YES-1). It names that use and the owner who answers for it, and never says that somebody confirmed it."
"Every other operation a person confirms stays refused for a run: issue, void, a price, a stock movement and a booking." gets: "but for one act under such a standing yes."

## 11. In this order, and each closed by its own word
Slice 3: `makeSlip`, `billLines`, `billTime`, `moveGoods`, `takeStock`, `changeLink`, `fillLines` (`aloneStock`). Slice 4: `issueBill`, `turnBack`, `costsWait`, `costsBack`, `moveMoney`, `writeOff`, `postBankLine`, `recognizeOverTime`, `reverseRecognized` (`aloneBooks`); last `settle` for one open document (`alonePays`). Each opens on the owner's word alone.
**As built, five of these were left out of slice 4 and stay a person's:** `writeOff` asks for a reason, which only a person gives; `moveMoney`, `postBankLine`, `recognizeOverTime` and `reverseRecognized` are about a whole company, and no record would say which one was signed for.
