# OUTSIDE-1-JOIN — the outside pages, the door, the visitor, the price of time and the company's own pages, joined

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-JOIN` from `packet/PAGES-1` 0f71c9a626; it is the first half of batch 289, whose record is `OUTSIDE-1-NEXT.md`. Critical: money, outside access, company separation. **Everything for outsiders stays closed:**
no password, process, page or address, and the installer's word `outsideDoor` is stored for no company, also not in a seed or the demo.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The join adds no block, page or engine. The pages are the blocks of PAGES-1 and OUTSIDE-1; the proofs are on made-up types.

## Heads in it (merged as merges, in this order)
batch 286 `8362754479`, `5402467863`, `95b47e2644` · PAGES-1 `c563d73d57` · OUTSIDE-1-VISITOR (the door in it) `9ad58de98c`, as built `9ac35638e0` · OUTSIDE-1-PRICE `f93ef867be` · COST-FOLLOW-1 `2728ffd23e` ·
batch 287 `e254341536` · BUILT-IN-OUT-1 `2db8f127c3` (it holds batch 287 at `1144b05546`) · **batch 288 `ddb98f5aaf`**, exactly that commit (it holds BUILT-IN-OUT-1 at `a41513f106` and CI-GATE-1). Not in it: `packet/DATES-PRICE-1`, `packet/OUTSIDE-1-PICTURES`. `packet/OUTSIDE-1-NEXT` takes this merge, brings the rest and does the long runs, for all of it once; so the merge is finished here and the status stays BUILDING until that branch has run.
Accepted before BUILT-IN-OUT-1: `d07ddd0491` (`claude/review-OUTSIDE-1-JOIN-code-2`). What was settled and cured up to there stands in this file at that commit.

## What an owner can put on an outside page of the application as it ships
Words, links to other outside pages, and records of the customers and suppliers, items and locations (once the company adds the yes-or-no field that says which ones), of its companies and of journal drafts by stage.
No shipped record type has a link to a customer, and none is an order, slip, invoice, bill or payment: a page for one customer shows records only of types that the company makes itself, with that link.

## The merge of batch 288 (`ddb98f5aaf`)
The two merges before it (BUILT-IN-OUT-1, and what the read of `d07ddd0491` asked) stand in this file at `4898231969`, with what ran then.
| Place | How it was settled |
|---|---|
| `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `CLASSIFIED`, table count | Batch 288's side with the tests of both, then `regen-shared --after-merge` and `pack-postgres-shards` (3 files moved). 863 shards; no job, shard or file twice. |
| `staff-review-kinds.ts` | Both words stand: `billArrivalAlone` and `outsideDoor`; so do the kinds of both. |
| `billing-drafts-fixture.ts`, `module-storage-transition.test.ts` | Batch 288's text; ours asked the same with another moment and another comment. |
| `assert-composed-inventory.ts` | Git kept the same two lines from both sides, which the types refuse. They stand once. |
| `company-rule-pins.json` | Three digests are new. Taken apart by kind of change, all 106 read as on one of the two sides, but for the set, which names the kinds of both. Theirs: `addLinkedStep`, `guardMove`, `declareLabourCost`, `declareFarDates`, `declareCostLines`. Ours: `declareFirstPage`, `declareOutsideView`, `declareOutsidePage` and the words of the starting value. What the form offers is each side's own; the prompt is theirs. |
| database pictures | Made anew: 409 migrations. Against batch 288 they add exactly the lines that ours added before the merge, in all three. |

**Functions written whole by both: none.** Compared by name: the 24 of 0408 and the 12 of 0409, all `outside_*` but `database_rights`, against the 93 names that 0405, 0406 and 0407 write. No name is on both sides, no trigger and no view either, so nothing had to be put together. The one function that 0406 drops, `labour_rate_in_force`, is called by nothing of ours.
**Rights, both ways:** batch 288 makes no login, no role and no table of records; its four new tables are closed to everybody and none is in the reader's reach. Its locks are the transaction locks that the staff login has already in `lock-rights.txt`. The lists of the visitor's rights and of the locks did not change, and `outside-visitor` compares them on the joined database.

**Read where git merged alone:**
- **Cured, red first: a number that goes into the cost of what is made.** Batch 288 lets a company say on a finish which number of its record is a cost. Outside pages offered that number like any other. `outside-costs.ts` reads it from the finish now (`costLineFields`), so it is kept back like an item's cost, with all that is copied or worked out from it, also after the line is taken off. The test uses the made-up jobs of MADE-COST-1; control `outside-made-cost-line`.
- The other new ways to a cost bring no field: hours, an amount an hour and a percentage stand in tables of the engine, tax in cost and own equipment too, and no outside page reads those. The day that a step copies is in the one list of copies.
- As before, and the approver is told: the price that an arrival or a supplier's bill names is an amount somebody typed. It is offered with the sentence that names each amount. An arrival without an order (batch 288) is the same kind of record.
- The price of time and "Charge so far" read what a customer pays, never a pay rate; the new rates by kind of work do not reach them. Hours that are in the books already are said beside the cost, not beside the price.
- The faster lists: the pages of the company's own ask the same reader and the same rights. Reading in portions and leaving out the count are asked by the server's own code alone (`buying-needs.ts`, `list-told.ts`), never by a page.

## Numbers
Migrations are `0408_outside_door` and `0409_outside_visitor`, after 0405 to 0407 of batch 288, renamed by `node scripts/regen-shared.mjs --after-merge` with the evidence files and records that name them; their text did not change, nor did the three of batch 288. Page reader 300 stays; batch 288 has 285 to 289. CLASSIFIED and tables are counted by the tool.

## FOR THE OWNER: every new login, role, function, right and job of the whole, checked against 0408 and 0409
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, `0408` to `0412`.** This one says what stood here when this half was finished.
PAGES-1, the price, COST-FOLLOW-1 and BUILT-IN-OUT-1 bring none, and no migration. Batches 286, 287 and 288, and what BUILT-IN-OUT-1 changes for the owner, have their own lists and their own yes.
The merge of batch 288 changes nothing in this list but the two numbers.
- **Login** `north_star_visitor`: no password, no table, no group; at most 6 connections and 64 MB of temporary files. No process uses it. It may run `outside_records` and `outside_record`.
- **Role** `north_star_outside_reader`: cannot sign in; owns the one function that reads (`outside_read`), with one right to read and one policy on each record table.
- **Role** `north_star_visitor_sessions`: cannot sign in; may end sessions of the visitor's login only, and holds that login's rights, which it needs for that. **Job** `outside_sessions_end`, every 5 seconds, run by `north_star_workflow_worker`.
- The staff login (`north_star_runtime`) may run `outside_door_prepare`, `outside_door_close`, `outside_door_shown`, `outside_door_counts`: an owner writes down what is to be signed, any owner closes, people see the state, an owner sees how many.
- The identity login may run `outside_door_offered`, `outside_door_holders`, `outside_door_counted`; the worker's verifier `outside_note_due`, `outside_note_write`.
- **No login may run** the inner functions these ones use (`north_star_internal.outside_*`: the word, the holder, the company, the plan, the terms of a yes, the reading and the counting), the guards on the tables, or `database_rights`.
- Run by the database alone: `outside_suspend_lapsed`, `outside_suspend_archived` close a door when its opener loses a right or its company is archived. Three new tables, which no login may read or write.
- **Passkey kind** `openOutside`, behind the installer's word `outsideDoor`, which is off everywhere.
- **Taken away from everybody:** PostgreSQL's lock functions (each login has only its own, `lock-rights.txt`), temporary tables, and functions that make large objects. No right of a person or a company's role changes.

## Tests of this merge (sandbox, Node 22.22.2, PostgreSQL 16)
The order for this merge asks for these and leaves the rest to `packet/OUTSIDE-1-NEXT`. Each ran once, at most three database files at a time, on the last program text.
- **PostgreSQL, 29 files, 286 cases, all green:** `migrations`, `application-grants`, `trust-substrate`, `outside-door`, `outside-visitor`, `outside-former-costs`, `module-storage-transition`, `item-cost-hidden`, `item-cost-hidden-clicks`, the four `tax-in-cost*`, the three `made-cost*`, `own-equipment`, `own-equipment-beside`, `rate-asks`, the eight `bill-first-*`, `batch-288-check`, `batch-288-one-company`.
- **Unit and architecture, 26 files, 484 cases, all green:** the unit files that both sides changed, those of the outside pages, the own pages, the costs and the pins; `ci-checkout`, `ci-tiers`, `general-blocks`, `tenant-completeness`, `expected-red-live-target`.
- **Quick checks, green:** both parts of the types, lint whole with `new-document-names`, prettier of the changed files, `regen-shared --check`, shard packing, `check-expected-red.sh`, the schema picture (409 migrations).
- **Control:** `outside-made-cost-line` ran red and was restored.

## Not checked here, for OUTSIDE-1-NEXT
The other database files of the outside pages, the own pages, the price of time and the bills on the joined tree; the lists and counts of batch 288; the other unit, compiler and integration files, the pairs of blocks, the rest of the architecture suite, release and demo checks, language coverage, the backup, the browser specs, the demo by eye.
Six architecture cases want a real Docker or a user who is not root: three in `dependency-boundaries`, one in `repository-hygiene`, two in `test-lock-observability`. A cancelled line of a pool still reads "Nothing is booked on it yet": no amount, but not the reason.
