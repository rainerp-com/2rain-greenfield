# BOOKS-PARTS-1: the books come in parts that a company adds

Status: BUILT
CI tier: pull request
Branch `packet/BOOKS-PARTS-1` from 450f1bc32 (BATCH-288). Critical: rights, money acts. Design read at 08ef5b22f4 (REVISE, seven musts) and code read of slice 1 at 6c4751137b (REVISE, four musts): all cured, each with its test. Slices 2 and 3 have not been read by anybody.

**New rights, logins, SQL functions, migrations: none.** The new kind `declareEnginePart` stays closed in the real sign-in (`staff-review-kinds.ts` names it among those that wait). Until the owner opens it, a new company in the real sign-in cannot add the books by itself.

**RULE ZERO.** The hand-made company page of 24 Tasks is gone. Its acts are entries of the button block (`STEP_CATALOG`), its lists are lists over a source, its set is a saved design. A company places, words, orders, moves and takes off each in Customize, on its own record types.

## Try it yourself
1. New company: Customize, "Add a part, or take one off". Choose Bank and the page. It says what comes along ("Set books start", "Put account") before the yes. Publish: the buttons are under More on that page.
2. Take it off in the same place: it says what stays and what waits. Add it again: the open reconciliation is there.
3. To the assistant: "We have one bank account and two credit cards, no foreign money." It drafts Bank alone and says that cards come later.
4. "Books for a small shop" in the ready-made sets adds Books and Bank in one.

## How an engine declares a part (for every later lane)
`registerEnginePart` in `packages/canonical-model/src/engine-parts.ts`, called once in the engine's own module; `books-acts.ts` has six examples. Nothing else is changed for a new part. **One rule:** a page, statement or act that companies have already is lost to them once a part takes it in, unless the upgrade adds it to `placedThings` (or its button) in every design that has it.
| Field | What it says |
|---|---|
| `partId`, `label`, `about` | `<namespace>:part.<name>`, its name, one whole sentence what it is for |
| `acts` | kinds of `STEP_CATALOG`, in the order of their buttons. The entry needs a `button`; `anywhere` lets it stand on every type |
| `lists` | IDs of sources of `engine-sources.ts` with a `ready` list: saved as the company's own when the part is added |
| `pages(design)`, `statements(design)` | surfaces of our own lists in the menu, with their type's pages and acts; queries shown on a record |
| `needs` | acts of ANOTHER part it cannot begin without; placed with it, named before the yes |
| `takenOff`, `restsOnIt(design)` | whole sentences: what stays, what waits; what of the design that is no part of it changes |
| `clock` | `none`, or the sentence that says what goes on by the clock, and the source that counts what is due |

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
Their upgrade is refused in words while it would drop a Task button. Customize shows "Keep these buttons": one press fills in the parts whose Tasks stand on that page, a person approves, the upgrade carries it. Until then the design stays on its release with every button. Only a change that does nothing but keep acts is let through on the older version (`acts-that-go.ts`).

## Limits
- One part goes on one page in one press. "Several companies" as a ready-made set is not built (ruled out by the design read), nor is an automatic draft for older designs.
- A role for one company alone cannot open the company's record, so it could not press these acts before and cannot now; it is told so.
- A company's own button on a Task of the company page could not be made before either: nothing is carried over (design read, should 4).
- Cards, bank lines and lists for assets, months and own companies: later lanes.

## Found on the way and cured, for every button
The Learn guide taught what no page has. A company's own list over the journals was taken for a page of ours. The company's own buttons lay two menus deep and their form ran on in one line. The boot dropped its own upgrade refusal without a word. The assistant's second step never listed the parts, and its test did not notice.

## Gates
@@GATES@@
