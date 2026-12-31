# STANDING-YES-1A: whoever says yes fills in what the act asks

Status: BUILT
CI tier: pull request
Branch `packet/STANDING-YES-1A` from `packet/BATCH-296` at b3aa83431d. Critical: signing. **RULE ZERO. Which blocks make this, and can a company build the same without us?** The button "Say yes" that a company places in Customize, wider for every act; no page, block or button is new.

## For the owner
**No new function, table, right, login or migration.** In a signed-in store the answers stay closed, as they were.
- **The fault.** An act can ask something of whoever does it: "Stop" asks for a reason. A workflow could prepare such an act, and then nobody could accept it, because the page had no box for the reason. And a workflow could write that reason itself: it then stood under the name of the person who said yes.
- **Now** "Say yes" first asks what the act asks, each with the right kind of box, then shows the review with it, and does exactly that. No workflow can fill it in.

## What it does
- For every value a move asks: text, one of a list, yes or no, a day, a number. An act that asks for another kind has no box here: an address, a time, and an amount or a quantity that one of our own types keeps with its currency or unit in it (an amount of a type of the company's own is a number, and has one). It cannot be prepared, and says so when the workflow is saved; one saved before rests. Those amounts and quantities come with slice 1 of STANDING-YES-1.
- `StepEngine.asks`: an engine may say what this very row asks. The general form does the rest; it serves any button of a row.
- `propose` takes no `arguments` any more. What an older run wrote there is left out when a person reads and when they say yes.
- **What stops at the update.** The words of `propose` changed and the version of the SDK did not. So a live workflow that may prepare an act which asks something is suspended after the update ("start it anew"), and starting it anew does not help until the company publishes again. Where such a proposal was open and somebody says yes, the act is done and the rest of the run is not. **Ruled by the orchestrator, 30 December 2026: not built round,** because workflows are closed in the real sign-in and there is no customer. It has to be answered in general before `saveWorkflow` opens there.
- **Still on the record's own page alone:** going past a ready-before list, and closing work that is billed in part. Both want a reason; here the act refuses in words.
- Another reason than the one that was read is another yes: nothing is done.

## Checked (Node 22.24.0, PostgreSQL 16 in the sandbox)
- **Red first**, on b3aa83431d: with a reason that the act needs, "required move argument is missing"; with a reason that the code wrote, the review said "The code says so." and offered the yes. Green after the cure.
- PostgreSQL: `workflow-asked-values` (new, made-up type), `workflow-proposals`, `workflow-told-doors`. Without a database: `act-asks` (new), `step-buttons`, `workflow-flow`, `workflow-host`, `workflow-clock`, `code-room-away`, `company-code-*`. Both type checks, eslint, prettier, `check-expected-red`, `regen-shared --check`.
- **After the read** (`claude/review-STANDING-YES-1A`, ACCEPT WITH MUSTS at 601a5d0ce4): a line longer than any number is refused before a pattern looks at it (200,000 characters at once); the same pattern stood in `bulk-change.ts`, where the assistant's plan reaches it, and is cured there in one line; in `tax-answer-words.ts` it sees our own figures alone and stays. New tests: `propose` refuses `arguments`; an act that asks for an address is refused at saving and rests. A right that went away in between answers "not here".
- One control, `sy1a-code-answers-for-a-person`: red and restored.
- **Red already in the base, not from here:** `act-savepoints` (`companies-together.ts goods` has no line there) and `expected-red-live-target` (`b296-closed-part-inside-a-set` is to be pinned, `as-closed-sql` to go). Batch 296 cures them; its count CLASSIFIED was one too high as well. `repository-hygiene`: one test wants Docker.
- **Not run:** clicking it in a browser, and the whole suites.

## Test it yourself (local demo)
Give a type of your own an action that asks for a field, let a workflow propose it, place "Say yes" on its page: it asks, shows, does.
