VERDICT: BUILD WITH AMENDMENTS (18 numbered: A2-A9 production-harm, A1 and W1-W9 wording). Option B (minted slips, kernel untouched) holds up against the code; the harm is all in the new layer around the kernel.

Read: origin/packet/PARTS-FROM-STOCK-DESIGN 7ba81cb6e (docs/design-notes/PARTS-FROM-STOCK.md = "note", docs/execution/packets/PARTS-FROM-STOCK-DESIGN.md = "record").
Checked against: origin/main 79fdcdac3 (git archive, no checkout). Nothing edited, committed or pushed. Paths below are origin/main unless prefixed "note".
Time entries: the design has none, so "time entry attributed to the wrong person/record/company" does not apply. The analogues were checked: who = the kernel's attested human (packages/postgres-provider/src/document-stock-executor.ts:350-357), company = the slip's stored company, with the cost object forced into the same company (packages/postgres-provider/src/document-stock.ts:168-170), when = A5 below.

=====================================================================
AMENDMENTS — PRODUCTION-HARM
=====================================================================

A2. [production-harm · stock moved outside the lines; client-supplied time trusted]
  The slip is an ordinary minted type. Every Customize type gets create/update/archive/restore operations and permissions (packages/customization/src/apply/record-type.ts:356-381), and the kernel itself requires an update operation on the header (packages/canonical-model/src/document-posting.ts:483-484) and a declared move into Ready (:457). The kernel's once-only key is per slip record (db/migrations/0099_document_stock_issue.sql:20-21), not per host line. So "outstanding", "one slip waiting", the Non-stocked filter (note:87-88) and the server-set Taken at (note:192) all rest on the draft route alone, and the note never says people cannot create, edit or ready a slip by hand.
  Scenario: a user with the slip's create permission makes PS-13 under RP-4, one line of 50 CLAMP-8 linked to a line of RP-5, Taken at typed as last Tuesday, moves it to Ready and confirms. 50 clamps leave Van 2 at RP-4's cost, backdated. RP-4's lines show nothing to settle (the slip line points at RP-5's line), and RP-5's maths never reads RP-4's slips.
  Amend: state that the slip and return create/update/Draft->Ready operations are reachable only by the draft route (no tenant role grant, no form surface) and name the mechanism. Confirmation runs in the kernel, which the design leaves untouched, so the second defence must sit in the maths: count every Taken slip line under the host, and treat one that matches no current line of that host as "to put back". Control: a hand-made slip refuses; a draft request carrying a time is ignored.

A3. [production-harm · D3's recommendation is unsafe as written]
  A cut is a full return plus a re-take: two separate postings (note:204-206, D3 note:374). Guards exist only on take.moves, putBackOn and reopen (note:174-177). With take.when = 'button' or 'line' there are no forward guards at all.
  Scenario: clamps cut 4 -> 3. The return of PS-12 posts (hose and clamps back). Before the re-take, RP-7 takes the last hose from Van 2. The re-take refuses with INVENTORY_STOCK_NEGATIVE. With a button trigger RP-4 still goes Done -> Invoiced; the hose is in the excavator, on the invoice, and on the books in Van 2 with zero cost on RP-4. Same result if Sam closes the dialog between the two halves, or puts a slip back by hand after Done (note:202).
  Amend: every trigger gets a "settled" guard on the moves the owner names as "work is finished" (default: all moves out of the state where parts are taken), not only take.moves. Say what the record shows and which move is blocked when the re-take half fails. Control: return posts, re-take refused -> host cannot reach its next state.

A4. [production-harm (wrong quantity leaves stock; shown afterwards as "To put back") · the interlock is missing on many hosts and in slices 1-3]
  X3 guards bind only to a machine that "only its own actions move": no declared block, every edge a generic operation, not kernel-moved (packages/compiler/src/workflows.ts:204-232; refusal at packages/compiler/src/formula-validation-plan.ts:147-174). That is decided per machine, so the L6 sentence "choose a different move" (note:288) offers a remedy that cannot work. The note writes a reopen guard for every trigger (note:177) but requires guardability only when moves are listed (L6, note:262), and it puts the guard operand in slice 4 (note:359) while slices 1-3 ship take and put back.
  Scenario (slice 1-3, or any host whose lifecycle a block also moves): PS-12 is Ready with 4 clamps. Someone reopens RP-4 — no guard exists — changes the clamps to 1 and saves. Sam confirms PS-12: 4 clamps leave. Section 5.2's "the reopen guard sees the waiting slip" (note:237-238) is not true there.
  Amend: (a) move the "no slip waiting" guard into slice 1, and refuse line writes on the host while a slip waits (see W1); (b) say plainly what apply does on an unguardable machine: refuse the block with a sentence naming the other block, for every trigger; (c) say what happens when a later block makes a guarded machine unguardable (today the whole compile refuses).

A5. [production-harm · the time of the stock movement is wrong; an unlisted time ruling]
  effectiveAt is the server instant when the slip is drafted (note:192), the header is frozen once Ready (document-posting.ts:469-495), and confirmation is a separate later call (note:229). The kernel orders and values by effectiveAt and bounds backdating (packages/postgres-provider/src/inventory-posting-service.ts:4410-4420).
  Scenario: Sam drafts PS-12 Friday and walks away. It is confirmed three weeks later. The stock is recorded as leaving Van 2 on that Friday, the moving average is taken at that Friday position, and either the period is closed, or the backdate limit refuses, or it posts backdated behind three weeks of other movements. The note has no sentence for this and says "No ruling on ... time ... is introduced" (note:379).
  Amend: a Ready slip or return older than a company setting (default: same business day) refuses with "This slip was prepared on {date}. Discard it and take the parts again." List it as a one-way door.

A6. [production-harm · quantity wrong by a unit factor]
  The host quantity is taken to be in the item's base unit (note:128, :190, D6) and nothing checks it. The slip's unit is filled from the item, so the kernel's unit check always passes.
  Scenario: a fabricator's line says 2 (lengths of 6 m bar); the item is stocked in m. 2 m leave stock, 12 m left the rack. The review does show "2 m", which is the only defence.
  Amend: the member takes an optional line unit field; when present and different from the item's base unit the take refuses with a sentence. Until X39, apply warns when the line table has any unit-like field that is not mapped.

A7. [production-harm · one-way door not listed: costing and retirement]
  A return must use the same costing as its issue, and its issue operation must still be active (document-posting.ts:298-299, :314). L8 tells the owner to "change that setting" (note:290), and retirement keeps both engine operations active (note:338).
  Scenario 1: the owner starts quantityOnly (slice 1), later switches to withCost. Slips already Taken hold quantity-only facts; the note does not say whether their returns stay quantity-only, refuse, or are valued.
  Scenario 2: the block is retired with PS-14 Ready. "A retired block can ... never take" (note:338, C10) covers the draft route only; the issue operation is active and PS-14 can still be confirmed.
  Amend: costing is fixed once any slip is Taken (a change mints a second operation pair), retirement discards or refuses waiting slips, and both are listed as doors. C10 must post a waiting slip after retirement, not only call the draft.

A8. [production-harm · recorded IDs collide; door D5]
  IDs use stem custom_<host stem>_stock (note:156) but L8 allows one block per line table (note:264).
  Scenario: RP-4 has "Parts" and "Consumables" line tables. The second block derives the same slip, return and operation IDs as the first. It either overwrites the first block's posting declaration or is refused with no sentence. "One slip waiting at a time" (note:224) is also per host, so the two blocks block each other.
  Amend: stem by line table, or L8 becomes one block per record type with a sentence. Decide before D1/D5 are accepted, because recorded IDs replay forever.

A9. [production-harm (visible, not silent) · record stuck]
  Outstanding = line quantity - net taken (note:188). A stock line with a negative quantity (a credit line of -1 clamp) has outstanding below zero with nothing to return, so "settled" is never TRUE and the put-back draft finds no slip (note:227-228). The only sentence is for Take (note:300).
  Amend: say whether such a line is "Not from stock" or a refusal at the guard, with its sentence.

=====================================================================
AMENDMENTS — WORDING (claims, controls, slices, generic-ness)
=====================================================================

A1. [wording today · becomes production-harm the day a line's Item link is editable]
  Outstanding is keyed on host line and quantity only (note:187-188). Item is not part of the comparison. Today that is safe only because the editor sends a line's links on create and never on update (apps/web/src/document-editor.ts:3976-3990), so an item swap is "remove line, add line", which the design handles. The note does not state this dependency. I did not confirm that the server's update operation refuses a relation input.
  Scenario once CUSTOMIZE-LINK-LATER or editable links land: Sam takes 2 m HOSE-12 on line 1; the line is changed to HOSE-16, qty still 2. Outstanding = 0, the guard says settled, HOSE-12 stays out and HOSE-16 never leaves.
  Amend: say the maths relies on create-only line links, and compare the slip line's item with the current line's item anyway (a mismatch is "put back in full, take in full"). Add the control.

W1. [wording + missing control · a claim about existing code that is false]
  "Lines can change only in the initial state, so a Ready slip cannot go stale" (note:237-238). Lines are editable exactly in the initial state (packages/customization/src/apply/editor.ts:102-116; enforced server-side through the header's update precondition, packages/postgres-provider/src/module-runtime-interpreter.ts:5237-5246, :5916-5921), and that is the state every slip is drafted in for a 'move' take (Open -> Parts used) and usually for button and line takes. A host with no lifecycle (allowed by L7, note:263) has no guard at all (packages/customization/src/apply/line-table.ts:270).
  Scenario: Sam's review of PS-12 is open; the dispatcher changes the clamps 4 -> 6 on the still-Open order; Sam confirms 4. Visible afterwards as "To take 2", so not silent, but C6 only covers reopen.
  Amend: reword 5.2; refuse line writes on the host while one of its slips is Draft or Ready (the kernel, which runs the confirmation, cannot see the host, so the check cannot sit "at Take"); add the control.

W2. [wording · citations that do not resolve]
  - packages/canonical-model/src/document-posting-engines.ts:183-204 (note:47): the file has 68 lines; the floors are at :47-68.
  - "line-rows.ts:11" (note:164) is packages/canonical-model/src/line-rows.ts:11, not in customization.
  - editor.ts:102-114 is the function editorLifecycle; it sets the header update precondition. The line effect comes from the interpreter lines in W1.

W3. [wording · "reuse what exists"]
  "No guard operand reads to-many rows" (note:85-86). G13's filtered aggregate over "the records that point at it through one declared link" exists and is read by validations (packages/canonical-model/src/filtered-aggregates.ts:17-27; packages/canonical-model/src/formula-validation-bindings.ts:55-75, :462-476). "No slip waiting" is a count of linked slips in Draft or Ready equal to zero. I did not confirm that a move guard admits an aggregate operand; the note must either reuse it for noneWaiting/allBack or say why it cannot. Only "settled" needs per-line maths.

W4. [wording · "Critical paths touched: none" is not supportable for slices 1-5 (note:363, record:4, :30)]
  Critical pathspecs (AGENTS.md:81-92):
  - A new inventory file needs a row in test/architecture/engines.manifest.json.
  - L1-L10 run at "activation and load" (note:253); packages/platform-runtime/src/release-activation.ts is listed.
  Supporting, not pathspecs:
  - The draft route moves Draft -> Ready: a new state writer, which the X3 census test reds on until classified (docs/design-notes/X3-GUARDED-MOVES.md:45-46).
  - The lineStock operand runs in the guard path X3 itself marks Critical for isolation and locking (X3 note:3).

W5. [wording · controls that would not turn red]
  - C7 (note:399) races a Take with the Parts used move. A Take only makes the lines more settled, so the test passes whether or not the guard runs inside the move's transaction. Race the Put-back draft against the move instead.
  - C11 and the slice-1 oracle (note:356, :403) ask for byte equality with the X9 fixture. The fixture is a renamed clone of the first-party bookkeeping draft, bound documentStock/v1, unit on the renamed account field, cost object sales_order (test/helpers/document-stock-fixture.ts:24-99; v3 only through :158-175). A Customize-minted type cannot be byte-equal under an ID map. Define the oracle as the compiled documentPosting block plus dependency reads.
  - C4 and C8 (note:396, :400) name mutations that slice 1-5 code cannot make. A return binding has no lines (packages/canonical-model/src/document-posting-schema.ts:55-60, :66-71) and the kernel builds it from the stored movement facts of the original (document-stock.ts:252-267). Location and "whole slip" are already the kernel's; these controls can only re-run X9's.
  - No control exists for A1, A2, A5, A7 or A8.

W6. [wording · the block is generic in shape but not in words]
  - "parts" is fixed in the minted type labels, panel and buttons (note:158, :165, :178, :200, :313-316). A fabricator sees "Job parts slip" for steel plate. Make the noun a declared setting, defaulting to the line table's label.
  - S04: a link cannot be added to a published type (docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md:30). A repair order built without an Item or Location link cannot adopt the block without a new type. The note has the sentence (note:283) but does not name CUSTOMIZE-LINK-LATER as a dependency.
  - take.moves and putBackOn are capped at 4 and guardRuleIds at 8 (note:117, :137, :142), while X3 requires binding every move into a guarded state (X3 note:27-28) and a lifecycle may have 12 states (packages/canonical-model/src/line-rows.ts:18). The cap is not derived; state the rule.
  - L1's tenant-only, company-owned requirement is justified by the kernel (document-stock.ts:90-96) and is fine.

W7. [wording · unbuildable detail]
  The draft permission is "copied from the host's transition permission" (note:172-173). A button or line host may have no lifecycle (L7) and so no transition permission; a 'move' host has several. Name the permission.

W8. [wording · contradicts existing archive rules]
  Relations are 'restrict' or 'retainReference' only (packages/canonical-model/src/schemas.ts:699). Under 'restrict' a host line with any live slip line, including one on a Discarded slip, cannot be removed (module-runtime-interpreter.ts:6113-6140), which contradicts "Line removed after issue" (note:330). State 'retainReference' for slip line -> host line and decide the same for slip -> host.

W9. [wording · dependencies and slice order not named]
  - Registering the host in costObjects needs a company-scoped get with a text label field (packages/canonical-model/src/ledger-cost-object.ts:31-70; packages/compiler/src/document-posting-admission.ts:160-166, reason costObjectRead). No L rule or sentence covers a host without one. Registration also offers the host as a cost object on manual journals; say so.
  - Slices 1-2 are quantityOnly, and the note itself says X22 refuses an unvalued issue against managed stock in an enrolled company (note:213-214; docs/design-notes/X22-INVENTORY-POST-BIND.md:44). Their checkpoints can only be shown in a company that is not enrolled; say so or lead with withCost.
  - Section 9 rests on X5-DOCGEN, which is unmerged (note:9). "Dr cost of sales" (note:348) is asserted, not cited.
  - Hand put-back after Done with take.when = 'move' leaves "To take" with no button to take again (note:196-202).

=====================================================================
ONE-WAY DOORS
=====================================================================
D1 (member shape): not safe to accept until A2, A7 and A8 are settled; each changes the replayed shape or the recorded IDs.
D2 (person-confirmed): safe; it is the kernel's rule (document-posting.ts:288-289).
D3 (cut = full return + re-take): accept only with A3.
D4 (price on host, cost on slip): safe.
D5 (recorded IDs): amend the stem (A8).
D6 (base unit): accept only with A6.
Not listed and should be: the effective time of a slip (A5); costing fixed after first take and what retirement leaves live (A7); registering the host as a ledger cost object (W9).

=====================================================================
CLAIMS VERIFIED AS TRUE
=====================================================================
- Binding v3 issue/return, quantityOnly or movingAverage: document-posting-schema.ts:61-72.
- Engine roles and return roles: packages/canonical-model/src/inventory-document-posting.ts:89-136. Rungs 26/27/28: :31-35.
- Declaration checks at the cited lines of document-posting.ts (confirmation :288-289, lines :321-342, roles :366-430, posted state :451-468, freeze :469-495, permission :496-506, return shape :296-319).
- Section 2.2's five reasons the host cannot carry the binding.
- Once-only keys: 0099:20-21 (source record), 0100:3-5 (one full return per original transaction), 0101:2-3 (one reversal per movement).
- Negative stock policy: inventory-posting-service.ts:4634-4646.
- The kernel does not read the item's inventory policy (no reference in the posting service, document-stock*.ts or 0099-0101).
- Cost object forced into the slip's company: document-stock.ts:168-170, :238.
- X3 is built; guards run inside the move's transaction after the row lock (X3 note:30-39). Line create, update, archive and restore read the header FOR SHARE (module-runtime-interpreter.ts:5736-5777 into :5886-5895), so they serialize with the host lock the draft takes.
- Operation reader top is 44 (BOOKING_EXACT_SET_OPERATION_READER; highest *_OPERATION_READER constant across packages); migration top is 0127.
- Recorded-IDs precedent: packages/customization/src/billing-binding.ts:105-162. DRAFTER_EXCEPTIONS: packages/customization/src/ai-draft-kinds.ts:404-415. Move operation IDs: packages/customization/src/apply/lifecycle.ts:175-196.
- No Customize member writes a stock block; declareJournalCostObject is ledger-only (packages/customization/src/apply/ledger-cost-object.ts:23-27).

NOT VERIFIED
- That item and location are tenant-shared and stock is keyed by company (note:333); I did not find the ownership declarations.
- How 0104 treats a quantityOnly issue at runtime in an enrolled company (refuse vs. hold); only the X22 design sentence was read.
- X5-DOCGEN.md (unmerged branch) was not read.
- packages/compiler/src/document-stock-dependencies.ts:9-104 and the X9/X22 packet records were not read line by line.
- Whether a line update operation refuses a relation input server-side (A1), and whether a move guard admits a G13 aggregate (W3).
