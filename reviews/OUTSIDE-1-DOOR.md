Verdict: REVISE
599c733dacd5e601a36b7b89230e642c7f1f52d2

Packet OUTSIDE-1-DOOR, base 5111428f34. Read with git only; no test, type check or control was run by me.
Nothing serves these pages yet, so nothing goes out today. Both faults are in the form of what owners sign.
That form is cheap to change now, and costs every owner a new yes once somebody has signed.

## Faults, by weight

### 1. The words on a button, and the heading of a records part, can change without a new yes

- **Place:** `packages/canonical-model/src/outside-door.ts` 131 to 152. The digest of a button or records part is `digestOf(part)`: only its kind and the id it points at. The words people read (`named.title`) are in `label`, which `outside_sorted` (0394, line 189) never compares. `renderOutsidePreview` in `apps/web/src/surface-runtime.ts` draws the button from the target page's title as it is now, and the heading from the view's title.
- **Case, words:** the owner signs page A, which has a button to page B. A later approved design renames B. B waits for a new yes, as it should. The button on A is unchanged by its digest, so it stays "out" and carries the new words nobody signed. A records part does the same when its view is renamed: the view waits, the part does not.
- **Case, target:** `outside_sorted` ties a view to a page that goes out (lines 194 and 195), but nothing ties a button to its target. A button can stay out while its page waits, was struck, or belongs to the other audience and has no yes.
- **Smallest cure:** (a) digest `[part, named.title]` for both kinds; (b) give a button the key of its target page, and let it go out only while that page does; (c) say what holds for a target of the other audience: it stays in unless that audience's door shows it.
- **Proof:** in `test/postgres/outside-door.test.ts`, beside "another name of a field", a renamed target page and a renamed view: button and heading wait. A second case: the target waits, so the button does not go out. One control on the new condition. The unit test "the stored form of a part of a page is what owners have signed" pins today's form and must change with it.

### 2. A signed field does not wait when what fills it changes

- **Place:** `MADE_OF`, same file, 67 to 74. It follows calculations, totals and links, but not starting values (`resolvedValues` of the operations), nor what a button, fill or step copies into the field. Costs are followed there; anything else is not.
- **Case:** the owner signs "Description". A later design, approved by somebody who need not be an owner, makes it start from "Internal note". The digest is the same, so new records show the internal note outside with no new yes.
- **Lighter than 1, because** the owner did accept that what staff type in a signed field is public at once. A rule that fills it is not staff typing.
- **Smallest cure:** add the starting value rules and the copies into a field to what its digest is made of. `outside-costs.ts` already walks the same rows. If copies are left out on purpose, the text the owner signs must say so.
- **Proof:** in `test/unit/outside-door.test.ts`, "a value that is worked out changes with what it is made of": add a starting value and a copy.

## Take along

1. **A count is wrong, and a required check will be red.** `CLASSIFIED` in `test/architecture/expected-red-live-target.test.ts` is 2617. The files hold 2659 controls on migrations and 41 are pinned, so it must be 2618 (base: 2634 = 2593 + 41, right). The new 25 all stand in functions. Proof: that test.
2. **Closing can meet a yes being applied.** `outside_door_close` (0394, 306) ends prepared and live rows in one statement with no order. Applying a yes locks the prepared row, then the live one. In the opposite order PostgreSQL ends one of the two, possibly the owner's "Close". Cure: prepared first, then live, in two statements. Proof: a two-session case beside "any owner closes at once, and a yes that waits goes with it". I did not check whether that request is tried again by itself.
3. **The hash of the items in the terms has no proof.** The present test also changes the readable text. Proof: a case that changes only a digest, and a control that takes the hash out.
4. **Unknown kinds go out.** `outside_sorted` holds back `picture`, `linked` and `lines` by name, so a new kind would pass. Turn it round: list the kinds that may go out. `itemsFor` likewise treats any part that is not words or records as a button; make it exhaustive. Proof: a note with a made-up kind stays in.
5. **A missing right is silent.** `reads()` (174 to 180) returns nothing if the permission is unknown, and the view then rests on no right. It should throw. Proof: a unit case with an unknown permission.
6. **The owner cannot read two things they sign:** the page address, and the order of parts and fields (the first field is the record's name). The address is in the hash only; the order is in neither. Put the address in the terms; decide on the order. Proof: the terms case in the database test.
7. **An archived company:** prepare and the terms ask, `outside_dark` does not. The design leaves it to piece 3; it must be there before anything is served. Proof: archive a company with an open door.
8. **Protections without a control or a case of their own:** the owner question in prepare, close and `outside_decision_authority`; another owner signing the first one's row; `schedule_member` in prepare and shown; `notHeld` at prepare; a stage that was not signed (only choices are tested); the tenant line of `outside_door_holders`.
9. **Rights per login** are in the schema snapshot, but the test the design asks for in section 10 is missing: which login may run which `outside_*` function, with a control that adds a grant.

## Functions, for the owner

The author's list of rights is true, and matches the schema snapshot. It leaves out number 8.

Staff login:
1. `outside_door_prepare`: an owner writes down exactly what they are about to open; this opens nothing.
2. `outside_door_close`: any owner shuts the pages at once.
3. `outside_door_shown`: people of the company see whether its pages are open, who opened them, and what is left out and why.

Sign-in service:
4. `outside_door_offered`: tells whether opening pages is available in this installation, yes or no, and nothing else.
5. `outside_door_holders`: tells the owners' page whose account keeps which pages open, so nobody closes that account unaware.

Background worker:
6. `outside_note_due`: tells which design that went live must be looked at next.
7. `outside_note_write`: writes down what that design would show outside, and works out again what may go out.

Nobody can call this one; the database runs it by itself:
8. `outside_suspend_lapsed`: shuts the pages the moment the person who opened them loses their seat, account, company or a right the pages need.

The other new functions are inner parts without rights of their own. All have a fixed search path, none can be run by everybody, and no login can read or write the three tables directly.

## What is right

- **The yes:** the terms are built again when it is applied, with the live design and the door locked, and must be the same. It works once, for one company, one design and one restore number. An old yes after closing is refused.
- **Who may:** only a person who is an owner without a company limit. An AI employee, a robot and an automation are refused. Closing asks for no passkey, worker or installer's word.
- **What leaks:** a new design is dark until checked. What a design drops is struck, also when nobody looked in between. Costs are followed through calculations, starting values, buttons, fills and steps, over every design that was live. Pictures, lines and linked records stay in for now.
- **Losing a right** shuts the door in the same commit, and is asked again before anything goes out.
- **Two owners at once:** one open door per company and audience, by a unique index.
- **Shared code:** I found no change for staff. The price list names only moved, helper defaults are the same, and the older control names the line as it reads now.
- **RULE ZERO:** kept. No page, record type or trade is named in the engine.

## Joining

- **Batch 286** (read at 067b1f1af1) holds 0394 to 0402, so this becomes 0403 or later, with the paths in all 25 controls, the snapshot, the table counts and `CLASSIFIED` made again. It replaces none of the functions this migration makes. It still has the price list names inside `agreed-prices.ts`, where this packet moved them out: keep the moved list. `surface-runtime.ts` changes heavily there; run the preview tests again after joining.
- **Grants list of 286:** add the seven functions with rights above.
- **A door for programs:** a program's account must be named among those that are not a person, or it could pass as an owner.
- **One shared list of page parts:** each new part needs its own entry in `itemsFor` and in the kinds that may go out. A changed form of an old part asks every owner for a new yes.
- **When lines open:** `itemsFor` leaves the loop for lines before it looks at amounts (219), so the price list right is not asked for a price on a line. Cure it in that piece.

## Not read, not checked

- The CI workflow changes; the snapshot beyond the function rights; the two test-only commits d132a8f540 and 66d1fb48f2 beyond their file list.
- The full lock order of going live, and whether a request ended by PostgreSQL is tried again.
- Batch 286 beyond its list of files and the functions its migrations make.
- The workflow engines in full.
- By the author: 20 database tests and the passkey path were green; the controls had not run and the types had not passed. That remains for the cloud lane.
