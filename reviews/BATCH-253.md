Verdict: ACCEPT
10f0e656cb37f58be54c87c1e991e30b0d85d083

Read: the join only, base c0e2b9119 (batch 252, an ancestor). Every merge was read as "what the lane resolved by hand", and a line comparison of each piece against the tip covered the files git merged by itself. By reading only: nothing was run.

## Blocking
None.

## 1. Pieces: nothing dropped, doubled or silently changed
- There are TWENTY-TWO pieces, not twenty-one. Every accepted commit and every piece's newest tip is an ancestor.
- No guard, refusal, test or control of a piece is missing. Each missing line is a renumbered migration, a sentence changed on purpose, or an old copy of 251/252 text where 252's text rightly wins.
- Controls: 5,079 entries. Each `original` occurs exactly once in its file. 119 are new, 27 are changed, and only `linked-move-atomic` is gone (renamed, same mutation). The record's two lists (146, and 1,057 whose file changed) equal my own count, name by name. No changed entry is weaker.
- PostgreSQL shards: 202 numbers in the test headers, the same 202 in ci.yml, none twice. Reader rung 144 is used once.
- Nothing on HOLD or "NOT before" was joined.

## 2. Joining traps (all at the tip)
- AI-NEW-RECORD-1: done. surface-runtime.ts:2741 (`!proposed`), 2752-2757 (`design` in `own`).
- STARTER-INSTALL-1: done. Choices read through `asked`; app-server.ts:817-828 refuses any other choice beside a starter step.
- BUILDER-EXISTING-1: done. One `&&` condition in customization-service.ts ~4596; booking and additions exclude each other (app-server.ts:806-815, staff-field-preview.ts ~867).
- PRICE-FORMS-2: done. `previewUnitStock` and `TaskStepPreview | null` both kept; "on or after" at rate-prices.ts:248 and surface-runtime.ts:8550.
- TIME-NOTES-1: done. 0228, eight controls re-pointed, both menu links (surface-runtime.ts:9915), OWNER-REPAIR-1 gap 4 corrected.
- TAKE-QUANTITY-1: done. surface-composition.ts:5250-5270 sends stock, time and quantities; new control for it.
- SIGN-HOSTED-PROOF-1: done. One afterInstall hook, both withheld lists, shard 199.
- RUNNING-CHARGE-2: done. The double-billing guard is inside `reviewChargeBinding`; 0227; rung 144.
- UNIT-LINK-LATER-1: done. Assistant and approver texts (ai-draft-kinds.ts, booking-slot-stock.ts:309-312); `costedUnitStock` keeps `books` and returns `app` (unit-stock-fixture.ts:259-286); gap row 10 stays open.
- OWNER-DEPOSIT-1: done. `heldWarning` defined at surface-runtime.ts:4667, passed at 4693, 4835, 5049, 5244.
- SHARED-LISTS-2: done. list-declaration.ts:1168-1170, the starter panel beside the empty-home sentence, surface-launcher.ts:427-431. The option that hides names is opt-in, so Take's figures, the running charge and Who owes us still refuse as before. Take stays refused over hidden names (surface-composition.ts:3926-3935).
- LINKED-STEP-MOVE-2: done. change-member.ts ~248-275, change-title.ts ~61-75.
- TAKE-OFFER-1: done. Its side of approval-composes; the only difference in the evidence is 252's re-pointed entry.
- STORAGE-DEADLOCK-1: done. The storage file is byte for byte the piece's; all eight calls go through `withMaterializerGrant`; the repository-wide test for it is there.
- STOCK-BOOKS-CARRY-2: done, except three sentences in older records (section 9).
- HELD-SESSION-2: done (section 6). AGEING-STATEMENTS-1, DISCOVERY-FLOW-2, NOTES-CARRY-1, STAFF-PICKERS-1, BOOKING-TIMES-1, CONTROLS-MAIN-1: joined without loss.

## 3. Code written at the join (read in full): no defect
"Describe a new record" uses the go-live probe (app-server.ts:710). The "archived" reason in My time is given only after a read the person is allowed. The six leftover-check refusals keep their own sentence, and a test compares both lists. The three rethrows, the price wording, the stock accounting caution (cost box only), the launcher, the reader inventory and the lock-order case are right.

## 4. Migrations 0227 to 0230
Same bytes as the pieces' files. All files of 252 are unchanged. Two functions are replaced (`time_entries_for_record`, `time_my_open_entries`), and their only earlier text is 0133, so no later text is lost. New grants: `billing_quote_terms_page`, `billing_charges_page` to the runtime login; `stock_action_not_enabled` to the module login; nothing else. Upgrading from 252 only adds a column, its constraints, an index, functions and a trigger.

## 5. Billing
`reviewChargeBinding` refuses unknown or unaccounted coverage before it says what is due, checks again inside the held session, and still refuses negative differences. The running charge calls the same function per rule. There is no second formula. No day billed twice by reading.

## 6. Pool and held session
The main pool is `openStaffRuntimePool` (apps/api/src/pilot-composition-root.ts:139). The refusal passes all six permission checks in module-runtime-interpreter.ts (1554, 2793, 3057, 3536, 3737, 3821) and reaches its own sentence (plain-refusals.ts:80).

## 7. Shared pages
The record's list is right. I found no page where one piece makes another piece's sentence false.

## 8. Notes, not blocking
- app-server.ts:529 (find a contact or company by name) still answers "permission denied" while a design goes live. The join gave the probe to "Describe" only.
- The other open notes of the pieces are listed in the record. "Whole line" (TAKE-QUANTITY-1 note 8) cannot show yet, because nothing here bills what was taken.

## 9. Sentences of the record that are not true, with replacements
1. Line 1: "twenty-one finished pieces" -> "twenty-two finished pieces". (The last commit's title has the same error; leave it.)
2. Test it yourself 1: "the panel says Live and opens the next step." -> "press Check progress: the step says Live and the next step can be previewed."
3. Test it yourself 2: "type 2 of 10, confirm: the slip says 2 and the order says 8 still owed." -> "type 2 of 10, confirm, then open the slip (it says 2) and confirm it: the order says 8 still owed." (A slip that waits is not counted.)
4. Test it yourself 3: "Hand a booked unit over with a time three days ago and a note" -> "Where the design allows moves to be recorded at least 3 days late (the default is 0) and the booking began by then, hand a booked unit over with a time within those days and a note". Otherwise the page refuses the time.
5. "Gaps and follow-ups from the join notes": add "Numbers are the note numbers in each piece's review file, not in its record."
6. Status, "CI tier" and Gates are interim: replace them with the final runs before the merge.
Older records this batch makes untrue:
7. OWNER-REPAIR-1.md gap 3 -> "Closed by STOCK-BOOKS-CARRY-2 in batch 253 (0229, 0230): an unrelated design keeps stock accounting on; only a design that changes how the action works needs the accounts confirmed again, and the refusal now says so."
8. OWNER-DISTRIBUTION-1.md gaps 6 and 7: the same closing sentence; for 7 "Closed by 0230: a person who may post is told the action is not switched on."
9. BUILDER-EXISTING-1.md gap 2 -> "After a go-live that adds "Record the cost", the take and its put back need the stock accounts confirmed again; no other box does."

## Not verified
No test, control, typecheck or migration was run, here or on a server. The lane's "green" and "running" are its own claims. Full CI, the controls and the 252 to 253 upgrade must still pass.
