# INT-3 — The field-mapping block: the AI proposes how an outside source's fields fill a record type, a person confirms, and only a confirmed, current mapping ever runs

Status: AMENDED (INT-3 review items 1–15, pending confirm read and train CI)
CI tier: full (pending)

Light (no migration, no rung, no AGENTS §4 pathspec; INT-1a's 0142 functions unchanged). Stops: none.
Branch `packet/INT-3` from `origin/packet/INT-1b` `a043aa60` merged with `origin/packet/INT-1a` `0fce7fe4` (merge `d93549e6`).
Design: `docs/design-notes/INTEGRATIONS.md` §3.3, I3, I5 and its design read (amendments 1-3, 9-11) on `origin/packet/INTEGRATIONS-DESIGN`;
owner D2/D3 "Yes, as recommended" (2026-12-11). Consumers: AIM-4 (adds `newField`), INT-4, INT-6, INT-9a. PostgreSQL shard **postgres-77**.

**For the owner:** nothing changes on screen yet. This is the shared piece every import and connection will use to decide
"this column goes into that field": the AI suggests, with a reason and how sure it is, a person reviews fields, converters, dates and link keys and presses
**Confirm mapping**, and only then can anything be imported. The model receives only columns that pass the credential checks.

## Claims
1. A mapping reaches only fields a person could type into through the target's own operation: `mappingTargets` removes assigned,
   derived and resolved fields (and create-only fields on update); a rule outside that set is refused (`mapping.targetNotWritable`).
2. Values convert through a closed set (`text`, `decimal`, `integer`, `date`, `datetime`, `boolean`, `choice`, `link`, `constant`,
   `skip`; no expressions): amounts stay exact decimal text (never `Number`), more decimals than the field keeps is refused
   (`import.amountScale`), nothing is cut, an unknown choice or a missing or ambiguous link is a problem, never a guess.
3. Only Confirm mapping stores a runnable mapping, as the confirming person, and only if they may run the target's operation; the
   proposer reaches no store or database; a stored proposal nobody confirmed runs zero writes (`mapping.unconfirmed`).
4. Staleness fence: every run re-checks the confirmed rules against the current target set; a field retired, retyped or narrowed
   holds the run with zero writes (`mapping.stale`, "mapping needs a look").
5. I3 excludes credential-shaped headers and samples, including embedded tokens, before building the request.
6. One batched, tool-free model call per object kind or file table, after the deterministic match, refused before it starts when
   its worst case passes the cap; code drops any answer outside the target set or the converter table.
7. Lines, one level (amendment 11): line rules need one shared array. Missing arrays, mixed or nested paths and incomplete required values hold the record.

## Decisions
- Amendment 9: FILL s1's `fillableFieldIds` is not landed (only on `packet/FILL-FROM-FILE-1-S1`) and is form-bound (`apps/web`); a connection has no form. Built its contract-level half once, `mappingTargets` (`packages/runtime/src/connection-mapping.ts`); FILL's private `serverOwned` should call it when both are on main (filed).
- Confirmation combines the mapping table and `confirmMapping`; not yet placed on a Connections surface: no business can hold a connection (INT-1a claim 3). INT-5/INT-6 place it; AIM-5b reuses it.
- Model port: the drafter's `DraftingModel` (one schema tool as structured output, no ERP tools); not wired into the composition root until a screen consumes it.
- Spend cap (amendment 10): USD 0.25 worst case per proposal, one call; an unpriced model is refused. Recommended constants in `MAPPING_PROPOSAL_RECOMMENDED`; `platform.ai_settings` is created by the AI settings packet (FILL s4b / AI-EMPLOYEE), not here.
- D4 (a): names plus up to 3 samples (80 characters each); `aiSees: 'namesOnly'` is the switch.
- Match compound credential headers, with short names like card and SIN word-bound. INT-1b checks whole cells and token candidates. A heuristic cannot identify arbitrary secrets in prose.
- A source is a flat column name, or a JSON pointer (`/Line/*/Amount`) for structured objects; `*` once.
- Each stored rule carries storage scale, precision, maximum length, minor unit, `targetKind` (retype detection) and `proposedBy` (`rule`/`ai`/`person`) in its options: 0142 unchanged.
- Code derives choice tables and date formats from samples; a day-first/month-first tie or a spreadsheet day number is "check this", never guessed; amounts are always "check this".
- Confirm uses the host's pinned view and gateway, checks the operation effect, entity and transaction identity, and calls previewEligibility for this company. A run still needs its own write authorization.
- Exact text preserves source precision. JSON numbers bypass locale parsing and must round-trip with safe integral values. Parsing upstream may already have lost source digits.
- Money needs the released currency minor unit. Whole numbers honor declared precision, falling back to the mapping text limit when absent.
- A run rechecks bounds including whole-digit capacity. An earlier revision without a bound stamp needs reconfirmation where a bound now applies.
- `suggestImportMapping` now takes `(fieldId, label)` pairs (one-line bridge). Real provider calls and the service principal stay demo-only until SIGNIN-1 2b.
- Name law: no connector or first-party record name in product code; tests use `fake-provider` and `example.office`.

## Controls and local checks
- INT-3.expected-red.json covers the seven claims, the web dependency boundary and all fixes in the review ruling. All 47 controls validated, reproduced their declared failures and restored the tree at pushed `541e990e9`. TypeScript passed again on the restored tree.
- At `04595ed60` mapping unit passed 32/32, surface suites 36/36, architecture 372/372 (466 s), focused ESLint and Prettier passed.
- Language coverage passed with 4,908 decisions and zero execution receipts. This is a specification check.
- At `e2f36170f`, before the registry bridge, TypeScript passed and the focused Docker PostgreSQL suite passed 6/6 in 11.2 s. Shared regeneration found no drift.
- Initial architecture run failed twice on SURF001. The table model remains in `mapping-table.ts` and only `component-registry.ts` renders it. No new route, component identifier or gate exception.
- PostgreSQL exercises real transaction identity and grants with a stubbed operation eligibility port. No live model.
- The dependency test follows literal local imports and rejects computed import paths. It does not analyze arbitrary runtime code generation.
- Full unit, schema snapshot and the complete CI matrix remain for train CI.

## Test it yourself
1. Run `node --import tsx --test test/unit/connection-mapping.test.ts`. An ambiguous date needs a choice, an invalid line blocks the record, and narrowed bounds hold the mapping.
2. Run `node --import tsx --test test/postgres/connection-mapping.test.ts` with Docker. Verify the recorded actor and the exact amount after a confirmed import.
3. On a clean tree, run `node test/helpers/expected-red.mjs run --manifest test/evidence/INT-3.expected-red.json` to replay each regression.

## Filed
- INT-5/6 host inputs still needed for decimal and grouping separators, custom boolean and choice translations, fixed values and links by object kind. A relation with no declared key cannot use key matching.
- FILL s1 integration: `form-fill.ts`'s `serverOwned` calls `mappingTargets`' subtraction (one function, amendment 9).
- INT-5/INT-6: place the mapping table on a declared Connections surface; wire the proposer to the metered drafting model.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INT-3","base":"d93549e6d32b4cae6266c8f3d3a8363ef76da76d","head":"04595ed604be995185502d728d5ec3e06ad49c6f","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/mapping-table.ts","docs/execution/current-plan-archive.md","docs/execution/packets/INT-3.md","docs/execution/reviews/INT-3-review.md","package.json","packages/postgres-provider/src/connection-mapping-proposer.ts","packages/postgres-provider/src/connection-mapping-store.ts","packages/postgres-provider/src/record-import-mapping.ts","packages/runtime/src/connection-mapping.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INT-3.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/connection-mapping.test.ts","test/unit/connection-mapping.test.ts"],"symbols":[{"path":"packages/runtime/src/connection-mapping.ts","name":"mappingTargets"},{"path":"packages/runtime/src/connection-mapping.ts","name":"validateMappingRules"},{"path":"packages/runtime/src/connection-mapping.ts","name":"convertValue"},{"path":"packages/runtime/src/connection-mapping.ts","name":"applyMapping"},{"path":"packages/runtime/src/connection-mapping.ts","name":"applyLineMapping"},{"path":"packages/runtime/src/connection-mapping.ts","name":"checkMappingFence"},{"path":"packages/postgres-provider/src/connection-mapping-proposer.ts","name":"proposeMapping"},{"path":"packages/postgres-provider/src/connection-mapping-proposer.ts","name":"credentialShapedColumn"},{"path":"packages/postgres-provider/src/connection-mapping-proposer.ts","name":"MAPPING_PROPOSAL_RECOMMENDED"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"confirmMapping"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"runnableMapping"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"runMapping"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"postgresConnectionMappingStore"},{"path":"apps/web/src/component-registry.ts","name":"renderMappingTable"},{"path":"apps/web/src/mapping-table.ts","name":"readMappingTable"}]}
```
