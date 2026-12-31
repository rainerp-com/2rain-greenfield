# STANDING-YES-1A: whoever says yes fills in what the act asks

Status: BUILDING
CI tier: pull request
Branch `packet/STANDING-YES-1A` from `packet/BATCH-296` at b3aa83431d. Critical: signing. **RULE ZERO. Which blocks make this, and can a company build the same without us?** The button "Say yes" that a company places in Customize, wider for every act; no page, block or button is new.

## For the owner
**No new function, table, right, login or migration.** In a signed-in store the answers stay closed, as they were.
- **The fault.** An act can ask something of whoever does it: "Stop" asks for a reason. A workflow could prepare such an act, and then nobody could accept it, because the page had no box for the reason. And a workflow could write that reason itself: it then stood under the name of the person who said yes.
- **Now** "Say yes" first asks what the act asks, each with the right kind of box, then shows the review with it, and does exactly that. No workflow can fill it in.

## What it does
- For every value a move asks: text, one of a list, yes or no, a day, a number. An act that asks for another kind (an address, a time) cannot be prepared, and says so when the workflow is saved; one saved before rests.
- `StepEngine.asks`: an engine may say what this very row asks. The general form does the rest; it serves any button of a row.
- `propose` takes no `arguments` any more. What an older run wrote there is left out when a person reads and when they say yes.
- Another reason than the one that was read is another yes: nothing is done.

## Checked (Node 22.24.0, PostgreSQL 16 in the sandbox)
- **Red first**, on b3aa83431d: with a reason that the act needs, "required move argument is missing"; with a reason that the code wrote, the review said "The code says so." and offered the yes. Green after the cure.
- PostgreSQL: `workflow-asked-values` (new, made-up type), `workflow-proposals`, `workflow-told-doors`. Without a database: `act-asks` (new), `step-buttons`, `workflow-flow`, `workflow-host`, `workflow-clock`, `code-room-away`, `company-code-*`. Both type checks, eslint, prettier, `check-expected-red`, `regen-shared --check`.
- One control, `sy1a-code-answers-for-a-person`: red and restored.
- **Red already in the base, not from here:** `act-savepoints` (`companies-together.ts goods` has no line there) and `expected-red-live-target` (`b296-closed-part-inside-a-set` is to be pinned, `as-closed-sql` to go). Batch 296 cures them; its count CLASSIFIED was one too high as well. `repository-hygiene`: one test wants Docker.
- **Not run:** clicking it in a browser, and the whole suites.

## Test it yourself (local demo)
Give a type of your own an action that asks for a field, let a workflow propose it, place "Say yes" on its page: it asks, shows, does.
