# X14-SIGN-DESIGN — Sign the rental contract (design only)

Status: AMENDED
CI tier: pending quick
Branch `packet/X14-SIGN-DESIGN` from `origin/main` `00e3e241`, merged `origin/main` `ec5e1a62b`
(cites moved; no cited line changed). No product code, no PR.
Output: [X14-CONTRACT-SIGNING.md](../../design-notes/X14-CONTRACT-SIGNING.md).
Binding read: [X14-CONTRACT-SIGNING-design-read.md](../reviews/X14-CONTRACT-SIGNING-design-read.md)
(PROCEED WITH AMENDMENTS; O1-O9 accepted by the owner).

## Summary

Designs the signature slot, exact-version challenge and sealed receipt as a general block.
Amended per the read: verified passkey ceremony, pointer as the one liveness mechanism,
forward-only anchors with the root pinned outside the database, one canonicalizer with exact
receipt bytes, retained WebAuthn proof, 4a split into 4a-1 (sign + void + sealer + verifier)
and 4a-2 (decline, visual Customize, drafter, restore re-verify). **4a-1 builds after
`packet/X14-CUSTOMER-LINKS-S3` lands on main** (S3 must renumber its 0125 first).

## Findings → where handled (note sections)

1. Verified ceremony: §2 `contact_ceremonies` (`verified_at` only via `contact_ceremony_verified`), §3 step 4, R5.
2. Live sign grant keeps disclosure checks: §1c (four view terms + slot; `contact_version_allowed` unchanged), R13.
3. Forged old key / anchor: §4 Anchors (trusted set or forward walk from pinned root; root shown on Record), R7.
4. Seal time: §4 Seal time (no upper bound; ±5 s of DB clock; revoked kid untrusted for every seal), §3 step 6, R12.
5. One canonicalizer: §4 (canonicalize.ts only; exact bytes shipped; SQL hashes bytes, compares jsonb), §3 steps 3, 6.
6. Assertion + intent in receipt: §2 outcome columns, §4 `authentication`, verifier check (5); O5.
7. Key history strength and restore: §2 key table note, §4 Key history (root pin, sealer file, break-glass, re-seal), seal supersede; O6.
8. Lock order, point/replace, header lock: §3 Pointer rule + Lock order (header `FOR UPDATE`, point takes account first, revokes no grants).
9. Re-request kills old grants: §3 Pointer rule ("every pointer bump kills every earlier grant and challenge"), R2 same-bytes test.
10. Record changed since / seal pending: At the counter, §5 unsealed alarm, §6 edit race, §8 Record line; O7.
11. PDF was served: §3 steps 2-3 (disclose event required), §4 `document.servedAt`, R14.
12. One bad seal ≠ tenant offline: §5 quarantine rule, R15.
13. Framed seal input, export keeps keys: §4 seal and rotation framing, §2 Readers (full chain export).
14. Buildability: Dependency section; §3 step 5 change document (governing record, unchanged revision); §2 `signature_seal_work`; §2 void permission in `DOCUMENT_PERMISSIONS`.
15. 4a-1 / 4a-2 split: §8 Slices, Files 4a-1 touches; O9.
16. Inline consent: §1a, §1b.
17. Controls kill one assertion: §9 table (R1 without unsigned digest in bundle; R7 forged-predecessor case).
18. Shadowed controls redefined: §9 (R2 pointer-only, R3 repoint fixture, R4 direct insert, R5 verified_at, R9 no void row, R10 retired) + new R11 PDF hash, R12 revoked kid, R13 disclosure.

Owner rulings O1-O9 written into note §10 as decided. ADR-0078 amendment draft corrected
(appendix: revoked key's seals all replaced, anchor rule, retained assertion, root pinned
outside the database). Open for owner: none.

## Decisions

- R4 asserts the unique index via direct insert (status check is always shadowed by it).
- Pin-only offline verification reports "revocation not checked".
