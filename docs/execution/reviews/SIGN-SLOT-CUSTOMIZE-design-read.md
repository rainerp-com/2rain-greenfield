VERDICT: BUILD WITH AMENDMENTS (11 amendments; 1-7 are production-harm and must be in the note before S1 starts)

Read: origin/packet/SIGN-SLOT-CUSTOMIZE-DESIGN 58ad004ab against origin/packet/X14-SIGN-4A1 4ad08b8e4.
The diff is two docs only (docs/design-notes/SIGN-SLOT-CUSTOMIZE.md, docs/execution/packets/SIGN-SLOT-CUSTOMIZE-DESIGN.md).
Every file:line below is on 4ad08b8e4. Nothing was run; this is a read of the code, no tests executed.

The core idea is sound: amend + retire members, revisions that only rise, a stored-revision floor, plain sentences.
The design misses one existing path (Roll back), orders its slices so the trap it closes is open for a slice, and
can create slots that can never be signed or deleted.

------------------------------------------------------------------------------------------------------------
AMENDMENTS
------------------------------------------------------------------------------------------------------------

1. [PRODUCTION-HARM] Roll back bypasses L1-L4; the induction in §4.1 is false as written.
   Code: packages/postgres-provider/src/customization-service.ts:2504-2555 swaps to the predecessor release with no
   candidate compile. The consent check runs only in compileCustomizationCandidate
   (packages/customization/src/candidate.ts:114), whose only caller is sandbox-worker.ts:74. The only guard on
   rollback today is assertOpenItemRolesKept (customization-service.ts:2534). After a rollback, drafts chain from
   the restored release (customization-lineage.ts:27-29).
   No patch member can lower a revision or remove a slot (apply only appends, apply/document.ts:137-140; the only
   retire kind is patch.ts:520), so Roll back is the one reachable way to break L3/L4, and neither §7 nor §9 names it.
   Scenario A: Hilltop publishes the damage-waiver amend (rev 2 -> 3). The counter requests one signature; rev 3
   bytes are stored (0128:569-570). The owner spots a typo and clicks Roll back. The slot is at rev 2 again. The
   owner uses Change consent wording; S2's interim rule ("package revision + 1", note line 435-436) proposes 3 with
   new words. Publish passes (the parent holds rev 2). Every Request signature is then refused with the generic
   refusal (0128:571-572). This is exactly the §1.3 trap.
   Scenario B: owner adds the slot, a customer signs, owner rolls that release back. The Signatures section is gone
   (packages/postgres-provider/src/document-attachments.ts:254-259): the signed receipt cannot be downloaded or
   voided from the record, and the approver line reads "Removes the signature slot ... Its files stay in
   retention" (render.ts:660-664), which §5.4 says can no longer happen.
   Amend: add a rollback case to §7 and a door to §9. Either (a) a rollback guard beside :2534 that refuses a
   reverse edge which removes a signature slot or lowers a consent revision, with a sentence, or (b) allow it and
   make it harmless: the floor ships before any amend form (amendment 2), and the Signatures section is shown
   whenever the record has obligations, not only when the current release has a slot. Add a service-level control
   `sign-slot-rollback` (mutation: drop the guard / drop the obligations-driven section).

2. [PRODUCTION-HARM] Slice order: the floor must land before the first form, and S2 does need a migration.
   - §8 says "Slices 1, 2 and 4 have none." False for S2: platform.signature_record_lines (0128:968-989) returns
     neither consent_digest nor a revision, release or fence for the open line. §6's "under consent revision N" and
     "the invitation ended" lines cannot be built without changing that function (db/migrations/**, Critical).
   - S2 before S3 ships a form whose proposed number ignores stored rows (scenario 1A, and §7.7 re-baseline).
   - S4 "beside S2 or S3 after S1" is false: its builders read signatureTargets (S2) and the next revision (S3).
   Amend: S1 rules and members -> S3 migration (floor, record-lines columns, C12) -> S2 forms and record -> S4.

3. [PRODUCTION-HARM] The form can publish a slot that can never be signed and, under L4, never deleted.
   The slot's compile rules (packages/compiler/src/documents.ts:465-534) do not require what the sign link and the
   request need: a company-scoped header query (documents.ts:59), the link target list's conditions
   (packages/customization/src/targets.ts:463-476), and a record type with a legal entity and its own table
   (0128:245-246, :322-323). §5.1 defines a signature target by documents.ts:490-521 only, and makes slot and link
   two publishes.
   Scenario: a handyman business has "Call-out" with a template whose header query is not company-scoped. New
   signature slot offers it; the owner publishes. The link form never lists that template. C4 forbids deleting the
   slot and C11 keeps the name "Customer signature" taken on Call-out forever.
   Amend: signatureTargets is the intersection with the customer-link targets (and the 0128 storage predicates);
   and the form drafts slot + sign link as one changeSet (patch.ts:644-650 admits both members; the server mints
   the fieldId, so the link catalogue does not need to see an unpublished slot). Drop the "two publishes" decision.

4. [PRODUCTION-HARM, blocked forever] Say which compile rules a retired slot is exempt from.
   signatureSlotRefusal requires an active record type and active template (documents.ts:497-504) and an active
   signer link and contact type (:508-521), for every slot. The note exempts only the template, by implication
   (C14). A retired slot stays in the package forever (L4).
   Scenario: Hilltop retires "Customer signature", then a year later tries to retire the "Customer contact" link or
   the Rental agreement type. Compile refuses with "The signer must be a contact named on this record..." about a
   slot nobody uses, and there is no way to remove it.
   Amend: a retired slot skips :497-521 and :532; retiring a type, template or signer link with an ACTIVE slot is
   refused with a C14-style sentence. Also: targets.ts:1097-1110 has no lifecycle filter, so the link form would
   offer a retired slot (add the filter in S1); and platform.signature_slot (0128:212-215) ignores lifecycle, so
   add a retired check to signature_staff_terms (0128:494-497) in the S3 migration as the second fence. Today
   `sign-slot-retired-no-link` rests on the compiler alone.

5. [PRODUCTION-HARM] A dead invitation still reads "Awaiting signature".
   Any activation ends every live invitation (0128:279-280); Replace invitation needs a live predecessor
   (0128:672); the record prints "Awaiting signature - vN" from status alone
   (apps/web/src/surface-runtime.ts:6457-6458). §6 rewrites the line only when the consent digest differs, and §5.2
   tells the owner invitations stop only when a consent change is published.
   Scenario: the owner publishes an unrelated field on Friday. The customer's link is dead. Staff see "Awaiting
   signature" all week and nobody re-requests. Same for an open obligation on a retired slot: it awaits forever.
   Amend: the open line compares the obligation's release_id/fence (0128:64) with the live pointer: "The invitation
   ended when the application changed. Request the signature again." Retired + open: "Not signed; this slot is
   retired." Every publish summary that has live sign invitations says so, not only the amend. Add a control.

6. [PRODUCTION-HARM, low] The floor function trusts a caller-supplied tenant.
   §8: consent_revision_floor(t uuid, e uuid, consent text), SECURITY DEFINER. The 0128 runtime readers take the
   tenant from platform.document_identity() (0128:981, :996); the functions that do take (t,e) prove a staff
   session first (0128:447-451). As drawn, any holder of the grant can ask about any tenant's consent IDs.
   Amend: no t/e parameters; derive from the session identity. `sign-slot-floor-grant` would not catch this; add a
   PG control (tenant A's session asks for tenant B's consent ID and gets 0).

7. [PRODUCTION-HARM, false statement to staff] C13 cannot be told apart from other changes.
   The note cites 0128:695-697 for the signature commit's re-derive. Those lines are contact_staff_commit. The
   signature commit's compare is 0128:528-531, and before it the API compares the reviewed digest
   (apps/api/src/contact-identity.ts:238-239). Both fail for any changed term: recipient, version, release, fence,
   pointer, record label, session.
   Scenario: the record's contact is changed while the page is open; staff are told "The consent changed while
   this page was open", which is untrue.
   Amend: either a true general sentence ("Something on this request changed while this page was open; open
   Request signature again.") or have the API compare the fresh terms' consent with the reviewed one before
   choosing C13. Also contact-identity.ts:207-214 reads terms.hours from any non-null terms; the C12 refusal object
   needs its own branch there. Fix the citation in §2, §4.4 and §7.2.

8. [SLICE ORDER, unnamed work in S1]
   - UPGRADE_PATCH_KINDS (packages/customization/src/upgrade-diagnostics.ts:4-44) must gain both new kinds, or a
     tenant with one amend in its chain is refused the next first-party upgrade (unadmittedMembers, :100-121).
     Say how upgrade replay treats an edit of an existing documentFields declaration (upgrade-replay.ts:59).
   - The drafter coverage test fails closed on any patch kind that is neither drafted nor excepted
     (ai-draft-kinds.ts:41, :392, :724-732). S1 adds two kinds three slices before S4, so S1 needs dated
     DRAFTER_EXCEPTIONS entries.
   - "The retire-template form gains: Also retire the signature slots" has no member: retireDocumentTemplate
     carries only retireCustomerLinks (patch.ts:519-525). Name it (a changeSet of retireSignatureSlot then
     retireDocumentTemplate, or a new key).
   - New candidate and apply rules run on every recorded step when a chain is reproduced
     (customization-service.ts:2786-2870). C11 on add would make any existing chain with two same-named slots
     CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE. Fine pre-tenant (ADR-0066); say so.

9. [CONTROLS THAT WOULD NOT TURN RED]
   - `sign-slot-retired-history`: the mutation is "keep the active-only filter at document-attachments.ts:256".
     There is no such filter; :256 tests type and record type only. A retired slot is still type 'signature', so
     the test passes with no code change and the mutation is a no-op. Replace it with the rollback control
     (amendment 1) and a mutation that adds a retired filter.
   - `sign-slot-never-deleted`, second half ("then re-add => refused"): once deletion is refused there is no
     release to re-add against. Drop it.
   - `sign-slot-consent-rises`, `-consent-id-fixed`, `-never-deleted`: no member can produce these packages (amend
     step 4 fires before C3; nothing removes a slot). They are unit checks on hand-built packages only; the live
     path is Roll back. Keep them, add amendment 1's control.
   - `sign-slot-rerequest-new-consent`: with the mutation, contact_sign refuses at 0128:896 (stored consent vs the
     grant release's slot), so the test goes red as "sign refused", not with the quoted reason. Assert on the
     obligation's consent digest after the request instead. (wording)
   - S1 "Test it yourself: reverting to revision 2 is refused with C3" is unreachable for the same reason; and
     §3.2 steps 1 and 4 have no sentence in §4.4.
   - Missing: the Add summary prints the full consent text (only the amend has a control, yet §5.4 says the
     approver approves words); the dead-invitation line (amendment 5); C12 returned instead of NULL.

10. [ONE-WAY DOORS]
   Not listed:
   - Roll back versus "revisions only rise / never deleted" (amendment 1).
   - Name taken forever (C11) with no rename, and a template or signer change means a new slot. The slot label is
     shown to the customer (apps/api/src/contact-http.ts:73) and written into the receipt (0128:423). One wrong
     pick and the business's slot is "Customer signature 2" for good. Recommend: uniqueness among active slots
     only (suffix the minted ID when a retired slot holds the stem), or allow a label change. (wording/UX)
   - An amend's `revision` is free up to 1,000,000 (packages/canonical-model/src/schemas.ts:3348). A hand-written
     patch that picks the maximum freezes that slot's wording forever. Bound the jump at apply. (low harm)
   - The two new patch kinds and their schemaVersion strings live in every chain forever (amendment 8).
   Listed doors: 2, 3, 4, 5 are safe to accept. Door 1 is safe only with amendments 1, 3 and 4; without them
   "never deleted" turns three ordinary mistakes into permanent ones.

11. [GENERIC BLOCK - mostly wording]
   The mechanism is generic: no rental ID anywhere, any record type with a template and a contact link qualifies,
   rules are declared in the slot, link and consent. Gaps:
   - "Customer" is fixed in the panel title ("Ask a customer to sign"), the defaults ("Customer signature",
     "Customer") and the drafter guidance ("the customer signs"). A fabrication job's subcontractor or a rental's
     guarantor is not a customer. Use "contact"/"recipient", as the link form already does
     (apps/web/src/customize-screen.ts:788).
   - Signer is contact-only (schemas.ts:3369-3372): no staff or technician sign-off. Known 4b scope; say it in §5.1.
   - "Language: the company's locale" - targets.ts has no locale today. Name the source, and whether it is the
     tenant or one company.
   - Retire is signature-only, yet targets.ts:352 already reads `lifecycle` on document fields while the files arm
     has none (schemas.ts:3309-3318). Put one optional lifecycle key on both arms (reuse) or say why not.

------------------------------------------------------------------------------------------------------------
CLAIMS ABOUT EXISTING CODE
------------------------------------------------------------------------------------------------------------
False or misleading:
- 0128:695-697 as the signature commit's re-derive (it is :528-531). [amendment 7]
- "Slices 1, 2 and 4 have none" (migrations). [amendment 2]
- "the active-only filter at document-attachments.ts:256". [amendment 9]
- §4.1 "hold along the whole lineage by induction": not with Roll back. [amendment 1]
- §1.3 "the slot is removed and added again": no member can remove a slot today; only Roll back or a base
  change can. (wording)
Checked and true: customize-screen.ts:1024 and :787-788; targets.ts:350-352 and :1097-1110;
upgrade-diagnostics.ts:129-165 (message at :162); candidate.ts:114-124 (immediate parent only); render.ts:642-664;
schemas.ts:3324-3336, :3337-3378, :3351-3358 (title rule has no message); patch.ts:526-536;
apply/document.ts:109-142 and :42-62; documents.ts:475, :482, :490, :504, :521, :522-530, :532, :547, :32-56;
0128:42-53, :263-286, :440, :503, :519, :521, :566-572, :843, :879-884, :885-896, :427;
document-attachments.ts:254-259 and :273-275; surface-runtime.ts:6409-6440 and :6444-6524;
contact-http.ts:72-73 and :405; field-member-draft.ts:88-120; ai-draft-kinds.ts:151-158 and :342-346.
Void after the sign link is removed does work: the void path needs no link (0128:455-478,
contact-identity.ts:178-205), so §5.3's promise holds.

------------------------------------------------------------------------------------------------------------
HARM CLASSES LOOKED FOR AND NOT FOUND
------------------------------------------------------------------------------------------------------------
- Wrong person/record/company: the recipient is resolved in SQL from the record (0128:226-259); the design adds no
  client-supplied identity. The hidden fromRevision is a stale guard only.
- Client time: receipt time stays on the database clock (0128:206-210).
- History lost or editable: outcomes and consent rows stay immutable (0128:53-54, :147-148); the amend moves the
  slot, never a stored row. (Hidden, not lost, under amendment 1B.)
- Signature bound to the wrong revision or contact: contact_sign compares the stored consent with the grant
  release's slot (0128:885-896); a request after an amend takes the active slot's consent (0128:519).
- Unit booked while in repair / blocked forever by a signature: completion is 'none' (schemas.ts:3377), so a slot
  cannot hold or release anything. This is a 4b question, not this design's.
- Real e-signing in the rental walkthrough: the S2 walkthrough signs with a passkey end to end; no paper stand-in.
