# SIGN-SLOT-CUSTOMIZE-S3 — The owner adds a customer signature from the Customize screen, and the assistant drafts the same; nobody types an ID or a revision

Status: STOP
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48653951248

Tier: FULL review later (owner brief). Branch `packet/SIGN-SLOT-CUSTOMIZE-S3`, **stacked on `packet/SIGN-SLOT-CUSTOMIZE-S2` (#252)** (merged in, not rebased); PR base `main`. No migration, no reader rung, no table, no new PostgreSQL shard (one subtest added to S2's shard-79 file). Design: `docs/design-notes/SIGN-SLOT-CUSTOMIZE.md` §3.1, §5.1, §5.4, §5.5. Closes walkthrough re-audit item 1 (`addDocumentField` signature was hand-typed JSON only).

## Claims
1. `targets.signatureTargets` lists each record type a published slot can be signed on: its templates that pass the customer-link conditions (active revision, company-scoped header query) with their `format.locale`, and its stored contact links (signers). `targets.signatureSlots` lists active slots with their current consent.
2. Customize → Documents and reports → **Ask a contact to sign · <record type>** drafts one change set: `addDocumentField{type:'signature'}` plus its sign link on the template's active revision (A3), so the owner can request a signature as soon as it is live. Defaults per §5.1 (slot "Signature", signer shown as the link's label, "Authorized representative", "<template> consent", the template's locale, "Send for signature"). The consent title and text are stored as NFC.
3. IDs are minted in the record type's namespace with the files-field stem; a name held by a retired slot gets `_2`, `_3`, … on field, consent and signer IDs (A10).
4. The consent revision is the server's: `draftSignatureSlot` reads the stored floor (S2) and drafts stored maximum + 1; unreadable ⇒ C10, nothing drafted.
5. The assistant drafts the same change (`addDocumentField` with `type: "signature"`, choices over listed targets only) and a consent change (`amendSignatureConsent {slot, consentText, consentTitle?, locale?}`) at the server's next revision, stepping up by at most 1,000 per member (K11); unreadable ⇒ C10. The dated `amendSignatureConsent` entry in `DRAFTER_EXCEPTIONS` is deleted (the `retireSignatureSlot` one stays: retiring is a confirmed form action, §5.3).
6. Approving a change (before Activate) and Roll back say how many sign invitations are waiting and that publishing ends them (§5.4, A5); a count that cannot be read gives the warning without a number.
7. An open record line says *Awaiting signature — vN, under consent revision M.* while its invitation is live, and *The invitation has ended. Request the signature again.* once S2's `invitation_live` is false (any activation, expiry, re-issued account, changed contact), never "Awaiting signature" on a dead invitation.
8. **Change consent wording · <slot>** (§5.2), one form per active slot, shows the current title, revision and language, carries the revision it was opened at (a stale form is C6), and drafts the amend at the server's next revision (K11 step-up as a change set); unreadable ⇒ C10.
9. **Retire · <slot>** (§5.3) drafts `retireSignatureSlot` with every sign link that asks for the slot in `retireCustomerLinks`; the form says signed receipts stay and can still be downloaded and voided.
10. A second slot on the same record type gets its own default link name (*Send for signature (<slot>)*), so the draft is not refused as a duplicate link.
11. `RENTAL-CUSTOMIZE-GAPS` S28 and S29 flip to accepted (discovery test and audit rows); the walkthrough chain with the slot, its link and a consent change compiles in the isolated worker.

## Decisions
- The drafter keeps one catalog kind: the signature slot is a variant of `addDocumentField` (`type: "signature"`), because drafter kinds are patch kinds; the design's `addSignatureSlot` name is the form's choice kind.
- The drafter reads stored maxima before expanding a turn (`DraftingOptions.consentRevisionFloor`), since expansion is synchronous; the service passes `nextConsentRevision`.
- The sign link's lifetime defaults to 8 hours (the existing link form's default).
- The form does not show "This will be consent revision N" before drafting (N depends on the slot name); the review page's sentence shows N with the full words (S1's add summary).

## Controls (test/evidence/SIGN-SLOT-CUSTOMIZE-S3.expected-red.json, 5; fix round 1 added sign-slot-who-signs and sign-slot-wrong-signer)
sign-slot-floor-form (PG, `test/postgres/signature-slot-consent-floor.test.ts`: revisions 1-4 stored ⇒ the form drafts 5) · sign-slot-floor-drafter (unit, `test/unit/signature-slot-form.test.ts`: floor 4 ⇒ the assistant's slot is revision 5) · sign-slot-invitation-ended (unit, record half: a dead invitation never reads Awaiting signature). Local: the two unit controls killed with the declared reason and restored (`expected-red.mjs run`). CI evidence (all three) dispatched: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48495564943 (the PG control may hit the 40-minute step, as S2's rerequest did).

## Gates
- Local (Node 22.22.2, PostgreSQL 16): tsc, eslint, prettier clean; `signature-slot-form.test.ts` 12/12; `test:unit` 1402/1402; `signature-slot-consent-floor.test.ts` 10/10 (shard 79); the two unit controls reproduced and restored; `rental-customize-discovery.test.ts` 43/43; `contract-signing-http.test.ts` green.

- Full CI green at `6a0efe606` (origin/main and S2's review merged; S29d made a probe so the walkthrough chain keeps main's length): line 4. Earlier green at `36c500275`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48476854435. Later commits merge S2's record and edit this record only.

## Test it yourself (about ten minutes, `pnpm dev`)
1. Build the rental order with a Customer link and a document template (the walkthrough steps up to S23), or use a record type that has both.
2. Customize → Documents and reports → **Ask a contact to sign · Rental order**: Slot name *Customer signature*, type the consent words, **Draft signature slot**. The review says *Adds the signature slot “Customer signature” … revision 1* with the full words. Approve; the approved page warns if any invitations are waiting; Activate.
3. Open a rental order whose Customer is an enrolled contact, generate the document, and press **Request signature** (staff confirmation with a passkey). Hand the invitation to the customer.
4. As the customer, open the invitation, read the document, type the name and confirm with the passkey. The receipt says consent revision 1.
5. Back on the order, the Signatures section lists the signed receipt with download.
6. Optional: **Change consent wording · Customer signature**, new words, draft, approve (the page warns about waiting invitations), Activate. Request again: the new receipt says revision 2; the first still says 1.

## Fix round 1 (Critical review FIX; commit a7678953a; review file not on the branch, the brief's summary used)
- F1: Who signs names each link by its own label (`relationLinkLabel`), preselects none with two links (an empty choice is refused: "more than one contact link; choose one"); the approver reads *The contact in the link “X” signs*. Test `sign-slot-two-contacts`; control `sign-slot-who-signs`.
- P1: the assistant finds a consent change's slot by field ID, or by name within `entity`; a name two record types share is refused. `sign-slot-slot-by-type`. P2: Change consent wording and Retire name the record type (same test).
- P3/P4: link name and language post empty by default; the server picks the free link name and the chosen document's locale (`sign-slot-form` form test). P7: a second slot in one change set gets its own link name (`sign-slot-change-set-links`). P8: the consent textarea holds the current words (`sign-slot-consent-prefill`).
- P9: no browser minlength/maxlength (UTF-16); the form, the drafter schema and `consentWords` count NFC code points as `ConsentTextSchema` does (`sign-slot-counted-as-stored`). P10: a failed floor read or a next revision past 1,000,000 is C10 (`sign-slot-ceiling`).
- P5, P6: their text did not reach this lane (no review file on the branch, no description in the brief); not addressed, owed to the orchestrator.
- S2 B1: `sign-slot-floor` mutates the amend path only, so it kills only its own subtest (floor-form covers the add path). B2: the viewer holds exactly the issuer's permissions minus void, and reads download. B3: `sign-slot-wrong-signer` (record's contact changed after the invitation: the line reads ended, the old signer's page is refused); control `sign-slot-wrong-signer`. B4: the retired fence runs the real `platform.signature_slot` on a compiler-retired slot (only the link is redirected); the released JSON carries `lifecycle` where the fence reads it.
- CI follow-ups (740e97881, ba3721536): CLASSIFIED 686 -> 687 and a test typing fix; shard 79 filled its 1024 MB volume at the last subtest (sqlstate 53100) after the witness slot's two releases, so this file asks `withCustomerLink` for 2048 MB (room, not a bound). At ba3721536 every full-CI job is green except Unit tests.
- STOP (c): Unit tests `rental-customize-discovery` › *BILLING-BINDINGS: the quote binding compiles…* is `SANDBOX_TIMED_OUT` (90 s) on all three full runs of this branch (48586323092, 48602219150, 48653951248). The accepted chain compiles in 87.7 s here vs 74 s on main's green merge-group run (S28/S29 make the chain longer); main itself failed the case at 1875077fb. Not raised, not made a probe (that would drop claim 11): needs the sandbox speed-up or an orchestrator ruling. One rerun of the failed jobs was tried and cannot pass (language-coverage receipts are attempt-scoped).
- Evidence on CI: sign-slot-who-signs and sign-slot-issuer-authority green (48573446704); sign-slot-floor hit the 40-minute step; wrong-signer and retired-no-link-sql failed on the 53100 restored run, re-dispatched at ba3721536: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48668270654
- Local: tsc (both configs), eslint, prettier clean; `test:unit` 1430/1430; `signature-slot-consent-floor.test.ts` 12/12; controls reproduced and restored: sign-slot-who-signs, -floor-drafter, -invitation-ended, -wrong-signer, -retired-no-link-sql, -floor.

## Owed (S3b, before the full review closes)
- §6 record section: the two cause-specific ended sentences (application changed / consent changed to revision N; this slice shows the generic K3 sentence for every dead invitation), *Not signed; this slot is retired.*, the obligations-driven section (`sign-slot-retired-history`, record half of `sign-slot-rollback`), the confirmation line naming the consent, the contact page `lang`.
- `sign-slot-signable-target` control and the Playwright walkthrough (§10).
