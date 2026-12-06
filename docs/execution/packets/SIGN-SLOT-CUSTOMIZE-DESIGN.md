# SIGN-SLOT-CUSTOMIZE-DESIGN — set up contract e-signing through Customize (design only)

Status: DESIGNED

- Design: [`docs/design-notes/SIGN-SLOT-CUSTOMIZE.md`](../../design-notes/SIGN-SLOT-CUSTOMIZE.md). No product code, no migration written, no PR.
- Branch `packet/SIGN-SLOT-CUSTOMIZE-DESIGN` from `origin/packet/X14-SIGN-4A1` at `4ad08b8e4` (confirming review MERGE); every citation is on that tip.
- Closes on paper: X14-SIGN-4A1 review D2 (a "New signature slot" form and an "amend consent (next revision)" operation), `-confirm.md` §5 (unused revision always; code-point length), and `RENTAL-CUSTOMIZE-GAPS.md` S28/S29 on `main`.
- Owner rulings applied: building block (any record type with a document template and a stored contact link); plain sentences; the drafter may propose the slot and a consent change; real e-signing for the rental walkthrough.

## Claims

- Members: `addDocumentField{type:'signature'}` (exists; the form drafts it), new `amendSignatureConsent` (`fromRevision` stale guard, revision must rise), new `retireSignatureSlot` (optional `lifecycle:'retired'`, retires its sign links; never deletes).
- The immediate-parent consent check is made sound by induction: L2 consentId fixed per slot, L3 revisions only rise, L4 slots never deleted, L5 one slot per consentId. A re-baseline's stored rows are covered by the next-free-revision floor (stored max + 1) and a named Request-signature refusal (C12).
- Two locales are two slots in v1; an amend may change locale only by moving to a new revision.
- Amend while a request is live: the existing release fence ends the invitation; the record says so; Request signature again carries the new revision.
- Retired slots keep their Signatures lines, downloads and void; no request is possible (no sign link may name them).
- Fourteen refusal sentences, each verbatim in the note §4.4.

## Gates

- Docs only. `prettier --check` on both files. `scripts/check-records.sh` (report-only in build mode).

## Controls (silent-harm, for the build)

- Eleven named controls in the note §10, each with mutation and red reason: consent-rises, never-deleted, consent-owner, consent-id-fixed, amend-stale, amend-summary, retired-history, retired-no-link, floor, floor-grant, rerequest-new-consent.

## Slices

- S1 rules and members (no migration) → S2 forms and record lines (S28/S29 flip) → S3 stored-revision floor and named refusals (one migration, Critical) ; S4 drafter beside S2/S3 after S1.

## Test it yourself (after S2)

- On the rental fixture: Customize → Documents and reports → Ask a customer to sign → New signature slot → publish; add the sign link; Request signature; sign with the dev passkey; Change consent wording → publish; the record says the invitation ended; request again; both receipts download, revision 1 then 2.

## Decisions

- Slot and its sign link are two publishes (the link catalogue cannot see an unpublished slot).
- The server NFC-normalizes typed consent before drafting; the counter counts code points of the NFC text.
- The model never picks a revision number; the targets catalogue supplies it.
- One-way doors 1-5 (note §9) carry recommendations; per the standing rule the owner accepts recommendations.
