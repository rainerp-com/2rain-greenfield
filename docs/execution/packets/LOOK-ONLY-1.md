# LOOK-ONLY-1: a login that sees the books and changes nothing

Status: BUILT
CI tier: pull request
Branch `packet/LOOK-ONLY-1` from b4d5630f7b. Critical: rights, company separation. Design read: ACCEPT at ad2c165bf5 with three additions; all three are built.

**A company adds this by** opening the ready role "Looks at the books" and giving it to a person in the companies it chooses, **sees then** that person reading everything of the books and pressing nothing, **and without it** there is no such role.

## For the owner's yes
It is TWO rights, not one. Both are off for everybody, the owner too, until a company ticks them, and each waits for a yes of its own:
1. A person reads the bank lists and matches nothing.
2. A person opens the page of their own company, with the statements there.

What a person with the ready role "Looks at the books" sees, said aloud:
- The customers and suppliers of ALL your companies, whole: phone, address and credit limit too.
- Every file on a record they may open.
- The people a paper names, with every ordinary field on them. If your company wrote a private email or a wage there, they see it. The form names these types apart, so that you can untick them.
- Not the pay rates of the time clock, and not what an item costs you as a standard.
- They can take a list and the tax report away as a spreadsheet, and look at or print a paper. Nothing is stored by it. The spreadsheet of a report asks a right of its own, which this role does not have.

**Slice 2 brings a THIRD right**, because no role of one company could close a month: a person closes the books of their own company through a day, a month or a whole year. Off for everybody until ticked, and it waits for its own yes. A close by them cannot be undone by them: opening the books again stays with who has that right today.

What a person with "Keeps the books" may do beside reading the same: make, change and post entries by hand, on any account of their company (bank, tax and wages accounts too), and take a posted one back or move it where your company put that button; and close. They touch no invoice, bill, payment, stock, item, contact or person, no account list, no pay rate and no matching at the bank.

### The three rights, no login, no new function
| Right | Brought by a box on a role | Reads or writes | Asks inside |
|---|---|---|---|
| `northstar.ledger:permission.bank_read` | "Reads the bank lists, and matches nothing" (`readBank`) | reads | the company the role is held in, the live release |
| `northstar.roles:permission.opens_own_company` | "Opens the page of its own company, and the statements there" (`seeCompany`) | reads name, code and status of that one company; the statements also ask "Read posted books" | the company the role is held in |
| `northstar.roles:permission.closes_month` | "May close the books of its own company" (`closeMonth`) | writes, by the one act that closes; brings no `books_close` | the company the role is held in, the operation, "Restrict an action for a role" |

Nobody has any of them until a company ticks the box, the owner of an installation included. In the real sign-in each waits for a yes of its own: `roleBankRead`, `roleCompanyPage`, `roleMonthClose`. Migration 0408 (provisional) replaces six functions with their last text and these lines: `staff_choice_grants`, `staff_part_waits`, `bank_source_not_matched`, and for closing `role_press_held` (both) and `ledger_boundary_access`. The same logins call them as today. No act asks the first two.

**RULE ZERO.** Blocks: the role form of Customize, its boxes, lists over a source. A company can tick the same role by hand; ours is the form filled in.

## What the walk found, and what was done
| Found | Done |
|---|---|
| The bank lists asked the right to match | `readBy` in `EngineRests`, for every engine: a right to read alone stands in for the acts of `operationIds`. Whoever matches reads as before. BANK-LINES-1 can name the same right |
| A role of one company could not open that company's page, where the four statements stand | the second box |
| "Denied" for a record of another company, "not found" for one that never was: an ID told whether it exists | the operation gateway answers both "denied" to who may not press there. Asked only after a press has failed; who may press everywhere, or by a box, hears what they heard before, and so does everybody about a record all companies share |
| A form was drawn, with Save, for a person who may not save it | it says "You may read this record, but not change it" |
| The ready role missed what puts a payment on a bill | it reads `openItemApplications` too |
| Slice 2: a box that opens the company's page carried a press there, when the role also had that press by name (such a right does nothing in one company). So "Opens the page" let a role bring in a bank statement, and a role made this morning would have closed a month | a press is read back only by the box of that press; both are tests |

## The ready roles
"Keeps the books" is the second entry of the same data, with one word more, `writesFor`: the engine whose own papers it makes and posts. `ready-role.ts` ticks the acts on those papers and their lines, never an act of another engine on them, nor a right that anything else asks as well. All of these rights existed.

Data in `packages/domain/src/starters/ready-roles.ts`, written to `apps/web/release/ready-roles.json`. `ready-role.ts` turns it into ticks for the design at hand: what posts, its lines, what settles it, what the lists of the named engines rest on, and what a paper names. The last is said apart ("Named by it, so it can be opened too"), so a list of people is not given away unread. Never ticked: a right an act asks, one given by name only (what an hour of a person costs), one the author does not hold. A closed box is left out and named. After saving it is the company's own role. The assistant drafts the same with `saveStaffRole`.

## Tests
- **Done when:** `test/postgres/look-only-walk.test.ts`, 17 of 17, about 70 s. Made-up types, two companies, drawn from the release and the server's source: 112 pages, 176 acts ("Send by email" too, by the right of the record and by that of a role), all queries, statements, every address, the assistant, a company's own query. It fails on what it does not know how to ask. After all of it every table of the platform and the modules is the same (files, links, emails, approvals, roles, saved filters, books, bank), but for the one that writes down each refusal.
- 6 of the 176 acts are closed for everybody and prove nothing about this role. The assistant made 36 plans, each refused by the right when run; 140 were never made, for their form or stage.
- **Slice 2, done when:** the same file. As "Keeps the books" she posts a correction and closes last month on the company's page; 164 acts are refused by the server and nothing changed (an invoice, an offer, a stock move, a count, a pay rate, a person, opening the books); the other company and the database's own door too. A role made this morning, with every right by name, keeps its grants and closes nothing.
- A right held in one company, on a record all companies share: `document-email-reminders.test.ts`, a customer's statement by email.
- By clicking, in the deployed processes: `owner-clicks-look-only.test.ts`. The form: `test/unit/ready-role.test.ts`.
- **Controls**, run red and restored: look-only-box-gives-an-act, look-only-bank-gate, look-only-refusal-tells, look-only-refusal-of-shared-type, look-only-page-of-any-company, look-only-ready-role-act, look-only-ready-role-by-name, look-only-page-box-carries-a-press, look-only-close-opens-more, look-only-second-role-shared-right. 27 older ones point at 0408 now; `revoked-grant-treated-as-current` was repaired and run.

## Gates
Slice 1, green on its last code: types (both projects), lint, formatting, `regen-shared --check`, controls validate, schema snapshot written again (0408). Architecture 493 of 497, the other four below; compiler 243, integration 503. Unit files that touch what changed: 183, with 2,670 passes; the three that failed (two pins that name the new boxes and button, one that needs a committed tree) were cured and pass.
PostgreSQL, all green: look-only-walk, owner-clicks-look-only, books-gaps-month, batch-280-role-ticks, current-policy, engine-role-binding, module-runtime, open-items, price-lists, role-choices, role-choices-files, role-choices-role, role-reads, role-shared-form, role-shared-month, role-shared-parties, source-rights-everywhere, staff-field-preview, step-list. After the last change of the gateway (both refusals look the record up) these ran again: look-only-walk, owner-clicks-look-only, staff-field-preview, current-policy, module-runtime, open-items, step-list, role-reads and the three role-shared.

Slice 2, green: types, lint and formatting of what changed, `regen-shared --check`, schema snapshot written again. PostgreSQL: look-only-walk, owner-clicks-look-only, document-email-reminders, ledger-close, the three role-shared, role-choices, role-choices-role, current-policy, staff-open-kinds, books-gaps-month, batch-280-role-ticks, migrations. 120 unit files that touch it, and four architecture files but for one test that needs a real Docker. All ten controls of this packet and the two of others that now point at 0408 were run red and restored. `check-records.sh` did not run: this copy of the repository lacks the old commits it reads.

## Not checked here
- The whole unit suite and all PostgreSQL files: the full run at the join. Four architecture tests need a real Docker (`matrix pre-lock guard` twice, `matrix refuses to start`, `matrix lock and legacy-process waits`).
- Files of a record: the walk asks every file address and is refused each write, but holds no stored file. That a role opens the files of its own company alone is proven in `role-choices-files.test.ts`.
- The time a refusal takes was not measured. The company of the record is looked up alike for both; what an act reads before that is its own.

## Limits
A role is held in one company: for three it is given three times. Customers, items and locations are shared by all own companies and seen whole. The page of tax rates and registrations is not read: its right comes only with setting up accounts (the tax report itself goes by "Read posted books"). A type made later is not in a saved role by itself; the ready one, filled in again, shows what is missing. The page of the company shows no field the company added. Closing goes by that page only, never by the assistant. An act a company makes later on its journals is not in a saved role by itself.

## Decisions
- One right for the page rather than making `legal_entity_read` count there: that would have opened it to roles that exist.
- A box for closing rather than letting `bookkeeping_books_close` count in one company: that would have opened it to roles that exist.
- "Denied" for both, not "not found": it changes nothing for records of another company.

## Test it yourself (under ten minutes)
Customize on a location, Staff role: read "Looks at the books", press Fill in, untick one box, Preview role, Save draft, Send for review, approve on Decisions, give it to a person. Sign in as that person: open the company, its trial balance, Books, a bill. Nothing can be saved or pressed. The same with "Keeps the books": post an entry, close last month, and look for a button on an invoice.

**Paused on the order of 29 December, at a safe point.** Both slices are built and tested; the final code is `324ce51b2` (CODE FINAL LOOK-ONLY-1 SLICE 2). Nothing is written and untested, nothing is red but the tests that need a real Docker. Next: the same reader reads the difference from 8810a5e61b; then the owner's yes to the three rights; then the full run at the join.
