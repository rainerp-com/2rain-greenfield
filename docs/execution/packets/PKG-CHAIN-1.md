# PKG-CHAIN-1 - Location uses the shared record, field and link blocks

Status: BUILT against 72215e4cc, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147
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

- The pre-conversion generators at 9d51dad6e supplied three independent SHA-256 baselines over canonical bytes. They cover standalone Location, product Location with hierarchy and inventory status, and that product Location after the owner adds Receiving note. This last baseline catches a change to both sides of a replay comparison. A separate assertion compares complete authored app bytes against app.authored.json and verifies the target catalog and owner patch result.
- The original differential against 9d51dad6e matched eight module variants (two namespaces, hierarchy on/off, inventory status on/off), app, target catalog, an added Location field and an owner record with a self link.
- [Location unit and PostgreSQL tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49024156872) passed on ed787de32. All eight Location unit tests also passed locally. Serialized preflight passed all 14 checks, including typecheck and app release. The only change from ed787de32 to e09c18da6 was the mutation input, corrected while the last preflight step ran. Changed-file formatting and static validation passed again on that input (2,417 entries in 178 manifests).
- The first text-length mutation also changed published fields, tripping the complete app check before the owner assertion. Limiting the mutation to tenant IDs isolated the historical owner comparison. [All five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49024480908) passed independently at e09c18da6. They remove a field, allow a reserved option ID, allow an owner-supplied record ID, change tenant text length, and relax the shared company index constraint.
- Integrated CI still owes the complete matrix, including warehouse and PostgreSQL.

## Test it yourself

Run `node --import tsx --test test/unit/location-definition.test.ts`. Expect eight passes covering the released fields, hierarchy, search, complete app bytes, owner namespace restrictions and extension behavior.
Run `pnpm check:app-release` to verify the published release, or `bash scripts/check-expected-red.sh --run pkg-chain-member pkg-chain-reserved pkg-chain-owner pkg-chain-owner-field-length reports-company-index-shared` on a clean candidate for the five control replays.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PKG-CHAIN-1","base":"72215e4ccce67146f5546a614e9e354413c41460","head":"e09c18da6212001591cea14eb2df07b788f21eb4","changedPaths":["packages/canonical-model/src/record-expansion.ts","packages/canonical-model/src/record-field.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/field-definition.ts","packages/customization/src/apply/link.ts","packages/customization/src/apply/record-type.ts","packages/customization/src/apply/shared.ts","packages/customization/src/patch.ts","packages/domain/src/app/first-party-chain.ts","packages/domain/src/location/definition.ts","test/evidence/PKG-CHAIN-1.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/unit/location-definition.test.ts"],"symbols":[{"path":"packages/domain/src/location/definition.ts","name":"firstPartyLocation"},{"path":"packages/domain/src/app/first-party-chain.ts","name":"applyFirstPartyChain"},{"path":"packages/canonical-model/src/record-expansion.ts","name":"expandRecordType"}]}
```
