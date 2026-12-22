VERDICT: MERGE (F1 is fixed on the form and the drafter path. No new path binds a signer nobody chose or lets one person sign for another. One narrow way remains for two links to READ alike on the form, N1; the approver's page still tells them apart by relation ID, so it is a note, not a FIX.)

Packet SIGN-SLOT-CUSTOMIZE-S3, tip bacddfcb0.
Basis: static read only. Nothing was run (no pnpm, no PostgreSQL). Full CI has not run on this tip; the record says
the evidence re-dispatch 48668270654 was still running. "Should kill" below is from reading, not from a run.
Range read: 00c62ee10 (the commit the review read) to the tip.
- 00c62ee10 -> 7506d0265 (merges of main and S2): of the S3 signing files only two differ. customization-service.ts
  gains main's recorded-profile code (not signing); the floor test gains S2's try/finally (B1). The other seven
  production files are byte-identical.
- 7506d0265 -> e91a948c8: fix round 1 (a7678953a, 740e97881, ba3721536 and record commits). Read in full.
- e91a948c8 -> bacddfcb0: the TRAIN-2 merge, section D.
Untouched code was not re-read.

====================================================================
A. F1 — fixed, both paths
====================================================================
Form (apps/web/src/customize-screen.ts:1305-1338)
- Each option reads: The <contact type> in “<the link's own label>” (relationLinkLabel: the label addLink stored on
  the column or field that shows the link; the ID's words when no page shows it). addLink refuses a second link
  whose name slugs the same on one record type (apply/link.ts:163-168), so links read differently as created.
- With two or more links the first option is an empty "Choose the link that names the signer", selected, and the
  select is required. signatureSlotSubmission drops an empty value (:1403-1411) and the server refuses it:
  "<type> has more than one contact link; choose one." (signature-slot-draft.ts:303-321). Nothing is picked by
  order. Document to sign gets the same treatment.
- The chosen relation is the one on the slot's signer party and on the sign link (both from r.signer.relationId).
  "Signer is shown as" and the roleId stem default to the link's label.
Approver
- New sentence on the slot: The contact in the link “X” signs, shown as “Y”. (render.ts:1033-1041)
- The sign link drafted in the same change set already says "to the verified contact on <relation ID>"
  (render.ts:746-757). The first review had not read this sentence. It is unique per link.
Drafter (ai-draft.ts:624, :1555-1571, :1648)
- The prompt lists each signer as: relationId "link label" (a <contact type>). `signer` is matched on the relation
  ID only, through the same resolveSignatureSlot. Omitted with two links is the same refusal; an unlisted value is
  "Choose a listed contact link". There is no by-label or by-order resolution.
Test and control: sign-slot-two-contacts covers the labels, no preselection, the bound relation on slot and link,
the approver sentence and the empty-choice refusal. Control sign-slot-who-signs (drop the empty option) should kill
it on the options assertion; its anchor text is present once at the tip.

====================================================================
B. P1-P10
====================================================================
P1 done. findSignatureSlot: field ID, else name within `entity`; a name on two record types is refused.
P2 done. Change consent wording and Retire say "<slot> on <record type>".
P3 done. Link name posts empty; the server picks the free name. Packet claim 10 now holds from the form.
P4 done. Language posts empty by default; the server takes the chosen document's locale.
P5 NOT done, recorded as such ("text did not reach this lane ... owed to the orchestrator"). Still a compiler
   refusal at draft, never a binding.
P6 NOT done, recorded the same way. Still an "already exists" refusal.
P7 done. Sign links drafted earlier in the change set count as taken names.
P8 done. The textarea holds the current words. The form still does not show "Saved as revision N"; the review
   page shows N.
P9 done. Form path, drafter schema and consentWords count NFC code points; browser length attributes removed.
P10 done. Next revision past 1,000,000, or a failed floor read, is C10 (fails closed).

====================================================================
C. S2 B1-B4
====================================================================
B1 done. The en-US row is stored in a finally, and the sign-slot-floor mutation touches the amend path only, so it
   no longer kills floor-form or c12.
B2 done. Viewer's permission set asserted equal to the issuer's minus void-signature; can_download true,
   can_void false; issuer can_void true.
B3 PARTLY, and the record claims no more than it did. Done: record's contact replaced after the invitation -> the
   line reads ended and the old invitation no longer opens; control sign-slot-wrong-signer mutates the recipient
   join in 0138 (anchor present once). Still without test or mutation: the account-generation join, the realm
   join and the obligation release/fence predicate named in the same B3 item.
B4 done. A compiler-retired slot is read by the real platform.signature_slot; the released JSON is asserted to
   carry lifecycle 'retired'; only the sign link is redirected, and restored in a finally.

====================================================================
D. TRAIN-2 merge — no signing behaviour changed
====================================================================
- bacddfcb0 changes the record only.
- Tip against the TRAIN-2 parent d4b608810 (whole tree): the only differing files are S3's own. The resolution
  altered no TRAIN-2 file.
- Tip against e91a948c8: signature-slot-draft.ts, signature-consent.ts, customization-service.ts, migration 0138
  and all of apps/api are identical. The diffs of customize-screen.ts, render.ts, targets.ts, surface-runtime.ts
  and canonical-model schemas.ts have no line mentioning sign, consent, contactRelationId, invitation, recipient or
  customer link. What came in is FAB-GAPS-2 (ratio form, later link on an owned line table, decide-link record
  lock), LINKED-STEP S2 (Return) and wording.
- One interaction: a later optional link is now allowed on an owned line table. If it points at a contact that is
  P5's case (offered, then refused by the compiler), not a new binding.

====================================================================
E. Notes (non-blocking)
====================================================================
N1. Two links can read alike after the owner relabels a list column. Arrange's relabel is on the screen
    (customize-screen.ts:2145) and has no uniqueness check (apply/list-view.ts:157-159); relationLinkLabel returns
    the first surface object that carries the relation. Relabel the Guarantor column "Customer" and the form shows
    two "The contact in “Customer”" options, and the new slot sentence is the same for either. Nothing is
    preselected, and the sign link's sentence in the same review names the relation ID, so a wrong choice is
    visible before it is live. Close it cheaply: when two signers of one target share a label, append the relation
    ID in the option, the prompt line and the slot sentence (the existing link form at :1022 always does).
    Also: a column relabelled on the list but not on the record page shows whichever surface comes first. I read
    addLink's label producers (list column, page field, editor link); I did not search every other surface object
    that could carry a relation and a label.
N2. No drafter test with two contact links. The path is the form's resolver, so I accept it; one case would pin it.
N3. Record: Claims 2 and 10 are now true as written. The Controls heading says 5 but lists three, with stale local
    counts; the fix-round section has the current ones. P5, P6 and the rest of B3 should go into the S3b owed list
    by name, since the lane never saw their text.
N4. nextConsentRevision's catch turns every failure of the floor read into C10, a cancelled request included.
    Fails closed.

Not checked: S2 review C1-C6 and S3 review W3-W7 (not asked), CI results, any mutation by execution.

## Orchestrator ruling (2026-12-11)

MERGE (Mythos confirm read). Integrates into TRAIN-4 by a real merge onto the current train head; lands only after that train's full CI is green with its controls. N1 (append the relation ID when two signers share a label), the missing two-contact drafter test, and P5, P6 and the B3 remainder go into the S3b owed list by name.
