Verdict: REVISE
76c3d2e5510b78993633353167c18fa7541458e8

Second read of OUTSIDE-1-DOOR: only the difference 162b889d8f..76c3d2e551. Git reads only; I ran nothing. Nothing is served and the installer's word is off, so nothing goes out today.
One point is left, in the form of what owners sign. It is one place and one test. A read of that change alone is enough afterwards.

## Blocking

### 1. What the design itself writes into a signed field is followed only in part (rest of my first fault 2)

**Place:** `packages/canonical-model/src/outside-costs.ts:65` (`copiesOf`), used by the new `fillsOf` at 111. It walks buttons that make a record, opened records, exchanges, fills, own-company bills and page buttons, and takes only pairs of `from` and `to`. It never looks at `stateMachines[].transitions[].linkedSteps`, nor at fixed values. So these are missed:

- **A step that sets a field** (`setField`, `linked-step.ts:174` and `:290`): a fixed text of up to 240 signs, a choice, a yes or no, or today's date (`stepFieldProblem`, 1030).
- **A page button that starts an input with fixed words** (`source.kind` `constant`, `popup-actions.ts:77`); `outside-costs.ts:96` takes only `recordField`.
- **A step that adds a line** (`addLine.values`, `linked-step.ts:205`; written by `press-steps.ts:1006`). It copies a field of the booked record onto the line, as `{to: {kind: 'bookedField', fieldId: from}}`, so it is no from/to pair.
- **A bill button's words** (`words`: `ownFieldId` into `toFieldId`, `document-generation-schema.ts`). This one matters when lines open.

**Case, words:** the owner signs "Remark" of a job. A later design, approved by somebody who need not be an owner, lets the action "Take back" set Remark to "Did not pay". The digest is the same, so the customer reads it with no new yes. The owner signed that what "people or the company's own code" write is seen at once. This is neither, so the signed sentence is not true here.

**Case, cost:** a step adds a line "charged at" a price field of the booked machine, and that field starts from the item's standard cost. The cost now stands in the line's amount and in a stored total of the record. Neither the digest nor the list of former costs (`toldBy`, same `copiesOf`) knows it, so the total can be signed and goes out. I found this by reading; I did not run it. The gap in the list of costs is older than this difference.

**Cure:** let `copiesOf` also read `addLine.values` and the bill's words as copies, which cures digest and costs together, and let `fillsOf` also give the fixed values of `setField`, of page buttons and of a button's `mark`.

**Proof:** in `test/unit/outside-door.test.ts`, "a field is another when what the design fills it with is another": one form each for a step's fixed text, a button's fixed text and an added line. In `test/unit/outside-view-customize.test.ts`: a cost that a step puts on a line is offered neither there nor in a total of it. One control that takes the steps out.

## My earlier points: cured in the code?

| Point | In the code | Test or control fails for the right reason |
|---|---|---|
| Words of a button and a heading | Yes: title in the digest | Yes |
| Button only with its page; other people's page only with their door | Yes: `outside_sorted`, `outside_out` | Yes, also for the other company's door |
| What fills a field | **In part**, see above | Yes, for what it covers |
| Count of controls | Yes: 2683 = 2641 + 42, and 2665 = 2624 + 41 before | By arithmetic |
| Close beside a yes | Yes: prepared, then live | Yes, with two sessions |
| Hash of the items | Unchanged, now proven | Yes: only a digest changes |
| Unknown kinds, unknown right | Yes: named kinds only; both throw | Yes |
| Address and order | Yes, in the terms | Exact text is tested; the sentence on order has no case |
| Archived company | Yes: in that commit, at each use, at the yes | Yes, three controls; the real press too |
| Owner, holder, stage, not held, staff read, holders | Were there | Yes, each has a control or a case now |
| Rights per login | Closed list of functions and tables | Yes |

Every original of the 47 controls stands exactly once in its file. That each was red and restored is the author's word.

## The new trigger `outside_suspend_archived`

- **Who can cause it:** whoever may archive the company, by any write that leaves a change document. The document only makes it look; it then asks the company's own row. A document about something else with the same number closes nothing.
- **What it can do:** only suspend, never open. It also closes when the company's status is no longer the active one, as the older question (0150) did.
- **Second company, second tenant:** both are named in its search and its write; the test has a second company whose door stays open.
- **Without a document** (a write straight into the table) it does not fire. `outside_dark` still answers "archived", so nothing goes out, but such a door opens again when the company comes back. The record says so by its test.
- **A yes at the same moment:** the yes holds the company's row until its commit, so one always sees the other. I found no circle between the two.

## Did a cure open something new?

- **Rights:** no. The same seven functions for the same three logins, no table. The four new functions have no login, a fixed search path, and are in the snapshot.
- **Two questions became VOLATILE** (`outside_dark`, `outside_door_shown`): they write nothing, and the table name comes from the plan, which nobody but the functions can write.
- **Pages signed in the old form:** none can exist, for this was never on main and the word is off. If there were any, their changed parts would wait, not go out.
- **Still outside the signature, and told to the owner:** what people and company code write, and the order. **Not told:** what is under "Blocking", and the company's name at the head of each page, which staff can change.
- An emptied plan of a stopped door can never show again: its door is not live and cannot become so.

## Small, take along

1. `outside_suspend_archived` (0395, 215) updates a company's two doors in no order, while the worker and `outside_suspend_lapsed` go by `door_id`. In the opposite order PostgreSQL ends one of them, perhaps the archive press. Go by `door_id` as the other does. Proof: two sessions, as for closing.
2. The hold on the company's row at the yes (`hold` true) has no test: without `FOR SHARE` all stays green. Proof: a yes and an archive in two sessions, then restore; the door stays shut.
3. `fillsOf` keeps the order of buttons in the design, so moving one button makes a field wait for a new yes with nothing changed. Sort the rows by their text. Proof: two copies in the other order give the same digest.
4. The control `outside-door-what-fills-a-field` accepts any `!==`. Leave only `1 !== 5`.

## The list for the owner

All functions, both triggers, the tables, the passkey kind and the word are there, and each sentence matches the code. Add two:
- "What the yes does not cover: what people and the company's own code write, the order of parts, and the company's name at the head of the page."
- "`outside_door_offered` tells only yes or no and does not ask which company is asking."

## Join notes

- 0395 is taken in batch 286, which ends at 0402 at 067b1f1af1. Renumber, with the paths in the migration controls, the snapshot, `CLASSIFIED` and the pinned name of the rights control.
- 286 lists grants: the seven functions. A program's account must count there as no person.
- The new trigger looks at every business write. The record names its cost under load as not checked, so read the speed tests of the full run for it.
- Piece 3 reads `outside_out` only, never a plan. Pieces for lines need a price on a line to ask for the price lists.
- **Outside this packet:** `packages/runtime/src/agreed-prices.ts` (`copiesOf`) does not follow `addLine` either, so staff without the right to costs or agreed prices may read one on such a line today. Read only, not run; it deserves its own small check.

## Not checked

- The CI file beyond this: the same lines but for shard numbers and one more number in a list.
- Whether the archive press is tried again after PostgreSQL ends it. The full run, the controls and the pairs of blocks are GitHub's.
