# BOOKS-PARTS-1: the books come in parts that a company adds

Status: CODE FINAL (slices 1, 2 and 3)
CI tier: pull request
Branch `packet/BOOKS-PARTS-1` from 450f1bc32 (BATCH-288). Critical: rights, money acts. Design read at 08ef5b22f4 (REVISE, seven musts); code reads of slice 1 at 6c4751137b (REVISE, four musts) and ab3b3c09ef (REVISE, one must, two shoulds): all cured. Slices 1 and 3 are ACCEPTED at 6d55fb11a6, slice 2 at 15749a4f5b without musts; its shoulds 1 to 5 are in.

**For the owner:**
- Until the kind `declareEnginePart` is opened, a NEW company in the real sign-in has none of the 24 acts of the books: no books start, accounts, month close, bank or stock accounts. Today it has them all. Adding the buttons one by one is closed there too.
- A company set up before stands still in the real sign-in until the kind `declareEnginePart` is opened there, after a review of its own: its new version waits, it is not told why ("Keep these buttons" shows only without the real sign-in), and every other change in Customize is refused. That review shows it the refusal and its button, lets the set through that only keeps acts, and tests it with a signed-in owner.
- You asked for buttons, lists and tasks. A part can bring lists, but no part of the books does yet: lists for assets, months and own companies come with later lanes.

**New rights, logins, SQL functions, migrations: none.** The new kind `declareEnginePart` stays closed in the real sign-in (`staff-review-kinds.ts` names it among those that wait).

**RULE ZERO.** The hand-made company page of 24 Tasks is gone. Its acts are entries of the button block (`STEP_CATALOG`), its lists are lists over a source, its set is a saved design. A company places, words, orders, moves and takes off each in Customize, on its own record types.

## Try it yourself
1. New company: Customize, "Add a part, or take one off". Choose Bank and the page. It says what comes along ("Set books start", "Put account") before the yes. Publish: the buttons are under More on that page.
2. Take it off in the same place: it says what stays and what waits. Add it again: the open reconciliation is there.
3. To the assistant: "We have one bank account and two credit cards, no foreign money." It drafts Bank alone and says that cards come later.
4. "Books for a small shop" in the ready-made sets adds Books and Bank in one.

## How an engine declares a part (for every later lane)
`registerEnginePart` in `packages/canonical-model/src/engine-parts.ts`, called once in the engine's own module; `books-acts.ts` has six examples. Nothing else is changed for a new part, but for a source in `clock.due` (below). **One rule:** a page, statement or act that companies have already is lost to them once a part takes it in, unless the upgrade adds it to `placedThings` (or its button) in every design that has it.
| Field | What it says |
|---|---|
| `partId`, `label`, `about` | `<namespace>:part.<name>`, its name, one whole sentence what it is for |
| `acts` | kinds of `STEP_CATALOG`, in the order of their buttons. The entry needs a `button`; `anywhere` lets it stand on every type |
| `lists` | IDs of sources of `engine-sources.ts` with a `ready` list: saved as the company's own when the part is added |
| `pages(design)`, `statements(design)` | surfaces of our own lists in the menu, with their type's pages and acts; queries shown on a record |
| `needs` | acts of ANOTHER part it cannot begin without; placed with it, named before the yes |
| `takenOff`, `restsOnIt(design)` | whole sentences: what stays, what waits; what of the design that is no part of it changes |
| `clock` | `none`, or the sentence that says what goes on by the clock, and the source that counts what is due. A new source gets a reader in `part-clock-due.ts`: a test fails without one |

An act or list is of one part. What no part names is offered as before. `buttonNamed` and `whereButton` (`button-words.ts`) name an act in a sentence and say which part it comes with: no refusal may send anybody to "the company page".

## Which part everything belongs to
| Part | Buttons (24, over 23 operations) | Lists and pages |
|---|---|---|
| **Books** | Set books start; Put account; Set up chart; Close books through; Close year; Reopen books to | Journal drafts, the four statements |
| **Stock in the books** | Set up stock accounting | |
| **Bank** | Deposit receipts; Void deposit; Start, Match, Post fee or interest, Complete, Reopen, Discard reconciliation | |
| **Fixed assets** | Set accounts; Put in service; Depreciate; Dispose | |
| **Income and costs over time** | Book the months that are due; Take back the last months booked | |
| **Between own companies** | Set accounts; Post step; Reverse step | |

**Always there, unseen:** the one writer, closed months, separation, history, the assistant's trail. A paper posts to the books whether or not a part is placed.

## How the server knows
The design says what is placed (`placedThings`; a design without the key is of before and has everything). The compiler checks the whole design, and its last step retires the operations, queries and pages of what is not placed and nothing placed rests on (`packages/compiler/src/unplaced.ts`). A release does not have them, so the gateways, the page reader and the assistant refuse them as they refuse anything else that is not there; the right is asked after that, unchanged. A stored release is read by what it retired itself. An act closes only the engine's own operation; a list over a source keeps what the source rests on; moving money, the tax report and the Sales tax page go on without Books and say which button is missing.

## Designs that exist
Their upgrade is refused in words while it would drop a Task button. Customize shows "Keep these buttons": one press fills in the parts whose Tasks stand on that page, a person approves, the upgrade carries it. Until then the design stays on its release with every button. Between the two each act stands twice on the page and does the same; the form says so. Gone back from the new version, every button is there again. Only a change that does nothing but keep acts, or take buttons off such a page, is let through on the older version (`acts-that-go.ts`): a place holds 32 buttons and the page needs 24, so a company with nine or more of its own there first takes some off.

## Limits
- One part goes on one page in one press. "Several companies" as a ready-made set is not built (ruled out by the design read), nor is an automatic draft for older designs.
- A role for one company alone cannot open the company's record, so it could not press these acts before and cannot now; it is told so.
- A company's own button on a Task of the company page could not be made before either: nothing is carried over (design read, should 4).
- Cards, bank lines and lists for assets, months and own companies: later lanes.

## Found on the way and cured, for every button
The Learn guide taught what no page has. A company's own list over the journals was taken for a page of ours. The company's own buttons lay two menus deep and their form ran on in one line. The boot dropped its own upgrade refusal without a word. The assistant's second step never listed the parts, and its test did not notice. A refused close named the journals it waits for only on the old page; the button names and links them again.

## Gates
- **"Done when":** `test/postgres/books-parts-three.test.ts` (bank, assets, nothing; the third byte for byte like a design that knows none of it). Off and on again: `books-parts-beside`. On a type made in the test, a crafted press, no right, once only: `books-parts`, `books-parts-wall`. Older designs: `books-parts-older` (all 24 acts and the four statements: before, while the version waits, after it, and gone back once; one of the two companies has nine buttons of its own there: refused for room, one taken off, kept, taken). By clicking and as a draft: `test/unit/declare-engine-part-customize.test.ts`.
- **Controls:** 9 red and restored (`test/evidence/BOOKS-PARTS-1.expected-red.json`); the ninth takes the upgrade guard away.
- **Last round:** three older controls had lost their test and are red again for their own reason, run and restored: `bank-review-pages-one-state` (a cheque is booked between page 1 and page 2 of one review: no yes is offered), `care-close-says-why` (now at the button's words) and `learn-tour-sends-to-record-without-one` (its test is back). The bank review no longer asks for a page box a button does not have. Run for it: `books-parts-older`, `bank-reconciliation`, `staff-reversal-by-hand`, `tasks-survive-staff`, seven unit and architecture files, types, lint of the changed files, the shared lists. Without a test: the same sentence when the list grew shorter by a whole page.
- **PostgreSQL:** 119 files green here, among them every one that presses an act of the books by hand and one for each shared helper that changed. The whole suite was not run here: about 320 files can reach these acts.
- **Unit, architecture, compiler, agent, integration:** all 774 files run on the last code; red are only the five tests named under “Not checked here”. Six heavy ones alone: beside others three ran out of time or memory, alone all are green. The four digests of `rows-pages-replay` moved with the shipped design only: with the design of before, today's program still gives the old ones.
- **PostgreSQL again on the last code:** the five `books-parts` files. The other files and the controls were not repeated: what changed since is the shape a stored button may have (an engine's act only, as it always was), one sentence of a form and one exported question.
- **Types, lint, app release check:** clean. A record form and a list with its filter look as before this packet, by picture.
- **Company page:** 111 to 126 ms with every part placed, 107 to 108 ms before (median of 50, the machine busy).

**Red, and not from here:** `owner-clicks-purchase` asks for a label that Customize does not show ("Original request · supplier link · unit price"); it is red at 450f1bc32 too. `owner-clicks-part-purchase` stops at the same line of the same helper; that one could not be run at the old commit.
**Not checked here:** what needs docker (`dependency-boundaries` 17 to 19, `repository-hygiene` 10) and what needs a user who is not root (`test-lock-observability` 8, after which that file does not end here).
