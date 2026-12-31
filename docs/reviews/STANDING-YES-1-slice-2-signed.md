# Read of SLICE 2 of STANDING-YES-1 at c7946f4967: what may be signed, and the words

ACCEPT WITH MUSTS, commit c7946f4967 (read against tree c900c4842a). Reading only: nothing was run, so every finding comes from the code.

## MUSTS

**1. A move that places or frees held stock can be signed. Both judges look for the wrong ID.**
- Where: `packages/canonical-model/src/standing-acts.ts:201` and `db/migrations/0490_standing_yes.sql:262` search the stock bindings for the move's `transitionId`.
- The bindings name the OPERATION: `line-stock.ts:373` (`id: String(o.operationId)`), and at run time `line-stock-hold.ts`, `roleOf` (`hold.placeMoves.includes(write.operationId)`). The check can never match.
- Nothing else catches it. `natureOfAct` answers for every move alike, the operation-key list at 0490:244 looks only at the move's own operation, and `line-stock-hold.ts` does not ask who acts.
- Example: a company's order holds its parts at "Confirm". The owner signs "Confirm, 20 a day". The program takes the free stock for 20 orders, and the page never says that stock is held. The design (section 10, row `move`) closes this: "not … where a hold is placed or freed".
- The contract has the same gap: a hold put later on a move that is already signed does not end the yes.
- Same root: `elsewhere()` (`standing-acts.ts:83`) and 0490:247-251 also search only the `transitionId`, while other parts name an action by its operation (`recordFollowers.callOffOperationIds`, `takeUpOperationId`).
- Cure: search for the act's own ID as well, in both judges and among the contract's `ids`. Name the harmless sections. Add one unit test and one PostgreSQL test on a made-up type with a hold; no test covers holds today.

**2. The program digest leaves out which emails start the program.**
- Where: 0490:176-177 lists type, stages, fact, field, schedule, condition and clock, but not `d.mail` (column from 0462). The stored body does not hold the trigger either (`workflow-draft.ts`, `WorkflowBodyBundleSchema`).
- Example: an owner signs for a program that starts only on emails from one supplier's address. Later the condition becomes "anybody", or it also takes emails that failed the sender check. The yes stands, and strangers' emails now set off acts that nobody reads.
- Cure: add `d.mail` to the array, and one test.

**3. "A part that is new counts until somebody has looked" is untrue for sections that are not lists, and for new keys on an operation or a move.**
- Where: `elsewhere`, `opensOf`, `namedFields.said` (`app-alone.ts:432`), `fieldIsWorkedWith` and SQL `standing_rows` (0490:189) all skip a section that is an object. Today these are `catalogPricing`, `companyBudget` and `timeClockRules`.
- Example: in the shipped design `item_price_cad` is a plain decimal with no declared currency, and only `catalogPricing` works with it. As I read it, it is offered as an ordinary field: not marked as an amount, no limit, no word beside it. A program may then change sales prices, while the database refuses price lists. Changing `catalogPricing` does not end the yes either.
- Keys: 0490:244 is a deny list. It lacks existing keys such as `stockBinding`, `orderAction`, `timeClock`, `workLog` and `stagedChangeWriter`. The application checks no operation keys for a move or a change, so an unknown key opens. `app-alone.ts:85` (`PLAIN_ACT`) already does this the right way round.
- Cure: treat an object section as one row, on both sides. Use an allow list of keys for operation and move. Close or mark prices that `catalogPricing` names.

**4. What a button that makes a record sets off is neither said nor held.**
- Where: `standing-acts.ts:257` gives `opens: []` for every `make`. In the contract (0490:208) a `make` has only its own operation and button.
- Example: the made type has an outside view for everyone, or a workflow that starts when such a record is made. Each record the program makes is public at once, or starts more code, and the owner reads nothing about it. Adding such a view or workflow later does not end the yes. Design section 4: "the page names what the act sets off".
- Cure: work out `opens` for the made type (its first stage, its views, workflows on creation) and put those rows into the contract.

**5. Words shown to outsiders, and figures added up, are not said beside a field.**
- Where: `app-alone.ts:431` leaves out `outsideViews`. `fieldIsWorkedWith` counts `outsideViews` and `customerLinks` as only shown (`link-start.ts:171`). `rollups` and `derivedTotals` stand in `SHOWS_ONLY` (`app-alone.ts:103`), so their own line in `WORKS_IN` (:389) is never reached.
- Example: "Note" is printed on the page that customers open. It is offered as plain "Note", which by the comment on `worksWith` means "nothing but people". The program's text then goes straight to customers. Hours on a line that a total adds up get no word either.
- Cure: add "people outside read it", and let these sections through in `said`.

**6. History tells an amount to somebody who may not read it.**
- Where: `record-changes-read.ts:1187-1195` puts `standingYesWords` on each document: this figure, both limits and the day's sum over OTHER records. `standing_yes_told` (0490:800) does not return which field was measured, so nobody can check it.
- Example: a role from which the company hides the fee opens the history and reads "This one: CAD 85.00. That day so far: CAD 1,240.00". The list of what waits does this right, with `plainly`.
- Cure: return `measure_field`, and leave the figures out where that field is not readable. Add a test beside the one for the waiting list.

**7. Lowering an amount counts as almost nothing, and the page says otherwise.**
- Where: `standing_yes_figure` (0490:405) reads the amount as it stands after the act.
- Example: a yes to change "Fee", up to 200.00 each and 1,000.00 a day. The program sets fifty fees of 5,000.00 to 1.00. That counts as 50.00 and passes, while the signing page says that the sum of the day is what limits it.
- Cure: count the greater of before and after. The least that will do is a plain sentence on both pages that a lower amount counts only as what is left.

**8. ADR-0073 states a rule that the code does not have.**
- Where: `docs/decisions/ADR-0073-workflow-isolate-and-authority.md:1281`: "What a standing yes did starts no program that acts by a standing yes."
- Design section 4 says the opposite, and `standing_yes_claim` asks nothing about it.
- Example: an owner relying on the ADR signs two programs that set each other off.
- Cure: write what is true. Other programs start as after a person's press, each within its own number a day.

## SHOULDS
- **Leaving a stage** is never said or held; only the target stage is looked at. Moving a record out of the stage that billing or an outside view goes by is silent.
- **Vague words, and yeses that end too easily.** The next move out of the target stage names that stage in its precondition, so most pages say "another part of the application goes by it". Adding a next move there, or saving a workflow that starts there, ends the yes.
- **Which part changed** is not told. Design section 2 says the owner is told.
- **A paused app** reads "the program changed. Sign it again" and calls every owner, because the digest needs `k.status='active'` (0490:183). Nothing changed, and it goes on by itself once the app is on again.
- **The labels in `terms.words`** (program, act, fields, what opens) come from the page server and are never compared with the design. Only the raw signed text holds the real IDs. The database could take the labels itself.
- **Shared types** that every company uses (contacts, items) are offered without saying so. `aloneActs` refuses them for apps.
- **Types with `recordFollowers`:** an act can be signed, but each one is then refused when it runs. Close it at the signing.
- **The two judges come apart.** The database refuses core types that the application still offers, so the owner fills in the whole form and is then refused. The application leaves out unit, account, price-term, proof and calculated fields that the database does not know. The database wins. Its reason is readable, but it comes late. The "only shows" lists are kept by hand in several places.
- **Catalogue text of `letProgramAct`:** "makes no second one" is untrue, because each press writes a new row. Its `reads` names things only the signing page shows.
- **`OPENS` for workflows** says "starts when a record comes there" also where a workflow names the stage only as the one it leaves.
- **Plan 10.4:** "A standing yes is that decision" follows directly on permissions, network access and tax. Say there that each opening still takes the owner's own yes.

## CHECKED AND RIGHT
- **Closed on both sides:** lines, bills and buttons that repeat; approvals; linked steps; agreed words; archive, restore and create; the stage; currency; tax; approval fields; fields that decide who sees what. For buttons, an unknown key closes (`ONE_RECORD`).
- **An amount** can be filled in only where it is what is counted (declared money, see must 3), and no program may fill in what another live yes counts by.
- **Digests:** body, rights, author, schedule and clock are held, and compared at writing down, at signing and at each act. An update of our engine and a new field elsewhere end nothing; labels are left out.
- **Signing page:** numbers, what waits already, that nobody else could answer, how to stop, all yeses together, and that a limit for one does not stop many small ones.
- **Afterwards:** history, "What apps did", the press line and the undo name the program and never say that a person did or read it.
- **RULE ZERO:** two sources and three acts in the shared catalogue, which a company places itself. No type, trade or page is named, and the tests use made-up types.
- **`aloneRecords`** is asked at preparing, choices, offer, claim, going on, and in `standing_work_leased`. I found no door open without it.
- **AGENTS.md and CLAUDE.md** say no more than the owner decided, and say it is closed.

## PROVEN BY NO TEST
- Held stock; an email condition that changes; sections that are objects; new keys on an operation or a move.
- What a made record sets off; any `worksWith` word; outside views; totals.
- Leaving a stage; lowering an amount; history for a role with a hidden amount; a paused app; shared types.
- The click test covers only an app's move. It does not cover a change of fields, a button, a fixed reason, a workflow, or going on after a stop.

## COULD NOT CHECK
- Whether the item price of must 3 really shows on the form.
- Every other reader of who made a change (notices, merging, remembered choices) was not followed.
- `test/unit/step-buttons.test.ts` was seen only as a two-line difference.
- The counter, the lease and the guards belong to the other reader.
