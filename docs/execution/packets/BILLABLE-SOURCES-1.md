# BILLABLE-SOURCES-1 — A draft invoice collects open billable records of several owner-built types, once each

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
Branch `packet/BILLABLE-SOURCES-1` from `claude/batch-240` at `3071170a5`. Critical paths touched: `test/architecture/engines.manifest.json` (one file added to the existing docgen engine). No migration, no new grant kind, no permission widened, no new AI exception.

## Starting point (what exists, what is missing, the slice)

- Exists: `bindRatePlan` (`packages/customization/src/billing-binding.ts:52-118`) bills a rate plan on one record type (rentals). X5-DOCGEN `bill` (`packages/postgres-provider/src/docgen-bill.ts`) bills ONE source record's line table onto a draft per press; `gatherFrom` is refused (`apply/document-generation.ts` "Gathering onto one invoice is not available yet").
- Exists in the open-item core: consume-once supplied rows (`db/migrations/0159_open_item_consumed_once.sql`), released on void, fenced at issue on source revision, header cells and hold states.
- Missing: a record that is itself one billable line (quantity x price); one invoice gathering many records of several types for one customer and period.
- Slice: widen `declareDocumentGeneration` with a third target, `collect`. It is a button on a draft invoice type that names up to 8 billable record types (customer link, currency, billable states, earned date, quantity = number field or hours between two instants, price = number of the record or of a linked record, role, tax code, copied cells). A press collects every open record for the invoice's stored customer, currency, company and period, one line per record, through the existing supply core.
- Follow-ups (not built): grouping several records into one line; platform TIME-CLOCK entries as a source (they are not owner records); a Customize screen form and an AI drafter choice for `collect` (today it is a typed change through the Customize service, as `bill` is for the drafter; no new exception, see Decisions); measured duration proven on PostgreSQL (unit only).

## Claims

1. Approved time entries (Hours x Rate) and consumed parts (Qty x the linked Part's Price) land on one invoice; unapproved, out-of-period and other-customer records do not (C1).
2. Three deliveries in one month land on one invoice per customer; a delivery of the next month does not (C4).
3. A collected record is billed once across every invoice until its invoice is voided; a second live row under its key is refused by the consume-once index (C2).
4. Voiding the invoice frees its records; the next press collects them (C3).
5. Each line is quantity x price rounded half-even to the cent; the issue posts exactly the line total (C1: 12.62, Cr other income 92.62, Cr revenue 25.00, Dr receivable 117.62).
6. A record changed after collection holds the invoice at issue; the next press replaces its line (C5).
7. Another customer's record never reaches the invoice (C3b); records are read only in the invoice's stored company; a company-owned price record only in that company.

## Decisions

- Widened the existing member instead of a new kind (brief principle); the button sits on the invoice type, so its grant is a copy of the invoice's create grant (no wider grant) and every press is person-confirmed (binder refuses otherwise).
- Supply key `["$billable", type, record]` names no invoice type or declaration: a record is billed once across invoice types.
- Price through a link is read at the press; a later price change does not hold the invoice (stated in the executor comment). Price rules stay with BILLING-RULES-REDO-1.
- New surface reader rung `DOCGEN_COLLECT_SURFACE_READER = 115` (registered; renumbered at merge if taken).
- Re-pointed `test/evidence/X5-DOCGEN-2.expected-red.json#docgen2-binder-confirmation-none` at the widened confirmation clause (`kind !== 'create'`); same claim, same kill.
- Drafter parity: `declareDocumentGeneration` stays a drafted kind for `create`; neither the screen nor the drafter offers `bill`'s full form or `collect` yet, so no asymmetry and no exception entry was added.

## Controls

`test/evidence/BILLABLE-SOURCES-1.expected-red.json`, killed by `test/postgres/billable-sources.test.ts`:
- `billable-collect-consume-once` -> claim 3 (source billed twice)
- `billable-collect-void-releases` -> claim 4 (voided invoice leaves sources billed)
- `billable-collect-customer-filter` -> claim 7 (another customer's source collected)
- `billable-collect-half-even` -> claim 5 (line total drifting from what posts)

## Gates (lane)

Run in the lane at `03f96127b`:
- Typecheck (`NODE_OPTIONS=--max-old-space-size=5120`): 0 errors. Eslint and prettier on every touched file: clean. `node scripts/regen-shared.mjs --check`: current.
- `test/unit/billable-sources-customize.test.ts`: 5/5. `test/postgres/billable-sources.test.ts`: 6/6 subtests (194 s locally).
- Neighbouring unit and architecture files (docgen, docgen-bill, reader-rung registry, upgrade replay, forms, AI-draft gates, rental discovery, customization, press law): 381/391. The 10 failures each run `git show <old commit>`, and this shallow clone does not have those commits.
- Expected-red: `node test/helpers/expected-red.mjs run --manifest test/evidence/BILLABLE-SOURCES-1.expected-red.json`: 4/4 reproduced and restored. `validate` over all manifests: OK.
- Not run here: full CI, preflight's surface, records and lock checks (the shallow clone and root sandbox stop them), and the language-coverage digest (needs a CI reachability run token). The decision file is added.

## Test it yourself

With PostgreSQL available (`scripts/dev/fake-docker.sh` linked as `docker` on PATH):

```
node --import tsx --test test/unit/billable-sources-customize.test.ts
node --import tsx --test test/postgres/billable-sources.test.ts
```

In plain terms: in Customize, give an invoice type two dates (Period from, Period to) and add "Collect billable", naming Time entry (Hours x Rate, when Approved) and Part use (Qty x the Part's Price, when Consumed). Make a draft invoice for a customer with a period, press "Collect billable", confirm: one line per approved entry and consumed part appears. Press again: nothing new. Issue it: the journal equals the lines. Void it: a new invoice collects the same records again.

## Filed

- Grouping (one line per type or per item) and TIME-CLOCK entries as sources: next slice of this capability.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLABLE-SOURCES-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"03f96127b109617fef6ea66e934928b0b4f0f612","changedPaths":["package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/docgen-collect.ts","test/architecture/engines.manifest.json","test/architecture/repository-hygiene.test.ts","test/evidence/BILLABLE-SOURCES-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/BILLABLE-SOURCES-1.json","test/helpers/billable-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/billable-sources.test.ts","test/unit/billable-sources-customize.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-collect.ts","name":"executeCollect"},{"path":"packages/canonical-model/src/document-generation.ts","name":"billableCents"},{"path":"packages/canonical-model/src/document-generation.ts","name":"collectSupplyKey"},{"path":"packages/canonical-model/src/document-generation.ts","name":"collectSourceDigest"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_COLLECT_SURFACE_READER"}]}
```
