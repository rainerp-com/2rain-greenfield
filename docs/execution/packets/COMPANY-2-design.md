When you make a second company, it can take goods in at once. Nobody has to set anything else up, whichever way it was made. If that preparation fails, no company is made.
A new company keeps the same business day as your others. Later you, the owner, can give it a clock of its own, from a day that is still to come. No day of money or stock that stands already ever moves.
Example: you make "Harbour Kites" on Monday and take in 10 kites the same minute. From Thursday it has the clock of Halifax, and what is sold there at half past midnight on Friday counts for Friday.
What we found: today a company with a clock of its own would book the goods on one day and the money on another. So its own clock stays closed until stock asks the same clock (part 2 below).
**Your decision: who sees a new company?** (a) As today: whoever may see all companies sees it at once. (b) Only the people you tick when you make it.
In the real sign-in your staff already have their roles company by company, so they do not see a new one until you give them a role there. The choice is only about helpers (AI) that you let into all companies.
(a) costs nothing. (b) takes a part of its own, in rights. You can start with (a) and go over to (b) on any day. We recommend (a) now. That the names of those who will see it are shown before you save is a small part of its own (1b), after part 1.
Nobody loses anything by parts 1 to 3. The first page that ended in an error with two companies is cured already, on this branch.

# COMPANY-2: a company is set up whole. The design

Status: DESIGN, read (REVISE, `claude/review-COMPANY-2-design`) and corrected by that read and the rulings of `COMPANY-2-BUILD-1.md`. Built: the first page and part 1. Not built: 1b, 2, 3, 4.
CI tier: pull request
Base: `origin/main` 3f4df9ca5, which has BATCH-298. What was run, with file and line: `COMPANY-2.md`. RUN = seen on PostgreSQL 16; READ = opened at that line; NOT CHECKED is said.
**RULE ZERO.** Which blocks make this? None is added: a company is an ordinary record with its ordinary form, and the set-up hangs on the write of the type that the storage plan marks as the company (`legalEntityMaster`), not on a name. The clock uses the button block and the general form with a yes that BATCH-303 brings. Can a company build the same? It needs nothing built: every company it makes, by any open way, gets it.

## 1. Where this departs from the order and from A.10, and why

1. **The set-up writes no clock.** The order says "the clock first, then the stock row". The reason was that a company with a stock row can no longer have a clock *from the beginning* (`0073:113-120`). It can still have one *from a coming day*: RUN, with the stock row there, and no earlier day moved. Three reasons to write none:
   - BATCH-303 lets the owner change the clock of the whole business (`0479_calendar_set.sql`). A copy written for each company would silently stay behind on that day.
   - The same migration refuses to change anything on the page of a company that has its own (`calendar.companyOwn`). Every new company would lock its owner out.
   - Not one of the ways to make a company carries a place. A field for it would be a second truth beside the clock.
   So the order stays: *first it is asked* whether a clock holds, *then* the stock row. No row of its own means: it follows the business. This is defined and works today (`business_calendar_at`).
2. **"Every way" is five ways.** The form; the assistant with a person's yes; restore; a **button that copies a company** (`declareRecordCopy`, which Customize offers for it as for any type); and an **app that asks a person** (`askableActs`, `app-alone.ts:171`), whose yes is that person's own press. A file and a workflow by itself cannot, by rules that stand, and an app never does it alone. This design opens and closes none of them. If one is opened later it passes the same write.
3. **The companies of our own check.** A new installation holds 15 archived companies that nobody made: the check of a new version leaves them (RUN: 16 rows, 15 archived), and more come with every version. They get no set-up, and the upgrade passes them by, also those that a check cut in the middle left unarchived. The check runs as an ordinary person of the installation, in the demo the buyer, so *who* it is says nothing: the program knows it by its mode.

## 2. The functions

**`north_star_internal.company_stock_begin(t uuid, e uuid, company uuid) returns boolean`**, of the stock engine.
- *Login:* none. The next one calls it, and the installer's connection for companies that exist.
- *Does:* adds the row in `platform.inventory_posting_configurations`; answers whether it added. The release root is that of the pointer that is live now. `ON CONFLICT DO NOTHING`.
- *Settings:* copied from the first company, the oldest row (`ORDER BY updated_at, legal_entity_id`, `0015:293`): `configuration_version`, `maximum_backdate_days`, the five `*_reason_requirement` and the five `*_approval_threshold` (adjustment, transfer, count, correction, rebaseline). **Not copied: `negative_stock`, always `reject`.** It is the one that does harm unasked, and it bars the books of stock (`0146`).
- *In order:* its own row is there: nothing. No company has a row: nothing to copy, nothing asked, so an installation without stock makes companies as before. Then that a clock holds (`calendar.undeclared`), then a live release (`companySetup.notLive`), then the row.

**`north_star_internal.company_set_up(company uuid) returns text[]`**, the one that the write calls. Answers what it added. It runs with the rights of its owner and a fixed search path.
- *Login:* EXECUTE for `north_star_module_runtime`, the role that the record writer takes on for its write: a login of our own server, which no person has. The two projection writers are members of it and hold it too, and `north_star_runtime` may take it on (`0008`), which is how the writer calls it. It stands in this schema because that role may not use `platform` (RUN: "permission denied for schema platform").
- *Refuses* (42501): no trusted scope (`companySetup.scope`). The company is not in the table that the live storage plan marks, is archived, or was not written by this transaction (`companySetup.notThisWrite`): `age(xmin)<=0`, as `0242:109`, for a record made under a savepoint has the savepoint's number. That lets a company through that somebody else finished a moment ago; it then only adds what is lacking.
- *Never asks who the person is.* The interpreter does not call it when its mode is `verificationSentinel`.

**`north_star_internal.companies_set_up_missing(t uuid, e uuid) returns table (entity_id text, company uuid)`**, for companies that exist.
- *Login:* none; the installer's connection, as the owner of the schema. *Does:* names each company that is not archived and has no stock row. It writes nothing.
- Asked in `reconcileInventoryScopeToPointer`, which runs at every start and after every switch of a version, under the lock of that switch. The program passes by what an unfinished check left, by the proof of `verification-leftovers.ts` (its change documents, written under a version that never went live), and calls `company_stock_begin` for the rest. So older companies get it at the upgrade, and an archived one when it is restored.

**The calls.** In `module-runtime-interpreter.ts`, at the end of `insertRecord` and of a restore in `setArchiveState` (which is given the mode), where `entity.legalEntityMaster` is set. The writer of an app (`program_act_write`) leaves `insertRecord` early: there a company is refused, beside the rule that an app never makes one alone. A test finds any other place that writes to that table. *Not taken:* a trigger on the table. One stands there already for the closed days of stock (`provision_inventory_period_lock`, RUN), and the trial for this design ran as one, but a new one changes the stored plan of every design and also fires for the very first company, before there is anything to copy.

## 3. Locks, two presses, a stop, a restore

- **Locks:** every business write holds the live version shared until it ends (`hold_business_write_fence`). A switch of version waits for it and then moves the stock row to the new version; a company made after the switch reads the new one. So no company can be left with the root of a version that is gone. The set-up itself takes only the key of its own new row. No lock across companies: nobody else waits.
- **The same press twice:** one company, one stock row; both are told of it (RUN on the trial).
- **Two people, the same code:** one company; the second reads that the code is taken (RUN). Two codes: two companies, as each wanted.
- **A stop or a fault in the middle:** no company, no stock row (RUN with a set-up made to fail). The person reads a plain sentence, "The company was not made, because its stock could not be prepared. Nothing was saved.", not the code of today.
- **Upgrade and create at once:** the upgrade does not see a company that is not finished; that one sets itself up. Both at one row: the second adds nothing.
- **Restore:** the same call. What is there stays as it was chosen; only what is lacking is added.
- **Stock stands there already:** its row is there, so nothing is written.

## 4. The clock

**It begins with** the clock of the business that holds at that moment, and follows it. It has no first day of its own: a day before the company was made is the day of the business.

**What is wrong today (RUN).** Goods taken in at 01:00 on 30 December in Halifax, in a company with that clock, were stored under **29 December**; the money day of the same moment is **30 December**. Money asks the company (`ledger_business_day`). Stock asks the business (`inventory_business_period(tenant, at)`), and a check on the movement table holds it to that. Nobody meets it today, for nobody can set such a clock.

**Part 2: stock and lists ask the company's clock.** The new `inventory_business_period(tenant, environment, company, at)` takes the place of the old one:
- the check on the movement table (`module-storage-materializer.ts:3596, 7223`) and the posting itself (day, day of entry, closed days: `inventory-posting-service.ts:6423, 6910`);
- the other callers: 17 calls in 12 files on main (the posting and the check are among them), and three database functions (`cost_plan_read`, `stock_hold_check`, `stock_lot_dates_of`). BATCH-304 brings more in its own new migrations: count again after the join;
- the readers of the frozen copy: reports (`grouped-report.ts:94`), typed days and hours (`readBusinessCalendar`, `module-runtime-interpreter.ts:19814`), not exchanges, whose day is the calendar of the bookings (`opened-records.ts:441`). BATCH-303 already turns these to the clock of the business in force; they need the company.
- *No value changes:* no company has a clock of its own, so every answer is the same. The migration counts first and stops if one has. The check on each movement table that stands names the old function and is written from the stored plan, so the same migration writes that check anew on every such table, in its one transaction; only then is the old function dropped. A tenant on an older version then compares with the new text, so the plan of that version has to render it too: to be shown in part 2 first.
- *A list over several companies* tells each row on the day of its company. "Today" in such a list is that of the company the page stands in.
- *Bookings stay on the clock of the business:* one thing can be booked by two companies, and its hours must be told alike. That is a decision, and it is said on the button.

**Part 3: a clock of its own.** The button of BATCH-303 ("Set the calendar", an entry of the button catalogue) gets one more question on the page of a company, once there are two: "For the whole business, or for Harbour Kites only?"
- *Who:* an owner of the business, asked by the database at the offer, at the look and at the yes. Never an AI, a workflow or a program. As BATCH-303 has it.
- *From which day:* the first day that has not begun, at most 92 days ahead. Never today, never back. The look says both clocks and the first day.
- *Refused:* a change that leaves a day out or brings one back. RUN: `business_calendar_put` alone lets one through (from Auckland to Honolulu with a day that starts at 04:00, the day went from 9 June back to 8 June). BATCH-303 asks this for the business (`calendar.tooFarAtOnce`); it moves into `business_calendar_put`, so that it holds for every caller.
- *Two at once:* the row of the business's clock is locked first (shared), then that of the company; the same form twice sets it once.
- *The business changes its clock while a company's own is still to begin:* the company's start was worked out on the old one. The change asks the same question for each such company, and is refused by name if a day would be lost.
- *Back to the clock of the business:* a new version with the same place. It then no longer follows by itself, and the button says so.

**No day that stands moves:** versions are only added, each begins at the start of a coming day, and every stored day is worked out from its own moment. RUN: four moments around the change of one company; only the one after it is another day, and the other company has the same four days as before.

## 5. Companies stay apart

- The new company gets **settings** of the first one, never a record, a quantity, a cost, a number, an account or a right.
- It can never read or take: stock at any place of another company, its costs and averages, holds, books, closed days, bank, bills and payments, number series, and records of its own types. All of these carry the company, and the set-up adds no reader.
- Shared by all, as today: items, customers and suppliers, tax codes, designs and roles. Whether an item is followed by batch is one answer for all companies.
- What its day is can no longer be changed by another company's page once it has its own clock.
- *One thing opens:* where moving goods between own companies has been opened, the list of companies to choose is made from the stock rows (`stock_company_move_companies`, `0384:253`). The new company then appears there, for a person who has that right in both. Without the row it could not take the goods.

## 6. Who may make one, and who sees it: two answers

**Today (RUN and READ).** To make or restore a company a person needs that right *for all companies*; with a role in one company it is refused (RUN), and that person does not see the new one (RUN). In the real sign-in such roles belong to owners, and to an AI helper that an owner gave a role without naming a company (`ai_employee_assign_role`). Staff roles always name one company (`0118`, `staff_assignment_has_company`). The two people of our local demo both have all companies: that is where "everybody sees it at once" was seen. Neither answer changes who may make one.

**(a) Whoever may see all companies sees it at once.** Nothing is built in the rights. *Cost:* small.

**Part 1b, the sentence "Seen at once by: Ana Ruiz (owner), the helper Pim."** Not a line on one form: one entry in the shared catalogue of facts (`record-fact.ts`), found by the mark of the storage plan, shown by the general form and by the general "read it and say yes". So it stands on every way: form, assistant, restore, copy, app. The names are for who may read who has which role; anybody else reads "everybody who may see all companies". Its proof is on a design whose company type has another name. Built only if it takes that one entry and no wire to one page. **It takes more (READ after part 1), so it is left:** the facts are asked by a move of a record that is there; the general form of a new record and the general yes show none yet.

**(b) Only the people ticked.** The form shows who could see it. Owners are ticked and cannot be unticked, or nobody could look after it. For staff a tick leads, after saving, to the page where roles are given, with the company filled in: each role still needs the owner's own confirmation. For a helper with all companies, no tick means: not this one.
- *How:* one table, `company_kept_from` (company, principal, by whom, from when, until when; rows only added or ended), and one function `membership_covers(membership, company)`. It takes the place of the text "the role names no company, or this one", which today stands in **75 database functions and 7 places in 5 program files** (counted). A report over all companies leaves the kept ones out and says so.
- *Not taken:* turning the helper's role for all companies into one for each. It would lose items, customers and everything else that all companies share, because those ask for a right without a company (`current-policy.ts:909-914`).
- *Cost:* large, a part of its own in rights, with a read of its own. The danger is one forgotten place that shows what was not ticked. So a test finds that text anywhere else.

**Going over.** (a) to (b), on any day: companies that are there stay as they are, and from then on the form asks. Nobody loses sight of anything unless the owner unticks a name on that company's page, and the yes names who loses what. (b) to (a): the look names every person and helper who will gain, with the company; one yes ends those rows. Never by an upgrade.

## 7. What changes for people who work today, and what stays closed

- *A second company takes goods in.* Ben takes 10 kites into Harbour Kites; before, he was told to ask whoever looks after the application.
- *A second company that is there already* can do it after the upgrade, without a press. An archived one can on the day it is restored.
- *The first page opens.* Kim, with two companies, opens the application after a restart and sees the main one, not an error. A page that was opened to be read does this; saving never picks a company by itself.
- *Moving goods* offers the new company, where that is open (section 5).
- *Rights:* nobody gains one and nobody loses one in parts 1 to 3. In (b) a helper can lose sight of a new company only, never of an older one, unless the owner unticks it.
- *No days move,* in any part.
- **Closed until the owner opens it:** a clock of its own (the button, opened by the installer with the owner's ruling as `setCalendar` is), and answer (b). Part 1 needs no opening: it repairs. Part 2 changes nothing that anybody sees.
- *Not in this:* books, taxes, credit limit and number series of the new company. It has none until somebody chooses them, as today. That the program remembers the company last used only until it is started again also stays: keeping it needs a table.

## 8. The parts, their tests, and the five areas

| Part | What | Money | Stock | Permissions | Companies apart | Migration |
|---|---|---|---|---|---|---|
| 1 SET-UP | the three functions, the two calls, the upgrade, the plain refusal | no | yes | yes, one EXECUTE | yes | yes |
| 1b WHO SEES IT | the sentence of (a), one entry in the catalogue of facts | no | no | reads only | yes | no |
| 2 ONE DAY | stock and lists ask the company's clock | no | yes | no | yes | yes, the check on the movement table |
| 3 OWN CLOCK | the button for one company; needs 2 and BATCH-303 on main | yes, days | yes, days | yes, owners only | yes | yes |
| 4 TICKS | answer (b); only after the owner's yes | no | no | yes | yes | yes |

Each part touches the five areas, so each gets one full run and one read. An expected-red control stands where it says "control".

**Part 1, on PostgreSQL:** each open way (form clicked, assistant, restore, copy, an app that asks) and then 10 pieces in, on a design that calls its companies something else. A company made under a savepoint among other records. The settings equal those of the first company. The first company's settings changed: an existing second one keeps its own. A failing set-up leaves no company (control). The same press twice; two people with one code. A version goes live while a company is being made, both ways round, and goods in afterwards (control: the root). A call for a company of yesterday, for an archived one and for one of another tenant is refused (control for each). No other login may call it. Our own check of a version adds no stock row, also when it is cut in the middle and the program starts again; the person it runs as makes a real company. The upgrade: an older company gets the row, an archived one and one with stock do not change. Goods, cost and holds of company 1 are read by a person of company 2 alone: nothing. A made-up record type of the new company, which no code names, takes its items from stock.
**Part 2:** the same goods and the same money on one day at 00:30, in two companies with two clocks (control). Closed days of each company by its own clock. Every stored day before and after the migration is byte for byte the same. No caller of the old function is left.
**Part 3:** not today, not back, not by a non-owner, a helper or a program (control for each). A whole day lost or come back is refused, also by a direct call. The business and the company change at once. A page opened before the change, saved after it.
**Part 4:** for each of the 75 and 7 places the same question with and without a tick: at least one test through each door (list, report, search, assistant, file, paper, workflow, press), and the test that finds the old text (control).

## 9. What is general here, said and not built

Any type whose record needs something beside it (a company its stock row, a place its closed days, an item its book) wants the same: *made whole or not at all, in the same write, on every way, and only what is lacking on a restore or an upgrade.* The general form would be a list of set-up steps in the storage plan of a type, each a function of an engine that takes only the ID, called by the two places of section 2. This design keeps to that shape: the interpreter asks for the mark of the plan, `company_set_up` asks each engine, and no engine knows another. A second engine adds one line. A company's own types need nothing here: what they want on the day of making is a workflow or a starting value, and both exist.

## 10. The batches that are on their way

- **BATCH-298** is on main already, under this branch. It touches none of these places.
- **BATCH-303** (read at 9e62aba19) and **BATCH-304** (read at 7fbb99ed8) join with this branch without a conflict (tried with git, nothing merged). They change:
  - `0479_calendar_set.sql`: the clock of the business can have several versions. Part 3 stands on it, and it decided section 1. `business_calendar_put` loses its first refusal there; build part 3 on that text.
  - `insertRecord` and `setArchiveState`: checks for records that stand in one another and for erasing. The set-up goes *after* them, last in the write.
  - `reconcileInventoryScopeToPointer`: untouched; other lines of that file change.
  - `grouped-report.ts`, `opened-records.ts`, `readBusinessCalendar`: turned to the clock of the business in force. Part 2 changes the same lines once more, so it comes after them.
  - `0486_erasing_rules.sql` lists every table. Parts 1 to 3 add none; `company_kept_from` of part 4 needs its line there, for it names a person.
- Migration numbers are given at the join (both batches use 0472 onwards).

## 11. NOT CHECKED

How long a set-up takes with many companies. A helper with a role for all companies in the real sign-in (READ, not run).
