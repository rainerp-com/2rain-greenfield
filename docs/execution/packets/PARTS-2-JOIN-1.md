# PARTS-2-JOIN-1: the five slices of PARTS-2 as one branch

Status: STOP (handed over on 1 January, on the owner's word as another session of the team passed it on; not JOINED)
CI tier: pull request
Branch `packet/PARTS-2-JOIN-1`, on `packet/BATCH-307` b8caa12979 (its tip at the stop). Order: `lane-briefs/PARTS-2-JOIN-1.md` on `claude/fit-brief`. Critical: rights, stock, companies apart, migrations.

## Done
- **Joined:** ROWS 0512, READS 0513, PRESS 0514, FOLLOWED 0515, MOVES 0516. The join's own: 0517 (a customer's answer by a link asks for its part), 0518 (three places that went by an old number).
- **Nothing was lost:** the pictures of the database of 307, of each slice and of this branch were compared: all that one of them changed stands here the same. Only here: `part_shut_outside`, `contact_decide`, `own_equipment_plan`, `booking_kind_unstocked`, `stock_units_gone`.
- **New doors of 305 to 307** stand on the lists of `part-doors.ts`. I did not run `part-doors.test.ts`.
- **Musts of the three readers** (all REVISE, all final): in code, each with its test. `settleBeyond` and `bringPayout` were moved last, for must 3 of PRESS.
- **The build was red** at ac4de23e23 (TS2742 in `item-followed.ts`), cured in 1cad416e6a.

## Run (Node 22.22.2, PostgreSQL 16)
- `pnpm build`: green with the cure of 1cad416e6a. `pnpm typecheck` and `regen-shared --check`: green at ac4de23e23. **None of the three on the last commit.** `check-expected-red.sh`: green at 91fb6d3dd6, 10,451 entries.
- PostgreSQL, green, 25 files: `item-followed-day`, `-back`, `-booked`, `-equipment`, `-gone`, `-kinds`; `part-press`, `-crowd`, `-customer`, `-file`, `-goes-on`, `-program`, `-stock`, `-workflow`; `part-reads`, `-away-words`, `-together`; `part-rows`, `-carry`, `part-go-live`; `company-moves-two-numbers`, `-numbers`, `-owed`; `batch-272-menu`, `arrange-menu-clicks`. They ran while `part-doors.ts`, one comment and one assertion message were being changed.
- **RED: `part-together`,** the walk over all five slices, 1 of its 8 steps, "the shop begins; the other has nothing". Goods sent to a company without the part are refused, but the page says "A company you chose does not have what this belongs to, or is ending it ..." (`step-engines.ts`, `underItsPart`, new in ac4de23e23) and the test expects "This belongs to “Lending”, which this company does not have." Open: which sentence is meant. The other 7 steps are green.

## Not done, not tested
- Stopped in the middle, no result: `batch-277-kind-company`, `company-moves-step`, `due-again-joins`, `fixed-once-live`. Never started: `program-door`, `shop-stock-ship`, `staff-menu`, `staff-owner-when-stuck`, `standing-authority`, `structure-followed`, `try-it-price-ends`, `workflow-mail`.
- The six controls of `PARTS-2-JOIN-1.expected-red.json` find their text; **none was run red.**
- `test/architecture`, the unit files and eslint: not run by me.
- **Part 3:** a backup brought back. A probe is written, never run.
- **Part 4:** the same bytes, statements and times against 307. A probe is written, never run.
- `part-press-goes-on` presses Take back by AGENT, API and IMPORT too, but asserts only UI and the button of another record.
- The readers' shoulds: a request for a yes asks for the part now (`askBeforeAsking`); I did not go through the others.
- The six lines for the owner, and the list of new functions with who may call them.

The probes are in `PARTS-2-JOIN-1-probes/`, as text so that no suite picks them up; each goes into `test/postgres/` to run. `cost` takes `COST_OUT=<file>` and runs on both trees.
