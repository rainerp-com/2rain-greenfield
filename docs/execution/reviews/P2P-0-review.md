VERDICT: FIX
(Launcher wording: GO or FIX -> this is FIX. Small: two production defects in the change record / refusal naming, five evidence gaps on the permission path. No wrong amount, no wall that leaks.)

Read of origin/packet/P2P-0 @ ef61a0414 against its base 5ea65f0fd (origin/packet/TRAIN-3 has since advanced one
docs-only commit, ecbee4cc0; the TRAIN-3.md hunk in a tip-to-tip diff is that, not this packet). Read in full: the
record, 0141, document-tolerance.ts, document-tolerance-settings.ts, both test files, the manifest, the registration
edits, the design note section 4.1, the design read with amendments 1-5 and the orchestrator ruling, P2P-1's
MatchTolerance (origin/packet/P2P-1) and the 0119/0133 authority precedents.
Run, in a private git-archive copy with node called directly (no pnpm, no checkout in the shared dir):
- test/postgres/document-tolerances.test.ts: 15/15, 8 s. test/unit/document-tolerance.test.ts: 4/4.
- All 9 manifest controls replayed by hand (apply replacement, run, restore): each reds exactly its named subtests
  with its declared message, no extra failures. p2p0-company-wall 2 kills, p2p0-stored-default 3 kills. As recorded.
- 12 inverse mutations of guards the manifest does not name, and a 32-case probe file (results below).
Not run: typecheck, eslint, prettier, regen-shared --check, the architecture suite, expected-red.mjs itself, full CI.

FINDINGS

1. [PRODUCTION, change record] The preset label is not tied to the values, so the history can say "Recommended" or
   "storedDefault" for limits that are neither.
   db/migrations/0141_document_tolerances.sql:30 (CHECK on the label only), :130-136 (stored as sent);
   packages/postgres-provider/src/document-tolerance-settings.ts:156-175 (label passed through unchecked).
   Example (run): put price 100 %, over-receipt 100 %, holdFavourable false, preset 'recommended' -> stored as
   revision 2, history reads preset "recommended". Put the Recommended values (1 %, CAD 5.00) with preset
   'storedDefault' -> stored as revision 3, reads "storedDefault". Claim 6 calls the history the change record
   ("who, when, what, which preset") and claim 8 says the preset is "stored as one put with preset recommended";
   a surface showing "Recommended" from this column would show it on a company that receives double the order.
   Fix: in the put, refuse (DOCUMENT_TOLERANCE_INVALID) preset 'storedDefault' unless the values equal the stored
   default, and preset 'recommended' unless price 1, over-receipt 0, favourable held, no document limit and a
   per-line limit with a currency (TypeScript side: equal to recommendedDocumentTolerance(currency)). Add the test
   and a control.

2. [PRODUCTION, small: claim 7 false at the edge] Some out-of-range values are refused by PostgreSQL's own error,
   not by name.
   db/migrations/0141_document_tolerances.sql:137 catches only check_violation and not_null_violation;
   packages/canonical-model/src/document-tolerance.ts:124-129 has no upper bound on the two amount limits;
   packages/postgres-provider/src/document-tolerance-settings.ts:87-96 rethrows anything that is not a named code.
   Examples (run): raw put price 100000 -> "numeric field overflow" 22003; over-receipt 100000 -> same; price
   Infinity -> same; per-line limit 9223372036854775808 -> "value ... is out of range for type bigint" 22003. The
   last one passes documentToleranceProblems, so putDocumentTolerance({lineAbsoluteMinor: 2n ** 63n, ...}) throws a
   raw pg error instead of DocumentToleranceRefusal('DOCUMENT_TOLERANCE_INVALID'). Nothing is stored in any case.
   Fix: add numeric_value_out_of_range to the handler at :137 and range-test the percentages before the INSERT
   (the overflow is raised when the value is coerced to numeric(9,4)); in documentToleranceProblems refuse an
   amount limit above 9223372036854775807. One test row each.

3. [EVIDENCE GAP, permissions] "Live, unrevoked" is tested for the membership only. A revoked grant and a revoked
   role have no test and no control.
   db/migrations/0141_document_tolerances.sql:57 (r.revoked_at) and :61 (g.revoked_at);
   test/postgres/document-tolerances.test.ts:411-422 revokes the membership only.
   Example (run): replace "AND g.revoked_at IS NULL" with "AND true" -> 15/15 still pass. Drop "AND r.revoked_at IS
   NULL" -> 15/15 still pass. So a later edit that lets an administrator's withdrawn configure grant keep working
   would merge green. The code itself is right today (probe: put after the grant is revoked -> DENIED; after the
   role is revoked -> DENIED, and the read -> UNREADABLE).
   Fix: two subtests aimed at the probe setting (revoke the grant row; revoke the role) and two manifest entries.

4. [EVIDENCE GAP, tenant wall] The tenant filter of the history read has no test and no control.
   db/migrations/0141_document_tolerances.sql:94-95; p2p0-tenant-wall mutates only the current read (:77-78);
   test/postgres/document-tolerances.test.ts:366-376 never calls documentToleranceHistory from the other tenant.
   Example (run): replace the history WHERE with "(d.company_id, d.setting_id) = (scope_company, setting)" ->
   15/15 still pass, and a tenant-B owner asking for tenant A's company ID and setting would then read tenant A's
   limits, authors and times (the member check passes on B's own tenant-wide membership; company IDs are not bound
   to a tenant here). The code is right today (probe: other tenant's history of that company -> []).
   Fix: in the tenant-wall subtest also assert the other tenant's history is []; add a manifest entry.

5. [EVIDENCE GAP, never rounded] The over-receipt half of "refused, never rounded" has no test and no control.
   db/migrations/0141_document_tolerances.sql:119; test/postgres/document-tolerances.test.ts:448-457 sends only a
   five-place price.
   Example (run): delete the "OR requested_over_receipt_percent <> round(...)" line -> 15/15 still pass, and a raw
   put of over-receipt 1.00005 would then be stored as 1.0001 (numeric(9,4) rounds on assignment). Right today
   (probe: 1.00005 -> DOCUMENT_TOLERANCE_INVALID, "at most four decimal places").
   Fix: add the over-receipt case to the subtest; make the control replace the whole condition or add a second.

6. [EVIDENCE GAP, single writer] Claim 5 "only platform.document_tolerance_put writes" is tested as a read only.
   test/postgres/document-tolerances.test.ts:261-272 runs SELECT as the runtime role; nothing tries INSERT.
   Example (run): append "GRANT INSERT ON platform.document_tolerances TO north_star_runtime" to 0141 -> 15/15
   still pass; the runtime role could then insert any revision for any tenant and company, skipping the grant,
   the stale check and the principal stamp. Right today (probe: runtime INSERT -> permission denied).
   Fix: assert a runtime INSERT is refused in the same subtest; add a manifest entry (the granted-INSERT mutation).

7. [EVIDENCE GAP, small] The document-total limit never reaches PostgreSQL in any test.
   test/postgres/document-tolerances.test.ts:210 hard-codes NULL::bigint for it; `off` (:37-44) and the preset both
   leave it null. db/migrations/0141_document_tolerances.sql:26 and the document half of the pairing CHECK at :35.
   Example (run): delete "CHECK (document_absolute_minor >= 0)" -> 15/15 still pass; a raw put of -1 would store a
   negative document limit, which P2P-1's engine answers with MATCH_INPUT_INVALID on every bill of that company.
   Fix: one stored round trip with a document limit (0 and a positive value) and one refused negative.

CHECKED AND FOUND TRUE (no action)
- Claims 1, 2, 3, 4, 6 hold in code and in the run. Stored default reads revision 0 with price 0, over-receipt 0,
  absolutes off, favourable held. No file outside the settings module names the table or the permission; no seed
  or release file is in the diff; snapshot diff is 620 additions, 0 deletions.
- Authority matches the 0119 and 0133 precedents (one membership must both cover the company and hold the grant).
  Probe: a clerk membership on the company plus a granted membership on another company -> DENIED.
- Lost update: four concurrent puts on the same revision -> one stored, three DOCUMENT_TOLERANCE_STALE.
- Money: integer minor units and decimal text only; no float. Recommended = 1 %, 5n * 10n ** 2n = 500 minor in CAD
  or USD (the only two currencies in CURRENCY_MINOR_UNITS_V0). No remainder is placed in this packet.
- Field names and null/0 meaning equal P2P-1's MatchTolerance; P2P-1's generated setting ID
  (`<namespace>:setting.<local>_match_tolerance`) passes this packet's setting-ID pattern.
- Counts: CLASSIFIED 693 -> 702 is the 9 entries; table count 241 -> 242; shard header postgres-3, 5 s plausible.
- FORCE row security with no policy and no cascade to environments follows 0124-0132.

FOR THE OWNER
The settings store works and is walled correctly: only a granted owner of that company can change the limits, nothing changes for any business until one does, and no amount is computed wrongly.
Fix before merge: the history can be told a change was the "Recommended" preset when it was not, a few absurd values are refused with a raw database error instead of a clear message, and five of the guards (withdrawn permission, another tenant reading the history, rounding of the over-receipt percent, direct writes, the document-total limit) have no test that would catch someone breaking them later.

## Orchestrator ruling (2026-12-11)
FIX: all seven findings. (1) The preset label is derived from the stored values, never taken from the caller; a put whose values do not match a preset is labelled Custom. (2) Every out-of-range value refuses with DOCUMENT_TOLERANCE_INVALID, never a raw database error. (3)-(7) the missing tests and controls (revoked grant and role, tenant filter on the history read, over-receipt never rounded, runtime role cannot INSERT, the document-total CHECK reached in PostgreSQL). Reviewer: Fable 5.2.
