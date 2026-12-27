Verdict: REVISE
4b80e5a7db45d04660e3df13155f470458b455e7

Code review of CODE-READ-1 against base 8bd1e88282c73af696010bb7fec8a7a2dfaf0ca5. The full read was of 79b627439; its one later commit (what the assistant is offered, a test, the record) was read as a difference and is sound. Rulings 35 to 38 of BATCH-283-NOTES are included.
Read with git only. I ran no test, no container and no mutation: "a test" below means that I read it, not that I saw it fail without the cure. The numbers in the packet's record are the lane's own; CI is not verified.

The main line is sound: one block widened, reads beforehand through the gateway as the person who looks, no connection held while the program runs, closed refusals, one place that runs code. Three points block. None touches the design; a re-read of the changed places is enough.

`P/` = `packages/postgres-provider/src/`, `M/` = `packages/canonical-model/src/`, `C/` = `packages/customization/src/`.

## Blocking

**1. A list over a query shows a part as the whole.** (permissions; earlier point 1a) `P/company-query-source.ts:34-55`, `:118`.
The run knows that an answer was worked out from the reader's own records alone (`P/company-query-run.ts:457`). `companyQueryRelation` returns `{kind:'rows', rows}` and drops `about`; the list's coverage can say only `partly` and `notCompared` (`P/engine-source-list.ts:576-579`), and neither is this. So no list, count, total, card or CSV can say it. Only the trial in Customize does (`apps/web/src/customize-screen.ts:10051`). The approver was told "every use says so" (`C/logic-block-review.ts:132`), and `M/role-reads.ts:141-143` allows the role on that promise.
Example (`test/postgres/company-query-own.test.ts`): Heron is 80 over its estimate, Tern 20. Ben sees only his own jobs. A list over `my-dear-skiffs` gives him one row and a total of 20, with nothing beside it. He reads it as the whole yard.
"As at" and "worked out by <the query's name>" are lost the same way, so a figure made by company code looks like the platform's own (points 5 and 8c).
Reach: the gateway answers lists over queries today (`company-query.test.ts:155-193`). No Customize form makes one at this commit; SMART-LIST-1 brings it.
Cure: the `rows` relation carries marks (`onlyOwn`, `asAt`, the query's name) into the list's coverage, and page, card and CSV write them. Until a reader writes them, `prepare` answers `notShown` when `onlyOwn` is true. Test: Ben's list carries the mark, Ana's does not.

**2. A hidden currency, unit or name is handed to the program when it stands beside a column the person may read.** (permissions; earlier point 2, ruling 36) `M/company-query.ts:329`, `P/company-query-read.ts:470-485`.
Both ask only the `rests` of the column named in `of`. But `as: 'currency'` and `as: 'unit'` hand on ANOTHER column (`company-query-read.ts:226-236`), and a record column hands on its title column (`:264`). The `rests` of those are asked by nobody. The ordinary list does ask, and withholds amount and currency together (`P/engine-source-list.ts:148-162`).
Example: a role may see the amount of an order but not its field Currency. The list withholds both; a query that reads the amount and its currency gets "USD" and 450.00.
Reach: no engine at this commit declares such a column. BOOKS-REPORT-1 (9c1db4897) does: each column of `M/record-sources.ts:122-150` has `rests` of its own, and an amount's do not name its currency, which may even be a field of a linked record (`:72-75`). So it opens with that join, once a query can read those sources, without anybody touching this code.
Cure: one function "the columns this one hands on" (itself, its currency or unit, its title), used by `planSource` and by `engineRests`. Test: an engine whose currency column rests on a hidden field, and one whose title column does; both `notShown`. One control (permissions).

**3. A query can stop an upgrade, and an unrelated change.** (ruling 35; the same fault as CODE-SCREEN-1, point 2)
The packet keeps the rule for a change that breaks a query (`P/logic-block-verification.ts:161-182`: it goes idle alone). Two other doors do not:
 (a) `C/upgrade-replay.ts:139-181`, called at `:1098`. `referencedIds` collects every ID in the saved change, those under `looksUp` too (`from.queryId`, `columns[].of`, `only[].of`). One that our newer version retired or gave another type is a conflict, and the upgrade is refused.
 Example: a company's query reads the field "Condition" of our Locations. Our next version retires it. The query should go idle; instead the company's 40 other changes do not get the upgrade.
 (b) `P/logic-block-runtime.ts:569-595`, called at `P/composed-application-runtime.ts:2498-2507`. The examples of EVERY block, queries included, run again whenever a new release is admitted, and one failure refuses it.
 Example: on a busy server one example of a query passes its 4 seconds. A new field on another record type is refused with "A calculation in this release did not pass its own examples". Lowering a limit of ours later would do it every time.
Cure: (a) IDs under `looksUp` are no conflict of an upgrade; the query goes idle, and Customize says so beside its name (today nothing there does; the sentence is in `M/company-code.ts:540`). (b) at admission a block with `looksUp` is left out; a new or changed one is proved at drafting and at approval. The staff worker's path has only this admission after drafting (`P/customization-service.ts:5537-5548`; `changedLogicBlockIssues` is called at `:6118` alone), so it must prove the changed ones itself before queries are ever opened there. Calculations and company rules stay as they are.
Plain tests, no controls: an upgrade that retires a field a query reads, and a release with an unchanged query whose example fails. Both go through; the query is idle in the first.

## The earlier points

| Point | In the code | Test | State |
|---|---|---|---|
| 1 own records | (a) stops unless `onlyOwn`, `P/company-query-read.ts:443-447`, `:467`; (b) shops without a right are not mentioned; (c) `M/role-reads.ts:85`, `:143` | `company-query-own.test.ts:26`; `company-query-design.test.ts:64`; control own-records | (b), (c) cured; (a) half: **Blocking 1** |
| 2 hidden column, link, narrowing | `shown()` `P/company-query-read.ts:415-450`; per record `:285-298` | `company-query.test.ts:219`; `-own.test.ts:64-74`; unit `company-query.test.ts:134`; control hidden-field | cured for records; **Blocking 2** for engines' columns |
| 3 who asks | `whoMayAsk` `P/company-query-read.ts:392-401`; asked before a place is taken, `company-query-run.ts:408` | `company-query-who.test.ts:21,25,55`; control robot-answered | cured |
| 4 real rows, examples | the trial is an ordinary run and keeps nothing; the model gets names only; a record's ID is refused, `M/company-code.ts:336` | `company-query-screen.test.ts:116,146`; `-design.test.ts`; `company-code.test.ts:154`; control record-id-travels | cured |
| 5 no connection while running | `P/company-query-run.ts:416-433`; `prepare` before the snapshot, `P/engine-source-list.ts:200` | `company-query.test.ts:130`; unit `company-query.test.ts:172` | cured; "as at" on a list: Blocking 1 |
| 6 limits, places | `M/company-code.ts:67-102`; one ceiling `P/logic-block-runtime.ts:382` | unit `company-query.test.ts:218,269,297,322` | cured; Filed 1, 2 |
| 7 no query on a query; one walk | `M/company-code.ts:364-368`; `companyQueries` in `M/company-query.ts` | unit `company-query.test.ts:414,434`; `-design.test.ts` | cured; idle after an upgrade: Blocking 3 |
| 8 money, stock, wrong record | `uses` refused `M/company-code.ts:332`; made-up or double row refused, title by the platform, `P/company-query-run.ts:347-364` | unit `company-query.test.ts:218`; `-design.test.ts:115`; controls forged-record, sets-a-price | cured; the mark of 8c: Blocking 1 |
| 9 walls | `runCompanyCode` is the one caller, `P/logic-block-runtime.ts:215`; staff sign-in shut `P/company-query-read.ts:399`; `P/staff-review-kinds.ts:50` | `company-query-who.test.ts:55`; control beside-logins | cured for the pilot server; Filed 3 |
| 9a kinds of answer | `M/company-code.ts:107`; only `rows` is built | none of its own seen | in the contract |
| 9b handed rows | named and refused, `M/company-code.ts:369` | none of its own seen | in the contract, shut |
| 9c values | `givenValue`, `P/company-query-run.ts:280-323` | unit `company-query.test.ts:277,458` | cured |
| 9d handles | `P/company-query-run.ts:347-350` | unit `company-query.test.ts:218` | cured |
| 9e envelope | `P/company-query-run.ts:440-459` | `-own.test.ts:63,76` | cured in the run; a list drops it: Blocking 1 |
| 9f kept answers | `keptDays` in the contract; nothing is kept here | none needed yet | for CODE-FLOW-1 |
| 9g a limit is an answer | `P/company-query-run.ts:389-396`; `company-query-read.ts:656-668` | unit `company-query.test.ts:269` | cured; a list says one wrongly: Filed 1 |

**Rulings 35 to 38.** 35: the upgrade and the release do not hold (Blocking 3); the page does, a query whose field went is left out of the catalogue and only lists over it are touched. 36: a link to a record that is not the person's own is caught by the constant (`P/company-query-read.ts:298`), a field hidden in one record too (`:285-290`); not for engines' columns (Blocking 2); see Filed 5. 37: holds, applying copies the block as drafted (`C/apply/workflow.ts:146-153`). 38: nothing here reloads itself or names an approver.

The questions, shortly:
- **Reads (2).** Declared reads only, through the gateway; no archived rows; another company, a hidden narrowing and a hidden link end in the same `notShown`. The program's own error text never leaves. I found no row in a log, an approval or the model's input.
- **Walls (3).** A fresh isolate each run; no clock, chance or network; run twice and compared. A broken or endless program costs its own list and one place, no connection.
- **Money (4).** Exact text; an amount without a currency in its row is refused; sums stay apart by currency; more rows than allowed is a refusal. I found no path from a query to a posting, price, approval or signature.
- **Rows (5).** A row's ID and title are the platform's, from records that were handed in.
- **RULE ZERO (6).** One block widened. A pottery writes, tries, publishes and takes off a query on its own types by clicking (`company-query-clicks.test.ts:23`). What it looks up is still written as JSON.
- **Changes (7).** Only added or changed queries are checked, with one walk; a design without a query keeps its bytes.
- **Contract (8).** One place for running, limits and refusals.
- **Sign-in (9).** Shut for everybody who enters the pilot server (`apps/api/src/pilot-composition-root.ts:288`).

## Filed

1. A list gives a query 5 s where the contract says 15: its deadline starts before `prepare` (`P/engine-source-list.ts:190`, `:200`). A query that takes longer and succeeds can end as `SOURCE_LIST_TOO_MANY`, which is not true. Start the list's time after `prepare`.
2. The page's deadline is not looked at during the two runs (`P/company-query-run.ts:426`); `runMs` bounds the overrun.
3. The list door is wired on every server (`P/serving-gateways.ts:876`), and `whoMayAsk` knows the signed-in one by `isStaffRequest` alone. A deployment with its own `authenticateRequest` (`P/composed-application-runtime.ts:715-727`) would be answered. No app in the repository uses that mode, only tests. Better: the composition says "company code may run here", the local demo alone says yes, and silence is no.
4. I found no reader of `CompanyQueryRefusal` on a page, here or at SMART-LIST-1 3d5c033df; there it becomes the general "unavailable" and its own plain sentence is lost.
5. Ruling 36, two edges without a path that I could show: a link used only to narrow is not looked at per record (`P/company-query-read.ts:294-304` goes over the columns, not `read.links`), which matters for an `onlyOwn` read asked with a typed ID; and a stored link whose other end is not found comes as empty unless the person is kept to their own (`P/module-runtime-interpreter.ts:24953-24957`, `:25143-25148`). Ask `stored` always, and check every link of the read.
6. The comment at `M/role-reads.ts:82-84` is not true for a choice field named only in `gives`: it is not asked. It shows a label of the design, no record's value.
7. Every count column can be added up, "days idle" too. A sum of days says nothing.
8. A program may state a fixed currency other than the one it read. A line in the approver's text would help.
9. Today's limits and rules are part of the schema that reads stored changes. Making one stricter later would shut out stored queries: ask it at drafting.
10. The first rows shown to an approver are found for a single change, not for a query inside a set.
11. With `sameBy` two rows may stand for one record, and both can be ticked. Right by design; the act has to notice.

## For the join

- **BOOKS-REPORT-1** names its sources and works one out when chosen (`names`, `named`); `planSource` looks in `sources` only. When it learns to ask by name, Blocking 2 must be in.
- **SMART-LIST-1**: `readQueryIds` and `permissionIds` must also be added up into what a query rests on; `restsAsker` stays the one function that asks. `shownFigure`, `judged` figures and the kind `page` stay refused for a query; 4b80e5a7d already leaves `page` out of the offer. The marks of Blocking 1 belong beside its "Worked out for" and "Something else can be on this list too" (`component-registry.ts:10467-10476`), on the launcher's card and in the CSV.
- When a list passes answers to a source they must go into the key of `once` (`P/engine-source-list.ts:200-202`), which holds source, company and parts. Otherwise a second question on the page gets the first one's rows.
- **CODE-SCREEN-1**: one cure for ruling 35, for drawings and queries together, in `upgrade-replay.ts` and `releaseLogicBlockIssues`; one "not shown", one list of refusals, one ceiling of memory; rows it is handed keep their marks.
- **CODE-FLOW-1**: a line of its own in `whoMayAsk`, never a looser one; `about` stays with a kept answer (9f); a flow that no longer fits stops no upgrade either.
- **TICK-ACT-1**: from a query's row it takes the record and nothing else, reads amount, state and version again under its locks, and treats two rows of one record as one. I read only how it uses `standsFor`.
- The process without logins takes the place of the body of `runCompanyCode`; examples are company code too.
- `C/apply/list-view.ts:439` asks for the whole catalogue for each saved view with a condition, which now plans all queries each time. Hand one catalogue on, and measure it with 150 types and 32 queries against the 90 s.
- Derived files, migration and reader numbers are made again at the join.
