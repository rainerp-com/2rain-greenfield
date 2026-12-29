# PAGES-1 — a company's own pages where people see and act

Status: BUILT
CI tier: pull request
Branch `packet/PAGES-1` from `packet/BATCH-286` d13877511. Design and the reader's seven cures: `docs/design-notes/PAGES-1.md`. No migration (0460 is not used), role, right, table grant or dependency.

**GRANTS FOR THE OWNER: none.** No function gets a new login. Two headers of our own pages change (accepted by the reader): a record page asked for by a frame of our own site may stand in it (`frame-ancestors 'self'` under `sec-fetch-dest: iframe` and `sec-fetch-site: same-origin`, else `'none'` as before), and a company's own page may hold such a frame (`frame-src 'self'`). For whoever installs: a proxy in front must not add `X-Frame-Options`.
**RULE ZERO.** Which blocks make this? Lists, saved views, reports, record pages and their buttons, on the first page's block, widened. Can a company build the same in Customize without us? Yes, by hand and by talking. We ship no page.

## What a company gets
- **Any number of pages** (64): a name, its place in the menu, the roles that see it, and for which of them it opens first. On it, in its own order (12 parts): texts, number tiles, charts, whole lists (4), "new" buttons, buttons to other pages. Old first pages of roles are drawn as before, to the byte.
- **A tile or a bar pressed** filters the lists of that page and says by what, with "Show all"; pressed again it lets go. A row opens in **a panel at the side**: the record's own page, its parts and buttons. On a phone it is the whole screen.
- **After any press** tiles, bars and lists are read again. Filter, page, ticks, place and keyboard stay. A question is asked in the panel.
- **Customize**: "A page of your own, or the first of a role" (`declareFirstPage`, widened), by hand and by talking. Closed in the real sign-in, as it was.

## How
- The list is its own page asked for as a piece; the record is its own page in a frame. Nothing is drawn twice. `apps/web/src/own-page.ts` gives a piece its place: every id, `for`, `form` and `#` inside it, and the address of each form. The list's own page keeps its bytes; the first heading of a piece becomes a second one.
- **The list block is widened by one choice**: `is=<field>~<value>`, only rows where a shown column has this stage or choice. A company's own lists have no filters, so a bar had nothing to set. It works on the list's own page too, and a column that is kept from somebody narrows nothing.
- `ownPages` stands beside `firstPages`, surface reader 294 (provisional; 291 is taken in BATCH-286).
- **One list of parts, one form** for OUTSIDE-1: `canonical-model/src/page-parts.ts` (kinds, readers, spelling) and `customization/src/page-form.ts` (its limits are given to it). What OUTSIDE-1 changes stands in the design, section 4.

## Done when
`test/postgres/own-pages-talk.test.ts`: over a made-up type a page is made by talking to a scripted model, changed three times, five rows are acted on without leaving it, and it is taken off by hand. In a real browser.

## The cures and what was taken along, by test
| Point | Test |
|---|---|
| 1 answers, not "done"; a run in parts; a file; two quick presses | `own-pages-clicks`: "a press that goes on in parts", "a file", "two quick presses"; row button and ticked rows in `own-pages-talk`; a value typed in a row in "new-record-from-the-page" |
| 2 one list twice, ticks in both | `own-pages`: "one list twice on a page"; `own-pages-talk`: "five rows"; `own-page-drawn` |
| 3 one company | `own-pages`: "one company for the whole page" |
| 4 `late` read byte for byte | `own-page`: "a stored first page with the older Late" |
| 5 frames, also behind the sign-in | `own-pages`: "framed-page-is-bare", "what does not belong", "one directive", "behind the sign-in"; `own-pages-clicks`: "signed out, or refused" |
| 6 unsent words, Esc in turn | `own-pages-clicks`: "what is typed is asked about", "by keyboard" |
| 7 the assistant, a long address, a reload | `own-pages-clicks`: "the assistant and the record take turns" |
| Along | `newest-reading-wins`, `filters-keep-the-session`, `one-part-failed-the-rest-stands`, `back-leaves-in-one-press`, `new-record-from-the-page`, `chat-change-shows-on-the-page`, `outside-kinds-by-name`, `own-pages-speed`, `own-page-by-talking`; place = spelling and every list that names pages: `own-page`, `merge-points-at` |

## The code read's cures (REVISE at b5ff9de8b)
| Point | Now | Test |
|---|---|---|
| 1 words over a list that is not narrowed | state, words, address and links of a list come from what this person sees of it; a view that is not there leaves the list as the page has it | `own-pages`: "a person who may not see the field", with a control |
| 1 again, by a second company | records all companies share are asked about in every company of the person, as their list and the query door ask (`companiesOfList`), also for a drawing on a first page | `own-pages`: "nor is one who may not see it in another company", with a control |
| 2 a search that found the one record | on a page it shows the one row; its own page opens it as before | `own-pages`: "a list that finds the one exact record" |
| 3 a bar and its list | pressed, the list shows all records, not a view's; no link and one line that says why where the list holds other records, void papers, lines, several currencies, or cannot be kept to it. A report's own questions are never answered on a page, so they cut nothing | `own-pages`: "the list shows what the bar counted"; `own-page-drawn` |
| Small 1 to 3 | every reading asks for the newest wanted lists; "The answer to the last press did not arrive. Look whether it was done."; a press nobody waits for is read after 3 and 15 seconds | `own-pages-clicks`: "a filter pressed", "an answer that is lost", "on a phone" |
| Small 6, 7 | `//` at the head becomes `/`; a step that asks once more still counts as typed, also when answered in place; bars and tiles speak only of lists that stand on the page | `own-page-drawn`; `own-pages-clicks`: "a step that asks once more" |

**Small 5 is left as it is:** ticks stay after a press. The page does not judge whether a press was done, and after a refusal they are needed; the question names each row. A list says "Priority: not shown for your role" on a page as it does on its own; that line is not new.
**Older places, only listed:** they ask what is hidden in ONE company whatever the type, so a record all companies share is judged by that company alone. `postgres-provider`: `pick-sheet-read` 313, `document-linked-names` 162, `document-linked-sources` 500, `document-attachments` 1636, `company-query-read` 460, `workflow-answers` 423 and 425, and `document-email` and `send-paper` through `mayReadAddress`. `runtime`: `engine-rests` 189, `company-budget-rows` 58, `semantic-query-gateway` (`#dependentAsRead`, `previewListFigures`). Found by reading; not tried whether each can meet a shared type.

## Speed (10,000 records, this sandbox; middle of five)
| Page | Time | Statements |
|---|---|---|
| The list's own page today | 2,668 ms | 128 |
| Own page: 4 tiles, 2 charts, 2 lists | 324 ms | 157, pinned |
| The fullest page: 4 tiles, 4 charts, 4 lists | 409 ms | 285, pinned |

The reading after a press is the same reading. No budget of an existing page was raised.
**Found, not changed:** the list's own page reads every record of the list to prove that its company may be opened (`resolveWorkspaceEntry`, `workspaceList` over the authorization list): about 2.2 s of its 2.4 s here. A piece does not ask it again, because its page has proved the company. A map asks for one row instead; a list could do the same.

## Controls (`test/evidence/PAGES-1.expected-red.json`, 8)
All eight went red for their declared reason and green again, each in a tree of its own: a page without a role of it; a list that rests on a hidden field; the words of a hidden field, in this company and by another; a state of another company; a record of another company; a frame of another site; a second press without a question.

## Gates (cloud sandbox, Node 22.22.2, PostgreSQL 16, the machine's Chromium)
- PostgreSQL and clicks, on the last code: `own-pages` 20, `own-pages-clicks` 19, `own-pages-talk` 3, `own-pages-speed` 1 (same statements), `first-page` 11, `first-page-clicks` 5, `find-anything` 23. `drawing-beside-screens` 5. None red. `own-pages-talk`, `first-page-clicks` and `find-anything` ran before the last cure (second company).
- Unit: `own-page` 17, `own-page-drawn` 12, and 47 more files that read change kinds, readers, lists or pages: green. `company-rule-pins.json` is derived again: for customer B only the form, schema and words of `declareFirstPage` moved (compared kind by kind with the base).
- Clean: typecheck, eslint and prettier on touched files, `regen-shared --check`, `check-expected-red.sh`. Architecture: 18 files, but for the two below; the new general lines stand in `general-blocks.baseline.json` with their tests.
- **Red on the base too, not ours:** `link-set-later` 7 (the order of a list of files); `company-rule` (prompt and offers were stale there; now pinned from this tree); types in `workflow-record-created-approval.test.ts` 665 and 666; `page-budget` (home 58 over 52, stock by item 79 over 76, the same figures on the base); `assistant-panel.composed-application.spec.ts:463` (times out the same way there; the other test of that file is green).
- **For the orchestrator, they need a real Docker:** `repository-hygiene` 10 ("matrix lock and legacy-process waits"); `dependency-boundaries` 17, 18, 19 ("matrix pre-lock guard ...", "matrix refuses to start ...").
- **Not checked:** the full run, the pairs of parts (`part-pairs-1` to `-10`), the other browser specs of `apps/web/test/browser`, other browsers than Chromium, a screen reader by ear.

## Limits
- A drawing on a page: two at most, a further one stands as its table; its links move the whole window, as today. A list's "Edit rows" works on the page; its CSV, its archive of files and links to other lists open the whole window.
- Without a script the page shows all of it; its links and forms open the list's or record's own page.
- The menu names pages by the roles held in the company chosen last; the page itself asks again for its own. Charts are read after the page's snapshot, as on first pages, so a bar can be a moment newer than the list beside it. After a file the next press asks "The last press is not finished" once: nobody is told that a file arrived. Left out: dragging parts, widths, pages that refresh by themselves, two records side by side, a remembered filter.

## Test it yourself (ten minutes)
1. Customize, "A page of your own": New page, a name, tick your role twice (sees it, begins with it), Text 1, a number, a report with bars, a list. Draft, Approve, Activate now.
2. Open `/`. Press a bar, then a row, then a button beside a row. Watch the tiles.
3. Tick two rows and press the button under the list. Then Back: one press leaves.
4. The same on a phone. Then send the address to somebody without the role.
