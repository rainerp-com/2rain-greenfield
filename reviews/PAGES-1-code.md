Verdict: REVISE
b5ff9de8b9a8341fa97aa8d2e61ad457815a24c5

Read once with git, against base d1387751165. Nothing was run. SR = `apps/web/src/surface-runtime.ts`. Two faults block; each has a cure of a line or two and one test. The rest of the build holds.

## Blocking

**1. The line above a list says a filter that is not there, by a field the reader may not see.** SR 19920-19945, 20268.
- The state of each list is worked out from the whole list (`listAt` with `surface.list`), and `narrowedWords(view, at)` speaks from that same whole list. The list itself is drawn without the fields and views kept from the person, so there the filter falls away.
- Example. The page "Yard" is for the roles Office and Helper; Helper does not see the field Priority. Mila (Office) presses the tile "Jobs, Urgent" or the bar "Urgent: 4" and sends Jon (Helper) the address. Jon reads "Priority: Urgent. Show all" (or "Urgent") over a list with all 40 jobs, or with the list's first view. He takes every job for urgent, and is told a value and a view that are kept from him.
- It gets worse at the join: BULK-1 puts "all 40 that match" under that same list.
- It breaks the packet's own rule (`list-declaration.ts`, at `HOLDS`: such a field "narrows nothing and says nothing"). The test "a tile and a bar name the lists" checks this only on the list's own page, not on a company's page.
- Smallest cure, in `listPiece` after `listAsSeen`: work the state out again from what is seen, `listAt(view, part, seen.own, company, state.toString())`, and use that for the words, the address and the piece. Test: a Helper opens the page with `at.<jobs>=is=<priority>~<urgent>` and with `view=<urgent>`: no such words, and what is said is what is shown.

**2. A Find list on a page says "could not be read" exactly when it has found the thing.** SR 3423-3443 and 20266.
- A list over the search source opens the record at once when one record is exactly what was typed: it answers 303. `listPiece` takes every answer but 200 for a failure and throws.
- Example. A company puts its list "Find anything" on the page "Counter" (it is offered: `firstPageChoices` lists every list with a source). Ana types the exact number HX-204. The machine is found, and the page says "This could not be read again just now. It shows what was read before." The search stays in the address, so every later reading fails too, and after a reload the list and its search box are gone: "A part of this page could not be read just now." HX-20, which is not exact, works.
- Smallest cure: do not open at once in a piece (`if (opens && page && drawnAs() !== 'piece')`). The one row then stands there and opens beside the page. Test: an exact and a near search on such a page.

## Small (none blocks)
1. `own-page-client.ts` `read`: a filter pressed while a press is being answered can be lost. The reading after the answer asks the old address and wins over the filter's. The box keeps "Ready" while the list is not filtered. Cure: keep the newest wanted address and let every reading ask that one.
2. A press whose answer is lost on the way (no network): the panel says "This cannot be shown here", not "look whether the last press was done". That sentence comes only when signed out. The page is read again, so the rows are right if that reading works.
3. Back on a phone, and "Go on anyway", drop a press that still runs without a reading afterwards. The page can then stay older than that press until the next one. One late reading in `shut` and `show` would cure it.
4. `barFilter` does not look at the report's own filters. A report of open jobs says "North: 4"; the list pressed by it can show 9, closed ones too. It says truly by what it filters, but the figures differ. Either no link then, or a word.
5. Rows stay ticked after a press on them. In an unfiltered list the next press takes them along; the question does name them.
6. `awayFromFrame` hands on a path that begins with `//`. No link of ours can ask for one in a frame, so nothing was found to exploit.
7. A framed step that shows "Confirm" no longer counts as typed: Close there drops the values without a question. Nothing was saved.

## What I looked for and found, in order
**1. The seven cures.**
| Cure | In the code | Test red without it (by reading) |
|---|---|---|
| 1 read again after every answer | yes: `answered`, `arrived`, `sent` | yes; "two quick presses" has a control |
| 2 one list twice | yes: `atPlace` renames ids, `for`, `form`, `aria-*`, `#`; every form has an address | yes, also ticks in both lists |
| 3 one company | yes: `listAt`, `besideAddress` | yes, two controls |
| 4 `late` readable | yes, stored only, never offered | yes |
| 5 dead ends in frames | yes: `awayFromFrame`, `standsInFrame`, signed-out words | yes; a lost network answer is not tried (Small 2) |
| 6 unsent words, Esc | yes: `mayLeave`, `northstarTyped` | yes |
| 7 assistant, long address | yes: it is told page and company alone | yes |

Along: newest reading, session, one part failed, Back in one press, "new" beside the page, a change by chat: each in code with its test. `upgrade-replay.ts` needed no change: `page <id>` is split into its ID like every part.

**2. Rights.** Pages go by `heldRoles.read(view, company)` at each request. A page of another role and one that does not exist give the same 404. A list, tile, sum, report or "new" button that is not the person's is left out, and a refused read is left out too; only a real failure says "a part", without a name. Bars come from the report's own reading, which refuses a hidden field whole. The menu, the choice of first pages and buttons to other pages go by the same roles. The one leak found is Blocking 1.
**3. Frames and headers.** `frame-ancestors 'self'` is given only with `sec-fetch-dest: iframe` and `sec-fetch-site: same-origin`; a browser that sends neither gets `'none'` and the panel says so. `frame-src 'self'` stands on a company's page and, as before, a page with a drawing, in one directive. The sign-in, a refused token, uploaded papers (sandboxed), company code and other sites keep `'none'` or their own rule. The signing and outside pages are not drawn by this path.
**4. Acting.** One press sends one form. A second one is stopped or asked about. A refusal is drawn in the panel, also for a list's buttons. Runs in parts are read again at their end, files after three seconds. See Small 1 to 3.
**5. Escaping.** `escapeHtml` escapes both quotes, no template writes a single-quoted or bare attribute, and a value taken from a tag goes back as it stood. Texts are escaped line by line. The script puts words in by `textContent`, and server HTML only as parsed nodes under the pinned policy. No tag stands in the pinned scripts that `inOurFrame` would change.
**6. The list block.** Its own page changes only when `is=` is in the address. `drawAs('piece')` is called in one place in the code, so no address can ask for a piece. The company is proved by the list of active companies this person may open, each list is asked for eligibility in it, and the read checks right and company again. The proof is sound.
**7. Stored design.** Old first pages keep their markup and order. A role, list, view, report, form, page or menu group that a page needs cannot be taken away: refused in words, by the same check in Customize and in the compiler. An older program refuses the release by its reader number. Taking the page off leaves everything else.
**8. Rule zero.** Holds. No page, type or trade in code. One list of parts (`page-parts.ts`), one form (`page-form.ts`), by hand and by talking, both tested in a browser.
**9. Speed and tests.** 157 and 285 statements are pinned by equality. The time test compares with the list's own page, which is slow for a reason the record states: true, but a weak bar. No budget was raised and no older test weakened: `first-page-clicks` has one new heading, LEARN-1-S2 follows a moved line, `ci.yml` is renumbered with one shard more. Phone, focus, names and Esc read well. The six controls fit their claims; none covers the words above a list.

**Five examples by hand**
1. Mila's urgent tile, sent to Jon: wrong words over all jobs. Blocking 1.
2. Ana types HX-204 in a Find list: "could not be read". Blocking 2.
3. Lee works in Hill and Harbour and opens a Hill page with a list state and a record of Harbour in the address: both are dropped, and every address on the page names Hill. Right.
4. Kim ticks rounds 4 and 5 and presses "Send off"; the answer is slow and Kim presses beside round 2: a question comes, nothing is sent twice, and tiles, bars and both lists are right after the answer. Right.
5. Noor loses the role while the page is open: the next reading says the page is not available any more and that what is seen is from before; a press is refused by the writer. Right.

## For the owner
A company makes its own pages: numbers, charts, whole lists with their buttons, texts, and the record opening at the side. Nobody gets a new right or login. It is closed in the real sign-in and opens only with the owner's later yes to the change kind. Nothing to decide now.

## For the join
- **Reader number 291 is taken** in BATCH-286 at c03926e398 (`PAPER_CODE_SURFACE_READER`) and used by START-1 (`CLOCK_TRIGGER_READER`); OUTSIDE-1 has 300. Give PAGES-1 a free one, also in `line-host.test.ts`.
- **BATCH-286** (25 files in common): SR, app-server, surface-client, component-registry, customize-screen, compiler, projections, normalize, schemas, reader-rungs, link-start, seam, pins, baseline, shard lists. Watch: `withPageScript` and `inOurFrame` both act in `writeHtml` (one script each, hashes unchanged); a scan on a company's page and in its frame (company of the page, unsent words); `permissions-policy` stays on framed answers.
- **OUTSIDE-1** (27 files): it has its own `texts` control in `builder.ts` and `descriptor.ts`; keep one, with the `shown` check of PAGES-1. Its page schema moves onto `page-parts.ts` and its form onto `page-form.ts`. Both change `declare-first-page.ts` and `apply.ts`.
- **BULK-1** (11 files): "all that match" must keep to `is=` and to the state of its own list; test that, since it changes many records. `landingCompanyContext` gives nothing in a piece, so that bar is missing on lists every company shares. The assistant panel is largely rewritten there: keep the events `northstar-assistant-open` and `northstar-assistant-did`, and `data-assistant-page`.
- **START-1** (11 files): SR styles, customize-screen, schemas, reader-rungs and the lists only.
- Derive again after the join: `ci.yml`, shard numbers, `company-rule-pins.json`, statement pins.

## Not read
The runs and their logs; the browser by eye; the regenerated `ci.yml` line by line; the four other branches beyond the files in common; the two architecture files that need a real Docker.
