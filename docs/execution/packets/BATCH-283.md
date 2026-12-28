# BATCH-283 — the general blocks: lists over an engine, ticked rows, reports, rows from a file, parts of a record page

Status: BUILT (code closed; it lands through the merge queue)
CI tier: pull request
Branch `packet/BATCH-283` from `packet/BATCH-282` 2ac41a5e7; main 8cbfe2c74 (batch 282) is merged. Integrator lane: no new feature. Critical: rights, company separation, money and stock read by blocks.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list, the report, the button, the part of a record page and the file import, each over the shared catalogues; yes, on any record type. `general-blocks-together-clicks` does it by clicking alone.

## Where this stands
All seven pieces are in, each accepted; the join reviews accept up to `67c97ae1b`. The full run 52211352259 on `d11d42a25` was red (note 74). Its cures, and those of the two runs after it, are on `claude/cure-BATCH-283`: **CODE FINAL** (notes 83 a, 84, 85 and 86 are all done here):
- **The full runs.** 52274779389 on `09d5fc805`: every job green but one, `architecture-long`, whose script took the test lock alone and starts no database; `60c93ea75` takes it shared, one word in `package.json`. 52283259515 on `60c93ea75`: two reds, neither the product's. The machine of shard 189 never got the code from GitHub (four tries), so no test of it ran. In shard 622 `made-unit-clicks` gave up after 150 s on a slow machine while "Approve" was being answered (the page then said Approved); it waits 480 s now, as `starter-complete-clicks` does. Both shards were green when repeated (52291717925); there `unit-walkthroughs` was stopped at its 1,500 s (1,415 s on main on 27 December, 1,497 s the run before). Its 104 replays compiled one after another: each now starts the next two, every check as it was (107 of 107 green). The queue's run 52304295097 on `3f1957ef6`: 882 green, one red by chance: `result-report` looks for the "333" of another company, and the page was read at 14:01:54.300333; the moment is left out of the search now, and so are the digits of chance in `own-result`, `own-result-doors`, `own-result-goods` and `source-lists`. 52316942180 on `229fb6a5a`: 881 green, one red, made by those three replays at a time: beside them an isolated compile of `fab-project-discovery`, held to 90 s, took 76 to 81 s instead of 37 to 58, and here it ran out. The replays have a job of their own now, `unit-upgrade`, required everywhere `unit-walkthroughs` is; no limit was raised. CI-ONCE-1 (its own record) rides along at the owner's word: the queue does not repeat what passed. Run 52335188679: one red, shard 248, a test that ended its own departing sessions by force; it now lets them leave first. `4d8fbc33e` changes no code: the control `b283-page-cut-to-its-papers` names the line it really stops at (run red and restored since). The last difference, `b3fdd18bc..09d5fc805`, was read alone: ACCEPT.
- **(a) type check, cured:** plain growth. Main: 1,970,341 types, 5,153 MB; here 2,034,942 types (+3.3 %), 5,404 MB. No type explodes. The limit stays 5,120 MB: `typecheck` runs in two parts (4,150 and 4,257 MB), `type-check-parts` proves they hold every file.
- **(b) cured:** `ledgerFile` says what it shows. **(c) cured:** both list refusals have their reason declared.
- **(d) cured, a fault of the page:** "Show prices" is a line of its own and covers no button, at 1,200 and at 390 pixels. `pause-rent-clicks` 5/5.
- **(e) a ruled block took the place of each, nothing was lost:** put-back-part, take-quantity (`northstar.outstanding`), due-again-pages (`northstar.service`), batch-273-direct (the plan is a list), batch-271-opening (a tick box), step-buttons-clicks (a part of the page). The refusal "Take or discard it first" is still said.
- **(f) cured, a fault of WRITTEN-AT-APPLY-1:** a stored design is written out again with its defaults (`stored-design.ts`), so a set-up that was right is not refused. **(g) cured, a fault:** no kind was closed. The key the server gives a line table no longer makes an approved change look like another one (`linked-document-draft.ts`).
- **(h) cured:** the rewording helper and the order 0390, 0391. **(i) cured:** the type stands beside a stage only when two stages share a name.
- **(j) cured, a fault of the join, as ruled in notes 76 and 83 a:** each link was judged by itself and read the live design again (12 s for a page of 50), and the list's five seconds went by. The page is ONE question now (`0393_links_in_one_question`): the design (2.3 MB), the tables and the person's rights are read once and cut to the lists, fields and types its papers name. The functions that judge a link are repeated word for word from their own definitions, nobody else may call them, and no right is given.
- **Measured, with the memory behaviour of GitHub's database image (Alpine), the reason it was three times slower there:** the question is asked once for a page (a card, the tabs and the list share it). 60 links: card 0.72 s, list 0.80 s; a judgement costs 10 ms after 0.1 s of shared reading, the two names 0.4 ms of it, so a count asks for them too. 200 links: card 2.2 s. "Too much" is said from about 450 links here, 350 on GitHub by the ratio of its times (worked out, not measured); main read them 50 at a time, however long it took.
- `customer-link-days`: 60 links, two pages, answer and names the same as by itself, the card and the tabs equal to the rows, 200 on the card. By hand on a copy: every column the same as 0366 for twelve sets of rights. Controls `b283-page-judges-as-one-link`, `b283-page-reads-the-design-once`, `b283-page-cut-to-its-papers`. Run red and restored: these three, `link-days-list-asks-the-right`, `read-link-count-asks-the-right`, `not-converged-refuses-plainly`.
- **Note 81:** a person who may not send, one with a role in one company alone, and a link of another company are asked of the database itself, so `link-days-list-asks-the-right` bites again; `read-link` had the same gap for the count and closes it. The rights read at once are compared with the question for one right, for four kinds of person. A record that moved on is made on the test's own day, so no control dies in January.
- **Note 76, the dead control:** the staff path still reaches the plain refusal, for a record whose own links changed after its review lapsed; `staff-revise-after-lapse` has that case and `not-converged-refuses-plainly` stands as it was.
- **Note 78, what customer B is offered:** nothing new. The entry of "Whole ledger as a file", offered before, now also says that it stands on a record; no word, form or choice is another, and the pin `targets` moved for that alone.
- **Note 79 a, `supplier-credit-edges`:** the error was the test helper's own: it asked for a placed part without saying which parts are placed (`at.placed` of nothing). A real page always says it. The second red was what the first left behind; 6/6 now.
- **Note 79 b, finished goods prepared where they were refused:** meant, by ROLLBACK-DRIFT. On main the storage was refused only because columns of a design that was live before were explained by none (`CATALOG_DRIFT`). The test asks the stronger thing now: prepared, read by an approver, and closed again nobody can approve it.
- **Note 80 c, "Ready to check" of a yard invoice:** a ruled block took its place (TICK-ACT-1), nothing was lost at the join. It is a list of its own over every invoice type that is prepared, offered in Customize. The task's company adds it now, he opens it from the menu, and every fact of the old sentence is asked there. A company that upgrades is offered it, it does not appear by itself; in the real sign-in, where preparing bills is closed too, it comes with the installed design (TICK-ACT-1, "Known and left"). Task 37 was what task 31 left behind.
- **Note 80 d, the last step of the general blocks:** the test's own chance. Nobody sorted that list, so it goes by the record's random ID, and "Skep 001" is among the first 50 of 120 five times in twelve. The record is searched for now.
- **Notes 83 b, 84, 86:** nine unit parts of about 2,070 s of files each, three at a time: about 690 s of tests where part 8 passed 1,500; 589 files before and after, by the orchestrator's times of GitHub's own evidence. `unit-parts` fails when more than ten files have no time.
- **Note 85:** `preflight`, `record-claim-fidelity` and `test-lock-observability` have the job `architecture-long`, with a script, a producer, an evidence file and the whole history, needed by the roll-up and the gate; every architecture file runs once, asked by the hygiene test. Shard 610 is one file (`proof3-long-run`), so it stays.
The files of the shards not seen ran on GitHub (run 52237424642: 875 green, the five reds above; run 52252353165: 878 green, the two reds of note 83).

## Pieces, and what each means for the owner
| Piece | Joined at | Migration, reader | In plain words |
|---|---|---|---|
| SMART-LIST-1 | `7a56d4a35` (accepted `7573d72eb`) | 0386, pages 273, 274 | A list can keep only what is late, waiting or above an amount. A company names it, chooses its columns and changes it itself. |
| BOOKS-REPORT-1 | `27ccbdd11` | 0387, page 275 | A company makes a report on its books, its stock or its own records by choosing lines and columns. What a person may not see says so, and is never another figure. |
| TICK-ACT-1 | `aafc649e1` (accepted `5d0eb0549`) | 0388, operation 275 | Tick rows, read once what will happen, say yes once. A row that cannot be done is named with the reason. |
| RECORD-PARTS-1 | `74adb784b` (accepted `51b597b45`) | 0389, page 276 | What the system knows of a record, such as its costs or what is due, is a part the company places, names and takes off. A missing right is said, never shown as nothing. |
| WRITTEN-AT-APPLY-1 | `a0f514cd9` (accepted `e4ba7fdd9`) | 0390 | A change goes live as it was approved, also after an upgrade reworded things. An old saved change can always be read. |
| IMPORT-BOOKS-1 | `655118fce` (accepted `5b6a4ff0d`) | 0391, operation 276 | Rows from a spreadsheet become records, and a step such as Issue can follow on each. Everything is read before the yes, and a whole import can be taken back. |
| ROLLBACK-DRIFT-2 | `303656df0` (read at `48c0e17d9`, its open point cured here) | none | After a change is taken back, the next one goes live. Old values never show up as other ones. |

`0392_closed_parts_together` states the closed parts of a change once more and last, 282's rows and every lane's; `closed-parts-kept` names each lane's rows one by one.

## What the join changed (product code that no lane wrote)
- **Point 68, rights:** a report over a company's own list told a role that opens customers or items by a tick what the company had added to them, and where an added link leads. A column now names its own list and the links on its way (`EngineRests.links`), asked in the one asker. `role-choices-source-report`, red first.
- **A role's tick and the ticked reminder:** ROLE-SEND-1 lets a role send papers without seeing the address; the ticked reminder now asks both rights, uses the address of the record only and never shows it (`role-sends-email`). The list "Reminders that are due" keeps the address back too.
- **Point 67:** whose lines a receipt settles is asked of their link, not of their ID, so goods arrive on an order whose lines are called "Order lines". `mainLinesOf` is always the lines with the lowest order.
- **Point 48:** "Whole ledger as a file" is one act of the catalogue (`ledgerFile`, `readsOnly`) for any record page. It asks the right to the reports of the books itself, when it is offered, read and pressed; an act can answer with a file. One file at a time for each person. `ledger-file-button`.
- `mayDo` is wired (points 46, 55, 68); a report asks whether the company is still open, as a list does. `rowsTakenOf` joins two engines on one type (66). The gateway's file does not say "source" (63).
- What an engine declares never stands in a release, also for a part (`engines-in-use.ts`). Two pairs of engines had one name: `northstar.service` and `northstar.outstanding` are the new ones.
- A list is offered only over what is known now and never over what answers for one record (`listable`). Reports keep the others.
- After the last read (`67c97ae1b`): one sentence for "not everything is shown to you" in `engine-sources.ts`, used by lists, cards, files, parts and reports (`3895dba5a`). Nothing else in `packages/` or `apps/`.

## The notes
- **46, 55:** one sentence, one asker (`restsAsker`), one rule for amounts and currencies. **47:** the assistant's Today figure asks the list's source (`sl1-the-assistant-asks-the-source`). **48:** above; a file of a report holds the report's own limit, the ledger's file 50,000 lines, each said in its own words.
- **54:** `source-rights-everywhere` and `engine-one-list-away`: every column of every source, each list taken away in turn. **56, 59:** cured in the lanes; the design is asked only where the part stands. **61, 65, 71:** in main.
- **58:** see Speed. **60:** the wide runs of WRITTEN-AT-APPLY-1 are those of this tree. **69, 70:** answered; `change-kinds.json` got `declareOwnCompanyBills` alone, every other kind kept its bytes; the assistant's first call has room again by shorter words of three kinds.
- **21, the joint proof:** `general-blocks-together-clicks`, one made-up type, all by clicking: 120 rows from two files, a view by a day and an amount with its page 2, a button over ticked rows, a report, a part.

## Hand-made pages
Gone (9): Ready to check, Order from this list, Reminders to send, Due, Late, Links to send again, Open bills at the start day, Paste rows of a budget, the choice of the pick list. Page headings typed by hand: 122 before, 91 now.
Left (18, each with its successor in `general-blocks.baseline.json`): Journals that repeat, Order for a record, Ready to bill, pick list, Expiry dates of lots, Who owes us, Tax report, Sales tax, Merge duplicate, Where did this number go (2), My time, Approvals (2), My result, Change a link, Statement of an account (2).

## Shards and parts
839 database shards, all within their budget. The unit suite runs as nine parts, the walkthroughs and the upgrade replays.

**Product code after the join review of `67c97ae1b`, each read since by the orchestrator:** `3895dba5a` one sentence; `ab86b86c9` stored designs, line keys, "Show prices", `ledgerFile`; `0393_links_in_one_question` (`d9a1b6ec0`, made faster in `09d5fc805`).

## Controls to run on GitHub
New: `b283-tick-field-in-report`, `b283-tick-link-in-report`, `lf-button-asks-right`, and, each longer than ten minutes, `b283-page-judges-as-one-link`, `b283-page-reads-the-design-once`, `b283-page-cut-to-its-papers`. Aimed anew: `link-days-list-asks-the-right`, `read-link-count-asks-the-right`, the 19 of the closed parts (now in 0392). 79 new and 93 changed in the whole batch, in each lane's `test/evidence` file.
Gone with their code: `every-kept-release-is-proved`, `b271-first-stage-not-picked`, five `bm1-`, `paste-count-near-the-limit`, `mi1-bill-heading-guess`, two `ss1-`.

## Left open, by name
All own companies together in one report (INTERCO-REPORT: a source would have to say `companies: 'several'`). More than about 350 ended links in one company. "Ready to check" in the real sign-in only with the installed design. Shard 610 (one file) took 1,360 of 1,800 s.

## Test it yourself
1. Customize, "Save a list view": "New list: Links to send again", draft, Approve, Activate now. Open it: each link says whether it can be sent again; "Send a new link" opens the page to send it.
2. On a list of your own: "Records from a file", bring in ten rows, then "Add a button", "one action (over the ticked rows)". Tick three rows and press it: you read what will happen before anything does.
3. Customize, "Arrange a form or record page": add "Facts of this record" and give it your own name.
