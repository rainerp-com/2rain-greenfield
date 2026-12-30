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

### The two rights, no login, no new function
| Right | Brought by a box on a role | Reads or writes | Asks inside |
|---|---|---|---|
| `northstar.ledger:permission.bank_read` | "Reads the bank lists, and matches nothing" (`readBank`) | reads | the company the role is held in, the live release |
| `northstar.roles:permission.opens_own_company` | "Opens the page of its own company, and the statements there" (`seeCompany`) | reads name, code and status of that one company; the statements also ask "Read posted books" | the company the role is held in |

Nobody has either until a company ticks the box, the owner of an installation included. In the real sign-in each waits for a yes of its own: `roleBankRead`, `roleCompanyPage`. Migration 0408 (provisional) replaces three functions with their last text and these lines: `staff_choice_grants`, `staff_part_waits`, `bank_source_not_matched` (called by the same login as today). No act asks either right.

**RULE ZERO.** Blocks: the role form of Customize, its boxes, lists over a source. A company can tick the same role by hand; ours is the form filled in.

## What the walk found, and what was done
| Found | Done |
|---|---|
| The bank lists asked the right to match | `readBy` in `EngineRests`, for every engine: a right to read alone stands in for the acts of `operationIds`. Whoever matches reads as before. BANK-LINES-1 can name the same right |
| A role of one company could not open that company's page, where the four statements stand | the second box |
| "Denied" for a record of another company, "not found" for one that never was: an ID told whether it exists | the operation gateway answers both "denied" to who may not press there. Asked only after a press has failed; who may press everywhere, or by a box, hears what they heard before, and so does everybody about a record all companies share |
| A form was drawn, with Save, for a person who may not save it | it says "You may read this record, but not change it" |
| The ready role missed what puts a payment on a bill | it reads `openItemApplications` too |

## The ready role
Data in `packages/domain/src/starters/ready-roles.ts`, written to `apps/web/release/ready-roles.json`. `ready-role.ts` turns it into ticks for the design at hand: what posts, its lines, what settles it, what the lists of the named engines rest on, and what a paper names. The last is said apart ("Named by it, so it can be opened too"), so a list of people is not given away unread. Never ticked: a right an act asks, one given by name only (what an hour of a person costs), one the author does not hold. A closed box is left out and named. After saving it is the company's own role. The assistant drafts the same with `saveStaffRole`.

## Tests
- **Done when:** `test/postgres/look-only-walk.test.ts`, 13 of 13, about 60 s. Made-up types, two companies, drawn from the release and the server's source: 100 pages, 150 acts ("Send by email" too, by the right of the record and by that of a role), all queries, statements, every address, the assistant, a company's own query. It fails on what it does not know how to ask. After all of it every table of the platform and the modules is the same (files, links, emails, approvals, roles, saved filters, books, bank), but for the one that writes down each refusal.
- 6 of the 150 acts are closed for everybody and prove nothing about this role. The assistant made 36 plans, each refused by the right when run; 114 were never made, for their form or stage.
- A right held in one company, on a record all companies share: `document-email-reminders.test.ts`, a customer's statement by email.
- By clicking, in the deployed processes: `owner-clicks-look-only.test.ts`. The form: `test/unit/ready-role.test.ts`.
- **Controls**, run red and restored: look-only-box-gives-an-act, look-only-bank-gate, look-only-refusal-tells, look-only-refusal-of-shared-type, look-only-page-of-any-company, look-only-ready-role-act, look-only-ready-role-by-name. 25 older ones point at 0408 now; `revoked-grant-treated-as-current` was repaired and run.

## Gates
Green on the last code: types (both projects), lint, formatting, `regen-shared --check`, controls validate, schema snapshot written again (0408). Architecture 493 of 497, the other four below; compiler 243, integration 503. Unit files that touch what changed: 183, with 2,670 passes; the three that failed (two pins that name the new boxes and button, one that needs a committed tree) were cured and pass.
PostgreSQL, all green: look-only-walk, owner-clicks-look-only, books-gaps-month, batch-280-role-ticks, current-policy, engine-role-binding, module-runtime, open-items, price-lists, role-choices, role-choices-files, role-choices-role, role-reads, role-shared-form, role-shared-month, role-shared-parties, source-rights-everywhere, staff-field-preview, step-list. After the last change of the gateway (both refusals look the record up) these ran again: look-only-walk, owner-clicks-look-only, staff-field-preview, current-policy, module-runtime, open-items, step-list, role-reads and the three role-shared.

## Not checked here
- The whole unit suite and all PostgreSQL files: the full run at the join. Four architecture tests need a real Docker (`matrix pre-lock guard` twice, `matrix refuses to start`, `matrix lock and legacy-process waits`).
- Files of a record: the walk asks every file address and is refused each write, but holds no stored file. That a role opens the files of its own company alone is proven in `role-choices-files.test.ts`.
- The time a refusal takes was not measured. The company of the record is looked up alike for both; what an act reads before that is its own.

## Limits
A role is held in one company: for three it is given three times. Customers, items and locations are shared by all own companies and seen whole. The page of tax rates and registrations is not read: its right comes only with setting up accounts (the tax report itself goes by "Read posted books"). A type made later is not in a saved role by itself; the ready one, filled in again, shows what is missing. The page of the company shows no field the company added.

## Decisions
- One right for the page rather than making `legal_entity_read` count there: that would have opened it to roles that exist.
- "Denied" for both, not "not found": it changes nothing for records of another company.

## Test it yourself (under ten minutes)
Customize on a location, Staff role: read "Looks at the books", press Fill in, untick one box, Preview role, Save draft, Send for review, approve on Decisions, give it to a person. Sign in as that person: open the company, its trial balance, Books, a bill. Nothing can be saved or pressed.
