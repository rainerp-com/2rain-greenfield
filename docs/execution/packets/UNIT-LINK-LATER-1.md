# UNIT-LINK-LATER-1 — a record type already in use can be linked to stock (gap row 10)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/UNIT-LINK-LATER-1` from `origin/packet/UNIT-STOCK-2` dca943ee2. Critical by topic (stock), though no §4 Critical path is touched. No migration, table, role, permission or grant.

## What exists, what was missing, what this slice builds
- Existed (UNIT-STOCK-2): a booking whose Hand over and Return move one item in stock, only when the booked record type was made with three REQUIRED links (`booking-slot-stock.ts`, `inventory-document-posting.ts`).
- Missing: a link added to a type that already exists can only be optional (`apply/link.ts`, `requiredLinkLaterRefusal`), so a type in use could never be linked to stock.
- Built: the same change (`addBookingSlotTasks`, `linkStock`) also offers to-one links that may be empty. No new change kind and no storage change: optional links stay optional.
- Built: a unit with an empty link is refused in words that name which of the three is empty, at the review, at the press and again under the locks. Nothing is booked out and no stock moves.
- **Not closed for units that already exist:** see the first follow-up. An owner has no page that fills an empty link on an existing record.

## Claims
1. A type with records, made with optional links, is linked on the composed application's Customize screen. Units whose links were filled in go out with their stock and come back with it.
2. An empty item, place or out place each has its own refusal. The booking stays confirmed at the same revision; stock and transfers do not change. Filled in, the same booking then goes out.
3. A link cleared between the review and the press, or while the press waits for the unit's lock, gives the same refusal.
4. A unit already out when the link goes live comes back and moves no stock. The form and the reviewer's text both say so.
5. Only the transfer accepts such a link. A take of stock on a line whose item or place may be empty is still refused by the compiler; the other stock engines still require theirs.
6. The form, the reviewer's text and the assistant's catalog say what an empty link means. Types with required links read no such warning.

Migrations 0221 and 0224 (0222 on the packet's base) were read as the design asks: none needs filled links. `inventory_custody_declared` compares the unit's three links with the reviewed line and answers false when one is empty; `inventory_custody_movements` refuses a line without both places; `booking_stock_paired` refuses a hand-over with no transfer, whoever asks. A runtime from before this packet refuses a release with such links when it loads it (`role.item`), so no reader rung was taken.

## Files outside the design's list (kept small)
`runtime/src/refusal-sentences.ts` (three sentences; BOOKING-TIMES-1 also edits this file), `customization/src/render.ts` (one sentence) and `customization/src/ai-draft.ts` (one phrase; several lanes edit it). Two files in the design's list needed no edit: `cm/document-posting.ts`, `co/document-posting-admission.ts`.

## Tests changed because behaviour changed as designed
- `unit-stock-compile`: "an optional out link is refused" is replaced by "is accepted, and must still be named", beside a new test that takes and receipts still refuse it.
- `unit-stock-customize`: the case "optional links are refused" now has no Item link at all, with the same refusal; a new test covers optional links.

## Controls (`test/evidence/UNIT-LINK-LATER-1.expected-red.json`)
3/3 red in the sandbox and restored green, each in its own worktree:
- `unit-link-empty-named`: an empty link is refused by name before anything is booked.
- `unit-link-cleared-under-locks`: a link cleared after the press read it does not move stock to the old place.
- `unit-link-transfer-only`: the relaxed rule does not reach a take of stock.
In the first two the database still stops the harm; what turns red is the refusal's name. "A hand-over that moves no stock" itself keeps UNIT-STOCK-1's `unit-stock-pairing` (not run again here).

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16 through fake docker)
Typecheck, eslint and prettier on touched files, `regen-shared --check`, manifest validation (4881 entries): green.
Unit and architecture, 80 files (those that name a touched module, and the control manifest check): 1429 of 1430. The one red is `repository-hygiene`'s matrix-lock test, which needs a real `docker ps`, as UNIT-STOCK-1 and -2 recorded. One unit test (each empty link has words) was added after that run; `unit-stock-customize` 10/10 and `unit-stock-compile` 12/12 ran again with it.
PostgreSQL, added: `unit-link-later` 1/1 (shard 187, provisional). Neighbours: `unit-stock-custody` 17/17, `unit-stock-books` 7/7, `unit-stock-costs` 10/10, `unit-stock-publish` 1/1, `owner-clicks-unit-stock` 1/1 (real browser), `customization-boot-and-record-upgrade` 2/2.

## Not verified
Full CI. The signed-in staff pages were not clicked for this packet: the link was made on the composed application's Customize screen, and the hand-overs went through the runtime's gateways. The "Set link" operations in the proof are written into the test release by hand, as in LINK-SET-LATER-S1.

## Test it yourself
On the composed application's Customize screen: make a record type (say Tool) that belongs to one company, and one that books it (say Visit). Let Visit book Tool with hand-over and return tracked. Later add three links to Tool, not required: Stock item (Item), Kept at (Location), Out at (Location). Under "Stock moved by Tool on a Visit" choose the three, read the sentence about empty links, and publish. Make a new Tool with all three filled in and one without. Book each, then press Hand over: the first shows what will move and moves it; the second says what is missing and stays booked.
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-link-later.test.ts
```

## Decisions (one line each)
1. Three refusals by purpose ("does not say where it sits when it is available"), not by the owner's own link label: the page has no label for a link at that point.
2. A link that names an archived record keeps its earlier refusal; only an empty one is new.
3. The sentences say "once that link is filled in" and do not name a button, because no owner page fills it yet.

## Owner may change
None: the brief carries no rulings.

## Follow-ups
- **Fill a link on an existing record.** The engine has the operation (LINK-SET-LATER S1, S2), but no Customize change declares it and no page offers it (its S3). Until then an owner can hand over only units created after the links exist, or with the links filled in at creation. This blocks the use the design describes for old records.
- The signed-in form for the stock link (row 14), a later slice by design.
