# ENTRY-SPEED-1 — opening a list does not read every record of it

Status: BUILT (gates green in lane; one independent security read is owed)
CI tier: pull request
Branch `packet/ENTRY-SPEED-1` from `packet/LIST-SPEED-1` 607ee39dba; `packet/BATCH-286` 0d9effdda (BUILT) is merged, because the added point stands on its code. No grant, right, role or migration; no change to what a design compiles to. Critical: company separation.

**RULE ZERO.** Which blocks make this? None is added: the one way every list, record, form, board, calendar and map settles its company is made faster, so built-in types and those a company makes gain alike. Proof on types no code names: kilns, firings, glazes.

## For the owner, in plain words
Before a list opened, the program read all of its records, only to see that the person may open that company. With 10,000 records that took over three seconds on this machine. Now it asks for one. Who may open what is the same as before, to the word. Two more things: a view over 200,000 firings opens in under half a second instead of three minutes, and the page of what waits for a yes takes less than twice as long as its list.

## What the entry cost, and costs
Sandbox (PostgreSQL 16, 4 cores), 10,000 kilns, a person with two companies. Milliseconds, middle values. "In a page" is the entry alone inside a page's own read, as the application opens it (not measured before).
| Page | Before | After | In a page |
|---|---|---|---|
| Kilns: list / record / form | 3,286 / 3,683 / 3,224 | 34 / 34 / 34 | 11 / 13 / 11 |
| Stock by item / an item's page (3,000 balances) | 561 / 621 | 37 / 31 | 10 / 11 |
| Sales orders (750) | 223 | 32 | 10 |
| A list without records | 33 | 30 | 9 |
| "Today" (a launcher, reads no list) | 12 | 9 | 6 |
| The assistant's company on kilns | 3,260 | 34 | |
| The whole page of kilns | 3,931 | 664 | |

**10,000 records now cost what none cost.** The question itself takes 0.1 ms (also with 200,000 records in one company and none in the other). The rest is the person's rights, asked anew for each company as before: 95 statements where 3,877 were. To ask those less often would touch rights, so it is left.

**Which pages go through it:** every list, record page, form, board, calendar, map and launcher with a company (`surface-runtime.ts`), the document editor, and the assistant for its page. The map asked for one record already; its way is now everybody's. Lists over an engine's rows ask the engine's own rights, as before. Files, apps, automations and a company's own code never go through it: they name their company and each read is judged by itself.

## What was built
- `companyListOpens` (`workspace-entry.ts`): the same read by the same gateway, `limit: 1` instead of page after page. Rights, company, own records and hidden fields are decided there before any row is read, and a refusal is thrown and written down as before. A list that a read model completes ("Inventory value") is asked for as a page of one row.
- `listRecords`: one company is said as one value, so its index gives the first record at once. As a list of one, PostgreSQL read and sorted all of them.
- **200,000 parents** (`figureParentAmongSql`): the parents in a kept stage stand in one map, as the sums do; before, PostgreSQL gave up its hash and compared each line with each. And a parent, or a row of the page, is looked for by its ID **and its company** (`byIdSql`): the index holds the ID behind the company, and was walked from end to end. Both conditions stood there already, only later.
- **What waits for a yes** (added order): the menu, what the list tells and what waits are asked side by side (`renderListAddress`); what is told is taken off when both have answered, and no connection is held meanwhile. How many the list leaves out is not counted where nobody is shown it (`rowsAlone`, server code only, no part of a request).

| | Before | After |
|---|---|---|
| "Too much" over 200,000 burning firings / its plain first page | 181,718 / not measured | 385 / 79 |
| `/?recordApprovals`, 500 waiting, two / three companies (the list: 235 to 278) | 725 / 778 | 449 / 468 |

The limit of 2,000 ms in `told-beside-lists` stands. Words and rights of that page are unchanged. If a request is answered while the page is being read, it may still be named once.

## Who may open what: before and now
`test/postgres/entry-speed.test.ts` (shard 856) judges each case against the old way, the whole list read to its end, for every kind of page the design has. **Cases 1 to 9 pass unchanged on the old code**; there only the two parts about speed are red.
| # | Case | Before | Now |
|---|---|---|---|
| 1 | who may do all, as an owner; two companies | both offered, none chosen | same |
| 2 | a list without records | opens | same |
| 3 | own records only: some, none, sign-in linked to nobody | opens, and shows their own or none | same |
| 4 | a field is kept from them | opens | same |
| 5 | no right to the list | "Not yours to open"; for a record that is there, one of another company and one that is nowhere the same page, and no record is read | same |
| 6 | a right in one company only; another right in each | only where the right is; a company they do not work in is unknown, like an ID that is none | same |
| 7 | a record of another company typed by hand | the page of a record that is nowhere | same |
| 8 | a type all companies share (an item's page) | judged by its company-owned list | same |
| 9 | no role any more; a company that is archived | no company is offered | same |
| 10 | automation or company code without a person | never comes here | same |

**Time tells nothing:** a refusal is decided before a record is read, as before. For who may open the list, the entry took longer the more records there were; it does not any more.

## Controls (`test/evidence/ENTRY-SPEED-1.expected-red.json`)
Run red and restored on the program as it is: `es1-refused-company-opens` (a company opens for somebody with no right to its list), `es1-the-whole-list-again` (the entry reads more than one record), and of LIST-SPEED-1 `ls1-other-company-counted`, whose code is next to what changed.

## Gates (sandbox, 4 cores)
- Types (both halves), eslint and prettier on touched files, `regen-shared --check`, `check-expected-red.sh`: green.
- 20 PostgreSQL files, all green: `entry-speed`, `told-beside-lists`, `figure-lists`, `page-budget`, `replenishment`, `order-lists`, `order-lists-supply`, `item-flow`, `engine-figures`, `view-conditions`, `buying-orders`, `source-lists`, `approval-source`, `approval-notice`, `closed-words-menu`, `first-page`, `role-reads`, `agent-tasks`, `calendar-view`; and `planner-map` for the map.
- The unit and integration files that reach the entry, the approvals or the gateway, and the architecture files that read them: green. In `surface-data-binding` the stand-in for the database answered an empty list as "not found", which PostgreSQL never does; it says "exact" now.
- Not run: the full run, the other click-through tests, 20 unit files about designs that touch nothing here, and `dependency-boundaries`, `repository-hygiene`, `test-lock-observability`, which want a real Docker or a user who is not root.

## Limits, and filed
- With many companies the entry asks its rights and one record for each, one after the other; that was so, and is the larger part of what is left.
- "Inventory value" still works out its costs once for the entry (before: once for each hundred records).
- Goods sent back (`figure_goods_back_*`) still look their header up by its ID alone; it is felt only with very many of them.
- The timings are from this sandbox, not from GitHub.

## Test it yourself
1. Open a list with many records, then one of its records, in a company of your own: both open at once.
2. As somebody without the right to that list, open its address: "Not yours to open", as before.
3. Or: `node --import tsx --test test/postgres/entry-speed.test.ts` (about three minutes).
