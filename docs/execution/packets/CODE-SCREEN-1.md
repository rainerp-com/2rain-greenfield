# CODE-SCREEN-1 — a company's own drawing of its rows, with links, that can change nothing

Status: BUILDING (code final again; waits for the read of the difference)
CI tier: pending full
Branch `packet/CODE-SCREEN-1` from `packet/BATCH-281` 8bd1e88282, with contract(COMPANY-CODE) 2 of CODE-READ-1 (b58b6cdb03) merged. No migration, role, permission, grant or dependency. **RULE ZERO, the test.** Which blocks make this? A saved view of a list, and the logic block (`saveLogicBlock`) widened to say which view it draws. Can a company build the same in Customize without us? Yes: by clicking (`drawing-clicks.test.ts`, on a type it made itself) or with the assistant. We ship none, and a test holds that.

## Questions for the owner
1. ANSWERED (ruling 38): the DAY of the last approval is for everyone who sees a drawing; the approver's NAME only for those who may open Customize. The page beside the drawing says the day; no name is read there, and none was added to Customize.
2. **Scripts in the browser: not here; the reviewer's advice and mine is no.** They would add zoom, dragging, a clock, live answers. Data could leave by a request, the address of the frame or window, a new window, a link the script presses, name lookups (preconnect, WebRTC), a message to the page, the clipboard, timing. An address of its own, `default-src 'none'`, no navigation and no popups stop most; name lookups and WebRTC are not fully stopped in every browser. Zoom, full screen and reloading can come from the platform, for every drawing.
3. To tell him: drawings show in the local demo only. In the real sign-in the table stands there until a company's programs run in a process without logins (ADR-0096, 10).

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| Logic block, `saveLogicBlock` | WIDENED (`draws`, output kind `picture`) | same code, form, examples, versions, approval |
| Saved view, first page | left; a drawn view is drawn there | rows, filters and rights stay the list's own; taking the drawing off leaves the table |
| Board, calendar, map | left | drawn by us from fixed parts |
| Company rule, workflow body | left | they answer or act |
| `removeCompanyRule` | WIDENED | takes a drawing off too; no second member |

## What is built
- `draws`: list, view, which column fills which value, the word for "not shown", height. The program gets `rows` (each with its `record`) and the company's day; it gives back a TREE. `drawing-start.ts` begins a working drawing for any list; the assistant writes the same member, after the general blocks; the form, the approver's words, changing and taking off.
- On the list page, in a frame; as a table by one press; over the whole window for a wall (reads itself again every 2 minutes); on a role's first page (two at most, a third is a link). "See it with your own records" before anybody says yes, for who may open Customize.
- Order, always: a place, the view's rows in one snapshot as the person looking, closed, the program twice, checked, written. Read by the list's own pages, so a list without a CSV (every list a company makes) can be drawn.

## The four lists (`canonical-model/src/picture.ts`; everything else refuses the whole drawing)
1. **Parts and what may stand in them.** In a line: text span strong em small sub sup br svg. On a page: those and div section p h1-h4 ul ol dl table figure hr. div section li dd th td figure(+figcaption) hold a page; p h1-h4 dt figcaption caption span strong em small sub sup hold a line; ul ol: li; dl: dt dd; table: caption thead tbody tfoot, then tr, then th td; svg g: g path rect circle ellipse line polyline polygon text; text tspan: text, tspan. A link is no part: any part but ul ol dl table thead tbody tfoot tr br hr tspan may name a `record`; links do not nest.
2. **Attributes.** aria-label lang role(img group list listitem presentation); th td: colspan rowspan; svg: width height x y dx dy x1 y1 x2 y2 cx cy r rx ry viewBox preserveAspectRatio points d transform.
3. **Styles.** 131 layout, colour and text properties (`PICTURE_PROPERTIES`; no content, filter, blend, animation, cursor). A value is taken apart into numbers with a known unit, hex colours, listed words and listed functions and written anew; no quote, `url`, `var`, `@`, `\`, `:` or `;` can stand in it. Movement at most 2 s. Selectors are the platform's: a class, on hover, dark, narrow, wide, print.
4. **Policy, whole.** `default-src 'none'; style-src 'sha256-…'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-top-navigation-by-user-activation`, `nosniff`, `no-store`, `no-referrer`. Only a page that holds a drawing gets `frame-src 'self'`.

**Limits:** 500 rows, 5,000 parts, 32 deep, 200 rules, 256 KB from the program, 400 KB sent, heap, instructions and time of `COMPANY_CODE_LIMITS`; 1 place a customer, 4 a server. Over one: a sentence, never a part.

## Security read of 04a2b04c3: REVISE (origin/claude/review-CODE-SCREEN-1, f4edec10c); cures as written, but for what is named
| Point | Built |
|---|---|
| 1 frame as the whole window | answered only for `iframe` and `same-origin`, else the list; sandbox in the policy too; the line above and below inside |
| 2 what is parsed | the lists; 1,000 made-up trees read by a real browser are the trees that were given (`drawing.spec.ts`) |
| 3 line, height, paper | the fixed words, in sight while scrolling; height out of a list in the design; NOT built: sheets for paper. A drawing does not print and says so; the table prints |
| 4 what is worked out | "Only your own records"; "not shown" is a state of its own; what cannot do without a hidden value is the table; words for a place without a row |
| 5 nothing dropped in silence | anything outside a list refuses the whole; a link nobody was handed is left off; the platform names every link by its record |
| 6 one contract | its limits, words and order; the program's digest in the address. `runCompanyCode` came after b58b6cdb03: at the join `drawing-run.ts` passes through it, and with it the one ceiling of memory |
| 7 real rows and copies | the model gets the program and columns, never a row or a picture; an ID in a design is refused |
| 8 nothing shipped | `drawings-not-shipped.test.ts`, with a planted one |

## Code review of b4753ea90: REVISE (origin/claude/review-CODE-SCREEN-1-code, 9cc302629); three cures as written
| Point | Built |
|---|---|
| 1 a hidden link was told as a name | what the reader writes in its place (`NOT_VISIBLE_TO_YOU`) is "not shown"; without a word for it, the table. Control `drawing-hidden-link`; on PostgreSQL a visit to somebody else's job |
| 2 a drawing could stop an upgrade | `drawing-draft.ts` asks whether it fits, and whether the view has another, when it is DRAFTED; applying copies. `draws` binds nothing in an upgrade; idle, with the reason beside its name in Customize. Its examples refuse no release (`releaseLogicBlockIssues`); drafting and approval prove them as before |
| 2, ruling 37 | the columns of a list nobody arranged stand in the change (`arranged`). A test found one more stop: our next version arranges that list itself, and the same column IDs were a collision; the list now keeps its own |
| 3 one failed look took every list down | `drawingOfView`: any failure is "no drawing", with one line in the log (list and kind of error). The day is read in the server, of drawings alone; an unreadable change leaves out its day |
| Filed, taken | a draft whose list lost the column says "does not fit"; at most 100 cells wide or high, 1,000 grid lines, shadows of 200; invisible marks and line separators are taken out (the two joiners stay: Persian and Hindi need them) |

## Open slices
Sheets for paper; a menu entry for a view; a record part (RECORD-PARTS-1), beside a report, and rows of a source or own query (SMART-LIST-1, CODE-READ-1): each needs its lane's code joined first. The question fields of a query come with it.

## Gates
Node 22.22.2 for PostgreSQL files and controls; PostgreSQL 16 here (en_US.utf8). Typecheck of the whole tree, eslint and prettier on touched files, `regen-shared --check`, boundaries: clean.
- Own tests: unit `picture` 9, `drawing-block` 8, `drawing-frame` 7, `drawing-upgrade` 5 (new); architecture `drawings-not-shipped` 3; browser `drawing.spec.ts` 2 (Chromium); PostgreSQL `drawing-clicks` 1 (all by clicking, a made-up type), `drawing-rights` 1 (hidden values, own records, two companies, 501 rows, first page).
- 374 unit files that touch these modules, all compiler, integration and agent files, all architecture files. Red, and red on the untouched base too: `link-start` (declareClockStart), `customization-two-stage-draft` (stage 1 is 16,596 B in both), `learn-tour` (a button of document-editor), three tests that need Docker, and the matrix lock. Four lease tests that need a user who is not root were not repeated on the base: 417, 425, 426 and 429 of the architecture run.
- After the review's cures, again: typecheck, eslint, prettier, `regen-shared`, boundaries, all manifests; 169 unit files that touch what changed and all architecture files (red only what the line above names); the browser file; `drawing-clicks` (now also a list of ours without columns), `drawing-rights` (now also a look that fails), and the first five files of the next line; all 11 controls and five older ones on what moved.
- PostgreSQL files next door, green: `logic-block-customize`, `-record`, `-release`, `company-rule-press`, `first-page-clicks`; before the cures also `linked-views-clicks`. NOT run: the other PostgreSQL files and the composed browser journeys of Customize.
- Controls (`CODE-SCREEN-1.expected-red.json`), all 11 red for the declared reason and restored: `drawing-parts-closed`, `-attributes-closed`, `-style-functions`, `-link-handed-only`, `-frame-ours-alone`, `-frame-policy`, `-hidden-value`, `-hidden-link`, `-needs-what-is-hidden`, `-no-record-id`, `-only-own-said` (PostgreSQL). Four of SANDBOXED-LOGIC-1 and -2 point at the moved text again, red and restored.
- Measured here: 50 rows 0.4 s and 28 KB sent, 500 rows 0.5 s and 273 KB. Not measured on a phone.

## Edits outside the topic
The closed list of files that write markup (`surface-runtime-seam.ts`) and the test against inline styles name `drawings.ts`, each with its reason. `company-rule-pins.json`: the assistant's schema and words alone. `decisions/CODE-READ-1.json` is that lane's to replace.

## Filed
- Not taken from the review: the day is that of the last approved change, also when it is not live; with several companies `today` is the first one's; columns or height alone are not announced as "changed"; a shape may say one record and open another (the platform names it in `title`); a change set would title taking off a drawing "Takes off a company rule"; four slow companies fill the four places.
- In the local demo the acting person is a `SameSite=Strict` cookie, and a press inside the frame counts as from another site: a record opened from a drawing may open as "Buyer". The real sign-in uses `Lax`.
- `drawing`, `drawingDraft`, `program` are new address words: lines under `general` when packet/BLOCKS-ONLY-1 is joined.
- Browsers tried: Chromium only; Firefox and Safari are not on this machine.
- CODE-READ-1 edits the same places of `logic-block.ts`, the runtime, form and approver's words: 15 files to join by hand.

## Test it yourself
1. Local demo, Customize, "Lists, views and boards", "Draw a view your own way": choose a list, "Start a drawing", "Run examples", "Draft drawing", "See it with your own records". Approve and activate.
2. Open the list: cards, each opens its record. "Show as a table", "Fill the screen". Search: the drawing narrows as well.
3. In the code, change a tag to `script` and run the examples: it is refused by name.
