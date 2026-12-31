# ADOPT-1: older papers enter the books as themselves

**For the owner.** You bill for a year without books, then your books begin on 1 November. An invoice of 100.00 has 40.00 paid on it.
It now can enter the books on 31 October as what it is: the invoice with 100.00 and the payment with 40.00, both or neither, so customers owe you 60.00 there too.
Take that old payment off later and make the invoice void: papers and account still agree. The way that lay ready before was wrong by 40.00 then, and nobody was told.
You say yes once to an exact list. That yes ends after a day, and at once when the list, the first day or an account is another. No customer's paper changes.
**Nothing of this can be seen yet**: this is the inside of it (slice 1 of 5). The button and the list come next. A paper with sales tax in it stays out until an accountant has said how it comes in.

Status: BUILT
CI tier: pull request
Slice 1 of `ADOPT-1-design.md` (corrected after its read, 170 lines; section 11 says where each must and should went). Critical: money, rights, company separation, a migration. No stop taken.
**RULE ZERO. Which blocks make this?** None yet, and no page: two functions of the kernel. The act for a button and for a step of any set is slice 2. The tests run on made-up types (a mooring invoice, its payment, two credits, an office bill and its payment); the program names none of them.

## Claims
1. An older paper enters with its total on the day before the books begin, against Opening balances, and only with every paper that holds its money. After each later act (new money, older money, a use taken off, each paper void) papers and account are equal to the cent.
2. Side, direction, fields and rule come from the type's **issue**. No type declares old bills: a payment and a credit that names an invoice enter too.
3. One stored yes holds the exact list. Inside the transaction of a group it becomes one grant for each paper, used up at once, so **both tables keep their key of one grant for one paper**. Nothing was loosened.
4. The yes is one person's, for one company, first day, list, revisions, accounts and design. It ends after 24 hours. The right to set up the books and to issue **each** kind is asked in the database at the yes and at every press. No right is new.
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

New table `platform.open_item_adopt_yeses`: no login reads or writes it, and no row changes. New column `ledger_entry_plans.adopts`. Changed at one place each: `ledger_entry_planned`, `open_item_verify_post`, `open_item_grant_receipt`; `open_item_carry_in` loses `adopt`. Migration `0498_adopt_older_papers.sql`; its number is given at the join, and nothing but the controls and the guarantees name it.

## Decisions
- **An assessment that found no tax keeps no paper out**: there is no tax inside. The older test had such a paper of 10.00. It still enters, and one with 0.50 beside it is refused.
- **A paper's own row is not written** when it enters: nothing of it changes, so its revision stays.
- **The yes may only be said by the person who presses it later** (the one who confirms is the one who acts): it stands for a day with nobody watching.
- **At most 250 papers in a group and 10,000 in a list**, both refused in words.
- **The entries of a group are numbered 1, 3, 5 ...** under its press, because the void of a paper takes number 2 of that paper.
- A group in which all is paid would be let in by the kernel; the plan of slice 2 leaves it out.
- `openItemCarryIn.adoptMismatch` and `.alreadyPosted` are gone with the old way; 22 new refusals have their sentences.

## Tried to break it
Same moment, five lags and both orders each (`adopt-at-once`): a use put on, a use taken off, a paper made void, a second press under another yes. Two companies at once. A press cut by an error, and by ending its connection behind the entries. Then the same yes went through.
A yes nobody confirmed; a press without a receipt; the table read by the login; a second group in the same transaction; a note written by the owner of the tables for half a group: each refused.

## Controls (`test/evidence/ADOPT-1.expected-red.json`), and one repaired
@@CONTROLS@@

## Gates
@@GATES@@

## Test it yourself
There is nothing to press yet. `node --import tsx --test test/postgres/adopt-papers.test.ts` plays the example above.

## Filed
- Invoices with income spread over months enter whole; the months still to come are then part of the balances somebody types. Slice 2 has to say so.
