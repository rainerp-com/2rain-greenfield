# BOOKING-SLOT-1 check 3 (Mythos narrow read)

```text
VERDICT: MERGE
Read-only narrow check of origin/packet/BOOKING-SLOT-1 at f76357bae (round 2: merge of main 80fc7bdc9, code 0ee050c2a, record f76357bae) against 0ad29747e. Nothing was run locally; findings are from reading the code, a token-by-token comparison of package.json, and the CI runs the record cites (status and control log lines). Paths and lines are on the branch tip. No new finding blocks the merge.

ITEM 1 (DEFECT 1, lifecycle loop) - ADDRESSED. packages/customization/src/apply/lifecycle.ts:505-507.
  The loop now skips a query whose tier is not q0 or that carries a read model, before it adds the state column. The tier half is the same condition as packages/customization/src/apply/field.ts:378; the read-model half is an extra guard. It is a skip, not a rename, as asked.
  It does not skip a query that should get the column:
   - A lifecycle can only be declared on a tenant type (lifecycle.ts:47, :359), so first-party queries are never in this loop, before or after.
   - Inside packages/customization only two places create a query row (I listed every use of the query list on the tip, including the files main's merge brought): the record type member (apply/record-type.ts:295-350: get, list, search, resolve, all tier q0, no read model) and this packet's availability list (booking-slot.ts:494-508, tier q2 with a read model; pushed at :680). Every other use only reads or edits an existing row. So the only row the new condition skips is the availability list. Record page (get), list, search and resolve still get the state column, exactly as before.
   - Unlike field.ts the loop does not narrow to get/list, so search and resolve keep the column they always got. Unchanged behaviour.
  Both orders are tested and compile (test/unit/customization-booking-slot.test.ts):
   - :440-458 role, then lifecycle: applies; the availability list has 0 state columns, the record query has 1; the chain compiles through the real sandbox compile (:146).
   - :460-492 lifecycle, then first role, then second role: applies; one availability list; compiles. This also answers my open point from last round (a role after a lifecycle compiles, and the later-role check accepts the list).
   - :494-504 lifecycle on the OWNER type after a role: applies and compiles. As the record says honestly, this is not a distinct path in slice 1 (the owner has no minted query yet); BOOKING-SLOT-UI must repeat it once the owner gets a second "get".
  Control booking-slot-lifecycle-skips-read-models (test/evidence/BOOKING-SLOT-1.expected-red.json:95-112) removes the condition; the test then sees the state column on the availability list and fails with the declared sentence. CI log: "killed with the declared reason (1 declared kill(s) failed as declared) and restored green (1 passing)".
  Remark, not a defect: the two orders leave different lists. Lifecycle first: the availability list carries a copy of the state column (the mint copies the record query's columns, booking-slot.ts:499-501). Role first: it does not. Both compile; nothing reads state from that list (the booking state rule looks only at plain q0 queries, booking-rules.ts:90-97). Only the role-first shape is pinned by a test.

ITEM 2 (NOTE 2, later-role comparison) - ADDRESSED. packages/customization/src/booking-slot.ts:520-538.
  Added: source type (:532), query type (:533), company scope (:534) and the scope parameters (:535). The helper now treats "missing" and "null" as the same value (:520-521); I checked this does not loosen anything: a stored row with the scope deleted is still unequal to a minted row that has one, and a type without a company has neither on both sides.
  Tests: "permission resource changed" (:524-543) and "company scope removed" (:545-560), through the helper at :506-522; each applies a second role on a tampered definition and requires the refusal CUSTOMIZE_BOOKING_SLOT_CONFLICT.
  Control booking-slot-later-role-company-scope (expected-red.json:113-130) removes lines :534-535; the scope test then passes the tamper and fails with the declared sentence. CI log: killed with the declared reason and restored green.
  Remarks, not defects:
   - The permission-resource test guards a comparison that already existed; it has no control of its own. The new source-type and query-type comparisons have no tamper test (I asked for the comparisons and for these two tamper cases only, so this is as asked).
   - Still not compared: the column list and the result limit. Unchanged from last round and still unreachable: no Customize member edits this row (item 1 closed the only loop that did).
   - Legitimate chains still pass: field added between two roles (old test, green), lifecycle then two roles (:460-492). Role, lifecycle, second role is not tested; by reading it passes, because the columns are not compared and the lifecycle no longer touches the list.

ITEM 3 (package.json hand re-application) - ADDRESSED. package.json:34, :35, :41, :43, :98.
  I compared four versions token by token: merge base 76414ec12, packet 0ad29747e, main 3be185b47, merge 80fc7bdc9 (the tip's package.json is byte-identical to the merge's).
   - Packet's three edits survive: test:agent runs under the exclusive lock (was shared) and includes test/agent/booking-slot-assistant.test.ts (:35); test:unit includes test/unit/customization-booking-slot.test.ts (:41).
   - Main's lines are all there: test:postgres:56 in "test" (:34) and "test:postgres" (:43), the new script test:postgres:56 (:98), and test/unit/customer-decision-admission.test.ts in test:unit (:41).
   - The merge differs from main by exactly the packet's three edits and from the packet by exactly main's four. No other key changed, script order equals main's, no test file is listed twice.
  The merge separated: package.json is the only file with lines that match neither parent; every other changed line comes verbatim from one side. Against the packet parent the merge changes 29 files, all X14 customer link decisions from main (migration 0127, rung, shard 56). For the files both sides own I read the merge's diff against the packet parent and saw only main's additions, no packet line removed: packages/customization/src/targets.ts, ai-draft-kinds.ts, apps/web/src/customize-screen.ts, test/architecture/repository-hygiene.test.ts, test/architecture/test-reachability.test.ts, test/helpers/reachability-producers.ts.

ITEM 4 (new silent harm) - NONE FOUND.
   - Double booking, wrong company: round 2 touches no booking write. The only product changes are the lifecycle skip and four extra refusal conditions; both can only refuse or leave a list alone.
   - Widened grant: no permission row changes; the availability check got stricter.
   - Unapproved Confirm/Cancel: untouched. Main's merge adds customer approve/decline links, but they may only name lifecycle moves (targets.ts:1059-1097 lists operations whose effect is a state transition); booking Hold/Confirm/Cancel are not such operations and cannot be offered there.
   - State column missing from a record page or list: no (item 1).
   - Migrations: main brought 0127; the packet adds none, so no number collides.

NEW FINDINGS (none block)
  N1 (record, small): docs/execution/packets/BOOKING-SLOT-1.md:32 says "Merge of origin/main (5fcc394e9)". The merge's main parent is 3be185b47; GitHub answers "No commit found" for 5fcc394e9. Correct the sha in the record when convenient.
  The record otherwise matches what I found: "Fix round 2" section (:26-33), status and CI line (:2-3), record-claim head 0ee050c2a with apply/lifecycle.ts added to the changed paths, NOTE 4 stated plainly (:29), N13 and 8c kept as owed (:30-31).

CI AS CITED
   - Full CI 47645220649: success, at 0ee050c2a. The tip f76357bae changes only the packet record after it.
   - Controls 47645223541: success, at 0ee050c2a; all seven controls report "killed with the declared reason ... and restored green (1 passing)", including the two new ones.

COULD NOT VERIFY
 - Anything by running: no test, compile or control was run here.
 - The "files" run 47645226143 (not opened) and "U 15/15 locally" (the file has 15 tests; not run).
 - Full CI at the exact tip f76357bae (ran one commit earlier; the later commit is record text only).
 - Tenant-type queries created outside packages/customization (another package or an open branch). If one exists with a tier other than q0, the lifecycle would now skip it; I found none inside the package.
 - The remaining merged files line by line (the 23 that only main owns); I relied on the combined diff showing no line that matches neither parent.
 - How the availability screen shows the copied state column when the lifecycle came first (compiles; not seen on a screen).
 - Everything listed as not verified last round that this check did not reopen (browser walkthrough, live model drafting, the Admin role under sealed role versions).
```
