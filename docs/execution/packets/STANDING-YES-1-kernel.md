# STANDING-YES-1: who answers for a posting that nobody pressed

For slices 3 and 4 (stock, bookings, the books, paying). Nothing of this is built. Slice 2 is migration `standing_yes` on this branch. Read from the functions as they stand; the file named is the last one that writes each.

**What changed since the first read** (rulings K1 to K5 and the shoulds): what is counted is a table, act by act (5); the right is asked with its operation, and of the holder (4); a grant names the very ask and not only the yes (3); one function gives an act its yes, and the callers are listed (3); custody, `row_makes` and equipment are out: **four places, five tables**; the counter is last, after every other check that waits for the commit (6); the posting day (5); names and readers (7); each control has its refusal (9).

## 1. The one change, in plain words
Where an entry goes into the books, a paper is issued or goods move with a grant, the database looks at the commit, in four places, whether the person who confirmed it is the one the grant names, and undoes everything if not. A program has no such person. **One answer more is let in:** nobody confirmed it, an owner signed for it beforehand, and this very transaction took one use of what was signed. The books then keep three things: the program did it, this owner answers for it, by this use of this standing yes. What is posted, how it is worked out, balanced, locked, numbered and closed is not touched. For stock outside the books no grant is written and none of the four looks; there it rests on the gateway, on 0245 and on the guards of slice 2 alone.

## 2. One function that says who answers
`north_star_internal.invocation_answers(i platform.trust_action_invocations) → (person uuid, ask uuid)`, the first arm that fits:
1. `approving_human_id`: a person said yes for somebody else. As today; `ask` empty.
2. `execution_principal_id`, where the kind is `HUMAN`. As today; `ask` empty.
3. **New.** The kind is `AUTOMATION`, `delegation_id` is a standing authority with an `asker`, and there is a row of `standing_yes_asks` of that authority whose proposal was taken by **this** transaction (`taken_xid`) and whose pairs hold this action. Then the person is `delegating_principal_id` (0245 holds it to the holder already), and `ask` is the lease under which `take` took it (kept on the row, `used_lease`). That it is also counted is asked by `standing_yes_kept` at the same commit.

A robot of a schedule, a workflow's own robot, an app and an assistant find nothing in the third arm and are refused as today.

**The four places,** each its own text, each there exactly once (the migration stops otherwise, as in `standing_yes`): `ledger_grant_receipt` (0157, `ledger.receiptUnverified`), `open_item_grant_receipt` (0183, `openItem.receiptUnverified`), `inventory_document_receipt` (0293, `inventory.documentIncomplete`), `stock_legacy_receipt` (0299, `stockAccounting.incomplete`). The expression over `human_id` becomes `(human_id, standing_ask) IS NOT DISTINCT FROM (person, ask)`. **`standing_ask uuid` is a new, empty column** on five tables of grants: ledger, open items, stock documents, older stock, bookings. Empty means what `human_id` always meant.

**Bookings** copy the person of the grant into `approving_human_id` (`booking_apply`, `_kit`, `_class`): there only where `standing_ask` is empty. With it the three ask the third arm themselves, since no check at the commit does; the row then goes through `standing_attribution_guard`, which refuses an approving person beside a robot.

## 3. The yes of an act, and the grant
**One function gives an act its yes: `issueConfirmationGrant`** (`semantic-operation-gateway.ts`), which every step calls today, also through `issueOrdinaryGrant`, `issueTurnBackGrant` and `prepareIssueConfirmation`. For a person: the token of today. For a run under a leased ask, and only for an operation of that ask's act: a **proof**, of a kind of its own (`sy.…`): authority, proposal, lease, operation, input. For everybody else the refusal of today. A proof never reaches a page (`renderConfirmationGrant` refuses it), and is worth nothing in a request that does not stand under that very lease. `verifyConfirmation` gives the executors `{ grant, human, ask }`; **one function, `whoAnswers(actor, proof)`, takes the place of the eight own checks of `HUMAN`:** `ledger-capability-executor` 1580, `open-item-capability-executor` 1417, `booking-capability-executor` 1035, 1175 and 1781, `document-stock-executor` 1105, `inventory-posting-service` 3296, `linked-step-runner` 1702 (it keeps refusing: a move with steps is a person's).
- **Callers that an act of slices 3 and 4 reaches,** and which so need no change: `open-item-step-engines` (`issueBill`), `own-money-journal` (`moveMoney`), `journal-turn-back` (`turnBack`), `write-off-step`, `company-act-step` (`postBankLine`, `recognizeOverTime`, `reverseRecognized`), `gathered-cost-step` (`costsWait`, `costsBack`), `settle-rows` (`settle`), `link-change-action`, `line-fill-action`, `workflow-answers` (`makeSlip`, `billLines`, `billTime`, `moveGoods`, `takeStock`), and the gateway's own `prepareIssueConfirmation`.
- **Not reached, and they keep the refusal of today:** all others that call it (files, merges, statements, tax returns, wear, accounts, numbers, bulk jobs, rows, the assistant, the pages), and the own checks in `stock-adjustment-press` 196, `custody-capability-executor` 408, `record-merge` 1130, `document-send` 273 (emails, slice 3b).
- A test reads the catalogue: an act that can stand alone and whose step signs or checks by itself is red.

**The grant** is written by the approval login on another connection and is committed first. `standing_never_a_person` refuses a robot in `principal_id` on these tables; on the five, one exchange: a robot passes only where `standing_ask` is the lease of an ask that is leased now, of the authority of this very robot, `human_id` is its holder, and the operation is one of that act. Beside anybody else than that robot `standing_ask` is refused, by the same trigger. It reads the ask **without a lock and without a foreign key**: the first connection may hold that row. A grant that is left over names a lease that is over, and is worth nothing elsewhere. For older stock the audit names the capability and the grant the operation: the pair holds both, and `stock_legacy_receipt` compares the grant's own `operation_id` with the pair too.

**Keys.** `take` writes the pairs. For an act with a derived key (`moveMoney`, `writeOff`) the rule of the key stands once more in SQL, and a test compares both.

## 4. Its rights
`north_star_internal.standing_may(company, permission, resource, actor)`: the caller stands under a live `ask:` lease of that company and is that actor; **an entry of the signed list answers without an operation (a read, a boundary), or with one that is the act's own**: before the taking an operation of the leased ask's act, after it one of its pairs; and the holder has it there today. Taken out of `billing_has_grant` (0291) and `ledger_repeat_may` (0363), which keep their own.
- `OR standing_may(…)` in: `ledger_may` (reached by every act of the books and of issue), `stock_read_held` and `inventory_valued_route_reads` (stock documents), `stock_route_permitted` (older stock), `booking_may` and `booking_require_permission` (a role that is left out stays left out, asked of the holder's roles), `docgen_target_permitted` (what a button makes), `time_holds` (hours).
- **Of the holder, not of the robot:** `stock_cost_right` asks in every company where the caller works: under an ask the holder's companies. `stock_cost_owner`: whether the holder is an owner. `stock_part_person`: no act of these slices reaches it; it keeps refusing. `role_press_held` and `role_press_only`: a tick for a person's press; a robot has none, as today.
- `tax_granted` is asked by previews and pages only: out.
- Found by following every function that the pages' login may call down to the memberships, and to be held by a test: **for each act, it passes with the signed list alone, and is refused in another company and for another operation.**

## 5. What is counted, and on which day
| Act | Table and column | Size and sign | In |
|---|---|---|---|
| `issueBill` (plain), `settle` | the open item this transaction made or lowered: its total, tax included | above nothing; a credit is a person's | its currency |
| `writeOff` | the note it makes | its size | its currency |
| `moveMoney`, `turnBack`, `costsWait`, `costsBack`, `postBankLine`, `recognizeOverTime`, `reverseRecognized` | `ledger_lines.amount` on the debit side, of **every** entry this transaction wrote in that company | each line by its size, all added up | the signed currency; another one is a person's |
| `billLines`, `billTime`, `fillLines` | the total of the draft it leaves | above nothing | its currency |
| `moveGoods`, `takeStock` | `inventory_movement_facts`, each movement of this transaction | each by its size | the signed unit |
| `makeSlip`, `changeLink` | nothing: the number a day | | |

An act that is not in the table cannot be signed with `total`; one that moves money or stock cannot be signed with `none`. Where goods also book what they cost, the page says that only the quantity is counted.
**The day:** every entry, item and movement of the transaction is dated today, in the company's day, or up to as many days back as the signing says (nothing said: none). Another day is a person's.
`becomeEquipment` and `backToStock` leave slice 4 and stay prepared for a person's yes.

## 6. Locks
Release, policy, account, authority, stop, run, proposal; then the act's own in the kernel's order; then **every other check that waits for the commit is forced, by name, all but `standing_yes_kept`** (`stock_movement_complete` and `booking_stock_left` take locks there); then the day's counter, last. After it nothing is locked and nothing written. Such a wait can end in a refusal, and never in a circle through the counter. The design says the same in its section 4 now.

## 7. Columns and names
Beside the grants one column of a person opens: `stock_cost_additions.principal_id`, while the caller holds a taken ask: the robot, as who did it. By name closed stay emails, "sent", approvals, limits, choices, clocks, files, equipment, rows.
Who did it is told by one function, from the invocation: “Late fees” by itself; Ona Marsh answers for it. Never “confirmed by” or “approved by”. Writers of a name: `open_item_note_void`, `open_item_credit_free` (`open_item_bill_again` is reached by none). Readers: `ledger_reversal_posted_by`, `stock_difference_read`, `open_item_voids_of`, `open_item_freed_of`, `open_item_lines_let_go`, `linked_step_runs_for`, `booking_linked_state`, `journal-reversal.ts` 92 (its words too). What reads the starting person (`field-changed`, `press-told`, the history) was put right in slice 2. The channel of such an act is `SYSTEM`, never a person's.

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
2. The third arm takes any delegation → the same, for a schedule's robot.
3. The insert asks no lease → `standing.notAPerson`, on a grant after the yes ended.
4. `standing_ask` is not compared → a grant of proposal B passes while A was taken; both of one yes, both leased.
5. `standing_may` without the operation → a right signed for one posting answers for another (`ledger.unavailable`).
6. `standing_may` without the holder of today, and `stock_cost_right` with the robot's companies → an act passes in a company, or at a cost, that the holder may not see.
7. The count left out, once for an open item and once for a journal → `standingYes.otherFigure`: 5,000.00 posted and 5.00 counted.
8. A booking whose `approving_human_id` is filled from such a grant → `standing.needsAPerson`.
And no controls: a robot without a standing yes, an app, an assistant and a run are refused in all four places, in the three functions of bookings and at the five inserts, with the words of today; a person's posting leaves the very rows of today in each of them, `standing_ask` empty; two acts at once on one item, one book and one day.

## 10. ADR-0073, the two sentences that change
"No confirmation token is signed for work with nobody present, and no approval grant names a robot." becomes: "No confirmation token is signed for work with nobody present. An approval grant names a robot in one case: as who carries out one act that an owner signed for beforehand (STANDING-YES-1). It names that use and the owner who answers for it, and never says that somebody confirmed it."
"Every other operation a person confirms stays refused for a run: issue, void, a price, a stock movement and a booking." gets: "but for one act under such a standing yes."

## 11. In this order, and each closed by its own word
Slice 3: `makeSlip`, `billLines`, `billTime`, `moveGoods`, `takeStock`, `changeLink`, `fillLines` (`aloneStock`). Slice 4: `issueBill`, `turnBack`, `costsWait`, `costsBack`, `moveMoney`, `writeOff`, `postBankLine`, `recognizeOverTime`, `reverseRecognized` (`aloneBooks`); last `settle` for one open document (`alonePays`). Each opens on the owner's word alone.
