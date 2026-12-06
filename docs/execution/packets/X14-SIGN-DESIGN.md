# X14-SIGN-DESIGN — Sign the rental contract (design only)

Status: DESIGNED
CI tier: pending quick
Branch `packet/X14-SIGN-DESIGN` from `origin/main` `00e3e241`. No product code, no PR.
Output: [X14-CONTRACT-SIGNING.md](../../design-notes/X14-CONTRACT-SIGNING.md).

## Summary

Main has no signature slot, consent store, signing challenge or receipt key history (the
only Ed25519 key is the invitation key, with no history), so the X14 slice 4 row's
assumption of "DOCS-1's signature slot" was unmet. The note designs it as a general block
for any record type and the five businesses: a `signature` document field (ordered signers,
consent text `(id, revision)`, exact-version source), immutable consent revisions, a
signature obligation that stores and locks its current version pointer (amendment 5: a PDF
replacement at an equal record revision kills the old challenge), S3's single-use challenge
whose intent digest is also the WebAuthn challenge of a fresh `purpose='sign'` passkey
ceremony, one signed-or-declined outcome per pointer and position with void as a separate
receipt referencing the original (amendment 8), a canonical receipt sealed by an isolated
Ed25519 sealer whose key history and rotation statements make bundles verify offline after
rotation, plus retention, restore, races, Customize/drafter, readers and an acceptance table
with ten expected-red controls. Slice 4a (one contact signer, generated PDF, sign/decline,
staff void, offline verifier) is buildable after S3 merges; 4b holds the rest.

## Owner rulings named

Q2 who may void a customer's signature; Q3 external key anchoring (recommended: not in 4a);
Q6 a signature moving the record (4b); Q8 deployment-global receipt key (one-way door).
ADR-0078 amendment drafted in the note's appendix; ADR-0081 needs none.
