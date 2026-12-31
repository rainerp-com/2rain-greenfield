# PAGES-1 — a company's own pages where people see and act

Status: DESIGN, read 29 December 2026 (REVISE; the cures stand in section 11, all taken)
Branch `packet/PAGES-1` from `packet/BATCH-286` d13877511. No migration (0460 is not used), role, right, table grant or dependency.

**GRANTS FOR THE OWNER: none.** No function gets a new login. One header changes, read section 6: a page of ours may stand in a frame of our own site.
**RULE ZERO.** Which blocks make this? Lists, saved views, reports, record pages and their buttons, put on a page by the first page's block, widened. Can a company build the same in Customize without us? Yes: by hand and by talking. We ship no page.

## 1. What is widened, and why nothing new
`declareFirstPage` (form, assistant, approver's words) and its reader are widened. The change kind keeps its stored name; people read "A page of your own". Stored first pages keep their bytes and are drawn as today. No second page block is made.

## 2. What a person reads and presses
- **In the menu**: the page by its name, in the group the company chose, or not in the menu. A role's first page opens at `/`.
- **On the page**, in the company's order: words, number tiles, charts, whole lists (search, filters, views, pages, buttons beside rows, ticks: what the list's own page has), "new" buttons, links to other pages.
- **A tile pressed** puts the lists of the same list on this page into the tile's view. **A bar pressed** sets the filter of its value in the lists over the same records, where the list has that filter. What is filtered is said above the list with "Show all". A tile or bar that no list here can follow opens its list or its report as today.
- **A row pressed** opens the record in the panel at the side: its own page, with its arranged parts and buttons. Ctrl or the middle button opens it in a tab, as every link does.
- **A button beside a row or on ticked rows** is sent into the panel. It asks: the panel shows the question. It is done: the panel says so.
- **After any press** tiles, charts and lists are read again. Filter, page, ticked rows still in the list, keyboard place and scroll stay.
- **On a phone** the panel is the whole screen with "Back to the page". Esc or Close shuts it; the keyboard returns to the row.
- **The assistant** stands on that side too. One of them is there at a time: opening one folds the other. Neither loses anything; its button brings it back.

## 3. How: nothing is drawn twice
| Part | Drawn by |
|---|---|
| List | the list page's own code, asked for this list's address and given back without the menu around it |
| Tile, chart, button | `shownPart`, `withReportCharts` of the first page |
| Panel | a frame with the record's own address. The same code, scripts, questions and refusals; a page asked for by a frame of ours leaves the menu and top bar away |

- The address holds all: `/?own=<page>&company=..&at.<place>=<state of that list>&show=<address of the record>`. Links and forms inside a list keep the addresses of the list's own page, so without a script they open that page. The pinned script sends them to the page instead.
- `at.` is read only when it names the list that stands at that place; `show` only when it names a record page of the release. Everything else in them is ignored. An address opened by somebody else asks everything again with that person's rights.
- After a press the script reads the page's address again and changes the parts by their place. The server says "done" by where the frame ended, never the script by itself.

## 4. ONE LIST OF PARTS, ONE FORM (with OUTSIDE-1)
`packages/canonical-model/src/page-parts.ts` holds every kind of part once: its fields, for whom it may be used, and its one spelling (`pagePartKey`).

| Kind | Fields | staff | everyone | signed-in customer |
|---|---|---|---|---|
| `words` | `text` | yes | yes | yes |
| `page` | `pageId` | yes | yes | yes |
| `card` | `surface`, `view?`, `sumField?` | yes | no | no |
| `list` | `surface`, `view?` | yes | no | no |
| `report` | `surface` | yes | no | no |
| `create` | `surface` | yes | no | no |
| `records` | `viewId`, `as` | no | yes | yes |

- `staffPartSchema` and `outsidePartSchema` give the schema for a page's readers; the compiler refuses another kind. The form and the assistant offer only what is for that reader.
- Spelling: `card`, `list`, `report`, `create` as `firstPagePartKey` writes them today; `page <id>`; `records` as `cards <view>` / `table <view>`, exactly as `outsidePartKey` does, because the outside door signs it. `words` has no spelling; the form places it as `text 1` to `text 8`.
- `packages/customization/src/page-form.ts` holds the form both use: name, texts, parts in order, and the way from the form's words to parts and back.

**PAGES-1 changes:** makes both files; `first-page.ts` takes its parts from them.
**OUTSIDE-1 changes, after this is accepted:** `outside-page-schema.ts` takes `outsidePartSchema(id)` and drops its own union; `outsidePartKey` becomes `pagePartKey`; `applyOutsidePage` and `outsidePageKind` use `page-form.ts`. Its stored bytes, spellings, address, audience and "opens first" stay as they are. A `page` part names a page of the same side only: staff pages lead to staff pages, outside pages to outside pages.
`records` is written into the list now with its schema, so OUTSIDE-1 adds no kind.

## 5. What is stored
One optional key beside `firstPages`: `ownPages`, a list (at most 64) of `{schemaVersion, pageId, title, roles (1 to 32), opensFirstFor? (some of these roles), menu? {group?}, parts (1 to 12)}`. A new reader number, so an older program refuses such a release. The change kind gets optional `page`, `title`, `roles`, `opensFirstFor`, `menu`, `texts`; with `roleKey` it is the old first page. A page's ID stays when it is renamed. Nothing is stored about who looked, filtered or chose.
- A role has one first page: an old one, or one page that opens first for it. Two is refused.
- One change is once-only as every change of Customize is. Two people changing the same page: the second reads "the design changed since", as today. Undo: the earlier release, or the change that takes the page off.

## 6. Rights and companies
- A page is no right. It is in the menu, and its address answers, only for a person who holds one of its roles in that company; for anybody else it is "Page not found", the same words as for a page that does not exist.
- Each part asks for itself, as its own page does. A part that is not theirs is not there, not by name, not in a number, not in a sum; the filter a tile sets says nothing the list does not.
- A second company of the same customer sees its own records on the page; another customer has no such page.
- **The frame.** Today no page of ours may stand in any frame. A page asked for by a frame of our own site (`sec-fetch-dest: iframe` and `sec-fetch-site: same-origin`; a missing header is a no) is answered with `frame-ancestors 'self'`. Every other request keeps `'none'`. No other site can hold a page, so no press can be stolen. Customize, sign-in and roles are not answered in a frame: they give a link that opens the whole window.
- A press is the same form with the same checks; the frame gives no second way to press.

## 7. Every refusal, in words
| When | Words |
|---|---|
| No name / name taken | "Give the page a name." / "There is a page “X” already. Change that one, or give this one another name." |
| No role, or one that is gone | "Choose who sees the page." / "Choose a listed role (x)." |
| Opens first for a role that does not see it | "“X” cannot open first for “Role”: that role does not see the page." |
| A role with two first pages | "“Role” opens “Y” first already. Change that page first." |
| A part not listed, or twice | "Choose a listed part (x)." / "Choose each part once." |
| A text empty, or placed nowhere | as OUTSIDE-1's form says it |
| Nothing changed | "“X” is exactly this already." |
| A change takes away what a page shows | "The page “X” shows “Y” in a way that would no longer be there. Take that part off the page first." |
| A role or a page that is still named | "The page “X” is for “Role”. Take the role off that page first." / "“X” has a button to this page. Take it off there first." |
| The record cannot be shown | the record page's own words, in the panel |
| The page cannot be read again after a press | "This page could not be read again. What you see is from before." with "Try again". The press itself is not repeated |

**When the design changes while somebody looks:** the next reading draws the new page; a place that holds another list now drops its old filter. A page that is gone says so and leaves the list or record as it was until then.

## 8. Limits and cost
Twelve parts, of them at most 4 lists and 4 charts; a further one is a link, as today. Eight texts of 4,000 characters. One reading of the page asks each part once, in one snapshot, one after the other; the menu's counts are read once, not for each list. Goal on 10,000 records: 4 tiles, 2 charts and 2 lists within the budget of today's list page, measured in `own-pages-speed.test.ts`; if the sum does not fit, tiles over the same list are counted in one question before anything is loosened. The assistant's first call stays under 16,384 bytes: the longer words of this kind are paid for in its own guidance.

## 9. Left out
Dragging parts, widths and columns of a page; pages for outside; a page that refreshes by itself; two records side by side; remembering a person's last filter; showing a drawing's rows in the panel (its links open the record's page, as today); without a script the page shows everything, but its links open the list's or record's own page.

## 10. Done when
`test/postgres/own-pages-clicks.test.ts`, on a made-up type no code names: a page made by talking, changed three times, five rows acted on by a person of a role without leaving it, by mouse, by keyboard and on a phone; the second company sees none of it; taken off again by hand.

## 11. Read of 29 December (REVISE at 03ef60422): the seven cures, taken
1. **Nobody judges "done".** The script in the frame tells the page "a press was sent" and "an answer stands", for a loaded page and for a replaced piece. After every answer the page is read again, once nothing runs any more. Another press before that is asked: "The last press is not finished", Wait or Go on anyway. Never a lock; for a file the page is read again after a short pause. A list asked for in the panel shuts the panel.
2. **A list stands at a place.** Every id, `for`, `form=` and `#` of its piece carries the place; each of its forms has the list's address; the place is the part's spelling. Display works on each list alone, again after each reading.
3. **One company for the page.** It is written into every part and into `show`; the state or record of another company is dropped. From `at.` only search, filters, view, order, page, columns, groups and archived are taken.
4. `late` is a kind of the shared list, stored only, offered to nobody, refused on an own page.
5. **In a frame** only record pages, forms and the answers to their presses are answered, GET and POST; everything else, and every link to another address, opens the whole window. The page that holds the panel gets `frame-src 'self'`, in one directive with the map's. After each load the script looks whether our page is there; else it says "This cannot be shown here", or that one is signed out, with a way on.
6. **Unsent answers** are asked about before Close, Esc or another row. Esc goes to an open question first, then to Cancel, then shuts the panel.
7. **The assistant** is sent the page, the company and the record in the panel, not the address.

Taken along, each with its test: the newest reading wins; one part that fails keeps what it showed; what a person pressed keeps the session, the reading after it does not; Back leaves in one press; the menu asks for roles only where there are own pages; a framed page is bare; "new" opens in the panel; a change by the assistant is read again.
