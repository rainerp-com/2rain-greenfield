YOUR ID: PAGES-1
A COMPANY'S OWN PAGES WHERE PEOPLE SEE AND ACT. DESIGN FIRST. Migration 0460 if any.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

STANDS TODAY: a role's first page of up to 12 parts: number, list, report with chart, "new" button (packages/canonical-model/src/first-page.ts); one page for each role; a list there shows five rows that open the record, without buttons. Record pages have parts an engine fills; rows have buttons (apps/web/src/page-look.ts). After a press on a first page one ends elsewhere. packet/OUTSIDE-1 builds pages for outsiders with its own part list (outside-page-schema.ts there): rights stay apart, but THERE MUST BE ONE LIST OF PARTS AND ONE FORM. Read that branch, propose the shared part list, and say what each side changes. Do not edit that branch.
BUILD: widen the first page into pages of the company's own.
- Any number, each with a name, its place in the menu and the roles that see it; the first page of a role is one of them. Old first pages stay as they are.
- Parts: number tiles, charts, lists, all from what the lists and reports give already; a tile or a bar pressed filters the lists of that page.
- **A panel at the side** shows the pressed record with its arranged parts and buttons, drawn by the same code as the record's page: nothing drawn twice. On a phone it is the whole screen, with a way back. Say what happens to an open assistant, which stands on that side.
- **After a press the list and the tiles are right at once**, and the person stands where they stood: filter, page, ticked rows, place on the screen. A press that asks something asks it in the panel.
- Works with keyboard and screen reader; a link to the page with its chosen record can be sent and gives nobody a right.
- What a person may not see is not on the page, not in a number and not in a sum.
- The assistant makes and changes such a page by talking (draft kind, and scored cases with a scripted model).
SPEED: a page of 4 tiles, 2 charts and 2 lists over 10,000 records in the budget of today's list page.
DONE WHEN: a company makes a page over a made-up type by talking, changes it three times, and a person of a role acts on five rows without leaving it. Clicked in a browser.

FROM THE SESSION THAT BUILDS THE OUTSIDE PAGES (packet/OUTSIDE-1): it agrees to one list of parts and one form. Your design keeps:
- Each part kind says for whom it may be used: staff, everyone, a signed-in customer. Form and assistant offer only those; the compiler refuses the rest.
- Outside, a record part names a view of "Show outside" (viewId), never a surface, list or saved view: two sources under one kind.
- No number tile, sum, chart or report outside for now; buttons and the side panel are staff only.
- `words` and `page` (a link to another page) are shared as they are.
- Each part has one stable spelling (`outsidePartKey`): the outside door signs a digest of each part.
- Address, audience and "opens first" stay on the outside page; role and menu place on yours. One part list does not need one page record.
That session reads your design and changes its own files after it is accepted.

FROM THE BUILDER OF THE OUTSIDE PAGES, on section 4 of your design (it fits; `ownPages` beside `firstPages`: agreed). Binding for you:
- The outside door signs a digest of the WHOLE stored part, `words` included. The shared schemas of `words`, `page` and `records` add no default, no optional key that gets filled and no other trimming than today. One test pins the stored bytes of these three kinds.
- Limits belong to the page, not to the shared list: `page-form.ts` is GIVEN them (yours 12 parts; an outside page 16 parts, 8 texts, 4,000 characters).
- Keep `everyone` and `customer` as two readers of `partsFor`; each outside page is read with its own audience.
- `page-parts.ts` imports nothing that reads `schemas.ts` back: such a ring broke the assistant's drafting without a type error. A test that loads each file alone holds it.
The independent read of your design is still running; go on with what it cannot change.

THE READ OF THE DESIGN: REVISE at 03ef60422 (29 December, 02:10Z). Full text: `git show origin/claude/review-PAGES-1-design`. The direction is right, the frame rule is ACCEPTED with cure 5, `ownPages` beside `firstPages` is agreed. Take all seven cures as written and all "take along" with their named tests; write them into the design in short words and build. NO second read of the design; the read of the code asks for each by its test. Order: cures 2 and 3 first (a list that can stand twice on a page, one company for the whole page), because the rest stands on them; then 1, 5, 6; then 4 and 7.
- Cure 2 changes the list's own code: its own page must draw byte for byte as today except for the ids and form addresses you name in the record.
- Cure 1: "Go on anyway" stays a question, never a lock.
- Speed: the page has a pinned line of its own; no budget of an existing page is raised.
Then CODE FINAL PAGES-1 when the gates of what you touched are green.


## THE CODE READ, 29 December: REVISE at b5ff9de8b, two cures of a line or two (claude/review-PAGES-1-code)
Your seven cures, rights, frames, escaping, stored design and rule zero hold. Do:
1. Words above a list that is not narrowed (`surface-runtime.ts` 19920 to 19945, 20268): in `listPiece`, after `listAsSeen`, work the state out again from what this person sees, and use it for the words, the address and the piece. A field, stage or choice that is kept from somebody is not named. Test: a tile's address sent to a person who may not see the field, on the PAGE.
2. A Find list says "could not be read" when it found the one exact record (3423 to 3443, 20266): a piece never answers with a redirect; it shows the one row. Test with an exact and a near search, and after a reload.
3. A bar that has filters of its own: the list shows the same records as the bar counted, or the bar does not filter and says why. Never 4 on the bar and 9 in the list. This one counts as a cure too.
4. The other small ones of the read, all: a filter pressed while a press is answered is kept; after a lost network the panel says "look whether it was done"; Back on a phone during a press leads to a later reading.
5. The surface reader number 291 is taken in BATCH-286 (SCAN-1's paper codes) and used by START-1: take 294, provisional.
Push CODE FINAL AGAIN PAGES-1; the same reader looks only at these.


## THE CURES ARE READ, 29 December: one line and one test left at 0f71c9a62 (claude/review-PAGES-1-code-2)
`listAsSeen` (`surface-runtime.ts` 19217, and the same value at 19401) asks what is hidden in the page's company only; the list and the query door ask over all the person's companies. Jon is Helper in North (does not see Credit) and Foreman in South: a sent page in South says "Credit: On hold. Show all" over 200 customers of a shared type. Cure: ask by the list's own rule, `query.legalEntityScope && company ? [company] : []`, as `launcherMetrics` does; a list over a source keeps the company. Test with `alsoHolds`, with `is` and with `view`. Look with git grep for every other place that asks what is hidden for ONE company over a type that all share, and name them in the record (cure those of this packet; the older ones only listed).
The two small remarks of the read, if they take minutes. Then push BUILT PAGES-1; I read the lines myself.
