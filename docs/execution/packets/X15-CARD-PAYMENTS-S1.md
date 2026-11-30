# X15-CARD-PAYMENTS-S1 — Collect one invoice balance by hosted pay link

Status **BUILT** · packet branch for review · Critical migration and storage materializer.
CI tier: pending full

## Claims

1. The release resolves a CAD receivable, receipt, application, read permissions, mapped posting and both endpoint relations by declared IDs. One binder compiles renamed definitions for rental repair, distribution, fabrication, freight and field service.
2. Merchant enablement and collection use distinct company-scoped permissions and consumed staff decisions. The confirmed amount, party, two revisions, date, preview, release and fence govern one occurrence. A still-due invoice can show a fixed-price fake pay link or a received capture awaiting settlement.
3. Only the verifier attests signed raw bytes for the installed merchant. A different digest, unmatched reference, incompatible currency or gross, or a change in terms is visible to the authorized company. The service rechecks the live records and posting disposition, including invoices issued before books started.
4. One settlement transaction locks both records, issues and posts the open receipt, applies it and checks both balances. Duplicate events and a rotated signing key return the same economic result. Unapply reopens the invoice while the captured receipt remains protected from generic Void.
5. A lost provider response uses the original key within 23 hours. Afterwards a scoped lookup can identify the original checkout. Cash races, closed periods, day changes and rollback preserve unbooked funds in the company queue. An eligible original capture requires fresh review before local booking.

## Decisions and review focus

- Updated the design before implementation at `f8d32a371`. Activate open-item roles in the parent release, then activate hosted collection. Migration 0098 and operation reader 26 each follow the branch base by one.
- The fake generates its merchant-scoped synthetic signing material outside the checkout ledger. It accepts the preceding version for 24 hours from rotation. CI uses a local fake and disposable keys.
- Review the database bridge from consumed proof and capture to the issue/apply grants, the policy and record locks, the permanent funding trigger across rollback, and economic deduplication after Unapply.
- Measured CI duration places this fixture on its own in PostgreSQL shard 30. The address-connector fixture moves to shard 29.
- Inspect the company queue and lookup when delivery is uncertain and the booking-day recovery after books close. The verifier and settlement logins have separate function grants.

## Controls and gates

- All 24 expected-red controls passed. The entries in the [mutation manifest](../../../test/evidence/X15-CARD-PAYMENTS-S1.expected-red.json) name each changed guard and its expected failing assertion. Coverage includes signature, merchant, gross, currency, request/status scope, live authority, confirmation, key/window, issue/apply atomicity, revisions, dates, books, funding, row protection, changed events, economic replay, rollback, merchant authority, verification-key expiry, service grants, pre-dispatch debt and the rollback queue.
- Local typecheck and lint passed. All eight tests in the touched unit file passed, including the five-business binder. All three files-mode jobs passed. Both CI schema artifacts were checked against the working tree. Only the migration snapshot changed.
- [PostgreSQL and Chrome](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46520550902) · [Expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46517698423) · [Key and service controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46518656448) · [Dispatch and queue controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46520557105) · [Schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46518646879).
- [Full CI for the review branch](https://github.com/rainerp-com/2rain-greenfield/actions/workflows/ci.yml?query=branch%3Apacket%2FX15-CARD-PAYMENTS-S1) runs on the packet tip containing this record. The handoff identifies the exact run and SHA.

## Test it yourself

1. Open the files evidence above and select the PostgreSQL job. Its fixture opens a CAD 168.00 invoice, confirms the hosted collection, and checks CAD 168.00 is still due after checkout and again after verification, before settlement.
2. Inspect the receipt assertions after two concurrent deliveries. They require number RC-000001, one application, zero on both balances and a CAD 168.00 debit to undeposited funds with a matching receivables credit. The same fixture interrupts Apply, races cash, voids a confirmed invoice before dispatch, captures in a closed period and rolls back to the roles-only parent.
3. The Chrome job opens the payer link, clicks **Pay CAD 168.00**, reopens the checkout, and sends signed and forged deliveries through the callback endpoint. To run both fixtures on a prepared CI machine, use `node --import tsx --test test/postgres/hosted-card-collection.test.ts test/integration/hosted-card-browser.test.ts`.

On a prepared staff host, set `FAKE_CARD_ORIGIN` to the loopback checkout origin and `FAKE_CARD_DIRECTORY` to the acceptance ledger. Enable hosted checkout on an eligible invoice, approve the merchant decision, then choose **Collect by pay link** and confirm the displayed terms.
Run `node --import tsx apps/api/scripts/fake-hosted-card.ts <mode>` with the installation's staff tenant, environment and `FAKE_CARD_COMPANY` / `FAKE_CARD_INSTALLATION`. Use `dispatch` with the workflow worker login, `checkout` with the verifier login, a separate private `FAKE_CARD_VERIFIER_DIRECTORY` and the approved `FAKE_CARD_MERCHANT`, then `settle` with the settlement login. Each process takes its own `FAKE_CARD_DATABASE_URL`. Refresh the invoice to read the committed receipt.

## Owed

- While the packet was under test, main allocated migration 0098 to condition triggers. At integration, run the merge-time renumbering and regenerate both snapshots. The hosted collection uses operation reader 26. The condition trigger added a surface reader.
- Slice 2 owns counter tap and authenticated linkage to the original Canadian merchant occurrence. Slice 3 owns the five owner-led Customize journeys, structured drafter, diff, replay and scored eval.
- X28's first-party counter flow requires X35 and a resume test preserving shipment, stock and tax after duplicate callbacks. Real payments require the owner-approved payment ADR and provider evaluation. The fake supports one fixed-price capture. Unresolved or already-paid cases stay held for accounting. Provider-certified cancellation and replacement, payout, fees, returns and chargebacks remain owed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X15-CARD-PAYMENTS-S1","base":"aee8e3f216b12cf2fe289d0fc78549f6dec518f8","head":"4d26cb196e9bd6f17d409e12fbaf41f23921857e","changedPaths":["apps/api/scripts/fake-hosted-card.ts","apps/api/src/fake-hosted-checkout.ts","apps/api/src/pilot-composition-root.ts","apps/api/src/staff-main.ts","apps/web/src/component-registry.ts","apps/web/src/hosted-card.ts","apps/web/src/surface-runtime.ts","db/migrations/0098_hosted_card_collection.sql","db/schema.snapshot.json","docs/design-notes/X15-CARD-PAYMENTS.md","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","packages/postgres-provider/src/hosted-card-gateway.ts","packages/postgres-provider/src/hosted-card-provider.ts","packages/postgres-provider/src/hosted-card-service.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/runtime/src/hosted-card.ts","test/evidence/X15-CARD-PAYMENTS-S1.expected-red.json","test/helpers/open-item-fixture.ts","test/integration/hosted-card-browser.test.ts","test/postgres/address-connector.test.ts","test/postgres/hosted-card-collection.test.ts","test/unit/open-item-posting-customize.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/hosted-card-service.ts","name":"dispatchHostedLink"},{"path":"packages/postgres-provider/src/hosted-card-service.ts","name":"acceptHostedCapture"},{"path":"packages/postgres-provider/src/hosted-card-service.ts","name":"completeHostedCapture"},{"path":"packages/postgres-provider/src/hosted-card-service.ts","name":"reconcileHostedLink"}]}
```
