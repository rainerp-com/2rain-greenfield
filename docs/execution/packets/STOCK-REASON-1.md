When you count your shelf and correct the stock, a new customer is not asked why any more; a company you add later begins as your first one is set that day. A company that wants to know can switch the question on, and off again.
Example: Mira has two companies, Tidewater and Harbour Kites. In Tidewater she types "2" and is done. For Harbour she opens Customize, "Why stock is corrected", reads what changes, and says yes: from then on everybody there also chooses a reason and writes what happened.
Only the owner can switch it, for one company at a time, and the page says who did it and when. What was written before stays as it was.
Who is asked today is still asked, also after an update. The history always says who, when and how many; where nobody is asked it does not say why.
The two buttons "Add" and "Take off" may now be used in the real sign-in, once whoever installs the system opens them for a customer. Nobody gets a right by it: only who may correct stock today sees them. This was decided for you by the desk on 31 December 2026, on our advice. It is not a word of yours about stock. The names can be closed again; a button that stands on a page by then stays there.

# STOCK-REASON-1

Status: CODE FINAL
CI tier: pull request
Branch `packet/STOCK-REASON-1` from 9c49ff9a46, with the cures of `packet/STOCK-ADD-1` at a813b6324 merged. Critical: stock, permissions, company separation, two migrations. No new right, role, table or login.
**RULE ZERO.** Which blocks make this? None is added. The switch stands on the page of Customize that has the setting for lots and serial numbers; the buttons are acts of the catalogue that a company puts on a page itself.

## The switch
- `0512` (provisional; `0498` until batch 307 came in): `stock_reason_set(company, ask)` and `stock_reasons_shown()`, for the pages' login (`north_star_runtime`) alone. The seat is `stock_tracking_owner` (0244, 0245). Who and when: one more part, `correctionReason`, in `stock_part_switches` (0306), whose rows are only added.
- **The trap.** `provision_inventory_scope` no longer compares this one setting; every other one is compared as before. So the installer's word is only how a customer’s first company begins (`composition-root.ts`: `codeOnly`).
- **The lock** is the row of the live version, taken alone as a go-live does. A posting shares it before it reads the setting and until it ends. The switch waits two seconds, then says "Somebody is saving right now". One effect: for that moment all writes of the customer wait.
- The signed-in Customize page had no way to the settings of stock at all; it has one now.
- **Two unit tests of the base were red** (`ai-warns`, `link-set-later`): the two buttons stood on no list of who may post, and one that posts must stop at a warning a company wrote. They stop now, in words; no design with such a warning on a stock document was tried (NOT CHECKED). `workflow-answers.ts`, missing on one list, is added too.
- When the owner switches it while somebody presses "Add", that person is told so in words. Before this packet the sentence would have been "adjustment requires codeAndNarrative".

## The other settings, left as they are
| What | What a small company still meets |
|---|---|
| Transfer | one box: Reason (`codeOnly`), not marked |
| Count | two: Reason, filled in with "Physical count", and Narrative, to be typed, not marked; asked at Review |
| Taking a count back | the same two |
| Rebaseline | none: nothing in the application posts one |

The same setting also holds for goods received or shipped by our built-in papers; the shipped design has none.

## The page of today, for a company that is not asked
Reason is still wanted, without a mark, at Post: the kernel always wants a code. Product, From or To, and the number of a followed product have no mark either. Cure here: the refusal now says in words what to do. **For PARTS-1, one line:** the mark on Reason belongs to the part `stock.reasons`, for the design says "must" of a type, never of a company.

## What opens (the last commit of code, `0513`, which was `0499`; it can be left out alone)
- **What:** the installer may type `staff open-kinds --ruling "..." addStock takeOffStock`. Nothing opens by the migration. Then the owner ticks the pages, another person approves, and the buttons are there.
- **Who can do it then who could not before:** nobody. Whoever may make and post a stock document can press; the same person can do the same today on the page of nine boxes.
- **The worst it could do:** somebody with that right takes goods off faster, by mistake or on purpose, and where nobody is asked the history has no reason. It says who, when and how many, and the other button puts them back.
- Every other act stays closed, alone and in a set with these two, by the page and by the database (tested with each act that the page of a product could have).
- A button that is there cannot yet be renamed or taken off on the signed-in Customize page, as with "Set the time zone".

## Proof (PostgreSQL 16, Node 22.24.0, not the pinned 22.22.2)
- `stock-reason` (11 parts), `stock-reason-versions` (start, an older installer, upgrade, a change, back), `staff-stock-reason` and `staff-stock-buttons` (real sign-in, over HTTP).
- Controls, each red for its own reason and restored: `stock-reason-only-the-owner`, `-one-company-alone`, `-never-under-a-posting`, `stock-buttons-open-two-acts-alone`; `calendar-set-opens-no-other-act` now names `0513`, which holds that line.
- PostgreSQL, 58 files, 0 failed: those that name the setting, the set-up, the switches or the opening, and `stock-add`, `stock-add-books`, `migrations`, `write-fence`. Some ran before the merge of the cure and the last wording of the buttons' own file; the files of this packet and of STOCK-ADD-1 ran after.
- 223 unit, agent and compiler files that name what is touched: green, once two old commits that this clone lacked were fetched. Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` (10,301 entries), the picture of the database: green.
- `test/architecture`, all files. Red, the same count STOCK-ADD-1 names for the base: `ci-checkout` 2, `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 4, `test-reachability` 1 (shard `postgres-976`, not of this packet).
- NOT CHECKED: a full run; the pages by eye; many presses at once against the switch.

## Joined with batch 307 (1 January 2027)
- By hand: the two acts beside the three of trips in every list, and in `staff_act_opened`, stated whole by `0513` with all six names. Compared with the picture of 307: two functions are new, `staff_act_opened` has two names more, `provision_inventory_scope` lacks the one comparison; nothing else differs.
- `0502` gives a further company the settings of the first, this one too: the page says so, and a test shows it both ways.
- The shoulds of the read: S1, S2, S3 and S5 are done, S4 as above. No type or field is spelled any more: the columns are read by what each type calls them.
- The words of customer B: 78 offers more, the two acts on 39 pages each, and nothing gone.
- Ran on the joined tree, 0 failed: build, both type checks, the naming check, `regen-shared --check`, the picture of the database; PostgreSQL `stock-reason`, `-versions`, `stock-add`, `-books`, `staff-stock-reason`, `staff-stock-buttons`, `batch-277-kind-company`, `company-moves-numbers`; unit `ai-warns`, `link-set-later`, `step-buttons`, `stock-tracking-screen`, `staff-review-kinds`, `company-rule`, `refusal-words`. Its four controls and the one of STOCK-ADD-1 whose line moved: red for their own reason.
- NOT RUN here: the whole suites.

## At the join
- `0500_trip_acts_openable` (OPEN-FOUR-1) writes `staff_act_opened` whole too, and `STAFF_ACTS_OPENABLE`, the forms and two controls with it: the later one needs all six names.
- `packet/COMPANY-2` copies this setting from the first company; its form says nothing of settings. It takes the oldest `updated_at`, which the switch leaves alone for that reason.
- PARTS-2 carries `stock_part_switches` over: `correctionReason` has a row only where somebody switched; without one the column decides.

**Test it yourself:** real sign-in, as owner: Customize, "Why stock is corrected", press "Ask in ...", read, say yes. Correct a stock document without words: refused. Stop asking: it goes.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "STOCK-REASON-1", "base": "9c49ff9a46b63c5ce5260a76f79bbbe0a2ac2f43", "head": "1c0ab200fd545e2f12be8bc9ceb75e6a2ba6f4a6", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/staff-customize.ts", "apps/api/src/staff-open-kinds.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/refusal-words.ts", "apps/web/src/stock-tracking-settings.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0498_stock_reason_switch.sql", "db/migrations/0499_stock_acts_openable.sql", "db/schema.snapshot.json", "packages/canonical-model/src/stock-reason.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/postgres-provider/src/stock-correct-step.ts", "packages/postgres-provider/src/stock-reason-switch.ts", "packages/postgres-provider/src/stock-tracking-screens.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/CALENDAR-SET-1.expected-red.json", "test/evidence/STOCK-ADD-1.expected-red.json", "test/evidence/STOCK-REASON-1.expected-red.json", "test/fixtures/company-rule-pins.json", "test/helpers/stock-correct-world.ts", "test/postgres/staff-stock-buttons.test.ts", "test/postgres/staff-stock-reason.test.ts", "test/postgres/stock-add-books.test.ts", "test/postgres/stock-add.test.ts", "test/postgres/stock-reason-versions.test.ts", "test/postgres/stock-reason.test.ts", "test/unit/ai-warns.test.ts", "test/unit/link-set-later.test.ts", "test/unit/staff-customize.test.ts", "test/unit/staff-review-kinds.test.ts", "test/unit/stock-tracking-screen.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/stock-reason-switch.ts", "name": "stockReasonSettings"}]}
```
