# LOOK-ONLY-1: a login that sees the books and changes nothing

Status: DESIGN
CI tier: pull request
Branch `packet/LOOK-ONLY-1` from b4d5630f7b. Critical: rights, company separation.

**A company adds this by** opening the ready role "Looks at the books" and giving it to a person in the companies it chooses, **sees then** that person reading everything of the books and pressing nothing, **and without it** there is no such role.

## For the owner's yes: one new right, no login, no new function
| What | Who has it | Reads or writes | Asks inside |
|---|---|---|---|
| engine right `northstar.ledger:permission.bank_read` on `northstar.ledger:capability.bank`, brought by a new box on a role, "Reads the bank lists and matches nothing" | nobody until a company ticks it; waits for a yes of its own (`roleBankRead`), beside the one for boxes | reads | the company the role is held in, the live release |
| `north_star_internal.bank_source_not_matched` (0402), replaced: the same rows, now also for who holds that right | the login that calls it today | reads | matching, or the box of who prepares the month, or this right |

`staff_choice_grants` and `staff_part_waits` are replaced with that one line more each. No act of the bank asks the new right, so it presses nothing.

**RULE ZERO.** Blocks: the role form of Customize (`saveStaffRole`), its boxes (`role-choices.ts`), lists over a source. A company can tick the same role by hand without us; the ready one is the same form filled in.

## What is there already
A role is ticks. "Read posted books" brings the ledger's reading right. Records a role may not write are refused by the operation gateway and again in the database. So the walk comes first, and only what it finds is built.

## 1. The bank lists
Today `BANK_LEFT_SOURCE` rests on the ACT of matching. A member is added to `EngineRests` for every engine: `readBy`, rights to read alone; whoever holds one is told without being allowed the acts of `operationIds`. The database asks the same again. Who matches today reads as today. A later bank source (BANK-LINES-1) names the same right.

## 2. The ready role
- Data in `packages/domain/src/starters/ready-roles.ts`: name, one sentence, the engines whose lists it reads (by the provider IDs of the catalogue) and the boxes: customers, items, locations, opens files, figures in reports, the bank lists.
- One general function turns it into ticks for the design at hand: the reading right of every list those sources rest on, of every type a row leads to, and of their lines. A right that any act asks is never ticked. A type the company made this morning that posts to the books is in it; the code names none.
- It fills in the form "A role of your own". A person changes any tick, saves and has it approved as every role. After that it is the company's role: opened, changed and copied there; nothing leads back to ours.
- Taken apart: untick and save, or end the person's assignment. What they did not do leaves no trace; history is untouched. A type added later is not in the role by itself: the filled-in form shows the ticks that are missing.
- Boxes that are not open yet are left out, and the form says which.
- The assistant drafts the same with the kind it has, `saveStaffRole`.

## 3. The walk
`test/postgres/look-only-walk.test.ts`, on a design with made-up types (one that posts, with lines and a file; one "Question" for the accountant that is only read, no code for it). Two companies, the role in one.
| Drawn from | Asked | Must be |
|---|---|---|
| every page of the release | opened, with a record where it needs one | opens or is not there; no form or button that writes |
| every act of the release | sent by hand to the server, for its own and for the other company | refused by the right, not by the input; no row of the ledger, the journal of acts or the record changes |
| every query and every source | its own company, then the other | its own rows; of the other nothing: refusal, not a name or a count |
| every statement, its CSV, a paper and a file | the same | opens; the other company's is "not found", as one that never was |
| search, a link typed by hand | the name and the ID of the other company's record | nothing |
| the acts that are no operation (files, merging, bringing in files, Customize) | posted by hand | refused |

An act is counted as refused only if the manager's same press gets past the right. Nothing is listed by hand: what the walk does not know how to ask fails it. An act added tomorrow is in it by itself.

**Controls (rights, separation):** the box gives the act of matching; the bank function without its right; the ready role ticks a right that an act asks.

## Costs and limits
No read by record is added. A role is held in one company: for three companies it is given three times. Customers, items and locations are shared by all own companies and are seen whole, as the box says today. Left out: a list of what the person asked (a type of the company), any change to the buttons of the books (BOOKS-PARTS-1).
