VERDICT: BUILD WITH AMENDMENTS (8 numbered; all can ride in the build brief as wording, N1, N2 and N8 each with one added control). The amendments do introduce new production harm: N1 (stock taken twice), N2 (wrong quantity leaves stock) and possibly N8 (stock out that nothing counts). All three come from the new retirement, costing and stale-slip rules (doors D7, D8), not from the kernel.

Read: origin/packet/PARTS-FROM-STOCK-DESIGN 54fc89c57, amended docs/design-notes/PARTS-FROM-STOCK.md ("note") and docs/execution/packets/PARTS-FROM-STOCK-DESIGN.md ("record"), against the pre-amendment 0f6307b41.
Checked against: origin/main 79fdcdac3 (git archive, no checkout). Nothing edited, committed or pushed. Paths are origin/main unless prefixed "note" or "record".

=====================================================================
AMENDMENTS
=====================================================================

N1. [production-harm, new · stock taken twice after a costing change · rides as wording + one control]
  The note tells an owner who wants to change costing to retire the block and declare a new one on the same lines (note:302-306, D8 note:542). The new block gets a new stem and counts only its own slips: "all Taken slips and Returned returns of this block" (note:320), and L8 allows it because only one block is active (note:385).
  Scenario: RP-4 took 4 CLAMP-8 on PS-12 under the quantity-only block. The owner retires it and adds a with-cost block. The new block finds no slip of its own, shows "To take 4" and Sam takes: 8 clamps have left Van 2 for 4 on the order. The old block's panel and Stock column are retired, so nothing shows the first 4. RP-4 is "settled" and reaches Invoiced.
  Wording: outstanding counts the Taken slips and Returned returns of every block ever recorded on that line table (every stem suffix), and put back is offered for them through their own return operation. Control: mutation "count only the active block's slips"; take 4, retire, re-declare, the line shows "Taken 4" and a second take drafts nothing.

N2. [production-harm, new · wrong quantity leaves stock after retirement · rides as wording + one control]
  On retirement "the draft step, guards and line-edit rule retire", yet a Ready slip "can still be taken" (note:488, D8 note:542, C10 note:568). The line-edit rule and reopen guard are the only things that keep a waiting slip equal to the lines (note:221-225, :334-340).
  Scenario: PS-14 is Ready with 4 clamps. The block is retired. Someone changes the clamps to 1, which is now allowed. Sam confirms PS-14 the same day: 4 leave Van 2. The Stock column that would have said "To put back 3" is retired too.
  Wording: retirement retires only the draft operations and the settled/put-back guards. The "nothing waiting" reopen guard and the line-edit rule stay active; they are inert once no slip waits. The read-only panel stays while any slip of the block is Ready or out. L14 (note:391) protects only an active block's guards, so it must also cover a retired block whose guards are kept. Control: extend C10: after retirement with PS-14 Ready, a line write on RP-4 still refuses.

N3. [false claim about code · slice 1 is not buildable as written · rides as wording]
  "noneWaiting" and "allBack" are said to reuse G13 (note:93-94, :352-353). G13 refuses to count a record type that a registered capability writes (packages/canonical-model/src/filtered-aggregates.ts:137-142; the set is built from each capability operation's permission resource and read-back source, :212-216, and everything that links into them, :230-240). The issue and return operations must be capability operations (packages/canonical-model/src/document-posting.ts:275) and carry a transition permission whose resource is the slip or return header (:496-506). So both types are in that set and a guard that counts them is refused; the guard binder goes through the same check (packages/canonical-model/src/formula-validation-bindings.ts:480). The note's fallback (note:356-358) is conditioned on a different unknown.
  The line-edit rule (note:221-225) names no operand at all. A G13 total belongs to the record it is declared on, and slips point at the header, not the line. Whether a line rule could read a header total through a path was not verified, and it does not matter once the total itself is refused.
  Wording: the lineStock operand and rung 45 are in slice 1, unconditionally, with tests noneWaiting, allBack and settled; the line-edit rule is that operand in a validation bound to the line operations, reading the parent's slips. Strike "G13 aggregate (W3)" from §5.3, and correct note:67, note:93-94, the "if not already in slice 1" in the slice table (note:515), note:519-520 and record:49-50. Not verified: that a validation may bind archive and restore operations.

N4. [buildability trap · rides as wording]
  Same set, other direction. If the two draft operations (note:210-213) name the host as their permission resource or read-back source, the host becomes a server-written type, and so does its line table through the parent link (filtered-aggregates.ts:230-240). Every total over the host's lines then stops compiling with "A total cannot count records the server writes itself" (:137-142). Customize does mint such totals (packages/customization/src/apply/derived-value.ts:175). There is a second route to the same refusal: every record type in the module of a write target is swept in (:218-228), so a slip minted into the host's module does it too. Today each Customize type gets its own module (packages/customization/src/apply/record-type.ts:63, :103-124); the note does not say where the slip goes.
  Loud at apply, not silent, but it would refuse the block on RP-4 the moment RP-4 has a line total.
  Wording: the draft operations' permission resource and read-back are the slip and the return, never the host; the slip and return each get their own module, never the host's; the host is read under the caller's ordinary read grant. Add a test: a host with a line total takes the block.

N5. [record stuck, visible · the default contradicts §8 · rides as wording]
  The default settledOn is "every move into a terminal state that is not in putBackOn" (note:275-277). putBackOn defaults to empty (note:161). §8 says "Without it, Cancel is not guarded" (note:480).
  Scenario: a block added by hand (slices 1-4, before the drafter) with no putBackOn. Cancelled is terminal, so Cancel gets the settled guard. A customer cancels RP-4 before any part was taken: "Take the parts from stock first: 2 lines are not settled." The only ways out are to take parts nobody used or to delete the lines.
  Wording: when the lifecycle has more than one terminal state and neither list is given, apply refuses with a sentence asking which moves mean finished and which mean called off. Correct note:480 to match.

N6. [wrong pressure toward a false return, visible · rides as wording]
  A stock line is "a host line with an item whose policy is Stocked" (note:237), read at draft time. If HOSE-12 is made Non-stocked after RP-4 took 2 m, the line's wanted quantity becomes 0, 2 m shows "To put back", and the settled guard blocks Invoiced until someone posts a return of hose that is in the excavator. Note:484 says the change "does not change slips already taken"; the arithmetic defeats that intent.
  Wording: a line with anything out stays a stock line for its current quantity, whatever the item's policy now says.

N7. [wording · three small build details]
  - X3 requires a guard to bind every active move into a guarded state (docs/design-notes/X3-GUARDED-MOVES.md:27-28). L6 (note:383) lets the owner list one of two moves into Invoiced; the compile then refuses with X3's own message. Apply should add the sibling moves or refuse with a sentence.
  - The kernel requires a declared transition into Ready on the slip's machine (document-posting.ts:457), and the slip is to have no Draft -> Ready operation (note:196-197). Say the transition is declared and performed by the draft capability. Not verified: that a transition with no generic operation compiles, or that a precondition true in no state (note:198-199) is admitted. Fallback that is equally safe: the ordinary "initial state only" precondition, because the draft step creates and readies a slip in one transaction (note:322-323), so no committed slip is ever in Draft.
  - C4 (note:562) still names a mutation the draft code cannot make (a v3 return has no lines). It is a re-run of X9's control; label it so. The slice 2 row lists allBack (note:513), which belongs with putBackOn in slice 4.

N8. [possible production-harm, new · stock out that nothing counts · rides as wording + one control]
  The stale-slip step is new: the draft step moves a Ready slip to Discarded itself (note:317-318). The draft locks the host; the kernel's confirmation locks the slip and not the host (note:97-99, :337-338). The note does not say the discard is conditional on the slip still being Ready.
  Scenario: a company has raised its backdate limit. At 00:01 Sam's confirmation of yesterday's PS-12 is in flight while a colleague presses Take. If the discard is a plain write that waits for the slip's row lock, it lands after the post: PS-12 is Discarded with movements posted. The arithmetic counts only Taken slips (note:249-254), so 2 m and 4 clamps are out and RP-4 shows "To take".
  Wording: the discard locks the slip and writes only from Ready (the same guarded change as the Discard move); a slip that is no longer Ready is left alone and counted. Control: mutation "discard without the from-state check"; race a confirmation against a stale discard, the slip ends Taken, or Discarded with no movements, never Discarded with movements.

=====================================================================
FIRST-READ ITEMS
=====================================================================
A1 addressed (note:249-263, C22). Item is compared; the create-only dependency is stated.
A2 addressed (note:192-205, :312-313, C12, C13). No create path is a real mechanism; grants alone would not have been. See N7 for the two unverified details and the safe fallback.
A3 addressed (note:275-292, C14), subject to N5.
A4 addressed in intent (note:217-225, :361-369, L11, L14, C15, C16). Per-machine guardability confirmed at packages/compiler/src/workflows.ts:204-235 and packages/compiler/src/formula-validation-plan.ts:147-174. Not buildable in slice 1 until N3.
A5 different mechanism, backed by evidence and SAFE. Traced: the slip confirmation calls postDocumentIssue for issue and return alike (packages/postgres-provider/src/document-stock-executor.ts:413; packages/postgres-provider/src/inventory-posting-service.ts:1026, :1082), which passes the slip's effectiveAt (:1079) into the shared post (:1065). That turns effectiveAt and the recorded instant into business days (:1607-1616) and refuses when the gap exceeds the limit (:1832, :4410-4424). The limit defaults to 0 days (packages/domain/src/inventory/contracts.ts:516-521). So by default a slip prepared on an earlier business day cannot post, even by a direct call that skips the page. A company that raises the limit has declared that tolerance, and the line-edit rule keeps the slip's content true meanwhile. Two wording points: the note calls the bound "the hard limit" without saying it is zero by default, and the business day is the tenant's (:1609), not the company's (note:318). C17 exercises only the draft step; add a control that a direct confirmation of yesterday's slip through a minted type refuses with INVENTORY_BACKDATE_LIMIT_EXCEEDED.
A6 addressed (note:145-146, :245, L15, C18). The label heuristic for the warning is English-only (note:394-396); minor.
A7 costing fixed: addressed (L12, C19). Retirement: the rejection of "refuse waiting slips at retirement" is fair (confirmation is the kernel's), but the replacement creates N1 and N2.
A8 addressed (note:177-179, C20). A9 addressed (note:251, :265-266, C21).
W1 addressed (note:65, :334-338, C15), depends on N3. W2 addressed; citations resolve. W3 adopted, but adopting it produced the false claim in N3. W4 addressed (note:512, record:4). W5 addressed except C4 (N7). W6, W7, W8, W9 addressed (noun note:139-140; permission note:210-213; retainReference note:214-216, packages/canonical-model/src/schemas.ts:699; L13, D9).

=====================================================================
ONE-WAY DOORS (is the recommendation safe)
=====================================================================
D1 safe; N1-N8 do not change the member shape or the recorded IDs.
D2, D4, D5, D6, D9 safe.
D3 safe with settledOn, once N5 fixes the default.
D7 safe (default limit 0, traced above), with N8's guarded discard.
D8 NOT safe as written: N1 and N2. Safe with those two sentences.

=====================================================================
OTHER CHECKS
=====================================================================
Generic: holds. Any company-owned type with a lines table; noun, trigger, moves, unit and costing are declared settings; no business word is fixed.
Controls: C1-C3, C5-C23 can turn red for the stated reason, C4 excepted. Missing: N1, N2, N8, and the direct-confirmation control under A5.
Races re-checked with the kernel untouched: the kernel does not lock the host, but every guard includes "nothing waiting", so a slip or return being confirmed is still Ready (or already Taken) to a concurrent host move and the move refuses. The one gap found is N8.

NOT VERIFIED
- That a validation rule may bind archive and restore operations (N3).
- That a transition without a generic operation, or a never-true precondition, compiles (N7).
- How a capability executor writes rows of a tenant-minted type; no existing precedent was read.
- Whether the stale discard as built would be a guarded write (N8); the note is silent.
- X5-DOCGEN.md (unmerged) was not read.
