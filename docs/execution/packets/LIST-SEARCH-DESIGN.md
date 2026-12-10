# LIST-SEARCH-DESIGN — one derived search block; matching and storage redesigned for forced RLS

Status: REDESIGNED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48449497904
Design only, no product code, no migration written · tier: none (docs) · Critical paths touched: none · stops: none.

- Design: [`docs/design-notes/LIST-SEARCH.md`](../../design-notes/LIST-SEARCH.md), redesigned on `414e75245` against the read [`reviews/LIST-SEARCH-design-read.md`](../reviews/LIST-SEARCH-design-read.md) (REDESIGN of §3 and slices 1-2). The note follows and cites the binding verdict [`debates/pr6-rls-index-access-verdict.md`](../debates/pr6-rls-index-access-verdict.md) (no index serves a non-leakproof predicate under FORCE RLS, LEAKPROOF marking rejected, stored generated columns proven, reopen trigger not met), `PR-6.md`:53-54 and :66-72, `runtime-slos.md`:22 and :196-213, and `learnings.md`:171-174.
- The owner's request and rulings are unchanged: every sensible field, forgiving, AI when nothing is found plus a small button, all search types, one generic block, plain sentences, no cross-company data, agent speed.

## Claims (the next read tests these)
1. Search reads **one stored, segmented, generated key per record type**. It is a filter with no index (verdict R1/R4), and the row side never calls a function (§3.2-3.3).
2. A query matches only the slots it may read: shape K (whole key) or S (`LIKE` prefilter, then slot regex). Selected fields only until D7 is ruled. Confidential and restricted fields are never searched (§2.3, §3.3).
3. A profile change is one rewrite per table. Up to the 10k pooled-row ceiling it happens inside the activation, otherwise in a window. A pending field is not searched, never mis-matched (§3.6).
4. Fuzzy is a measured `word_similarity` filter. It ships only if slice 0 fits 150 ms at 100k rows, with a stated miss path (§3.5, §3.7).
5. AI find sends only shown columns, renders server-built reasons, paces automatic spend, reserves before calling, and keys its cache by company and grants (§4).

## Where R1 and A1-A14 landed
| Finding | Landed in the design note |
|---|---|
| R1 indexes unusable | §3 rewritten: verdict table §3.1, one stored key §3.2 (D9), predicates §3.3, rewrite cost and safe path §3.6, measurement §3.7. Per-field GIN and "single-digit ms" removed. |
| A1 hidden-field oracle | §2.3.1 readable set *R* = selected fields until D7, never party-facing. C7. S shape §3.3. |
| A2 reason text / injection | §4.2 step 3 has no free text; §4.6 server reason; pickers never preselect; §5.2; C8. |
| A3 field read grant | §2.3.2: confidential/restricted never searched in v1; report-column grant not reused; E13/E14; C1. |
| A4 linked names / children | §2.3.3: exactly one eligible target; deny = leave out (C4); target filter and scope inside every subquery; scoped children not derived. |
| A5 auto spend / overshoot / terms / no company | §4.4 two allowances, daily pacing, reserve-then-settle (C5), the button survives; §4.2 12 terms and 3 calls; no company = no find (C11). |
| A5b cache across companies | §4.4 key: tenant, environment, company, person, grant digest, request digest; ids re-read; C10. |
| A5c shortlist lines | §4.2 step 3: shown columns only, no second read; C9. |
| A6 "no client scope" wording | §4.2, §5.1: the client names a company and the server proves it; C11. |
| A7a-j wording | §1 E1, E14-E16, E19, E24-E25 corrected; §3.8 offset paging; §4.2 adapter work (g), date filters only (h); D10 (i); §3.6 ceiling, shared tables, first DROP (e, f, j). |
| A8a-h planner / replay | §3.6: layout outside fingerprints, grow-only union (c), replay parity (g), re-baseline (f); §2.2 precedence (b); §3.2 `matchRecords` on the key (d); §2.1 cut order (e); timing (h) gone with A3. |
| A9 pg_trgm availability | §3.5 cites `PR-6.md`:53-54; the `trusted` check runs in slice 0. |
| A10 controls that stay green | §6.3: C2 one-tenant two-company fixture with a revert per site; C3 policy-removed and duplicate picks; C5 concurrent; C6 probe extended to lists; C1 direct derivation fixture; §6.2 runtime role and nonzero rows. |
| A11 missing doors | D7, D8, D9, D10 in §6.4. |
| A12 unsafe recommendations | D1 decided after slice 0, D4 pinned code-point ranges with empty-key rule, D5 shown columns only, D2 length and outcome only (no digest). |
| A13 slice order | §6: (0) storage and measurement, (1) profile and key, (2) fuzzy, (3) AI find in production, (4) pickers, shell, resolve; candidates never auto-accepted (§3.9, C12). |
| A14 generic | §4.1 identifier skip from the type's own identifier fields; §2.1 custom fields cut last; shell coverage stated. |

## Decisions
- S2 (D9): one stored key per type, not per field. The rewrite count is equal (one `ALTER`), and the scan cost is 3 calls per row instead of 36 (§3.2).
- Profile changes use the existing `module_table_exceeds` ceiling (10k rows; 1.3 s measured), with a pending state above it. The online trigger-and-fill family is filed: custody triggers, the zero-row materializer and a second source of truth (§3.6).
- Page and count in one scan (`count(*) OVER ()`), measured in slice 0 (§3.3).
- Rung `SEARCH_PROFILE_QUERY_READER` 97 is reserved for slice 1. Migrations: slice 2 (D1) and slice 3 (D2), next free at build time.

## Slices (each ends with Test it yourself; table in design §6)
0. Storage decision and measurement M1-M5 as `north_star_module_runtime` under forced RLS at 100k rows. No migration, no rung.
1. Profile and normalised key on the stored shape. Rung 97. Migration none expected. C1, C2, C4, C6, C7.
2. Fuzzy as a measured filter, if M4 passed. `pg_trgm` migration (D1). C2, C6.
3. AI find with server-built reasons and production composition (D8). Usage migration (D2). C2, C3, C5, C8-C11.
4. Pickers, shell, resolve fallback (never auto-accepted). C12.

## Doors (owner), in plain words
- D1 `pg_trgm` for typos only: decide after slice 0. Yes if it fits 150 ms, otherwise AI find handles typos.
- D2 AI usage table: yes. Keep the length and the outcome, never the text.
- D3 `search` include/exclude key: yes.
- D4 what counts as the same text: yes, as pinned in §3.4.
- D5 send shown text to the provider by default: yes, with an off switch.
- D6 USD 10 a month, half automatic (paced daily), half for the button.
- D7 search fields a staff list does not show: yes for staff, never for party-facing. Until ruled, only shown fields are searched.
- D8 AI find for signed-in users: yes, in slice 3.
- D9 one stored key per type, rebuilt in a window above 10k rows: yes.
- D10 stop matching amounts and dates as text: yes.

## Gates
Docs only: `scripts/check-records.sh`. No CI tier is owed for a design-only commit.

## Test it yourself
1. Open design §3.1 and §3.6. Check the figures against `pr6-rls-index-access-verdict.md`:116-126 and `runtime-slos.md`:204-205.
2. Read §6.4. Those ten doors are yours.

## Filed
- The online search-key family (trigger and fill), a search projection only if the verdict's trigger is met, a per-field read grant for confidential fields, full-text search of notes beyond 500 characters.
- The form relation picker refuses lists longer than one page today (`surface-runtime.ts:4029-4036`). Slice 4 closes it.
