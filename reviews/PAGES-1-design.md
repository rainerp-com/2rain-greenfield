Verdict: REVISE
03ef60422c98b489cba06df006d49bfed1e3f2f4

Design read of `docs/execution/packets/PAGES-1.md`. By reading only; nothing was run. Short names, all at 03ef60422: SC = apps/web/src/surface-client.ts, SR = surface-runtime.ts, CR = component-registry.ts, AS = app-server.ts (all apps/web/src).

**The direction is right**: the first page widened, lists asked as pieces, the record in a frame of our own, no new right. Seven points must be cured in the design. Each cure is small: write them in and go on, no second design read; the code review checks them. The frame rule itself is accepted (answer 1).

## Faults, by weight

1. **"Done, by where the frame ended" is not true for most buttons (section 3).**
   - *Row buttons and pop-ups, the very buttons of the "done when" test.* The first press opens the record's page with its question. The yes is then sent by `fetch`, and the answer replaces a piece of that page (SC:356-420; AS `submitTask` with `fragment`; SR `renderStep`). The frame goes nowhere and no `load` fires. Case: a person confirms "Finish" on row 1; the panel says done, and the list and tiles stay old. The page is never told.
   - *Engine buttons and ticked rows.* Question, review, refusal, "not known yet" and done all answer 200 at the same address (step-button.ts `stepPage`, SR:12395-12470; tick-actions.ts). The address cannot tell them apart.
   - *A button that gives a file* answers with a download (SR:12413): the frame never ends anywhere.
   - *A button that goes on in parts* (`data-step-go-on`, SC:2305) sends itself again every 400 ms. The first "done" comes while the press is still running, and leaving the page stops it.
   - *A second press while the first is running.* The list stays live beside the panel. Case: yes on row 1, then at once a button on row 2: the frame is replaced, the answer to row 1 is never seen, and a run in parts stops half way. If the person presses row 1 again, the new form has a new key (`requestKey`, SR:12437), so an engine's act can be done twice. The guard against that (`submitting`, SC) dies with the old page.
   - *The way back.* "Back" of an engine button on a list, "Back to <list>" after ticked rows, and a value typed in a row (303 to the list, SR:12214) put the whole list into the panel, a second time.
   - **Cure:** nobody judges "done". The pinned script inside the frame tells the page (same origin, a plain call) two things: "a press was sent" and "an answer stands", for a loaded page and for a replaced piece alike. After every answer to a press, whatever it says, the page is read again, once nothing runs any more (no `data-step-go-on` form, nothing in flight). While a press is unanswered or going on, another button or row first says "The last press is not finished" with "Wait" and "Go on anyway". It is a question, never a lock, so a download or a lost answer blocks nobody; for a download the page is read again after a short pause. A list of this page asked for inside the panel shuts the panel. Tests, one for each kind: a row button, a run in parts, ticked rows, a file, a value typed in a row, two quick presses.

2. **A list's own code believes that it is alone on its page.** "Forms inside a list keep the addresses of the list's own page" is not so today.
   - The bar of ticked rows has no address (`<form method="post" class="bulk-bar"`, CR:2105). On the own page it is sent to `/?own=...`, where no such button exists.
   - Its name is `bulk-selection-<list>` (CR:8633), and every box points to it by that name (CR:8649). Case: "Jobs, late" and "Jobs, waiting" are two views of one list on one page. The browser gives all boxes to the first bar: ticks in the second list are sent with the first list's button, and the second bar sends nothing. The person does read the rows before the yes, but may confirm rows they ticked for something else.
   - `row-<record>` and `list-...-filter-0` (CR:10362, 10746) stand twice too, so labels and "back to the row" find the wrong list.
   - The Display choice looks at the first list only, reads the window's address, and calls `location.replace` (SC:2276-2292). Whoever once hid a column of "Jobs" gets the own page loaded twice, with a stray `column=` and without their choice.
   - Whatever the script binds at load (Display, timeline lines) is dead once a press has replaced the list.
   - **Cure:** the list is asked with a place. Every id and `form=` in it carries that place, every form has the list's address written in it, and the enhancements take one list as their root and that place's state as their address, and run again after each replacement. Test: one list twice on a page, ticks in both, before and after a press.

3. **Another company's records under this company's name.** A list takes its company from its own address (`legalEntitySelectionForSurface`, SR:13355), so `at.<place>` and `show` each carry one. The design lets them through when the list or page is right. Case: a person of companies A and B opens a sent link with `company=A` and a list state of B, or changes the company at the top while a filter stands: tiles say A, the rows and their buttons are B's. No right is widened, but they act in the wrong books.
   - **Cure:** the page's company is written into every part and into `show`; a state or record of another company is dropped, and the panel shuts. From `at.` only the list's own reading state is taken (search, filters, view, order, page, columns, groups), never `typing`, `only`, a draft's drawing or a download. Test with one person in two companies.

4. **Stored first pages would stop being readable.** `first-page.ts` "takes its parts from" the table of section 4, and the table has no `late`. That kind is stored at companies and kept on purpose (first-page.ts:44; test/unit/engine-written.test.ts:502). Without it the whole release of such a company fails its schema.
   - **Cure:** `late` is a kind of the shared list, for staff, "stored only, offered to nobody", and refused on an own page. A test reads a stored page with it, byte for byte.

5. **Dead ends in the panel.** Four ways to an empty frame, or to the browser's own "refused to connect", where section 7 promises "the record page's own words":
   - *The holding page.* The rule must also let our page HOLD a frame. Pages have `default-src 'none'`, and `frame-src 'self'` is added only for a drawing (AS:2328). Two headers change, not one. Beside a map the two `frame-src` must be one directive: the browser reads only the first (AS:2320-2332).
   - *The staff layer answers before the page does*: no cookie gives the sign-in page, an ended or changed session gives an empty 403, both with `'none'` (staff-protocol.ts `secureResponse`; staff-erp-transport.ts; AS:393-470). Case: a yes in the panel after 30 idle minutes shows a blank frame.
   - *Links to the sign-in's own address* have no target: "Go on at the sign-in" for a yes with a passkey (step-button.ts `onward`), "Review and confirm" (SR, `reviewOrigin`), decisions, customer access. That address rightly refuses every frame.
   - *A browser that does not send the two headers* gets `'none'` and thus nothing at all.
   - And any other page of ours can come into the frame by a link in it (home, a report, the own page itself, inside itself).
   - **Cure:** in a frame we answer record pages, forms and the answers to their presses (POST too: `asksFromOurFrame` takes GET only, so do not reuse it as it is). Everything else, and every link to another address, opens the whole window. After each load the script looks whether it can read the frame and finds our page there. If not, it says in the panel "This cannot be shown here" with "Open it in the whole window", and when signed out "You are signed out. Sign in, then look whether the last press was done." Tests on the staff transport, not only on the demo.

6. **Half-typed answers are lost by Esc, Close or the next row.** Only the record form asks before leaving (`beforeunload`, SC:1755). A question of a button, an engine's form and the ticked rows' answers do not, and taking the frame element away asks nobody at all. Beside a live list this happens much more easily than on a page. Esc pressed inside the frame never reaches the page, and there it already means "close the question" or "cancel the form".
   - **Cure:** the frame's script says whether something typed is unsent. Close, Esc and another row then ask "Discard what you typed?". Esc goes first to an open question, then to the form's Cancel, and only then shuts the panel; the script inside hands it over.

7. **The assistant loses its conversation on a page with a longer address.** The assistant sends the whole address, and the server takes at most 2,000 characters (assistant-endpoint.ts:478-512). Over that it finds no company: a question gets "I cannot tell which company this page is in", and after a reload `history` answers 409 and the browser forgets the conversation (assistant-panel.ts `restore`). List states and a record, encoded twice, reach that with a few filters or chosen columns. It also reads only `surface` from the address, so "change this one" does not know the record in the panel.
   - **Cure:** on an own page it sends the page, the company, and the list or record page and record that stand in the panel, not the address. Keep in `at.` only what differs from the part as stored. Test: a long address, a reload, the same conversation.

## Answers to the two questions

1. **`'self'` under the two headers: accepted, with fault 5.** I looked for anything same-origin that somebody else fills and found none that can hold or press a page of ours:
   - a company's drawing: `default-src 'none'`, no script, no form, sandboxed without our origin. What it navigates counts as cross-site, so it gets `'none'` (drawings.ts:28, 300);
   - uploaded files, papers and statements: `default-src 'none'; sandbox; frame-ancestors 'none'` (document-http.ts:76);
   - the assistant's answers: `textContent` only; names and texts of a company are escaped;
   - sign-in, approvals with a passkey, customer links, card page and map stand on other hosts, each with its own `frame-ancestors`; they stay as they are.
   - Another site cannot steer our inner frame either: the request is then cross-site. No X-Frame-Options and no service worker is set in the repository; a proxy in front must not add the first (one line for the installer).
   - Left over: a click in a drawing inside the panel moves the whole window (`allow-top-navigation-by-user-activation`). That is as today; say it.
   - *The other way* (the server gives the record as a piece and the script puts it in) is not better for the panel. The record page's script is 2,300 lines written for one document with fixed names (`surface-content`, `page-title`, `record-task-region`, `surface-record-form`), and all of it would need fault 2's cure, for every kind of question. Pieces for the lists, a frame for the record: right.
2. **`ownPages` beside `firstPages`: agreed.** Stored bytes stay, the new reader number makes an older program refuse, and "one first page for each role" is asked over both.

## Take along (small; each with a named test)
- **Place = the part's spelling, not its number.** After a reorder `at.2` would put the filter of "Jobs, late" on "Jobs, waiting". `state-follows-its-part`
- **The newest reading wins.** A filter pressed while an older reading is on its way must not be overwritten (the map does it with `generation`, SC:1565). `newest-reading-wins`
- **One part that fails** keeps what it showed with a line of its own; it does not vanish, and the rest is new. `one-part-failed-the-rest-stands`
- **Signed out while working.** Only a real navigation, or a request marked `x-rain-fragment`, counts as activity (pilot-composition-root.ts:291). Thirty minutes of filters and tiles by script end the session. Mark what a person pressed; never the reading after it. `filters-keep-the-session`
- **Back.** Each step in the frame is an entry of the window's history: after five rows, Back walks through old questions. A new frame element for each record, and the address replaced; on a phone Back shuts the panel. `back-leaves-in-one-press`
- **Other places that name `firstPages`** need `ownPages`: `firstPageSources`, `firstPageProblem`, role-reads.ts:374, link-start.ts:39 and 186, normalize.ts:771, projections.ts:1417 and 2861, upgrade-replay.ts:135 (`page <id>`), merge-points-at.test.ts:407. `every-page-list-knows-own-pages`
- **The menu** must ask which roles a person holds on every page of a company with own pages. Say for which company, ask once in the snapshot, and nothing where there are none. `menu-asks-only-with-own-pages`
- **In a frame** leave away also the assistant (it shares the tab's memory and would ask twice), the tour, the clock and the menu's counts, but keep `data-principal`: light or dark and Display are remembered by it (SC:14, 2281). `framed-page-is-bare`
- **"New" buttons:** say where they open. The panel is the natural place, and the new record is then in the list. `new-record-from-the-page`
- **The assistant's own changes** should also cause a reading again. `chat-change-shows-on-the-page`
- **Outside pages, two locks.** Keep `outsidePageProblem` and `outsidePartChoices` as they are beside `partsFor`, and let the test write the three outside kinds out by hand, not from the table: one wrong "yes" then opens nothing. Keep 16 parts and 4,000 characters there. `outside-kinds-by-name`
- **Speed.** Give a number. Today's list page is pinned at 35 statements (test/performance/page-budgets.ts); eight parts will not fit in that, so say "time" and give the page a pinned line of its own. Measure the fullest page too (4 lists, 4 charts, 4 tiles) and one press with its reading. Charts are read after the snapshot today (`withReportCharts`, SR:19497), and a list's own code must not finish the shared snapshot. `own-pages-speed`
- **Scored cases with a scripted model** are in the brief and not in the design. `own-page-by-talking`

## What is right
- No page, type or trade is named; a company makes, changes and takes off a page by hand and by talking. The kind stays on the closed list (staff-review-kinds.ts:170).
- Nothing is drawn twice: lists by the list's code, tiles and charts by the first page's, the record by its own address.
- A page is no right. Each part asks for itself as today (`shownPart`: withheld fields, views and sums), and "not available" reads the same as "does not exist".
- The shared list keeps OUTSIDE-1's three spellings exactly (`page <id>`, `cards <view>`, `table <view>`); `card` and `cards` cannot be mixed up. Fields and limits agree with outside-page-schema.ts at 5111428f34. Nothing in that branch signs a part yet, so "byte for byte" was checked for the stored fields and spellings only.
- Taking away a list, view, role or page that is still shown is refused in words; undo and two people at once are as today.
- The "done when" test is the one the brief asks, in a real browser (`clicksOn` starts Chromium).
- What a sent link opens is asked again with the reader's rights. It can open a form with values in it, as today, but never press.

## Not read
The compiler's projections beyond the lines named, the report and chart engine, the map and timeline pages in depth, OUTSIDE-1's drawing code, the proxy settings of an installation. No speed was measured and no browser was tried. What browsers do with history, Esc and refused frames is from their rules, not from a run.
