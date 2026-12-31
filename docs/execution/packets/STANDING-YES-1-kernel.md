# STANDING-YES-1: who answers for a posting that nobody pressed

For slices 3 and 4 (stock, bookings, the books, paying). Nothing of this is built; what it calls slice 2 is migration `standing_yes`, which follows on this branch. Read from the functions as they stand after migration 0468; the file named is the last one that writes each.

## 1. The one change, in plain words
Every entry in the books today needs a person who confirmed it. The database looks at the commit, in five places, whether that person is the one the approval names, and undoes everything if not. A program has no such person, so today it can post nothing at all. **One answer more is let in:** nobody confirmed it, an owner signed for it beforehand, and this very transaction took one use of what was signed. The books then keep three things: the program did it, this owner answers for it, by this standing yes. They never say that a person confirmed it. What is posted, how it is worked out, balanced, locked, numbered and dated is not touched.

## 2. One function that says who answers
`north_star_internal.invocation_answers(i platform.trust_action_invocations) → (person uuid, standing uuid)`, with three arms, the first that fits:
1. `approving_human_id`: a person said yes for somebody else (the assistant, a workflow). As today.
2. `execution_principal_id`, where the kind is `HUMAN`. As today.
3. **New.** The kind is `AUTOMATION`, `delegation_id` is a standing authority with an `asker`, and there is a row of `standing_yes_asks` of that authority whose proposal was taken by **this** transaction (`taken_xid`), whose pairs name this operation. Then the person is `delegating_principal_id` (0245 holds it to the holder already) and `standing` is the authority. That it is also **counted** is asked by `standing_yes_kept` at the same commit; so the arm may look before the count or after it.

Without a standing yes the third arm finds nothing and the answer is empty, as today: a robot of a schedule, a workflow's own robot, an app and an assistant are refused in all five places.

**The five places** ask `NEW.human_id = coalesce(i.approving_human_id, CASE … HUMAN …)`. Only that expression is exchanged, by the way 0470 exchanges texts (the migration stops if the text is not there exactly once):

| Check, at the commit | Last written in | Refuses with |
|---|---|---|
| `ledger_grant_receipt` | 0157 | `ledger.receiptUnverified` |
| `open_item_grant_receipt` | 0183 | `openItem.receiptUnverified` |
| `inventory_document_receipt` | 0293 | `inventory.documentIncomplete` |
| `stock_legacy_receipt` | 0299 | `stockAccounting.incomplete` |
| `custody_verify_event` | 0108 | `custody.unverified` |

It becomes `(NEW.human_id, NEW.standing_yes) IS NOT DISTINCT FROM (person, standing)`. **`standing_yes uuid` is a new, empty column** on the six tables of grants (ledger, open items, stock documents, older stock, custody, bookings). Empty means what `human_id` has always meant. Filled, it means: this person answers for it by that yes, and confirmed nothing.

**Bookings** have no such check; they copy the person of the grant into `approving_human_id` (`booking_apply`, `booking_apply_kit`, `booking_apply_class`). There, only where the grant's `standing_yes` is empty; the row then goes through `standing_attribution_guard` like every other, which refuses an approving person beside a robot.

## 3. The grant, before the act
A grant is written by the approval login on another connection and is committed first; it cannot see the use. So it is asked in two steps.
- **At the insert:** `standing_never_a_person` refuses a robot in `principal_id` and `human_id` on all six tables. One exchange, for those six only and for `principal_id` only: a robot passes where `standing_yes` names a live authority of this robot, `human_id` is its holder, an ask of it is leased now, the operation stands in its signed list, and `request_key` is the key of that proposal or one made from it (below). `human_id` never names a robot.
- **At the commit:** section 2.

**The proof is of its own kind.** No token is signed for a run: `issueConfirmationGrant` stays closed to it. The gateway gives the executors `standingProof`: a grant id made from authority, proposal, lease and operation, under a prefix of its own. The places in which an executor asks for a token and a person ask one function, `whoAnswers(request)`, which gives `{ grant, human, standing }` or nothing: `open-item-capability-executor` (1), `ledger-capability-executor` (1), `booking-capability-executor` (3), `document-stock-executor` (2), `inventory-posting-capability-executor` (1), `inventory-posting-service` (3), `stock-accounting-approval` (2), `stock-difference` (1), `stock-transfer-books` (1). `document-send` (emails) keeps its question: slice 3b.

**Keys.** `take` writes the pairs of (operation, key) that the act may leave behind. For an act that posts under a derived key (`moveMoney`, `writeOff`, `becomeEquipment`, `backToStock`) the rule by which the key is made is written once more in SQL, and a test compares both for every such act. Another key or another operation is refused by `standing_ask_guard`, as in slice 2.

## 4. Its rights
The questions of the kernel ask for memberships of who writes; a robot has none. One function, `standing_may(company, permission, resource)`: the caller stands under a live `ask:` lease of that company; the right is in the signed list; the holder has it there today. It is what the second arm of `billing_has_grant` (0291) does, taken out and named. Each of these gets `OR standing_may(…)` and no other word: `ledger_may`, `stock_route_permitted`, `stock_read_held`, `booking_may`, `booking_require_permission` (a role that is excluded stays excluded, asked of the holder's roles), `custody_permitted`, `tax_granted`. The reads that an act needs beside its own right stand in the signed list and on the page of the signing. No right is made, and nothing is given to the robot.

## 5. Columns of a person that open
Beside the six tables of grants, where an engine writes who did it: `stock_cost_additions.principal_id`, `own_equipment_moves.principal_id`, `row_makes.principal_id`, only while the caller holds a taken ask of this transaction; the robot stands there as who did it. All others stay as they are, by name the emails (`document_emails`), "sent" (`open_item_sends`), approvals, limits, rules, choices, clocks, files.

**Names.** These write or read the person of a grant as who did it, and would now say that the holder did: `ledger_reversal_posted_by`, `stock_difference_read`, `open_item_note_void`, `open_item_bill_again`, `open_item_credit_free`, and what 0132, 0139, 0243 and 0278 read. Where `standing_yes` is filled they say “Late fees” by itself; Ona Marsh answers for it. One function gives those words.

## 6. What a taken-over part could do
| Part | Today | With this |
|---|---|---|
| Page server | posts whatever a person signed in may post, in their name | the same; and for a robot, one leased act of one proposal, inside the numbers, counted by the database |
| Worker | nothing in the books | leases a proposal; it cannot post, take or count |
| Approval login | writes a grant in the name of any person | the same; for a robot only under a live lease. A grant alone posts nothing |
| All three together | everything a person signed in may do | nothing more of that; without anybody signed in, what an owner signed for, up to the sum of the day |

So the most that can be lost by a standing yes alone is what its page says: the sum of a day, each day, until somebody stops it.

## 7. Locks
As in slice 2: release, policy, account, authority, stop, run, proposal, then the act's own locks in the kernel's order (stock keys, documents, the book's row, the number), then the day's counter, last. The counter is taken after all of them and by nobody who then waits for one of them, so no circle can close. A stop waits for an act under way and never the other way round.

## 8. What it costs an ordinary posting
Nothing new is asked before the commit. At the commit the first two arms answer before the third is looked at; `standing_may` is asked only where the ordinary question said no, and says no at once where the setting is empty. To be measured on 200 issues before and after, and written into the record.

## 9. Controls, one for each arm, and what they must break
1. The third arm answers without a use of this transaction → a robot with a signed yes and no taken proposal posts.
2. The third arm takes any delegation → a schedule's robot posts.
3. The insert asks no lease → a grant for a robot stands after the yes ended.
4. `standing_may` does not ask the holder of today → a holder without the right posts through the yes.
5. `standing_yes` is not compared → the books say that the owner confirmed it.
6. The count is left out of the commit → 5,000.00 is posted and 5.00 counted.
And a test that is no control: a robot **without** a standing yes, an app, an assistant and a workflow's run are refused in all five places and at all six inserts, with the words of today; and a person's posting leaves the very rows it leaves today, `standing_yes` empty.

## 10. ADR-0073, the sentence that changes
Was: "No confirmation token is signed for work with nobody present, and no approval grant names a robot." Becomes: "No confirmation token is signed for work with nobody present. An approval grant names a robot in one case: as who carries out one act that an owner signed for beforehand (STANDING-YES-1). It names that standing yes and the owner who answers for it, and never says that somebody confirmed it."

## 11. In this order, and each closed by its own word
Slice 3: `makeSlip`, `billLines`, `billTime`, `moveGoods`, `takeStock`, `changeLink`, `fillLines` (`aloneStock`). Slice 4: `issueBill`, `turnBack`, the costs that wait, `moveMoney`, `writeOff`, equipment, a line of the bank, over time (`aloneBooks`); last `settle` for one open document (`alonePays`). Each opens on the owner's word alone.
