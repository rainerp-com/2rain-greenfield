# INT-3 — The field-mapping block: the AI proposes how an outside source's fields fill a record type, a person confirms, and only a confirmed, current mapping ever runs

Status: BUILT (gates green locally; full CI rides a train)
CI tier: full (pending)

Light (no migration, no rung, no AGENTS §4 pathspec; INT-1a's 0142 functions unchanged). Stops: none.
Branch `packet/INT-3` from `origin/packet/INT-1b` `a043aa60` merged with `origin/packet/INT-1a` `0fce7fe4` (merge `d93549e6`).
Design: `docs/design-notes/INTEGRATIONS.md` §3.3, I3, I5 and its design read (amendments 1-3, 9-11) on `origin/packet/INTEGRATIONS-DESIGN`;
owner D2/D3 "Yes, as recommended" (2026-12-11). Consumers: AIM-4 (adds `newField`), INT-4, INT-6, INT-9a. PostgreSQL shard **postgres-77**.

**For the owner:** nothing changes on screen yet. This is the shared piece every import and connection will use to decide
"this column goes into that field": the AI suggests, with a reason and how sure it is, a person changes anything and presses
**Confirm mapping**, and only then can anything be imported. Passwords, keys and card-number-like columns are never shown to the AI.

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
5. I3: a column whose name is credential-shaped (word-bound) or whose sample looks like a credential never reaches the model.
6. One batched, tool-free model call per object kind or file table, after the deterministic match, refused before it starts when
   its worst case passes the cap; code drops any answer outside the target set or the converter table.
7. Lines, one level (amendment 11): a line revision is a second revision whose every source runs through one `*` array; deeper or mixed is refused.

## Decisions
- Amendment 9: FILL s1's `fillableFieldIds` is not landed (only on `packet/FILL-FROM-FILE-1-S1`) and is form-bound (`apps/web`); a connection has no form. Built its contract-level half once, `mappingTargets` (`packages/runtime/src/connection-mapping.ts`); FILL's private `serverOwned` should call it when both are on main (filed).
- Confirm screen = the generic mapping table (`apps/web/src/mapping-table.ts`) + `confirmMapping`; not yet placed on a Connections surface: no business can hold a connection (INT-1a claim 3). INT-5/INT-6 place it; AIM-5b reuses it.
- Model port: the drafter's `DraftingModel` (one schema tool as structured output, no ERP tools); not wired into the composition root until a screen consumes it.
- Spend cap (amendment 10): USD 0.25 worst case per proposal, one call; an unpriced model is refused. Recommended constants in `MAPPING_PROPOSAL_RECOMMENDED`; `platform.ai_settings` is created by the AI settings packet (FILL s4b / AI-EMPLOYEE), not here.
- D4 (a): names plus up to 3 samples (80 characters each); `aiSees: 'namesOnly'` is the switch.
- Credential names word-bound ("Business", "Discard" pass); values via INT-1b's `looksLikeCredential`.
- A source is a flat column name, or a JSON pointer (`/Line/*/Amount`) for structured objects; `*` once.
- Each stored rule carries `targetKind` (retype detection) and `proposedBy` (`rule`/`ai`/`person`) in its options: 0142 unchanged.
- Code derives choice tables and date formats from samples; a day-first/month-first tie or a spreadsheet day number is "check this", never guessed; amounts are always "check this".
- The fence re-validates on every run, whatever the release root.
- `suggestImportMapping` now takes `(fieldId, label)` pairs (one-line bridge). Real provider calls and the service principal stay demo-only until SIGNIN-1 2b.
- Name law: no connector or first-party record name in product code; tests use `fake-provider` and `example.office`.

## Controls (`test/evidence/INT-3.expected-red.json`, 11) — `test/unit/connection-mapping.test.ts`
`target-set-keeps-assigned-field`, `rule-outside-target-set-accepted` (1); `decimal-through-float`, `extra-decimals-accepted`,
`unknown-choice-guessed` (2); `confirm-without-run-grant`, `proposer-reaches-store` (3); `staleness-fence-open` (4, two kills,
declared); `credential-name-not-stripped`, `credential-value-not-stripped` (5); `spend-cap-not-checked` (6).
`expected-red.mjs run` on pushed `10f79a50`: 11/11 reproduced and restored.
- Not controlled here: "only the confirmed head is read" is 0142's SQL (`int1a-mapping-confirmed-only`); the PostgreSQL test proves it end to end.

## Gates
Local, at `10f79a50` (later commits are docs only; `pnpm install --frozen-lockfile`, unshallowed clone):
- typecheck, `eslint .`, `prettier --check .` green; `node scripts/regen-shared.mjs --check` current; `check:language-coverage` green.
- `test:unit`: 1597 tests, 1597 pass, 0 fail, 0 cancelled (500 s) at `9b0fd825`; `10f79a50` adds one assertion to an INT-3 test (20/20).
  An earlier run (1596/1597) failed only `record-import-task` "import controls…" because the tree was dirty; 5/5 when clean.
- PostgreSQL (sandbox recipe, PostgreSQL 16): `connection-mapping.test.ts` 5/5 in 2.0 s (shard postgres-77 estimate 30 s; 370 s of 480).
- Schema snapshot: `check:schema` with a C-collation cluster: 142 migrations applied and verified, drift PASS (no SQL touched).
- `expected-red.mjs validate` OK; `run` 11/11 reproduced and restored on pushed `890c941d` and again on pushed `10f79a50`.

## Test it yourself
1. `node --import tsx --test test/unit/connection-mapping.test.ts` — 20 pass. Among them: a password column and a token-shaped
   value never appear in what the AI is sent; "12.345" into a 2-decimal amount is refused, not rounded; a mapping nobody confirmed
   writes nothing; retire a mapped field and the run holds.
2. PostgreSQL (sandbox recipe): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/connection-mapping.test.ts` — 5 pass:
   confirm, read back exactly, "1.234,50" arrives as 1234.5, a member without the configure grant confirms nothing.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/INT-3.expected-red.json` — 11 reds, each restored.

## Filed
- FILL s1 integration: `form-fill.ts`'s `serverOwned` calls `mappingTargets`' subtraction (one function, amendment 9).
- INT-5/INT-6: place the mapping table on a declared Connections surface; wire the proposer to the metered drafting model.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INT-3","base":"d93549e6d32b4cae6266c8f3d3a8363ef76da76d","head":"10f79a50aedaa15708825f96aa47d50a4255f07d","changedPaths":["apps/web/src/mapping-table.ts","docs/execution/current-plan-archive.md","docs/execution/packets/INT-3.md","package.json","packages/postgres-provider/src/connection-mapping-proposer.ts","packages/postgres-provider/src/connection-mapping-store.ts","packages/postgres-provider/src/record-import-mapping.ts","packages/runtime/src/connection-mapping.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INT-3.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/connection-mapping.test.ts","test/unit/connection-mapping.test.ts"],"symbols":[{"path":"packages/runtime/src/connection-mapping.ts","name":"mappingTargets"},{"path":"packages/runtime/src/connection-mapping.ts","name":"validateMappingRules"},{"path":"packages/runtime/src/connection-mapping.ts","name":"convertValue"},{"path":"packages/runtime/src/connection-mapping.ts","name":"applyMapping"},{"path":"packages/runtime/src/connection-mapping.ts","name":"applyLineMapping"},{"path":"packages/runtime/src/connection-mapping.ts","name":"checkMappingFence"},{"path":"packages/postgres-provider/src/connection-mapping-proposer.ts","name":"proposeMapping"},{"path":"packages/postgres-provider/src/connection-mapping-proposer.ts","name":"credentialShapedColumn"},{"path":"packages/postgres-provider/src/connection-mapping-proposer.ts","name":"MAPPING_PROPOSAL_RECOMMENDED"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"confirmMapping"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"runnableMapping"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"runMapping"},{"path":"packages/postgres-provider/src/connection-mapping-store.ts","name":"postgresConnectionMappingStore"},{"path":"apps/web/src/mapping-table.ts","name":"renderMappingTable"},{"path":"apps/web/src/mapping-table.ts","name":"readMappingTable"}]}
```
