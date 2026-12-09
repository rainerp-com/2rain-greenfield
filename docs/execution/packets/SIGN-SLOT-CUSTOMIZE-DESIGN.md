# SIGN-SLOT-CUSTOMIZE-DESIGN — set up contract e-signing through Customize (design only)

Status: AMENDED

- Design: [`docs/design-notes/SIGN-SLOT-CUSTOMIZE.md`](../../design-notes/SIGN-SLOT-CUSTOMIZE.md). No product code, no migration written, no PR.
- Branch `packet/SIGN-SLOT-CUSTOMIZE-DESIGN` from `origin/packet/X14-SIGN-4A1` at `4ad08b8e4` (base kept; not yet on main); every citation is on that tip.
- Read answered: [`reviews/SIGN-SLOT-CUSTOMIZE-design-read.md`](../reviews/SIGN-SLOT-CUSTOMIZE-design-read.md) (BUILD WITH AMENDMENTS, 11 items). Items 1-7 (production harm) are all in the note before S1.
- Owner rulings applied: building block (any record type with a document template and a stored contact link); real e-signing for the rental walkthrough; a person confirms; plain sentences; never trust a caller-supplied tenant.

## Amendments answered

| # | Item | Answer | Landed in the note |
| --- | --- | --- | --- |
| 1 | Roll back bypasses L1-L4 | Roll back guard runs the same `signatureLineageRefusal` as publish (R1 slot removed, R2 revision lowered); plus the obligations-driven Signatures section as second fence. *Orchestrator ruling (owner accepts recommendations): option (a) guard, with (b)'s record half.* Control `sign-slot-rollback`; door 6 | §1.3, §2, §4.1, §4.4 R1/R2, §6, §7.9, §9.6, §10, §11 S1/S3 |
| 2 | Slice order; S2 needs a migration | Order S1 rules → S2 migration (floor, record-line columns, C12, retired fence) → S3 forms and record → S4 drafter. Floor ships before any form | §4.3, §6, §8, §11 |
| 3 | Unsignable, undeletable slot | Signature target = compile ∩ customer-link targets ∩ 0128 storage predicates; slot + sign link drafted as one `changeSet`, server mints the `fieldId`. "Two publishes" dropped. Control `sign-slot-signable-target` | §3.1, §5.1, §5.5, §10 |
| 4 | Retired slot compile exemptions | Retired slot skips `documents.ts:497-521`, `:532`; retiring a type/template/signer link under an ACTIVE slot refused (C14-C16); targets lifecycle filter (S1); `signature_staff_terms` refuses a retired slot (S2). Control `sign-slot-retired-exempt` | §3.4, §4.4, §7.11, §8, §10 |
| 5 | Dead invitation reads "Awaiting signature" | Open line compares `release_id`/`fence` with the live pointer: ended / consent-changed / retired sentences; every publish and Roll back warns when live invitations exist (`live_sign_invitation_count`). Control `sign-slot-invitation-ended` | §5.2, §5.4, §6, §7.10, §8, §10 |
| 6 | Floor trusts caller tenant | `consent_revision_floor(consent)` takes no tenant/environment; derives from `document_identity()`. Control `sign-slot-floor-tenant` | §4.3, §8, §10 |
| 7 | C13 indistinguishable; wrong citation | API compares fresh terms' consent with the reviewed one: C13 only then, else general C13g. *Orchestrator ruling: both sentences (safest).* C12 branch in `contact-identity.ts:207-214`. Citation fixed to `0128:528-531`, `contact-identity.ts:238-239` | §2, §4.4, §7.2, §10 |
| 8 | Unnamed S1 work | `UPGRADE_PATCH_KINDS` gains both kinds; replay of an amend stated; dated `DRAFTER_EXCEPTIONS` in S1, deleted in S4; retire-template = `changeSet` (retireSignatureSlot then retireDocumentTemplate); chain reproduction refusal accepted pre-tenant (ADR-0066) | §3, §3.2, §3.3, §4.1, §5.5, §11 |
| 9 | Controls that would not turn red | retired-history mutation now *adds* a retired filter; never-deleted re-add half dropped; rises/id-fixed/never-deleted marked unit checks, live path is the rollback control; rerequest asserts the obligation's consent digest; S1 test-it-yourself uses Roll back ⇒ R2; C18/C19 for §3.2 steps 1/4; add-summary, invitation-ended, c12 controls added | §3.2, §4.4, §5.4, §10, §11 |
| 10 | Unlisted one-way doors | Doors 6 (Roll back), 7 (name unique among active slots, retired ID stem never reused — the read's first recommendation), 8 (revision jump ≤ 1,000, C17), 9 (two patch kinds forever) | §3.1, §3.2, §4.4, §9 |
| 11 | Generic-block wording | "Ask a contact to sign", defaults from the contact link, drafter "the contact signs"; contact-only signer stated as 4b scope; language defaults to the template's `format.locale` (no tenant/company locale exists); files arm keeps no `lifecycle` key (no writer; literal defined once for reuse) | §3.3, §4.2, §5.1, §5.5 |

## Migration and rung (for the build)

- S2 only: one migration, provisional **0129 — next free at build time** (or edits inside unmerged 0128, pre-tenant). Critical.
- S1: one surface reader rung for retired slots, provisional **98 — next free at build time** (86-97 reserved).

## One-way doors — plain-words recommendations for the owner report

1. Consent wording numbers only go up and a signature slot is never deleted. Accept — safe only together with doors 6 and the signable-only and retired-slot rules, which the note now has.
2. One wording and one language per slot; French is a second slot. Accept.
3. A "retired" marker is added to signature slots in the application language. Accept.
4. Wording numbers may skip (5 after 2). Accept.
5. Typed consent is saved in its normalized form; it looks the same. Accept.
6. Roll back cannot undo adding a signature slot or a wording change; retire or reword instead. Accept.
7. A slot name only has to be unique among slots in use; a retired slot's internal ID is never reused. Accept.
8. A wording number can jump by at most 1,000 at a time. Accept.
9. Two new change kinds are kept in every customization history that uses them. Accept.

## Gates

- Docs only. `prettier --check` on both files. `scripts/check-records.sh` (report-only in build mode).

## Controls (silent-harm, for the build)

- Eighteen named controls in the note §10, each with mutation and red reason.

## Test it yourself (after S3)

- On the rental fixture: Customize → Documents and reports → Ask a contact to sign → New signature slot (slot and sign link, one publish); Request signature; sign with the dev passkey; Change consent wording → publish (the page warns invitations end); the record says the invitation ended; request again; both receipts download, revision 1 then 2. Roll back is refused with R2.

## Decisions

- Slot and its sign link are one publish (one `changeSet`; the server mints the slot ID).
- The server NFC-normalizes typed consent before drafting; the counter counts code points of the NFC text.
- The model never picks a revision number; the targets catalogue supplies it.
- Options in the read were taken as recommended or safest and recorded as orchestrator rulings (owner accepts recommendations).
