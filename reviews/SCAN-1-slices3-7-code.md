Verdict: REVISE
1a3a410078a5600a4fae1117cf1714064088dc59

Code review of SCAN-1, slices 3 to 7: `971e1c1b2..1a3a41007` without what came in by the merge of 60c93ea75. Git reads only; nothing was run, so the cases below are worked out from the code. Rights, company separation, headers, links and grants hold. Three points block: two lose or invent a number, one hides codes and tells a count. None needs a new right.

## Blocking

**1. A scan that opens a page loses the scans after it, without a word.**
- Where: `apps/web/src/scan-client.ts:252` and `:256` (`location.assign`), the queue at the end of the script (`waiting`), and `apps/web/src/scan-camera.ts` (the loop with "Several").
- Handheld: "Garden walk" has the button "Take a kettle along", started by a scan on its page. Dana scans the red, then the blue kettle one second later. The first scan calls `location.assign`; `run` is then finished, and the old page still takes keys until the form arrives (a step, a redirect, a form). The blue scan runs on the old page. Its `location.assign` replaces the first, or its answer dies with the page. The form opens with blue 1 or with red 1, never both, and says nothing. Red twice gives 1 instead of 2.
- Camera, with no race at all: on the same page she opens the window, ticks "Several, one after the other" and reads red, blue, green. Red takes the page away, and its channel goes with it; the new page listens to none. The window goes on saying "Read: ..." for blue and green. The form has red 1.
- The tests miss it: `scan-starts-clicks` waits for "How many 1" before the next scan, and no test ticks "Several".
- Cure: once a scan takes the page away, the old page runs no further scan. Later ones are kept for this tab and taken by the next page in their order, or named there as not taken. The camera window says "Read" only when a page answered that it took the code, else "not taken, scan it again"; the next page of the tab may join the same channel.
- Test by clicking: hold back the answer of the form, scan red, blue, red: red 2 and blue 1, or a sentence naming what is missing. The same with "Several" from a record page.

**2. The code of one unit counts as "one more of the item": its number is dropped, and the same unit scanned twice is 2.**
- Where: `renderScanAnswer` (`surface-launcher.ts`) gives only type and record; `scan-client.ts:177` sends `scan:<box>:<record>`; `scanned` (`step-engines.ts`) and `countLine` (`opening-acts.ts`) pass the record alone; `countScanned` (`document-editor.ts`) knows a unit only when the line already names its number.
- Case: drill D-7 gets its own label (slice 3). On an order whose lines take an item, Dana scans that label and the scanner reads it twice. The line says "DRILL, How many 2". There is one drill, and D-7 stands nowhere on the form.
- The approver of the button reads "What stands for one unit by its number is not counted twice" (`step-catalog.ts`). The charter says "unit = exactly that one, once" and "batch = part and batch filled". Unit codes are new with slice 3, so this is not what slice 2 was accepted for.
- Cure: carry the number with the record in the scan answer, in `scan:` and in `count=`. Where the line has a box for it, fill it and keep to the rule for units. Where it has none, a second scan of the same unit is not counted and says so, and the first says that the number is not on the line. A batch may be counted on.
- Test: a unit scanned twice, two units of one item, a batch twice; on an order and on a made-up type; by scan and by `countLine`.

**3. Past 200 codes on one item, a unit's code can never be taken off, and people who may not see units are told that there are many.**
- Where: `record_codes_of` (`0394_record_codes.sql`) returns the oldest 201 codes of the item and all its units together; `codesOf` (`record-codes.ts`) hides the units' codes only afterwards and works out `more` from the unfiltered rows; `codeOf` (`record-code-actions.ts`) finds a code only among those rows.
- Case: scaffold frames, 250 units, each with a code. Unit SF-230 got the wrong maker's sticker. The item's page does not list it, so it has no "Take off"; adding it to the right unit is refused as taken. Nothing else in the program takes it off. A code added to the item itself after the 200th unit is just as stuck.
- Rights: Sam may read items and not stock. The page tells Sam "There are more codes than the ones listed here": the company has more than 200 coded batches or units of it.
- Cure, in this migration while it is not on main: tell the function whether numbers are wanted and filter before the limit; give the item's own codes first; let take off and move find their one code by its ID; work out `more` from what the person may see. Give a way to reach the rest (by its number, or a page of them).
- Test: 201 units with a code and one own code added last. The own one is listed and comes off, unit 201's comes off, and who sees no stock reads no "more". One control (permissions) for the last. No ninth grant is needed.

## For the orchestrator to rule
- "Scan with the camera" is a button typed into the frame of every page (`scanParts`, `surface-runtime.ts`). A company turns it on or off for the whole program, but cannot rename it, place it or take it off one page. Read strictly, RULE ZERO forbids that. The accepted charter calls reading "a shared page part, not a block", so I do not block on it. The window itself is justified (it alone may use the camera) and minimal.

## Judged, and holds
- **RULE ZERO otherwise.** Labels, buttons, starts, "What came in" and the import step come from the shared catalogues. `openLabels` is declared by `opens`; the runner refuses a review or a yes for such an act, and any act that writes keeps its yes.
- **Rights and companies.** A batch code needs the read of stock movements in that company, in find, list, labels and lookup; a company in the address gives nothing. Each press, label and file row asks its right again on the server. A code that is taken says so also when its record is hidden: accepted with slice 1.
- **Nothing writes by itself.** `start=`, `code=` and `count=` reach only steps that read; none can carry a yes. "At once" is not built. A repeated form or file row does its work once. `countLine` starts from what is saved each time, so loading again adds nothing, and two people meet at Save by the version.
- **Hidden or fixed box:** nothing is counted. The small correction after slice 2 is made, and its test asks that the name is nowhere on the page.
- **Camera.** Before: no `permissions-policy`. After: `camera=()` on the pages, `camera=(self)` on the window alone, with `connect-src`, `img-src` and `form-action` 'none' and one pinned script. The channel is of this origin and has a random name. Off until a company turns it on: 404 otherwise. Closed in the real sign-in by four rows of `staff_member_closed_part`; no older row is missing.
- **Links and text.** Redirects are built by the server and start with `/?`; `//host/?start=` cannot leave us. Codes go out escaped or as text. Not signed in, nothing is looked up.
- **The merge of 60c93ea75.** Hand resolutions in three files only: `package.json`, the count of controls, and the shard list. Nothing dropped was seen.
- **Tests.** None deleted or skipped. Controls of other packets only follow the new place of the text.

## Filed, not blocking
1. `/?code=` asks every type with a page in up to 20 companies, one company after the other; an unknown code costs all of it. Time it on a full design, and look at the codes first.
2. A person with more than 20 companies reads "no code or number" for a record in the 21st. Say that not all were looked in.
3. "What came in" has no period: each page sorts every numbered receipt there ever was. Time it with 100,000.
4. The camera with the cursor in a text box: a code with no place on the page is dropped without a word, for nothing was typed there.
5. "Several" into a search box: each code replaces the one before.
6. Two rows of a file whose codes differ only by a space both pass the check; the second is refused at the import.
7. "Make their codes" over two ticked receipts of one batch has no test: whether one or two codes come out.
8. The form filler and pages sent before the main handler carry no `camera=()`; their script rule stands.

## The eight EXECUTE grants to `north_star_runtime`, for the owner's yes
The snapshot has exactly eight more than before (626 to 634). PUBLIC has none; no role, permission or table grant. All are SECURITY DEFINER with a fixed search_path, and take tenant and environment from the signed-in context.
1. `record_code_add`: puts a code on a record, batch or unit, for who may edit that type in that company.
2. `record_code_make`: makes a new random code and puts it on, under the same right.
3. `record_code_remove`: takes a code off, once, under the same right; the history stays.
4. `record_code_move`: takes a code off one record and puts it on another, with the edit right on both, never between two companies.
5. `record_code_standing`: says before a yes whether a code is free, here or taken, and where it was last; edit right.
6. `record_code_did`: says what this person's own form did, and nothing of anybody else.
7. `record_codes_of`: lists the codes of one record, for who may read that type, of that company and shared ones only.
8. `record_code_find`: says which record a code names in the company asked for. It checks tenant, environment and company but no right of the person: the program reads the record as that person before it tells anything.

## Not read
Results of any test, control or CI run; the saved pages, shard times and `part-pairs.json`; the PDF drawing beyond its diff; the merged code of batch 283 itself.
