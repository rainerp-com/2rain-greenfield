Verdict: REVISE
e8aa77fbd9a0463675a7953b234299e013bd1427

Read: the packet's own 13 commits (0d464431c to e8aa77fbd) against cacd284d7, the design (RENTAL-JOURNEY-1, P4), migrations 0007, 0060,
0087, 0124, 0127, 0130, 0138, and trial merges made in memory. Nothing was run.
In short: the guard itself is sound. I found no way into the guarded state without a valid signature, no crossed company, no wider grant.
One defect blocks, in what the approver is told.

## Blocking

### B1. Adding a signature slot now freezes a record type's edits; the approver is not told, and nothing in Customize undoes it
`packages/customization/src/apply/document.ts:171-172` calls `lockRecordTerms` for EVERY new signature slot, guard or no guard.
The approver's text for a slot (`render.ts:1353-1367`) names the slot, the consent, the signer and the consent words, and nothing about edits.
No other line of `render.ts` says it (progress has the precedent: "Only the initial state allows edits"). The slot form (`customize-screen.ts:2311-2335`) is silent too.
The sentence exists (`signedMoveLockSentence`), but only the guard's form and the guard's rule text use it.
Scenario: Work Order has stages Intake, In progress, Done and no line table; today it can be edited in every stage. 40 orders are In progress. The owner
drafts "Ask a contact to sign", with no rule on an action. The review says a slot is added. It is approved and goes live. From then on all 40 orders
refuse every edit and every link change. Nobody read that this would happen.
It also cannot be taken back: `retireSignatureSlot` (`document.ts:271`) leaves the edit rule in place, and I found no change kind that lifts it.
"Require approval for changes" only allows approved edits; it does not remove the lock. The record's "Owner may change" line says the lock comes with
the slot, but the person approving reads the review, not the record.
Fix:
1. Say it wherever a slot is added and the lock takes effect: approver text, draft page and assistant (one shared sentence). Compare the update operation's
   edit rule before and after, so it is said only when it changes, and also when a guard or a decide link causes it.
2. Make it reversible: retiring the last slot of a type lifts the lock this packet set, if no guard or decide link needs it, and the retire text says so.
   If the lane prefers not to, the sentence must say it stays, and the record must put that to the owner.
Test: diff text of a slot-only change on a type with stages names the first stage; the same on a type that already has the rule does not. Add a control.

## Should fix in the same round (not blocking; loud, and it can be recovered from)
- **N1. The page and the refusal contradict each other after a plain move.** The guard needs the exact header revision; the Signatures section now looks past moves
  (0223 `signature_source_past_moves`). Quote, PDF signed in Quote, Approve, Contract: refused with "Contract waits for the customer's signature on this version",
  while the page shows "Signed v1 by Morgan" and no longer adds "record changed since". Nothing says that the way out is Void signature, new PDF, new request.
  The design's own stages (Quote, Approved, Contracted) lead there whenever somebody asks for the signature one stage early. Refusing is the safe choice and
  the record names it for the owner; the missing words are the fault. Fix: a line in the section such as "signed before the record was last moved; a move that
  waits for it needs a new signature". The test at `signed-move.test.ts:334` pins the silent state, so change it too.
- **N2. "A record changed after signing must be signed again" is too wide.** Only the header and PRINTED line tables are compared. By reading, a line write does not raise
  the header revision unless the header keeps a total. So a type with lines whose document prints only the header can be signed in the first stage, get another line,
  and still move. The customer never saw lines, so the signature is not false, but the sentence is. Say "the record or its printed lines", or refuse such a template.
- N3. "so what was signed cannot change afterwards" (`guard-move.ts:185`): a LATER move with its own fields, or a staff-approved change in a later state, can still
  change it. The second is listed in the record, the first is not. `lockRecordTerms` also keeps an existing edit rule while the sentence always names the first stage.
- N4. A void AFTER the move leaves the record in the guarded state. That is reasonable (nothing is moved back) but neither the record nor any sentence says so.
- N5. A signature given under an older design, template or consent revision still counts for an unchanged record. Sensible, but an owner's choice nobody wrote down.

## Ways into the guarded state
| Way | Guarded? |
|---|---|
| Record page, board, bulk, assistant, workflow | Yes: one gateway, one `prepare` step; the guard is decided on the stored, locked row |
| Another action into the same state, or one added later | Yes: the binder refuses a release that leaves any move into that state unbound (X3 A3) |
| Linked step from another record | Closed: a linked step may not move a type customers sign (M11), also on LINKED-STEP-MOVE-2 |
| Customer's Decide link, posting or stock engine, capability | Closed: such a move or lifecycle is refused at compile |
| Booking stages | They only limit bookings; they move nothing |
| Create, import, copy | A record starts in the first state; no input contract holds the state field, and a guard on the first state is refused |
| Archive and restore | Same state back, two revisions higher, so an unmoved record needs a new signature |
| Rule approved after the record was made | Read at the press, so older records wait too; those already past it stay |

## Signature, locks, races
- Void before or beside the move: refused. Void and sign lock lines, header, obligation; the move holds the header and then locks the obligation. Same order, no deadlock seen.
  The function is VOLATILE and re-reads after the lock, and the transaction reads committed data, so a void or an edit committed while it waited is seen.
- Header or customer link changed: the revision rises, refused. Linked NAME changed: not compared, but a template prints fields and not links, so the name is not on the paper.
  The company name is on it and is not compared; the record says so.
- Another record, company, tenant or slot: each is in the key of the one obligation row read. Wrong slot has no test or control (each test type has one slot).
- Faking: a signature needs the contact's passkey answer. A person who may enroll contacts could enroll themselves; older than this packet.
- The refused person reads the action and the signer's label, never a name or a reason. Anyone allowed to press the move sees that.
- Stuck records: a holder of void-signature and issue can always void, print and ask again. Nobody can take the rule off (listed in the record).

## Functions and grants (all of 0223)
| Function | Rights | search_path | Tenant and company | EXECUTE |
|---|---|---|---|---|
| `north_star_internal.transition_guard_signature` (new) | definer, volatile | pg_catalog, pg_temp | session tenant and environment; company from the stored row | revoked from PUBLIC; `north_star_module_runtime` only |
| `platform.signature_source_past_moves` (new) | invoker, stable | same | tenant passed in by its one caller | revoked from PUBLIC; nobody |
| `platform.signature_record_lines` (replaced) | definer, volatile | same | `document_identity()`, view permission | keeps 0138's: `north_star_runtime` only |
Compared by text with 0138: one expression differs, every earlier condition is there. Owner is the migration owner, as for its neighbours. No table grant, role or
permission. The display helper matches the writer's `auditFieldId` spelling and falls back to "changed" when a revision has no pure move document.

## Controls
All eight remove what they name; each `original` occurs once, as do the two re-pointed ones, with their mutation unchanged. Missing: B1's words; the slot key.
`signed-move-void-counts` does not prove the obligation lock: the header lock alone already orders the race.

## Fit with the others
- **CONTRACT-DRAFT-1, BOOKED-STAGES-1**: member shape and refusal match the design; both merged this branch (file renamed 0227, same bytes at CONTRACT-DRAFT-1), so B1's fix must reach them.
- **LINKED-STEP-MOVE-2**: no clash in product files. A linked step can never do the signed move; the other way round (the signed move also does a step) is allowed, one transaction.
- **OWNER-DEPOSIT-1**: its warning is drawn on the confirmation page before the press and does not depend on the guard. This packet touches neither `surface-runtime.ts` nor
  `board.ts`, so an allowed or refused move showed it already. The error page after a refusal does not repeat it. No test covers a held, signed record.
- **Named approver**: the approval is used first, then the guard refuses, and everything rolls back, so the approval survives. Signing does not raise the revision, so one version
  can carry both. The approver's page does not say that a signature is also awaited.
- **DOC-GRANTS-1**: until it lands nobody on an installed company holds the document rights, so a signed move there could never be made. Do not offer this rule on staff pages before it.

## Join into BATCH-253 (64b706de5)
- Migration: 253 already uses 0223 to 0228. The next free number is **0229**, not 0227. DOC-GRANTS-1 also claims 0223, so decide the two together.
- Re-point after renaming: the five SQL entries of `SIGNED-MOVE-1.expected-red.json`, `sign-slot-issuer-authority` (S2) and `sign-slot-wrong-signer` (S3). Rebuild the schema snapshot.
- Rung 144 is free in the OPERATION ladder on 253 (its highest is 143; 253's 144 is a SURFACE reader). Keep it unless another row takes it first.
- Text conflicts only in `ci.yml`, `package.json`, `expected-red-live-target.test.ts` (CLASSIFIED: 253 has 1563, here 1546; count again) and `reachability-producers.ts`.
- Shard 179 gets a third file (200 + 250 + 240 s). Slots change the bytes of existing chains: re-pin SIGN-HOSTED-PROOF-1 and other slot fixtures instead of loosening them.

## Not verified
Nothing was run: test counts, control results and the void race are the lane's. Line writes leaving the header revision alone (N2) is by reading. Whether anything beyond the
edit approval could lift B1's lock was searched, not proved.
