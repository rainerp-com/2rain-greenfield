# STAR-1: a form is drawn from what its save really asks

Status: BUILDING
CI tier: pull request
**For the owner.** A box that has to be filled in says so, also when it has to only because of another answer.
- **An example.** A company's check says: above 100 barrels somebody says why. Until now the form said nothing, took 101, was sent, and came back refused. Now "Reason" gets its star the moment 101 is typed, with the sentence of the company's check under it, and loses it at 100. Pressing Save without it says the same sentence beside the box, and nothing is sent.
- **A box in which nothing is taken goes.** If "For: Nobody" allows no keeper, "Keeper" is not shown while it is empty. With a keeper in it, it stays to be read. Lists, files and programs are as before.
- **What stands elsewhere is said first.** Where a trip needs a permit and there is none, the top of the form says so, with a link to the form that makes one; so it does when the company has no calendar yet.
- **What people who work today notice:** stars on links, on choices in tasks, on lines of a button and in set-up, where there were none; the sentences above, before sending instead of after. Nothing is refused that went through, and nothing that was filled in is gone. A saved record that nobody touched is saved as it stands.

Branch `packet/STAR-1`, from `packet/CHECK-JOIN-1` at 154b806074. Critical paths, grants, migration, table, package: none. Open in the real sign-in too, as the order asks ("from the landing on"): it reads words of the design and one yes or no, gives no right, and where it cannot read, the form is as before.
**RULE ZERO. Which blocks make this?** None is made. Forms of every type read the statements that blocks make already; no file names a type, field, trade or engine.

## The list: where a person fills something in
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
- `canonical-model/form-musts.ts` asks the statements (`together`) of each form: every need of its own record that refuses. A check is tried with the one evaluator over every case of the other boxes (at most 2,000), so "has to be filled in" means: empty is refused whatever is not known, and something goes. The answer stands in the words of the contract (`ValueCase`).
- **Not said, so the form is as before:** what hangs on a value of another record, a day compared with a day, a formula; what something else may fill in; a check asked only of some records.
- **One statement was wrong and is cured** (`config-blocks.ts`, "own code"): a program that only fills in what is empty runs when a record is made, and only there. It was stated as a must of every save. Pressed: with the value typed it goes.
- **Whoever is not shown a must** reads its name and whom to ask, above a new form.

## New functions, and who may call them
`formContracts`, `caseHolds`, `waysHold`: pure. `formAsksRead(pool)` (`form-asks-read.ts`): whoever may open the form; reads the design of the live release as `paper-service.ts` does, once, and asks `module_civil_days` whether the company has a calendar. No new right, login or table. In `surface-runtime.ts`: one call and one line of the gateways.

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

GATES
