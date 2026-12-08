# X14-SIGN-DESIGN — Sign the rental contract (design only)

Status: BUILD-READY
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47666958926
Branch `packet/X14-SIGN-DESIGN` from `origin/main` `00e3e241`, merged `origin/main` `ec5e1a62b`
(cites moved; no cited line changed). No product code, no PR.
Output: [X14-CONTRACT-SIGNING.md](../../design-notes/X14-CONTRACT-SIGNING.md).
Binding read: [X14-CONTRACT-SIGNING-design-read.md](../reviews/X14-CONTRACT-SIGNING-design-read.md)
(PROCEED WITH AMENDMENTS; O1-O9 accepted by the owner). Confirming read:
[X14-CONTRACT-SIGNING-design-confirm.md](../reviews/X14-CONTRACT-SIGNING-design-confirm.md)
(AMEND, items 1-9; applied in round 2 below, cited `[Cn]` in the note).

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

## Confirming-read items → where handled (round 2)

1. Grant liveness = pointer only: §3 Pointer rule; `status='open'` in §3 step 3 (open) and step 5 (sign) alone.
2. Proposed `occurredAt`: §3 step 5 *Time* (≥ `verified_at`, ≤ 5 s before DB clock; contact login proposes, said plainly; void same); §2 outcomes; §4 receipt.
3. Revoked kid in chain untrusted: §4 Anchors + verifier check (2b); stolen key → break-glass root (§4); `UNIQUE(predecessor_kid)` (§2); same words at the counter and §4; ADR-0078 draft.
4. Sealer file register/retire/revoke/break-glass, replayed on start (§4 Key history, §5 Restore); `receipt_key_register/retire/revoke`, login `north_star_receipt_signer` (§2); "may execute" line fixed (§2 sealer login).
5. Point lock order: §3 step 1 (lock-free recipient read → account → … → header `FOR UPDATE` → re-check); wrong cite replaced; lock-order note.
6. Controls: §9 R1 (earlier time), R2/R3 (receipt bytes carry current pointer/version/digest), R5 (age from `answered_at`, §3 step 5), R13 (`contact_live_grant`, policy withdrawal), R14 (nullable column, §2).
7. Challenge bound to session handle and grant: §3 steps 3 and 5 (S3 `0125:246`).
8. Staff bundle download needs documents view + download: §5 Receipt download.
9. (a) `convert_from(…,'UTF8')::jsonb` §3 steps 3, 5; (b) `signature_seal_flag` + `flagged_at`, flagged outcomes returned §2, §3 step 6; (c) `db_now` from `signature_seal_work` §2, §3 step 6; (d) Files 4a-1 touches (login bootstrap, scripts, root-kid reader, `/.well-known`, `application-grants.test.ts`).

## Amendment round 3 (second confirming read, N1-N3; orchestrator ruling)

Docs only; O1-O9 and everything else unchanged.

- **N1** — §3 step 5 *Time*: lower bound for sign and void is the ceremony's `answered_at`, not
  `verified_at`; §9 R5 says its control now turns red; §9 tests line follows.
- **N2** — §3 step 5 *Time*: proposed `occurredAt` comes from the database via
  `platform.signature_proposed_time()` (wraps `platform.staff_observed_time()`); §2 outcomes column.
  Note: this wrapper is new, named because the read could not confirm the contact login can call
  `staff_observed_time()` directly.
- **N3** — §2 seals table and seal flag function, §3 step 6: the sealer replaces any flagged seal,
  good or not; §9 tests line follows.

O1-O9 unchanged. ADR-0078 draft adds item 3's rule, the restore replay, the bounded time and "deployment-global".

Owner rulings O1-O9 written into note §10 as decided. ADR-0078 amendment draft corrected
(appendix: revoked key's seals all replaced, anchor rule, retained assertion, root pinned
outside the database). Open for owner: none.

## Decisions

- R4 asserts the unique index via direct insert (status check is always shadowed by it).
- Pin-only offline verification reports "revocation not checked", in the same words everywhere.
- Void receipt time uses sign's proposed-within-bound rule; the seal flag function is EXECUTE to the receipt-reading logins.
