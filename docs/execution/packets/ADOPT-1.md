# ADOPT-1: older papers enter the books as themselves

**For the owner.** You bill for a year without books, then your books begin on 1 November. An invoice of 100.00 has 40.00 paid on it.
It now can enter the books on 31 October as what it is: the invoice with 100.00 and the payment with 40.00, both or neither, so customers owe you 60.00 there too.
Take that old payment off later and make the invoice void: papers and account still agree. The way that lay ready before was wrong by 40.00 then, and nobody was told.
You say yes once to an exact list. That yes ends after a day. While a right is taken away, or the first day or an account is another, it sleeps; put back within the day, it wakes. No customer's paper changes.
**Nothing of this can be seen yet**: this is the inside of it (slice 1 of 5). The button and the list come next. A paper with sales tax in it stays out until an accountant has said how it comes in.

Status: CODE FINAL (slice 1 of 5; two independent reads follow)
CI tier: pull request
Slice 1 of `ADOPT-1-design.md` (corrected after its read, 170 lines; section 11 says where each must and should went). Critical: money, rights, company separation, a migration. No stop taken.
**RULE ZERO. Which blocks make this?** None yet, and no page: two functions of the kernel. The act for a button and for a step of any set is slice 2. The tests run on made-up types (a mooring invoice, its payment, two credits, an office bill and its payment); the program names none of them.

## Claims
1. An older paper enters with its total on the day before the books begin, against Opening balances, and only with every paper that holds its money. After each later act (new money, older money, a use taken off, each paper void) papers and account are equal to the cent.
2. Side, direction, fields and rule come from the type's **issue**. No type declares old bills: a payment and a credit that names an invoice enter too.
3. One stored yes holds the exact list. Inside the transaction of a group it becomes one grant for each paper, used up at once, so **both tables keep their key of one grant for one paper**. Nothing was loosened.
4. The yes is one person's, for one company, first day, list, revisions, accounts and design. It ends after 24 hours; until then it sleeps while a right, the first day, an account or the design is another, and wakes when that is put back. The right to set up the books and to issue **each** kind is asked in the database at the yes and at every press. No right is new.
5. The rule of the group stands on the row of the note and is asked at commit for every way in.
6. The plan of the transaction names its papers. At commit each has its one entry, whole, and the entries come to what is open on the papers. Nothing else is booked beside them.
7. Refused by name, and nothing of the group stands: sales tax on a paper; tax the company owes itself; an older use in another currency; a date inside the books; a closed month; a first day still to come; a void, a draft, 0.00; an archived name; a paper of another company.

## The new functions, and who may call each
| Function | Called by | What it does |
|---|---|---|
| `platform.open_item_adopt_agree` | login `north_star_runtime` | Uses up the confirmation of the press, holds the list against the books, keeps the yes |
| `platform.open_item_adopt_group` | login `north_star_runtime` | Brings one group of a yes in |
| `open_item_adopt_check`, `_read`, `_account`, `_taxed`, `_against`, `open_item_uses_of`, `open_item_issue_kinds`, `ledger_plan_adopts` | no login, only the two above and the checks at commit | What is in the way; the stored papers; the two accounts; tax inside; what they stand against (**the one place to exchange**); live uses; kinds by their issue; the plan |
| `open_item_carried_with_its_money`, `ledger_adopts_complete` | the database at commit | Claims 5 and 6 |

New table `platform.open_item_adopt_yeses`: no login reads or writes it, and no row changes. New column `ledger_entry_plans.adopts`. Changed at one place each: `ledger_entry_planned`, `open_item_verify_post`, `open_item_grant_receipt`; `open_item_carry_in` loses `adopt`. Migration `0506_adopt_older_papers.sql`; its number is given at the join, and nothing but the controls and the guarantees name it.

## Decisions
- **An assessment that found no tax keeps no paper out**: there is no tax inside. The older test had such a paper of 10.00. It still enters, and one with 0.50 beside it is refused.
- **A paper's own row is not written** when it enters: nothing of it changes, so its revision stays.
- **The yes may only be said by the person who presses it later** (the one who confirms is the one who acts): it stands for a day with nobody watching.
- **At most 250 papers in a group and 10,000 in a list**, both refused in words.
- **The entries of a group are numbered 1, 3, 5 ...** under its press, because the void of a paper takes number 2 of that paper.
- A group in which all is paid would be let in by the kernel; the plan of slice 2 leaves it out.
- `openItemCarryIn.adoptMismatch` and `.alreadyPosted` are gone with the old way; 23 new refusals have their words, 18 of them a sentence of their own.

## Tried to break it
Same moment, five lags and both orders each (`adopt-at-once`): a use put on, a use taken off, a paper made void; and at the same five lags a second press under another yes. Two companies at once. A press cut by an error, and by ending its connection behind the entries. Then the same yes went through.
A yes nobody confirmed; a press without a receipt; the table read by the login; a second group in the same transaction; a note written by the owner of the tables for half a group: each refused.

## Controls (`test/evidence/ADOPT-1.expected-red.json`), and one repaired
Each was RUN here: red for the reason it declares, then green again.
| Control | The silent harm |
|---|---|
| `adopt-what-is-left` | A paper enters with what is left on it |
| `adopt-half-a-group`, `adopt-commit-check-not-asked` | An invoice enters without the payment on it, by the yes or by another way in |
| `adopt-twice` | A paper is booked a second time |
| `adopt-other-company` | A paper enters the books of another company |
| `adopt-tax-inside`, `adopt-tax-owed-by-us` | Sales tax comes in although nobody has said how |
| `adopt-one-kind-not-allowed`, `adopt-yes-of-another`, `adopt-yes-that-ended` | Somebody without the right, somebody else, or a yes of yesterday |

Of the older controls, `oo-1-adopt-confirmed` watched the way that is gone. It is now `oo-1-amount-confirmed`, on bills of another program: RUN, red and green.

## Gates
PostgreSQL 16 in the sandbox (`fake-docker.sh`), Node 22.22.2. **RUN and green:**
- Both type checks; eslint on every file touched; prettier; `regen-shared --check`; `check-expected-red.sh`.
- New: `adopt-papers` 8 cases, `adopt-yes` 7, `adopt-at-once` 6. Older tests of `adopt`: `open-item-carry-in` 11, `document-sends-carried` 4, `when-paid-ways` 1.
- What names the functions touched: `ledger-entry-plans`, `ledger-journal-core`, `ledger-recognition`, `mirror-undo`, `mirror-undo-locks`, `step-posting-locks`, `open-item-posting`, `open-item-issue-apply`, `opening-bills`, `payment-run`, `currency-parts`, `currency-goods-press`, `bill-clearing-history`, `batch-271-joined`, `workflow-engine-transition`, `ready-set-back`, `ready-set-lists-back`, `-edges`, `-home`, `staff-receipt-payable`. What lists every table or login: `erasing-columns`, `application-grants`, `program-door`, `standing-authority`, `migrations`.
- `test/architecture` whole: 577 pass, 11 do not. **None is of this branch**: two need the older history this clone lacks (`ci-checkout`), four a real Docker; four of `test-lock-observability` fail the same way on a618a1fe7d (RUN there). One is a defect of the base: shard `postgres-976` is estimated at 510 s, over its 480 s, by three files of other packets. It would stop a full run.

The controls, the architecture suite and about half of the older suites ran before the last two statements of the migration were put in (no program writes the new table; how long it is kept). The new suites and those that list every table ran after.

**NOT RUN:** the gateway, a browser, the real sign-in (there is no act yet); a full run on GitHub; `check-records.sh`, which needs the older history. **By stored rows and not by a real issue:** the tax inside a paper, an archived name, a yes that is a day old, another design. **Not tried:** a real merge of two suppliers; a kind of paper that is never booked.
**Shards:** none had room for these files (the lightest holds 400 of 480 s), so the three share one new shard, `postgres-978`.

## Test it yourself
There is nothing to press yet. `node --import tsx --test test/postgres/adopt-papers.test.ts` plays the example above.

## Filed
- **Time (RUN once, 1,040 papers, beside other suites):** one paper by itself 0.1 s. A group of 250 took 4, 8, 22 and 42 s as the books filled, and nobody else books in that company meanwhile. Of the time measured inside the database two thirds was the writer, which adds the month up at every entry and is not changed here, and a quarter was reading the design again for the check on each note. Slice 2 has to measure 5,000 and may want smaller groups. The test database had 86 MB.
- Slice 2 has to list no paper of 0.00 and no group paid in full, or "Start the books" holds itself back (design, section 8).
- Invoices with income spread over months enter whole; the months still to come are then part of the balances somebody types. Slice 2 has to say so.
