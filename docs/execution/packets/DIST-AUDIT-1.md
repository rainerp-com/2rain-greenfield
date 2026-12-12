# DIST-AUDIT-1 — what a distributor can and cannot build through Customize

Status: AMENDED (on TRAIN-6; full CI rides an integration train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Packet: test and audit doc only. No product code, no migration. Base `origin/main` `1875077fb`; branch `packet/DIST-AUDIT-1`.

## Claims
1. `test/unit/dist-discovery.test.ts` (71 steps, whole file about 25 s) walks a wholesale distributor's day (items and units, lots and serials, customer and supplier agreements, selling, back orders, returns, buying and receiving, stock, counter sale, card, messages) through the real parser and apply path (link check on), and compiles every accepted step in process. First-party steps (`F..`) assert the shipped screens and moves; refusals are asserted with exact text.
2. `docs/execution/audits/DIST-CUSTOMIZE-GAPS.md` opens with "What blocks a distributor (2026-12-10)": twelve items in the order the owner hits them, each with the refusal, the generic block, size, Critical or not and the other businesses that need it; then a plain-language summary and the step table.

## Gates
- Local: typecheck, eslint, prettier --check, `test/unit/dist-discovery.test.ts` 73/73, `test/architecture/test-reachability.test.ts` 20/20, `repository-hygiene` suite-coverage case passes (its matrix-lock case fails on main too in this sandbox).
- Registered like the fab discovery test: `test/helpers/reachability-producers.ts`, `package.json` `test:unit`, `repository-hygiene.test.ts`.
- Full CI: the run on line 4, verified success with `gh run view`.

## Decisions
- In-process compile uses `compileCustomizationCandidate` with a sandbox attestation shaped like the worker's; the isolated worker is not used (90 s limit). A test record only; no product path changed.
- Probes for kinds that do not exist use plausible names to read the parser's "unsupported" answer (M06, M11, C11, C12, I05, K02, N01, P05); they prove the member is absent, not a design.
- `S05` and `C10` are accepted by apply and refused by the compile; recorded as such, not fixed.

## Test it yourself
`node --import tsx --test test/unit/dist-discovery.test.ts` (about 25 s), then read the first section of `docs/execution/audits/DIST-CUSTOMIZE-GAPS.md`.

## Integration update (2026-12-10)
Merged `origin/packet/TRAIN-2` (two-parent; shared registration files by union, `node scripts/regen-shared.mjs`).
- `test/unit/dist-discovery.test.ts` C05, P04, K04: the link-later refusal text is now `A link can be added when a
  record type is first created, or later to a record type or line table you built (optional only); links on built-in
  record types are not supported yet` (FAB-GAPS-2 extended link-later to line tables). Outcome and drafter pins unchanged.
- `DIST-CUSTOMIZE-GAPS.md` blocker 1 refusal quote updated to the same text; the C05/P04/K04 rows (unsupported) stay true.
- K01 and every other pin still match; no other change.

## Integration onto TRAIN-3

Before: full CI 48603537325 green on `a9db6f5`. Merged `origin/packet/TRAIN-3` `c3910fd26` (two parents); the train's
drop `6c671606b` reverted back; `package.json` and the hygiene inventory by `node scripts/regen-shared.mjs`.
- K01, N01b: drafter coverage of `addDocumentTemplateRevision` false -> true. Cause: DRAFTER-COVERAGE-S1 (TRAIN-3).
  `DIST-CUSTOMIZE-GAPS.md` rows follow.
- N02, N03 (`COMPILER_TYPE_INVALID` `$.documentFields`): not re-recorded and no fixture change. They were a cascade:
  N01b's failed assertion kept its template out of the chain, so the links had no active publication. Green with N01b.
- S08, I04 (drafter coverage, CUSTOMIZE-FORMS-1): FORMS-1 is not on this base; owed by the train that carries both.
- Gates (local): typecheck, eslint, prettier, regen-shared --check; test:unit 1615/1615; `dist-discovery` 73/73;
  rental-customize-discovery 52/52, slowest step 41.8 s (limit 90 s). No PostgreSQL file owned.

## Train-drop fix (TRAIN-6)
- Train-drop fix: merged `origin/packet/TRAIN-6` `2b57ee4fd` and reverted its drop `ddaebeb99` (registration by `regen-shared`).
  Re-recorded only the drafter-coverage pins CUSTOMIZE-FORMS-1/2 changed (`declareLineStock`, `declareDocumentGeneration`
  now in the drafter): I04 `drafter: true`; S08, S09, S10, S11, P08 `registered: true` (kind drafted, variant not: the
  catalog lists only company-owned types apply accepts). K01, N01b were already re-recorded on TRAIN-3; N02, N03 compile
  green unchanged (their `$.documentFields` refusal was N01b's cascade), so no fixture change. Audit rows follow; no controls.
  Gates (local, committed tree): typecheck, eslint, prettier, check:language-coverage, regen-shared --check green;
  test:unit 1738/1738; dist-discovery 73/73. No PostgreSQL file owned.
