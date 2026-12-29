# NEW-BESIDE-1 — "+ New ..." beside any link in any form

Status: BUILT
CI tier: pull request
Branch `packet/NEW-BESIDE-1`, on `packet/BUILT-IN-OUT-1` at `2db8f127c`, with `packet/BUTTON-FORMS-1` at `274ca0cd1a` joined. Design and the answers to its read: `NEW-BESIDE-1-design.md`. All names in tests are invented.

**Grants: none. No migration, table or permission.** It is closed: `declareNewBeside` is on `STAFF_KINDS_AFTER_OWN_REVIEW`, so a company cannot switch it on in the real sign-in before its own review.

## RULE ZERO
Which blocks make this: the link control of every form, and the linked type's own form with fewer fields. No type, page or field is named, and no form is copied. Can a company set it up without us: yes, by clicks in Customize or by the assistant's draft, for its own types and for ours.

## What a company sets up
- Customize, "Add from other forms": for a type, at every link that leads to it, at chosen links, or nowhere; and which fields the small form asks beside the required ones.
- Customize, "Add a link": one tick, "People who may add such a record can do so right beside it, at every link to that record type". It becomes one change with the link.
- **Advice on the default: off, also for a type the company adds itself.** Lists that must stay short (units, places) get doubles when everybody adds from everywhere, and Rule Zero says that a screen changes only when the company adds something. The ready-made set does not switch it on.

## What a person can do, and the test that shows it
Tests are in `test/postgres/`, by clicks in a browser unless it says server.
1. **Set it up**, for a type and with a new link: `new-beside-customize-clicks`; refusals of the setting: `test/unit/declare-new-beside-customize`.
2. **Only who may add one sees it**, asked again at Save; a right in one company counts for nothing in another; it opens only at a ticked link: `new-beside-rights` (server, two companies).
3. **What was typed stays**: a refusal, Cancel, then saved and chosen; a phone at 390 px; without a script a page of its own that comes back: `new-beside-clicks`. Signed out, a slow Save, an answer that never comes: `new-beside-lost-clicks`. Cancel on "this date is far away": the same file, with and without a script. "Can no longer be added", and a right taken away meanwhile: `new-beside-rights`.
4. **One opening makes one record**: pressed twice, sent twice, or Back and Save with something else in it: `new-beside-clicks`, `-rights`, `-lost-clicks`. The small form says that it is saved also if the first form is given up.
5. **The search words become the name; one that is there already is offered first**: `new-beside-clicks`.
6. **A type with an approval**: the new one is made in its first stage, and the link says that it still waits for a yes: `new-beside-rights`.
7. **A line of a slip, the form of a button, forms that book**: what the link fills in follows: `new-beside-clicks`, `new-beside-task-clicks`.
8. **The two cases of `scan-lines-kept-order`** stand on a company's own types: `new-beside-scan-clicks`. The old file and its line in `frozen-design-users.json` are gone.

## How it holds
- The small form posts where the type's own form posts: rules, numbering, starting values, required fields and the question about doubles are the same code. A rule that needs a field that was not ticked brings that field into the small form; "open the whole form" stands beside it.
- A link that takes only marked records (a customer): the small form says so and Save adds the mark, under the right for it. One that exists without the mark is not chosen, in words.
- Key and record ID come from the opening, never from what is sent. An opening without a mark is sent on to one with a mark.
- The way out stands outside the frame, so a frame that does not open cannot trap anybody. Without a script, whatever the small form answers holds the first form: a page without a Cancel of its own gets "Back to your form".
- One header changed: a page asked for as a small form may stand in a frame of our own site. Every other page stays closed to frames.
- A page of a company that set up nothing is the same as before but for the name of its stylesheet (compared on the ten recorded pages).

## Limits
- A form that asks for the company itself shows no "+ New": the company comes from the address of the form.
- No "+ New" inside a small form, and none in the form over ticked rows of a List.
- A type with lines is made without them; lines and files are added on its own page.
- Search words are not put into a name that is private (kept from some role), nor those of a private question of a button; they do not stand in the address either: `new-beside-rights` (server), `test/unit/step-buttons`. Today Customize refuses to hide a name from a role and no button has a private question, so both tests use a made-up one.
- A plain list of a link holds as many records as before.
- Without a script, a first form of more than 208 KB is not carried along; it says so and stays.

## Controls (red and restored in lane)
`beside-create-right`, `beside-company-right`, `beside-one-opening`, `beside-ticked-links`. `ui-gaps-task-sentence-shown` (an older one) points at its line again after a branch was added above it, and was reproduced too.

## Gates
In the lane, on the final code: types (both halves), lint, format, boundaries, new document names, release, demo release, lineage, shared files, language coverage, shard budget, the manifests of controls. The six new database files, by clicks (32 cases with their parents), and nine around them: `scan-lines-kept-clicks`, `button-forms-clicks`, `step-buttons-clicks`, `change-link-button`, `link-start`, `link-later-clicks`, `role-shared-same-name`, and for frames `drawing-clicks` and `scan-camera-clicks`. All architecture, integration and compiler files, and 317 of 641 unit files: those that import what changed, hold a list of kinds or a pin, or read the assistant's words, among them the new setting before and after every other part (no pair is refused). What was red was a list that wanted its entry; each has it now and was run again.

**The pins of customer B** (`company-rule-pins.json`): three of five moved. Compared as text with the base, the only difference is the new kind: its offer, its schema and its words. The prompt and the approver's text are the same bytes.

**For the reader:** `new-beside.ts` and `new-beside-client.ts` are new on the list of files that may draw (`surface-runtime-seam.ts`), with the reason, as other blocks are.

## NOT verified
- No full run. 324 unit files and the other database files did not run on this tree; `new-beside-scan-clicks`, `new-beside-customize-clicks` and `scan-lines-kept-clicks` to `role-shared-same-name` ran before two last small edits (a guard that looks up the posted action, and lists).
- Not possible in this sandbox: the tests that need a real Docker (3 in `dependency-boundaries`, 1 in `repository-hygiene`, `test-lock-observability`, stopped after one of its cases was red here), the whole history of git (2 in `ci-checkout`) and a quiet machine (2 in `performance-budget`).
- No real phone and no screen reader: a browser at 390 px only.
- No measurement on many records. Rights asked for each page with a form: two questions (add, read) for each type the company switched on, whether this form links to it or not, and one more for each link that takes only marked records.

## Step 2: the last cures after the review
Accepted at `6499a5d3b3` (`claude/review-NEW-BESIDE-1-code`), no musts. Each cure has a test that was red first.
- The three pages lead back, as above; private words; the rights asked, said as they are.
- "Too long" also says which private answers have to be typed again; the tick at "Add a link" says "at every link".
- **Left as it is:** asking only for the types a form links to. Buttons and Tasks on a form say which types they ask for only when they are drawn; left out by mistake, a "+ New" would be missing without a word.
- Two files of this step that are not about it: the recorded pages (`golden-renders.json`) differ by three lines of the script only; the control `beside-ticked-links` declares the new test it stops too.
- Run on this code, green: types (both halves), lint, format, boundaries, document names, shared files, the manifests of controls; the six `new-beside-*` database files, `button-forms-clicks`, `going-out-far-dates`; the four controls, red and restored; and the unit, integration and architecture files that import what changed, with five architecture files more (1,649 cases). Not green here: one case of `repository-hygiene` that needs a real Docker.
- Not run: the claims check of `check-records.sh` (it needs the whole history of git) and a full run. "Too long" together with a private answer is shown by its parts (`step-buttons`), not on a page: no button has such a question.

## Test it yourself
Customize, "Add from other forms": choose a type that others link to, "everywhere", make it live. Open a form that links to it, type a name that does not exist in the link, press "+ New", save the small form: the new one is chosen, and nothing you typed is gone.
