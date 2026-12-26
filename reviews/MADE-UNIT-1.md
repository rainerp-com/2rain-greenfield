Verdict: ACCEPT
e5a8bb5016629a113270d0966920f15b1d7233ee

# MADE-UNIT-1: code review

Base 610cd3762a7c8c3c02a6820f54b25b3632347264. Read only: the diff, its record and brief, and the code it calls. No test was run by this review; what is said about tests is what they assert, not that they pass.

## Blocking

None found.

## What was checked

1. **One press.** The goods, the entry and the record are written in one transaction; a failure of any part takes all of it back. The ID and create key of the record come from the finish, not from the person or the press, so a double press, a retry or a second person cannot make a second record for one finish. A number already on hand is refused by the stock (`INVENTORY_TRACKING_UNIT_DUPLICATE`), and then no record stays.
2. **Undo.** Booked, out, merged, or named by another record: refused in words, and asked again after the stock is locked. Sold or moved: refused by the stock plan of the undo. Archived by hand: the goods go out. Renumbered: found by its ID, not its number. Its type gone from the design: refused. The undo mirrors the finish's own entry, so nothing is left over.
3. **Rights.** Adding or archiving that record is asked with the person's own right, before the yes and again at the press. The finish and its undo cannot be a step of a list, a rule or a workflow. The assistant is refused unless the yes named the opened record. Cost cannot be copied; a guarded price stays guarded after it is copied.
4. **Copied fields.** Wrong type, worked-out or server-given fields, two values for one field and an unfilled required field are refused when the design is made. A moment copied into a day uses the saved local time and the company's day boundary.
5. **Companies and older designs.** Reads are bound to the tenant and the company. A design without this part compiles as before and does not ask for the newer reader. `addLinkedStep` stays closed as a whole in the real sign-in.
6. **Tests.** Each claim above has a PostgreSQL, unit or click test; six controls cover stock and the undo.

## Filed (none holds the packet)

- `packages/postgres-provider/src/document-stock-executor.ts:993`: inside a press the second try after a deadlock (WAITING-STOCK-1) is left to the whole press, but `packages/postgres-provider/src/request-context.ts:80` does not read `InventoryPostingError.details.sqlstate`. Such a finish fails once, changes nothing, and the person presses again. Cure: read `details.sqlstate` there too.
- A record typed by hand earlier with the same item and number is not noticed: the finish opens a second one. This is the known rule of BOOKED-NUMBER-1 (said on the form, not refused); one sentence in the finish review would help.
- A made type that also has a follower (RECORD-FOLLOWS-1) takes its locks in another order than a plain finish. Reading shows a retry, not a wrong result; no test covers the pair.
- Links the owner chose to keep after archiving do not stop the undo, as with the Archive button. A kept record or a locked stage is said only at the press, not in the review before it.
- After the undo the archived record can be restored by hand and then has no stock; its hand-over is refused by the stock.
- The words when the finished-goods document was archived meanwhile ("The record changed") mislead.
- No control removes the right to add or archive the record; `made-unit-rights` asserts it.

## To run at the join

- Unit: `made-unit`, `staff-review-kinds`, `record-follows-press`, `steps-beside-others`, `steps-that-stay`, `unit-stock-compile`.
- PostgreSQL, own: `made-unit`, `made-unit-undo`, `made-unit-rights`, `made-unit-gone`, `made-unit-clicks`.
- PostgreSQL, neighbours of the changed press: `stock-finish*`, `unit-stock-*`, `document-stock-*`, `record-follows*`, `waiting-stock-steps`, `booked-number*`, `returned-unit-exchange*`, `proof-hire-stock`, `proof2-make-build`.
- Controls: the six of MADE-UNIT-1, and the two re-pointed ones, `gt-opened-about-the-signed-unit` and `hire-right-delete-says-why`.
- `regen-shared --check`, types, lint, architecture. Reader rung 240 is provisional: renumber if another packet took it.
