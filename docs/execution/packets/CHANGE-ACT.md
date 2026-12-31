**An action your people already use can ask for one more thing, from today, and insist on it.** Example: “Close” on a repair job closes it with one press. Now you want the slip number each time. In Customize, under “What “Close” asks for”, tick “Slip number” and “It has to be filled in”. From the go-live “Close” shows that box; left empty, it says “Fill in “Slip number”.” and closes nothing.
**You can take it off again the same way.** The box goes; the slip numbers people filled in stay on their jobs.
**What people who work today notice:** one box more at the press. Whoever had the page open keeps what they typed and is shown the new box. If two people press on one job, one closes it and the other reads that it is done already.
**A yes from before is never used for something else.** If “Close” needs a yes, a request that waits, or a yes nobody used, is taken back at the go-live. Whoever asked reads on the job what changed, and asks again there. Customize says before the go-live how many wait.
**What it does not do:** it fills in a link that is empty (say, the customer) and never swaps one that is there. An action that needs a yes cannot ask for a link.
**In the real sign-in it stays closed** until you say yes to it, alone and inside a set of changes. Nobody gets a new right.

# CHANGE-ACT — a live action asks one more thing, and a waiting yes is told

Status: IN PROGRESS
CI tier: pull request
Lane 2026-12-31, `packet/CHANGE-ACT` from 0f28da3051, slice 3 of `CHANGE-1-design.md`. Migration 0490 and reader rung 421 are provisional: numbers at the join. No table, role, permission or dependency.

**RULE ZERO.** Which blocks make this? The lifecycle block and its check “filled in” (`textGiven`), both widened: to every kind of value and to links. Can a company build the same without us? Yes: the form in Customize or the assistant, on its own record types. No page, engine or door names a record type; the tests use invented ones.

## Built
1. `extendLifecycle.asking` says all an action asks for from today, and `mustFill` what has to be filled in; empty takes it off. A field stays in `argumentFields`; that it is a must, and a link, stand among the action's checks. The value is stored in the press, then the checks look; the refusal names the box.
2. A link is set through its own “May be changed later” operation, in one commit with the action or not at all.
3. 0490: `under_way_kept` also takes back what waits where the action asks for, demands or looks at something else (`asks_otherwise`). What changed is worked out from the two stored designs. A step back does the same and is never refused.
4. The page of an action that needs a yes asks for its values before it asks for the yes, and shows what was agreed to when it is pressed after. Before, the request went without them.

## Each door, pressed on PostgreSQL
| Door | What was seen | Test |
|---|---|---|
| page, in a browser; open at the go-live; two people | above | `action-asks-page` |
| page of an action with a yes | boxes first, then the yes, then the same values | `action-asks-approved` |
| a waiting request, an unused yes, a check that comes and ends, a step back | taken back, told, asked again | `action-asks-waiting` |
| a link | demanded, filled, never swapped, never half done | `action-asks-links` |
| a file; ticked rows; the assistant | a bad row is refused by name; one form for all rows; the refusal names the box | `action-asks-doors` |
| a workflow, the company's own code | the person who says yes is asked; the code fills in nothing | `action-asks-yes` |
| an outside program | it only asks a person, who is asked for the must | `program-app-ask` |
| a person outside | their form has the box and waits for a new yes of the owner. No form can be sent by them yet, so nothing was pressed | `outside-form`, unit |

## Decisions
- A link only fills an empty one: pointing a record elsewhere is its own act (LINK-SET-LATER).
- A must link is not offered over ticked rows, in a workflow or by the assistant: a person does it on the record. The form over ticked rows demands every box it shows, as before.
- What a workflow prepared before the go-live waits no more; nothing of it is done.
- A rule judged before the action writes, and the value it looks at, refuse each other in words, in either order. See the first need below.
- Files are asked for by the check that exists (`filesGiven`), not by this.
- A new label of a field takes no request back; a check that is added, changed or ended does.

## What I need of the lanes beside me (their files, not touched)
- **CHANGE-MUST**, `module-runtime-interpreter.ts`: `requireGuards` for a move reads the record with `patch: {}`. Given the values of the press, `judgedBeforeAsked` (`apply/lifecycle.ts`) can go.
- **CHANGE-BUILD-1**: `declareLiveChange` of the trial is on no list. Red for that alone, in the base as well: `ai-builder-parity`, `design-writes`, `link-start`, `staff-review-kinds` (first test), `block-pairs`. `live-change.test.ts` puts shard 963 at 600 s, over its 480.

## Controls (`test/evidence/CHANGE-ACT.expected-red.json`)
@CONTROLS@
Deleted, outside the five areas and no longer fitting: `fg-reason-nobody-could-write`, `fg-reason-required`, `fg-reason-blank` of FORM-GAPS-1; their tests in `given-text` stand and pass.

## Gates, in this sandbox, no run on GitHub
@GATES@

## Test it yourself
1. Customize, a record type with stages: “What “…” asks for”, tick a field twice, approve, activate. Press the action without it, then with it.
2. Let the action need a yes, ask for one, change what it asks for. Open the record as whoever asked.
