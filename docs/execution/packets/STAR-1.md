# STAR-1 — A form shows what it needs before you save

Status: REPAIRED, pending independent review and hosted checks
CI tier: pull request
One company requires a reason for orders over 100 barrels. Enter 101 and a star appears beside Reason. Press Save with that box empty and the form tells you why before sending anything.
Change the amount to 100 and the star and warning go away. A saved answer stays visible even when the box cannot display it. Choose Clear to remove it.

People see stars on links, task choices, lines and set-up. Add and remove still work while a draft is incomplete. No save rule changes. Unchanged records keep their answers. Lists, files and programs behave as before.
Choose “Nobody” and the empty Keeper box disappears. If a trip needs a permit and none exists, a link opens the permit form. The form flags a missing calendar too. There is no page to set it.
The branch starts at `packet/CHECK-JOIN-1` 154b806074. The repair follows `packet/STAR-1` fc4c782c54. These marks appear at real sign-in when joined. No new grant, database function, table, migration or package.
**Rule Zero.** Every form reads its blocks’ existing statements. No special case depends on a type, field, trade or engine.

## Where a person fills something in
| Place | Marked until now | What its act asks besides | Now |
|---|---|---|---|
| Record form, new and edit | star and "required" on texts, numbers, days; a star alone on choices, yes or no, moments; on a link "required" and no star | checks of the company, what its programs read, a calendar, a record to choose: all only after the yes | all marked and said aloud; by an answer, at once |
| Form with lines, header and line | star | the same checks | the same, on the line itself |
| Task (stock, bookings, papers) | "required", no star | read only in part: none of the 33 stated acts of the ready-made company has its boxes in a page of its design, so box by box they were not held against the contract; no stated box hangs on a setting of the company | star on what its page calls a must |
| Button that asks, ticked rows | star; none on a column of lines or rows | nothing more that is stated | star on the column, on a phone on each box |
| Set-up pages, file import, templates | "required", no star | - | star, by one rule for every page |
| Form outside | "(may stay empty)" on the others | closed: nothing can be sent | as it was |
| Small form beside a link | as the record form, of the boxes it asks | a must that only a program brings has no box there; the refusal brings it, as before | marks, and no new box |
| A value typed in a list | none | a check: refused after sending, in its words | as it was |

## One source
- `canonical-model/form-musts.ts` reads the checks from `together`. It tries up to 2,000 combinations of the other answers. A star means every known case rejects a blank and at least one filled value works. `ValueCase` carries the result.
- The page leaves a box alone where the rule depends on another record, a comparison between days, a formula, an automatic value or a condition it cannot determine. The server checks compound controls.
- A program that only fills blanks when a record is made used to be treated as requiring a value on every save. The statement in `config-blocks.ts` now reflects creation only.
- The top of a new form names any required box the person cannot see and tells them whom to ask.

## New functions, and who may call them
The pure functions `formContracts`, `caseHolds` and `waysHold` use the design and answers. `formAsksRead(pool)` in `form-asks-read.ts` serves whoever may open the form. It reads the live design once as `paper-service.ts` does and checks `module_civil_days` for that company’s calendar. No new right, login or table.

## Ten forms of a made-up company, before and after (`test/helpers/form-musts-design.ts`)
| Form | Before | After |
|---|---|---|
| Visit | `Keeper` / `For` | the same; For = Keeper: `Keeper *`; For = Nobody: no `Keeper` |
| Oil order | `Barrels` / `Reason` | the same; 101 barrels: `Reason * — Above 100 barrels somebody says why.` |
| Contact | `Phone` / `Mail` | `Phone *`, `Mail *` — Leave a phone number or a mail address; one filled in: no star on the other |
| Lamp, Tide | `Glass *`, `High at *`, not said aloud | said aloud |
| Voyage | `Permit`, no star | `This cannot be saved yet. There has to be a Permit to choose. Open “Permit form”`, `Permit *` |
| Wick | `Hours` | `Hours * — “Hours” has to be filled in, because “Wick length” reads it.` |
| Rope, Call, Bell | nothing | the same, letter for letter |

## Checks on 3d6f03cd759f686d488a7d75c7054f39a50b6c98
- The browser checks a draft’s header and lines on Save. An error focuses the first affected control. The page updates its message and summary whenever another answer changes the rule. The server still checks every submission.
- On Node 22.22.2 all 22 tests in `form-musts`, `layout-show-when` and `unit-parts` passed. Formatting, changed-file lint, generated files and 10,406 expected-red targets passed. The unit estimates reuse 22 matching measurements from batch 309.
- At 390 × 844 a Chromium check on sample markup covered all four draft save actions, a line outside the form, add, remove, changed messages, Clear and keeping an unavailable answer.
- Hosted run 53118571539 covers the build and selected files. The local pre-repair draft test timed out opening its first page under load.

## Earlier evidence
- At 8dbf782759 with batch 307 the original builder passed both type checks and the build. Across the earlier versions 187 unit, integration and compiler files and 86 PostgreSQL files passed. Most ran before the star moved to keep “+ New” clickable.
- The earlier architecture run needed Docker for two matrix checks. It omitted `preflight`, `record-claim-fidelity` and `test-lock-observability`. See the reason for the added `form-boxes.ts` entry in `surface-runtime-seam.ts`.
- The largest design took 88–135 ms to check once per release. Its 16-box form took 130 ms at the median. There is no earlier timing for comparison. Bell, Call and Rope matched their original bytes apart from the script and per-request numbers.
- `packet/CHECK-JOIN-2` remains separate.
