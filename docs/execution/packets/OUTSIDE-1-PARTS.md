# OUTSIDE-1-PARTS — the pictures and the lines of pages for people outside, joined

Status: BUILT
CI tier: pull request
Heads in it, by one merge (`ebd535dbaf`): `packet/OUTSIDE-1-LINES` `b7f6839c05` and `packet/OUTSIDE-1-PICTURES` `0aba926c52`. Nothing else. Everything stays closed.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? "Outside page" and "Show outside", as Customize has them; no new block, page or catalogue. Proved on made-up types.

## FOR THE OWNER, one list, one sentence each, checked against migrations `0395` to `0398`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
**Logins and roles.** No right of a person or of a role in a company changes.
- `north_star_visitor`, the login for people outside: no password, no table, no group, at most 6 connections, and no process uses it.
- `north_star_outside_reader` cannot sign in: it reads record tables for the reader, one tenant at a time, and writes nothing. `north_star_visitor_sessions` cannot sign in: it may end sessions of the visitor's login and of no other.
- Taken from everybody: PostgreSQL's locks by number, temporary tables and large objects; each login keeps only the locks it needs (`lock-rights.txt`).

**Tables.** No login may read or write any of them. `outside_doors`: who opened which pages, and what was signed. `outside_notes`: what each design shows. `outside_plans`: what may go out now, where it is read, and which rights each part rests on. `outside_pictures`: the small copies of pictures, or why there is none.

**What a login may run.**
- Visitor: `outside_records` (at most 24 shown records of a view of an open door for everyone), `outside_record` (one, with its lines), `outside_picture` (the small copy of one picture that an open page shows).
- Staff: `outside_door_prepare` (an owner writes down what they will sign; it opens nothing), `outside_door_close` (any owner closes at once), `outside_door_shown` (is it open, by whom, what is left out and why),
  `outside_door_counts` (how many records go out), `outside_picture_preview` (the small copy, for a person who may open the file itself).
- Identity: `outside_door_offered` (is this allowed here, yes or no), `outside_door_holders` (whose account holds which pages open), `outside_door_counted` (beside the terms, for the person whose door it is: how many records, **and now which parts stay off for a right they lack**).
- Worker's verifier: `outside_note_due` and `outside_note_write` (what a design that went live shows).
- Worker's clean-up login: `outside_sessions_end` (ends visitors' sessions that stand open too long), `outside_picture_due` (**it can read the originals of pictures that a page shows, or would show for an hour after an owner prepared it, and of no other**),
  `outside_picture_keep` (keeps a copy that a door still shows), `outside_picture_gone` (takes away copies nobody may see).
- The passkey kind `openOutside`: one owner's yes opens the pages of one company for one group of people. The database closes them itself when that owner loses a needed right, or the company is archived.
- **New in this join:** one helper, `outside_unheld` (which parts rest on a right that is missing), which no login may run. No login gets a function more than the two branches gave.

**What goes out of a shown record of an open door:** its chosen fields; its picture as a small copy; its lines, at most 100, by number; chosen fields of a record it or a line links to, **also when that record is not on the site itself**; an address as its one line of text.
**Never:** the picture's file and what a phone wrote into it; an ID of a line or of a linked record; an archived record or one of another company; an amount of a linked record; what holds or once held an item's cost.
**Whoever opens a page with a picture needs the right to see and open files, and losing it closes the page.** A right to the lines, to a linked type or to the price lists that is lost takes off that part alone, and it comes back with the right.

## Conflicts, and how each was settled
| Place | Settled |
|---|---|
| Two migrations `0397` | The lines keep it, the pictures are `0398` (`renumber-migrations.mjs`); evidence, records and lists follow. |
| `outside_sorted`, `outside_place`, `outside_decision_terms`, in both | `0398` holds both: the kinds `picture`, `linked`, `lines`; `outside_place_beside(goes, v)`; `outside_said_beside(d.signed, g.key)`. Beside that it differs from `0397` in nothing but the pictures (compared function by function). |
| `outside_picture_window` | `"lines":null,"linked":[]` beside `"fields":[]`: a picture never waits for the tables of the lines. |
| `outside-door.ts` (types and items) | Both keys, both parts. The reason `later` names no kind any more, as the lines have it. |
| Evidence | 15 controls of the door and one of the visitor go to `0398`, one text for the kinds of both. **Git merged two alone that pointed at a text that is replaced later, cured:** `outside-lines-asked-after-the-read` (now `0398`) and `outside-pictures-record-of-the-company` (now `0397`). |
| Snapshot, CLASSIFIED, lists of CI | Made anew. |

**Where git merged alone:** `surface-runtime.ts` (preview: picture and "Not available" are two branches of one function), `outside-visitor-world.ts`, `outside-preview`, `ci.yml` (no job twice), `package.json`. Read; nothing else found.
**What the join must hold, taken out one at a time:** the kinds `picture`, `linked`, `lines` and where the last two are kept; the pictures of a view, its marks and its rights to files; lines and links in the place; lines set to none for a picture; the terms of both; `reads`; `asks`.
Fourteen losses, each by its own run of `outside-parts`: every one turns at least one of its tests red. Lost `asks`: the test of the rights, the words before the yes and the count of questions (control `outside-parts-asks-kept`). Lost `"lines":null`: “a picture is read without the lines …” alone. Lost terms: “one view gives …” alone.

## The points of the readers (tests in `outside-parts` unless named)
- **A.** The terms end with "A linked record is shown there also when it is not on the site itself", only when one goes out. The form where fields are chosen says it too, with the two ways out (`outside-view-customize`).
- **B.** Beside the terms on Decisions: "Stays off with this yes, for you may not read it now: Charge in “Tasks”. It is shown when you may." It is not signed, for it changes with their rights alone. It is told also while the records cannot be counted.
- **C.** "Left out, for whoever opened these pages may not read it now: … It is shown again when they may." (`outside-door`, unit).
- **D.** Each right is asked once for each question (`outside_unheld`). Counted in a test: 7 rights, 7 questions; before, one for each part and right. Times below.
- **E. An address is shown, as staff see it, and nothing had to be built for that.** The reader's note took it for left out; in the storage the one line of text of an address stands under the field's own ID as a text, so the reader gives it, on the record and
  through a link. Proved over HTTP beside the preview (`outside-lines-preview`). It is part of the digest. **Cured:** an address that looks like an internal ID is left out, and the preview did not say so. Not to offer it would have taken something away that works.
- **a.** A look that breaks as a whole goes on at another door, or behind another company; where nobody knows which one broke, at any place (`staff-services`, with a control).
- **b.** While many copies are being made, the row of a picture that was taken off goes after some 20 to 30 minutes (the reader's estimate); it is out of reach at once all the same. The times grow with all open doors and copies of the installation. Also in the design note, section 9. **c.** **Whoever builds a real erasing of files must take the copy away in the same commit.** Written beside the table in `0398` too.

## Times, in the sandbox (`scripts/dev/measure-outside-visit.ts`): 30 views, 601 parts, 510 rights beside them; half under, and the longest, ms
| | before: one visit | before: six at once | now: one visit | now: six at once |
|---|---|---|---|---|
| a page of 24 with linked records and marks | 171, 191 | 368, 457 | 24, 33 | 48, 64 |
| one record with its lines | 176, 256 | 360, 494 | 24, 57 | 55, 83 |
| one picture | 166, 329 | 301, 459 | 19, 20 | 30, 40 |

All under 200 now. In the test, with one view and other files beside it: a page of 24 with a picture on every second record 29, a record with a picture and 100 lines 36, the picture 13.

## Tests and controls
- **PostgreSQL, on `28f13c155e`, 68 files, each green:** the nine `outside-*` (new: `outside-parts` 8; `outside-lines` 16, `-lines-preview` 2, `-pictures` 17, `-visitor` 24, `-door` 33, `-door-clicks` 1, `-preview` 30, `-former-costs` 4), `application-grants`, `migrations`, `trust-substrate`, the eleven `module-storage-*`, `staff-storage-refusal`,
  `storage-payload-family`, `inventory-storage`, `role-reads*`, `record-parts-*`, the price-right files of the lines' record, `staff-housekeeping*`, `staff-worker-*`, `tasks-survive-staff`, `customize-busy-table`, `sole-giver`. `module-storage-retired-cost-first-party` measures time and was red beside three others; alone it is green.
- **Unit and integration:** the 43 files that name what changed, and the ratchets of the web surface: green but for the known six of the colours, **and three in `web-surface-generic-styling-ratchet`, which the brief does not name**: red on both branches and on the door's already, for one comparison in the preview, and cured on `packet/OUTSIDE-1-JOIN`. The `todo` for the join with `COST-FOLLOW-1` stands.
- **Controls: all 106 of the five evidence files, on `998c7d6c6f`, each red for its own reason alone and back** New: `outside-parts-` `asks-kept`, `signed-in-words`, `linked-anyway-in-words`, `off-before-the-yes`, `another-door`. The older ones follow the functions they quote; `outside-lines-right-asked-at-each-read` quotes the new line.
- **Architecture, 54 files:** green but for six cases this sandbox cannot run, for the orchestrator: in `dependency-boundaries` the three "matrix ..." and in `repository-hygiene` "matrix lock and legacy-process waits" (a real Docker); in `test-lock-observability` cases 8 and 20 (a user who is not root).
  `web-surface-hex-literal-ratchet` (unit), six cases, is known and cured on `packet/OUTSIDE-1-JOIN`. `expected-red-live-target` was red for one control of the visitor, cured in `998c7d6c6f`, and is green.
- **Quick checks:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; the schema snapshot made anew and compared; the picture of a fresh installation, made anew, came out the same to the byte.

## What the next join must know
- **`packet/OUTSIDE-1-JOIN`** has door and visitor as `0404` and `0405`; lines and pictures follow as `0406` and `0407`, in this order. `outside-costs.ts` asks its `design-writes.ts`; take the `todo` off in `outside-door.test.ts`. Its layouts of pages come in; `outside-preview` differs on both sides.
- **`packet/OUTSIDE-1-CUSTOMER`** has its own `0398` on the lines alone, and must come after the pictures. It gives `outside_window` and `outside_read` more arguments: drop the forms with four and seven, or two of a name stand side by side. Its `outside_window` must keep `outside_picture_marks`,
  its `outside_reads` the pictures and `entity`; `outside_which` repeats the condition of `outside_read`. It restates `outside_said_beside`. `outside_door_counted` (here in `0397`) and the sentence of the form are for everyone's pages only: both need the customers' side.
- **After DOOR-1** the pictures' migration ends with `SELECT north_star_internal.program_guard_tables()`, for it makes a table.

## Not checked
- The full combination run: GitHub's. A real time limit of the server on the worker's login (a fake of the two answers was used). The estimate in b was not measured. The new sentence of B was read from the server, not looked at in a browser.
