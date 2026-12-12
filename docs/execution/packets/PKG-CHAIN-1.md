# PKG-CHAIN-1 - Location uses the shared record, field and link blocks

Status: BUILT locally on 9d51dad6e, awaiting integration and full CI
CI tier: pending full
No migration, version, release, Critical path or grant change. Stops: none.

## Claims

1. Location now starts with an addRecordType member. Product composition adds two addField members for inventory status and reason, plus an optional Parent addLink. Its declaration remains in definition.ts so the existing module guard discovers the namespace and ids.
2. Source and tenant paths use the same strict member schemas, scalar field builder, record expansion and relation expansion. The source adapter only supports a shared master with text, choices and optional self links.
3. Build-only placement preserves the published namespace, field and option ids, search keys, uniqueness encoding, lengths, declared default of Usable and the recorded-at instant. The owner parser rejects placement, origin, provenance and supplied record ids.
4. A release still stores the complete desired state. No patch interpreter was added to the serving path. No purchase order, sales order or signed-in owner capability has been converted by this slice.

## Decisions

- Existing dependency rules permit a domain import of shared contracts only. The schema and expansion moved to canonical-model without changing serialized syntax. The existing Customize dispatcher and its authorization boundaries remain in place.
- ADR-0013 keeps first-party history in git. No new provenance field is emitted. The first-party package retains its package-level provenance.
- The system timestamp on Location is an optional UTC instant. ADR-0087 restricts the separate addDateTimeField member to owner civil captures. The source adapter keeps the system field, and preserves the existing hierarchy's restrictive foreign keys.
- Production and standalone modes keep northstar.app and northstar.location respectively. Owner ids keep their custom_ prefix.

## Gates and controls

- App generator output matched the checked-in app.authored.json byte for byte. Release checks cover the compiled app and demo. The focused tests also compare the standalone module to the pre-extraction canonical SHA-256, the offered targets to the checked-in base, and an added tenant field to the same extension on the previous base.
- Local differential against 9d51dad6e before extraction matched canonical bytes for eight module variants (two namespaces, hierarchy on/off, inventory status on/off), app, target catalog, an added Location field and an owner record with a self link.
- The three PKG-CHAIN-1 mutations drop a field, permit a reserved option id and permit a supplied record id. Each failed its one designated test and restored green. The existing reports-company-index-shared mutation was retargeted to the extracted schema and also failed alone and restored green. All 2238 entries validated.
- At 2ba666f1b, typecheck, changed-file lint and formatting, app/demo release checks, regen-shared --check, language coverage preflight, 8 Location tests and 8 focused Customize and architecture tests passed. The standalone check:language-coverage attempt lacked the full suite run token and receipts. It remains a CI gate.
- Integrated CI still owes the complete matrix including warehouse and PostgreSQL. No independent review or acceptance claimed.

## Test it yourself

Run `node --import tsx --test test/unit/location-definition.test.ts`. Expect eight passes covering the released fields, hierarchy, search, complete app bytes, owner namespace restrictions and extension behavior.
Run `pnpm check:app-release` to verify the published release, or `bash scripts/check-expected-red.sh --run pkg-chain-member pkg-chain-reserved pkg-chain-owner reports-company-index-shared` on a clean candidate for the four control replays.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PKG-CHAIN-1","base":"9d51dad6e1b1e1162dff9328eefb5c9689fc7706","head":"2ba666f1b6844c9a5cfa66eddf370e35fc11ffcb","changedPaths":["packages/canonical-model/src/record-expansion.ts","packages/canonical-model/src/record-field.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/field-definition.ts","packages/customization/src/apply/link.ts","packages/customization/src/apply/record-type.ts","packages/customization/src/apply/shared.ts","packages/customization/src/patch.ts","packages/domain/src/app/first-party-chain.ts","packages/domain/src/location/definition.ts","test/evidence/PKG-CHAIN-1.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/unit/location-definition.test.ts"],"symbols":[{"path":"packages/domain/src/location/definition.ts","name":"firstPartyLocation"},{"path":"packages/domain/src/app/first-party-chain.ts","name":"applyFirstPartyChain"},{"path":"packages/canonical-model/src/record-expansion.ts","name":"expandRecordType"}]}
```
