Verdict: REVISE
b4753ea90d2fea757cf0cd97c659ed2a3994f9be

CODE review of CODE-SCREEN-1 (base 8bd1e88282, contract b58b6cdb03 left out), against the eight cures of f4edec10c, RULE ZERO, the owner's rules of 25 December and points 6 to 34 of BATCH-283-NOTES. Git reads only: no test, typecheck or browser was run by me. The gates in the record are the lane's own statement. What a database or browser does is from reading.

**The wall holds.** By reading I got nothing past the four lists, found no way for a drawing to change anything, and no door in the real sign-in. Three small points block; none touches the design. A re-read of the three changed places is enough.

## Blocking

**1. A link to a record that is not the person's own is told to the program as an ordinary value.** (permissions; cure 4)
`apps/web/src/drawings.ts:172-173` takes a link as hidden when `label === null && recordId !== null`. The reader never gives that pair for such a link: `packages/postgres-provider/src/module-runtime-interpreter.ts:25056-25066` gives `label: 'not visible to you'` and `recordId: null` (READ-SCOPE-1). The table knows it (`surface-composition.ts:932`); the drawing does not.
Example: Ben sees own customers only. Jobs J-1 (customer Alder) and J-2 (customer Birch) are his, both customers are not. The program gets `customer: "not visible to you", customerHidden: false` twice. A drawing by customer shows ONE customer with 2 jobs. And a drawing that names no `hidden` column for the customer, which should give him the table and the sentence, is drawn. No name or ID leaks.
Cure: `hidden` also when `linked.label === NOT_VISIBLE_TO_YOU` (the constant of `canonical-model/src/role-reads.ts:1089`), beside the test that is there. Tests: `drawing-frame.test.ts` has no row with `relationLabels` at all; add one with the pair the reader really gives, with and without `hidden`, and one link in `drawing-rights.test.ts`. One control (permissions): take the new test away.

**2. A drawing can stop an upgrade, and every later change of the company.** (point 7; note 32)
`canonical-model/src/drawing-design.ts` says "no other change is ever refused because of a drawing", and the serving side keeps that word (idle, the table stands). The replay does not:
 (a) `customization/src/apply/workflow.ts:84-86` asks `drawnListOf` whenever the change is applied, so also when an upgrade applies the company's changes to our newer lists. A refusal there is a conflict (`upgrade-replay.ts`, `applyRefusal`), and the whole upgrade is refused.
 Example: "Locations" ships without a saved view. A company draws it ("all rows", no `viewId`). Our next version gives that list its first view: "Choose one of the views of “Locations”", and the company's 40 other changes do not get the upgrade either. The same when a column leaves a list of ours (`bindings` finds the IDs in `draws`: RETIRED_TARGET), or a number goes from 0 to 2 decimal places.
 (b) `logic-block-runtime.ts:474-500` runs the examples of EVERY drawing when any new release is admitted (`composed-application-runtime.ts:2501`). If a later version of ours takes one tag or style out of a list, the drawing's examples fail, and the company can approve no change at all, a new field on another record type included, until somebody repairs a picture.
Cure: (a) whether a drawing fits its list is asked when it is DRAFTED (and shown to the approver, as now); applying copies the block. The IDs under `draws` are no conflict of an upgrade: the drawing goes idle and Customize says so beside its name, with the sentence of `drawnListOf`. (b) at admission a drawing's examples do not refuse a release; a new or changed one is proved at drafting and approval already (`changedLogicBlockIssues`). Calculations and company rules stay as they are. The program is checked at every run anyway (`drawing-run.ts`, `pictureProblem`).
Plain tests, no controls: an upgrade that adds the first view, one that takes the column off, and one that takes a style out of the list; each goes through, the table stands, the same chain gives the same bytes.

**3. One failed look for a drawing takes down every list of the company.** (point 7)
`apps/web/src/surface-runtime.ts:3209` and `:22130` await `gateways.drawings.of(...)` for every list page and every list on a first page. The list page has no catch; the first page leaves the part out and says so. `postgres-provider/src/drawings.ts:100-114` reads the DAY by turning every approved `saveLogicBlock` change of the company into `jsonb` inside that same read.
Example: an approved calculation, not a drawing, has an example with the text `"A\u0000B"`. The model lets it through (`logic-block.ts`, `scalarProblem` asks only `isWellFormed`), `jsonb` refuses that character. From the day this company approves its first drawing, `read` fails at every request (a failure is rightly not kept), and all its list pages are error pages, for the sake of a date in a line.
Cure: (a) take the program's ID and the day out in the server (`JSON.parse` of the payload, as `readDraft` does), or read the day apart, so that without it the line only leaves the day out; (b) in `of`, any failure to find drawings is "no drawing": the table, and one line in the server's log without a value of a record. A failed read already gives its snapshot back (`request-context.ts`, `join`), so the page can go on. Plain tests: that example, and a gateway that throws: the list stands.

## The eight cures, and the questions asked

| Asked | Found |
|---|---|
| 1. Lists and writer | Hold. A value is taken apart and written anew: `1e999`, `url(`, `var(`, quotes, `\`, `@`, `/*` are refused; `-0` is only a number. Nesting is asked twice (faults, writer). No `srcset`, `id`, `style`, `on...`; `aria-label` is escaped text. Class names are ASCII and get `u-`. The Kelvin sign and long s pass the `/iu` pattern and are harmless. |
| 2. Frame | Holds. A missing or other header gets the list, no program runs; `sandbox` is in the policy; the platform's line stands inside, above and below, outside the clipped box; only links to handed records, whose page asks the rights again. The wall view changes nothing in this: the frame is the same, the line stands above it too. |
| 3. Values | Hidden fields, withheld names, other companies, archived rows: as on the list, through the same gateway, one snapshot. "Only your own records" is also said when it is true in ONE of several chosen companies. The model gets the program and the columns, no row. Except point 1. |
| 4. Changes nothing | Yes. No form, no script, no post, no write path; nothing kept between runs but the design's own list of drawings, by release. Wall and frame are plain GETs, each through the entry. |
| 5. Limits | Place first, then the reading, then the program with nothing open. One place a customer, four a server. |
| 6. Real sign-in | Shut: no gateway outside `LOCAL_DEMO`; `saveLogicBlock` and `removeCompanyRule` are never opened there; the two new addresses fall under "not open here yet". |
| 7. After an upgrade | The page does (idle, table). Points 2 and 3 do not. |
| 8. Company B, cost | A design without a drawing keeps its bytes; the design is read once a release and server, not at each view. |
| Note 34 | Kept: names from the address are only compared; the form writes them escaped. |
| RULE ZERO | Kept. One block widened, any list; none shipped, with a planted one. |

**A wall screen in a day (worked out, not measured):** 720 reloads, each a light page, a frame of up to 5 page reads and 2 runs: 1,440 fresh isolates. At the record's 0.4 to 0.5 s that is 5 to 6 minutes a day of the company's one place. Fine for one screen; ten screens are about an hour.

## Filed
- `apps/web/src/drawings.ts:155` (`whole.columns.find(...)!`): a draft written before the live list lost the column gives an error page to who looks at it; say "misfit".
- Note 32, for you to decide: saving a drawing of a list nobody arranged writes that list's columns by today's `arrangeLayout` (`workflow.ts:66-83`, the call at 78). `saveListView` has always done the same, so it is no new kind of dependence and I do not block on it; a stored chain in the tests of point 2 should hold one.
- The day is that of the last APPROVED change, also when that change is not live.
- `repeat(9999999, 1px)`, `column-count`, 999 by 999 spans and huge shadows can freeze a browser tab: cap the counts.
- `clean` leaves zero-width and other invisible characters (U+200B to U+200D, U+2060, U+FEFF, U+00AD) and line separators.
- A shape may say "L-3" and open L-7. The platform's name stands in `title`; on an SVG link that shows no tooltip in a browser, and a record without a name gets none. It opens a page and does nothing, so it is no block.
- With several companies chosen, `today` is the first one's day.
- The digest covers the program, not columns or height: a change of only those is not announced as "changed".
- Taking a drawing off is told with the words for a company rule ("the action does less from then on").
- Four companies with slow programs (up to 8 s for two runs) fill the server's four places; the fifth reads "busy".
- Chromium only. The demo's strict cookie: as the record says.

## For the join with CODE-READ-1
1. `drawing-run.ts` goes through `runCompanyCode`; the order place, read, close, run stays.
2. One ceiling of memory over calculations (8 places), rules (4) and drawings (4), about 48 MB each; today they add up.
3. One list of refusal words, and one envelope for "not shown". Point 1 is to be cured in the shared place, or the query will have the same hole.
4. Points 2 and 3 hold for queries and flows too: no program of a company stops an upgrade or another page.
5. `logic-block.ts`, the runtime, the form and the approver's words by hand (15 files, says the record); then its unit files, `drawing-rights` and the ten controls again on the joined code.
6. `drawing`, `drawingDraft`, `program` as lines under `general` for BLOCKS-ONLY-1; `decisions/CODE-READ-1.json` is that lane's.
7. Before the real sign-in opens: a page that reads itself again must not count as a person at work, or a wall keeps a sign-in alive that should end. Today no drawing is there.

## Owner's question 1: may everyone who sees a drawing read WHO approved it?
My advice: no. Everyone reads the day; the name is for those who may open Customize, where the change and its approval belong. It needs no new right and gives no colleague's name to people who only look at a wall. If he wants the name for all, it is a right a company turns on, off by default.
