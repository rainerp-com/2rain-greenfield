# BATCH-304 — trees on a page, what ends a fee, goods beyond the list, what was asked for in vain, old books as lists, a clash answered, an act prepared

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-304`, on batch 303 at 0fa25af975 (with main and batch 298). Integrator: no new feature. Critical: rights, money, stock, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Its own record types, trees, price rules, buttons, parts, work plans, roles, lists and sets, all added, changed and taken off in Customize (records of the pieces). The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
**Four new tables; no login reads or writes them. No new login, role of the database, tick of a clock or night job.** 31 new functions; a login may call the fourteen below, the others work inside.
| New | What it is |
|---|---|
| Table `asked_short`; `asked_short_keep` (the pages), `asked_short_rows` (the lists) | What somebody asked for and was not to be had: what, when, how many, for whom, its worth. Kept only where a company chose it; told to who may read such records. |
| Tables `goods_beyond`, `goods_beyond_settled`; `goods_beyond_note`, `goods_beyond_settle` (the pages), `goods_beyond_one`, `goods_beyond_of_lines` (the lists) | Goods that were used and that the list of stock does not have, noted on the record until somebody settles them. No stock moves, nothing is booked. |
| Table `goods_work_costs`; `goods_work_cost_say` (the pages) | What a used thing counts on one record alone, with a reason. The stock and the books stay. |
| `goods_used_of` (the lists), `goods_beyond_cost`, `goods_odd_may`, `goods_odd_form_did` (the pages) | The goods used on records with both figures; the estimate, told only to who may see costs; what this person may do; what their own form did. |
| `billing_things_back` (the pages) | Of what was handed over for some records: how many are back, and when the first and the last came. No name. |
| `ledger_costs_of` (the lists) | The cost of many records at once, as each record's page tells it, to who may read the journals. |
| `ledger_start_rests` (the pages) | What keeps the first day of the books where it is; it only reads. |
| `code_open`, `workflow_prepares_more` (inside alone) | The word that keeps shut that a program or a workflow prepares more kinds of acts, and which acts those are. |
| Trigger `list_waits` on `ready_set_versions`; index `trust_business_change_documents_recent_idx` | No new yes, taking back or putting away of a set while a list of the yes before is under way. The index finds the newest changes of the history, and every save writes it. |
| Two triggers `upgrade_answers_closed` | Nobody can answer a new version of ours in the real sign-in. |

Changed, each in the text that stands, compared function by function after each merge: the five that take a prepared act (`workflow_proposal_done`, `workflow_unanswerable`, `workflow_take_proposal`, `workflow_open_proposal`, `program_ask_open`), `staff_choice_grants`, `staff_member_closed_part`, `staff_part_waits`, `require_record_archivable` (a record is not put away while goods used on it stand open), `opening_bills_read`, `ready_set_step_done`, `ledger_set_books_start` (the same answers); and the four that say whose record is whose, which know a tree: `record_kept_from_roles`, `paper_kept_from_roles` and their copies for a page of ended links.

**Two new rights, in no role until a company ticks them, and that waits for your yes too:** "May use more than the list of stock says there is" and "May say another cost of used goods, for one record only". An app gets neither, whatever its role says (new in the join).
**Opens in the real sign-in, by your yes of 31 December 2026** (“Yes, both. The assistant's search and the new file kinds work once batch 303 is merged.”): the assistant may ask “Find anything”, and the other lists that answer typed words, as the person who talks to it, with that person's rights alone (`findAnything` in `staff-chat.ts`; batch 303 built it shut). A record they may not read, and one of a company they are not in, is told as one that does not exist (`staff-chat`). The new file kinds need no code: the installer's word `moreFiles` (`docs/operations/staff-signin.md`).
**Opens by the installer's word `openPapersHome`, by your yes of 31 December 2026** (board: `agreement-owner-yes-open-papers-home`): whoever may bring old open papers into a company also sees which currency that company keeps its books in. Until the installer gives a company that word, a set takes no old papers and says why.
**Waits for your yes, and is shut in the real sign-in until then:** (1) the page where a person gives one yes to several lists, the step “Old books” of “Books for a small shop”, the question to the books about those lists, and `declareReadySet`. (2) `usedBeyond`, `workCost`. (3) Alone and inside a set: `ownUnder` (what is a role's own passes down a tree), `blockHours`, `serviceEnds`, `workedOut`, `refused`, `afterRows`, `intoRelationId`, `passing`, `stands`, `askedShort`. (4) `preparesMore`: a workflow or an app prepares almost any ordinary act, and a person does it by their own press. (5) The trees, answering a new version, the buttons for lots, the pick list and goods. 170 parts are closed where 159 were; none was lost.
**Live from the first day:** an item, a sales order and a purchase order can get a link to their own kind where adding links is open; the two pages drawn by hand for lots and for the pick list are gone (nobody has either open today); a figure over a type that all companies share holds "own records only" as its list does; a design with "own records only" beside a link that may change later is no longer refused, for the page of the link answers for it.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| RECORD-TREE-SMALL-1, with slice 5 `7573234de3` | findings `read-RECORD-TREE-SMALL-1-1`, `read-RECORD-TREE-5-3` | 0496 | none |
| RECORD-TREE-3 `8cad7eb982` | `read-RECORD-TREE-3` | none | pages 424 |
| RECORD-TREE-6 `19618de838` | `read-RECORD-TREE-6-2` | 0495 | operations 422 |
| HAND-SCREENS-3, with 2 `3049e1a068` | `read-HAND-SCREENS-3-2` | none | none |
| TIME-PRICE-1 `d50bf3ec26` | `read-TIME-PRICE-1-2` | 0494 | pages 422, 423 |
| GOODS-ODD-1 `cda66b8395` | `read-GOODS-ODD-1-1` | 0493 | operations 421 |
| SHOP-PLAN-3 `8423fa9675` | `read-SHOP-PLAN-3-2` | 0492 | pages 421 |
| ASKED-SHORT-1 `afda3f15b3` | `read-ASKED-SHORT-1-2` | 0491 | operations 420 |
| BOOKS-START-1 `237e144c6a` | `read-BOOKS-START-1-6` | 0489 | none |
| UPGRADE-REPAIR-1, slices 2 to 5 `df79e0b854` | `read-UPGRADE-REPAIR-1-ANSWERS` | 0490 | none |
| STANDING-YES-1, slice 1 `fdcdff833b` | `read-STANDING-YES-1-SLICE-1` | 0497 | none |

## What git joined and was not right
- **The cost of everything under a record was told in two currencies** where the page of the record tells one at home (batch 301). `ledger_costs_of` tells each line at home now and compares the balances at home as well; `b304-costs-under-at-home`.
- **GOODS-ODD-1 stated two functions whole from the text of 296.** It would have taken three ticks away and opened closed parts, without a conflict. All four of its changes are lines in place now, each stops where the text is another one. The 37 older controls it had moved stand where they stood.
- **Its three tables and `asked_short`** have their answer in how long things are kept: goods are held with their stock movement; what was asked for goes with its record. The guard against programs is asked again behind each.
- **What ends a fee** (TIME-PRICE-1) was read in one half of a price and used in the other, since batch 303 split them. It travels along now. A price of what nobody saved ("Try it") says that nothing ended it yet, so the agreed end stands, as for a saved record in the same state. The read of the join found that it was not told at all; `try-it-price-ends` holds it beside the bill for all three ends, `b304-nothing-ended-it-yet`.
- **The day of an ask** went by the zone of today; it goes by the calendar the company had at that moment (CALENDAR-SET-1).
- **Asked under a record and row by row** (the assistant) was refused by 303, for no question could say it. Slice 5 can: rows and sums are kept to the tree (`b303-under-a-record-keeps-a-sum-to-it`, `b304-rows-under-by-the-record-itself`).
- **A cell and a way of a part** named their company twice, `companyId` and `company`: it is `company`. A way that is sent opens in that company too, and says of which row it is.
- **The currency of the books** (BOOKS-START-1) is told only where the installer gave the word; `b304-currency-told-before-the-yes`. Who is a person is asked by `whoActs`, so no app says yes to a set.
- **The page of the company is full in tests** since batch 301: the buttons for lots take the room of one part these tests are not about.

## Checked in the lane
- Green on the joined tree: both type checks, eslint, prettier, `regen-shared --check`, the pictures of the database (497 migrations), 10,290 controls that find their text once; the suites compiler, contracts, agent and integration; `page-budget`, `speed-fixes`, `record-parts-budget`; every two parts tried together have their answer (`part-pairs`).
- Two reds that the prepared acts brought with them, cured: a page file named the provider of the database, and a comment of the gateway used a word it may not (`contracts`, `semantic-gateways`).
- `record-parts-budget` was red: the list of the goods used on a record (GOODS-ODD-1) reads by itself, as every list does that a company places on a page. It is on no page until a company places it. The test counts it with the lists now; no limit was raised.
- Two tests of the pieces were wrong, not the program, cured: `time-billing` clocked hours before the tests that stand in 2040; `work-plan-waits-clicks` compared what is left of today between two moments.
- `link-set-later` names who may hand out the grant of a review; `workflow-answers.ts` joins that list. Read again for it: the review is a run that is undone, the act is done only inside a person's yes and for the digest they read, and `workflow_answerable` refuses everybody who is no person.
- `test-lock-observability` 16 and 17 were red for a real reason, which this record first put down to the machine: three unit tests of the pieces took their design from a helper that also starts a database (`refused-goods`, `worked-lines`, `prepared-credit-words`). Their designs stand in files of their own now.
- Architecture: green but for `ci-checkout`, `dependency-boundaries`, `repository-hygiene`, two of `test-lock-observability` (8 and 20) and one of `preflight`, which need a whole clone, a real Docker, a user who is not root, or more memory than this machine has.
- PostgreSQL, 0 failed, each alone, at a commit of the join after its piece: `record-under`, `-companies`, `-costs`, `record-tree` with `-lists`, `-rows`, `-page`, `-clicks`, `-moves`, `role-tree`, `role-tree-place`, `role-reads`, `-approvals`, `role-sends-links`, `role-choices-role`, `engine-figures`, `link-later`, `-follows`, `step-buttons-clicks`, `closed-parts-in-sets`, `kept-at-change`, `standing-authority`, `lot-buttons`, `lot-expiry-arrival`, `shop-stock-ship`, `pick-sheet`, `ready-set-lists-home`, `-back`, `goods-beyond`, `goods-work-cost`, `goods-odd-clicks`, `refused-goods`, `-clicks`, `erasing-columns`, `time-price`, `-lines`, `asked-short`, `-stock`, `work-plan-waits`, `upgrade-answers`, `try-it-price-ends`, `staff-chat`, `ai-five-together`, `ai-limits-button`, `time-billing`, `billing-drafts`, `books-ease-acts`, `books-gaps-money`, `books-gaps-write-off`, `change-link-button`, `document-email-reminders`, `line-fill`, `made-cost-beside`, `own-company-bills-again`, `role-shared-month`, `program-app-ask`, `program-app-asked-slip`, `program-app-asked-values`, `workflow-asked-values`, `workflow-told-doors`, `workflow-prepared-acts`, `-bills`, `-books`, `shop-stock-expiry`.
- Read of the join: `reviews/BATCH-304-join-1.md`, one must, cured; `reviews/BATCH-304-join-2.md`: ACCEPT at b058cad449. After it only the dates of one test, a line in `staff-signin.md`, and batch 303 with fewer database shards. A test that reads a function as its last migration leaves it now reads the form of 0497, and refuses that of 0489 instead of passing over it.
- The early check on GitHub: 55 database files green, one red, `ai-five-together`: a helper named the acts that are an owner's alone, and the join brought two more. It looks for the two it is about now, and holds that an owner alone is offered them.
- The new controls `b304-costs-under-at-home`, `b304-rows-under-by-the-record-itself`, `b304-currency-told-before-the-yes`, `b304-nothing-ended-it-yet` and `b304-the-assistant-searches` were run red and put back.
- Units: every file once in the sandbox, each alone, at the join or a later commit of it, but for `part-pairs-1` to `-10` and `compile-perf-combined`, which the full run on GitHub has. Red were `blocks-proof-refusals`, `unit-parts` (fifteen files without a time), `pack-postgres-shards` and `link-set-later`; all are cured. Also green at the join: `pick-sheet-units`, `shop-stock-pick`, `owner-clicks-shop-stock`, `work-plan-waits-clicks`, `record-tree-page`, after their cures.

## Open, none a must of its read
The shoulds of the pieces stand on the board (`open-record-tree-page-small`, `open-role-tree-small`, `open-hand-screens-rest`, `open-time-price-small`, `open-goods-odd-small`). Whoever builds the erasing of a record has to know that `asked_short` answers "goes with the record", while its guard refuses every DELETE today.

## Test it yourself
In the demo as owner: the walks of the pieces (their records, the same heading). For the join: a company with books in CAD, a job with another job under it and a bill in USD booked on the lower one. Put "with everything under it" on the upper job: its cost is in CAD, and is what the two pages tell together.
