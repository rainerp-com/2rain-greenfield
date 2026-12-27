# CODE-SCREEN-1 — a company's own drawing of its rows, with links, that can change nothing

Status: BUILDING
CI tier: pending full
Branch `packet/CODE-SCREEN-1` from `packet/BATCH-281` 8bd1e88282. No new role, permission, grant or migration.
**RULE ZERO, the test.** Which blocks make this? A saved view of a list, and the logic block (`saveLogicBlock`) widened to say which view it draws. Can a company build the same in Customize without us? Yes: with the calculation form or the assistant. We ship no drawing.

## What exists
- Rows of a view in ONE statement, as the person looking, whole or refused: `exportDeclaredList` (`apps/web/src/surface-runtime.ts:11895`), with hidden fields taken out first (`withheld-fields.ts`, `viewServes`). A drawing gets exactly these rows.
- The sandbox, without any host call: `logic-block-isolate-worker.ts`; two equal runs, budgets, places: `logic-block-runtime.ts`; examples at drafting, approval and release: `logic-block-verification.ts`, `releaseLogicBlockIssues`.
- Places where a saved view stands already: its list's page, a role's first page (`first-page.ts`, part `list` with `view`), count cards.

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| Logic block, `saveLogicBlock` | WIDENED (`draws`) | same code, form, examples, versions, approval; new is one output kind, `picture` |
| Saved view, `saveListView` | left, it is what is drawn | its rows, filters and rights stay the list's own; taking the drawing off leaves the table |
| Board, calendar, map | left | drawn by us from fixed parts; a company cannot give them a shape |
| Company rule, workflow body | left | they answer or act; a drawing does neither |
| `removeCompanyRule` | widened with CODE-READ-1 | takes a program off; no second member |
| First page, record part, report | read it (slices 3, 4) | a view stands there; a drawn view is drawn there |

## The contract
`draws` on a logic block: the list, the saved view (or all rows), and which column fills which value, by the list's own columns: text as the list shows it, whole numbers with their places, days, yes or no. Every row also has `record`, its ID. The program is given `rows`, `today` (the company's day) and `notShown` (names of columns kept from this person; their values are empty). Its one output is a picture.
**A picture is a TREE, not text**: `{ tag, class?, style?, attributes?, record?, children }`, plus `rules` for classes (hover, dark, narrow, wide, print). HTML, CSS and SVG of free design, but no markup is ever parsed: a customer's name is always text, so nothing can break out of it. The platform walks the tree against closed lists of tags, attributes, properties and value functions, writes the HTML itself, and lists what it dropped.
Shown in a frame at an address of the same list page (`drawing=frame`), so company, filters, search and rights are the list's.

## Threats, and what stops each
| Threat | What stops it |
|---|---|
| A picture, font or style that calls out | no tag or attribute that loads; no `url`, `image`, `src`, `@`, `\` in a value; and the frame's policy `default-src 'none'`, its one style sheet allowed by hash |
| An address with data in it | the program never gives an address: `record` is an ID, looked up among the rows given, else dropped; the platform writes the address |
| Markup through a customer's name | no parser; every text is escaped by the platform |
| A drawing that imitates the sign-in | no input, form, button; the platform's line OUTSIDE the frame on every page, wall and paper: the company's own drawing, and who changed it last |
| It covers or reaches the page around it | a frame with `sandbox` (no script, no form, no popup, an origin of its own); a link goes to the whole window only by a person's press |
| A record of another company, or one not readable | the rows come from the list's one read as that person; the record's page asks again |
| Hidden values | taken out before the program; `notShown` names the column, never a value or a count; a view that goes by one is not offered |
| Never ends, or 50 MB | instruction, memory, time, row, node, depth and byte limits; refused in words, never cut |
| A frame in the frame | no such tag; `frame-src` is none inside |
| The wrong reader of a kept answer | nothing is kept; `no-store` |
| Another code runs than was approved | exists: the stored program must be what the shown code compiles to |

## Doors that change
`logic-block.ts` (`draws`, port `picture`); new `picture.ts` (the closed lists and the rebuilding, pure); the isolate (limits by kind, deeper output, the tag helper); `saveLogicBlock` apply, approver's words, form, assistant's guidance; the list page (frame, "Show as a table", wall) and `app-server.ts`: ONLY a page that shows a drawing gets `frame-src 'self'`, only the frame's own answer `frame-ancestors 'self'`. `saveLogicBlock` is in `STAFF_KINDS_NEVER_OPENED`, so it stays closed in the real sign-in. An older server shows the table.

## Slices
1. The picture: lists, rebuilding, program, examples (pure). 2. The view drawn on its list page, as a table by one click, on a wall, on paper; loading, nothing to show, failed; Customize and the approver. 3. First page; a menu entry for a view. 4. The assistant; real rows before asking for approval. 5. Record part, beside a report, rows of a source or own query: when RECORD-PARTS-1, SMART-LIST-1 and CODE-READ-1 have landed.

## Figures by hand
A yard of 4 machines: 2 free, 1 out, 1 in repair: four shapes, four links. Who may not see repairs: three, and no gap that tells.

## Scripts in the browser: NOT here, the owner's next question
They would add: zoom, drag to look, a clock, live answers without a new page. Ways data could leave: a request (fetch, socket, beacon, picture, font, form, worker), changing the address of the frame or the window, opening a window, a link pressed by the script, name lookups (preconnect, WebRTC), a message to the page around it, the clipboard, timing that another tab reads. What would stop it: an address of its own that holds no session, the same `default-src 'none'`, no top navigation at all (the platform follows links itself, by a message holding only a row's number), no popups. Name lookups and WebRTC are NOT fully stopped by a policy in every browser: that rest is the risk to decide on.

## Asked
1. The SECURITY read of this design. 2. No change of another lane's contract is needed.
