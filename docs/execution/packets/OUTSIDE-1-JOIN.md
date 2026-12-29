# OUTSIDE-1-JOIN — the outside pages, the door, the visitor, the price of time and the company's own pages, joined

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-JOIN` from `packet/PAGES-1` 0f71c9a626; it becomes batch 289. Critical: money, outside access, company separation. **Everything for outsiders stays closed:**
no password, process, page or address, and the installer's word `outsideDoor` is stored for no company, also not in a seed or the demo.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The join adds no block, page or engine. The pages are the blocks of PAGES-1 and OUTSIDE-1; the proofs are on made-up types.

## Heads in it (merged as merges, in this order)
batch 286 `8362754479`, `5402467863`, `95b47e2644` · PAGES-1 `c563d73d57` · OUTSIDE-1-VISITOR (the door in it) `9ad58de98c`, as built `9ac35638e0` · OUTSIDE-1-PRICE `f93ef867be` · COST-FOLLOW-1 `2728ffd23e` ·
batch 287 `e254341536` · **BUILT-IN-OUT-1 `2db8f127c3`**, exactly that commit (it holds batch 287 at `1144b05546`). Not in it: `packet/DATES-PRICE-1`, `packet/OUTSIDE-1-PICTURES`, batch 288.
Accepted before BUILT-IN-OUT-1: `d07ddd0491` (`claude/review-OUTSIDE-1-JOIN-code-2`). What was settled and cured up to there stands in this file at that commit.

## What an owner can put on an outside page of the application as it ships
Words, links to other outside pages, and records of the customers and suppliers, items and locations (once the company adds the yes-or-no field that says which ones), of its companies and of journal drafts by stage.
No shipped record type has a link to a customer, and none is an order, slip, invoice, bill or payment: a page for one customer shows records only of types that the company makes itself, with that link.

## The merge of BUILT-IN-OUT-1
| Place | How it was settled |
|---|---|
| `ci.yml`, `package.json`, `reachability-producers.ts` | BUILT-IN-OUT-1's side, with the tests of both in the lists; then `regen-shared --after-merge`, `pack-postgres-shards`. 863 shards; no job, shard or file twice. |
| `company-rule-pins.json` | Three digests are new. Taken apart by kind of change, all 105 read as on one of the two sides, none as on neither: ours are `declareFirstPage`, `declareOutsideView`, `declareOutsidePage`, the starting value and the set; theirs `addField` and `saveWorkflow`. What the form offers is each side's additions beside each other; the prompt is theirs. |
| picture of a fresh installation, shipped and frozen design | Made anew. On the frozen design our migrations add the same 81 entries as before the merge. On the shipped one they add 45: one right and one policy less for each of the 18 record types that went. |
| recorded pages (`section-blocks-s1`) | Taken anew. Our page script and style sheet differ in 104 lines, the same as before this merge; PAGES-1 had left them. |

**Read where git merged alone; nothing that runs had to change after the merge:**
- `surface-runtime.ts`, `component-registry.ts`, `app-server.ts`, both composition roots: nothing of ours used the seam for the old pages, and no trace of it is left. A page of the company's own, its frames and the panel never went through it.
- `outside-costs.ts`, `design-writes.ts`, `item-costs.ts`, `agreed-prices.ts`: what a cost is follows from the item's own fields and from copies, never from an old document. That a typed cost is now told to the owner before the first arrival (BUILT-IN-OUT-1) changes nothing outside: a standard cost is offered to nobody there, and the form asks the design, not the person.
- **Cured, older than this merge:** the page runtime named the database layer for two types of the outside pages, which a web contract refuses. It takes them from `outside-door.ts` and `outside-page.ts` now, as other blocks do; types alone.
- `apply.ts`, `targets.ts`, `customization-service.ts`, `upgrade-replay.ts`, `serving-gateways.ts`, `composed-application-runtime.ts`, `scan-client.ts`: both sides' lines stand, each once. The price of time and "Charge so far" name no built-in document.

**Tests that rested on what went, claims unchanged:**
- `outside-view-customize`, "the number of another record": the lines of a type that a company prices from its price lists itself. Each field of evidence is now asked by the rule that names it.
- `price-of-time-meter`: its fixture took the type of a moment from the old order; it takes the same type from a stock transaction.
- `module-storage-transition` (red on `2db8f127c3` too): the pages of the holds belong to the Stock module; `assert-composed-inventory` says so. The seven other files that ask it ran.
- On the frozen design, by BUILT-IN-OUT-1 and in its list: `communication-threads`, `customization-upgrade`, `design-writes`. No line was added to `frozen-design-users.json`.

**Looked at for tests that stay green and prove nothing:** every file of ours, and what it loads, for a name that only the old design has. Found: the one above in `outside-view-customize`. The rights `vendor_bill_read` that `role-shown-prices`, `item-cost-hidden`, `role-line`
and `mark-up` take away exist on the frozen design they run on. `outside-visitor`, `outside-preview`, `outside-former-costs`, `own-pages*`, `first-page*`, `engine-figures`, `price-of-time*` and the unit tests of the pages ask types made in the test, or the item. The assistant's cases (`build-eval-cases`) for old orders are BUILT-IN-OUT-1's to replace.

## Numbers
Migrations stay `0405_outside_door`, `0406_outside_visitor`. Batch 288 holds 0405 to 0407, so ours become **0408 and 0409**; both the tool and the runner of the migrations refuse a gap, so not before 288 is merged. The one command then:
`node scripts/regen-shared.mjs --after-merge origin/packet/BATCH-288`. Tried in a copy with its three migrations: it renames both files and every place that names them, which are `OUTSIDE-1.expected-red.json`, `OUTSIDE-1-VISITOR.expected-red.json` and the records of the door, the visitor and this one.
Page reader 300 stays. CLASSIFIED and tables are counted by the tool.

## FOR THE OWNER: every new login, role, function, right and job of the whole, checked against 0405 and 0406
PAGES-1, the price, COST-FOLLOW-1 and BUILT-IN-OUT-1 bring none, and no migration. Batches 286 and 287, and what BUILT-IN-OUT-1 changes for the owner, have their own lists and ask their own yes.
- **Login** `north_star_visitor`: no password, no table, no group; at most 6 connections and 64 MB of temporary files. No process uses it. It may run `outside_records` and `outside_record`.
- **Role** `north_star_outside_reader`: cannot sign in; owns the one function that reads (`outside_read`), with one right to read and one policy on each record table.
- **Role** `north_star_visitor_sessions`: cannot sign in; may end sessions of the visitor's login only, and holds that login's rights, which it needs for that. **Job** `outside_sessions_end`, every 5 seconds, run by `north_star_workflow_worker`.
- The staff login (`north_star_runtime`) may run `outside_door_prepare`, `outside_door_close`, `outside_door_shown`, `outside_door_counts`: an owner writes down what is to be signed, any owner closes, people see the state, an owner sees how many.
- The identity login may run `outside_door_offered`, `outside_door_holders`, `outside_door_counted`; the worker's verifier `outside_note_due`, `outside_note_write`.
- **No login may run** the inner functions these ones use (`north_star_internal.outside_*`: the word, the holder, the company, the plan, the terms of a yes, the reading and the counting), the guards on the tables, or `database_rights`.
- Run by the database alone: `outside_suspend_lapsed`, `outside_suspend_archived` close a door when its opener loses a right or its company is archived. Three new tables, which no login may read or write.
- **Passkey kind** `openOutside`, behind the installer's word `outsideDoor`, which is off everywhere.
- **Taken away from everybody:** PostgreSQL's lock functions (each login has only its own, `lock-rights.txt`), temporary tables, and functions that make large objects. No right of a person or a company's role changes.

## Tests (sandbox, Node 22.22.2, PostgreSQL 16)
All on the program text of the merge; after them only the two types above moved, and the page runtime is the same but for one comma. What the merge was red on was cured and ran again whole.
- **PostgreSQL, 80 files, 736 cases, all green:** every `outside-*`, `own-pages*`, `first-page*`, `price-of-time*`, `charge-so-far*`, `billing-binding-*`, `cancelled-charges*`, `role-reads*`, `item-cost-hidden*`, `when-paid-*`, `module-storage-*`, `starter-complete*`;
  `billing-drafts`, `-exchange`, `-terms-compiler`, `-many-possession`, `several-units-bills`, `role-shown-prices`, `added-line-costs`, `engine-figures`, `source-rights-everywhere`, `credit-hold-own`, `company-moves-step`, `open-accounts`, `application-grants`,
  `migrations`, `trust-substrate`, `storage-payload-family`, `communication-threads`, `companies-together-rights`, `scan-starts-clicks`, `standing-authority`, `inventory-backup-restore` (with a stand-in for Docker that runs `pg_dump`), and six more that ask the helper of the holds.
- **On a busy machine three ran out of time, green when repeated on a quieter one:** `own-pages-talk` (a click, 15 s), `starter-complete-last` and the unit file `compile-perf-combined` (a compile, 90 s).
- **Unit without the pairs of blocks:** 634 files, 6,716 cases, all green, each file by itself. Compiler and assistant 30 files, integration 31, the web contracts 94 cases: all green.
- **Architecture, 55 files:** 530 green, 6 red, the six that need a real Docker or a user who is not root, for the orchestrator: three in `dependency-boundaries` ("matrix pre-lock guard" twice, "matrix refuses to start"),
  one in `repository-hygiene` ("matrix lock and legacy-process waits"), two in `test-lock-observability` ("cannot record its lease", "its own lease").
- **Quick checks:** both parts of the types, lint whole with `new-document-names`, prettier, boundaries, `regen-shared --check`, `check-expected-red.sh` (8,721), shard packing, language coverage, the application and demo release checks, the schema picture (406 migrations).
- **Controls:** no quoted line of the outside packets or PAGES-1 moved. Three whose test files changed ran red and were restored: outside-door-steps-fill-a-field, outside-price-may-read, outside-price-meter-named.

## Not checked
The pairs of blocks, the full combination run, the browser specs of `apps/web/test/browser`, the controls and the other database tests of BUILT-IN-OUT-1 and batch 287, the demo by eye. A cancelled line of a pool still reads "Nothing is booked on it yet": no amount, but not the reason.
