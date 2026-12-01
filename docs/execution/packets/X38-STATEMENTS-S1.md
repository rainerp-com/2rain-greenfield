# X38-STATEMENTS-S1 · Current customer balances and aging

Status: BUILT

The design from `14bce2b41` was amended first in `0a707bd3b` to adopt the binding design read.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46583474277

PR: #182 https://github.com/rainerp-com/2rain-greenfield/pull/182

## Claims

A clerk opens the balances List for one company, chooses a customer and currency, and drills into the charge, receipt or credit behind an amount. The overdue view shows gross past-due charges before allocation. A changed continuation asks the clerk to refresh.

The compiler binds the selected unfiltered Lists, typed counterparty, number, currency, amount, state and optional dates against every released receivable declaration for that population. Application SQL scopes every source and join to its owner. The grouped REPORTS query and List share the captured detail and effective X4 calendar ID, version and civil day. A restricted source withholds the account.

The reader sums exact decimal residuals per currency in a read-only repeatable snapshot. Issuing Aspen’s CAD 350 receipt reduces net to 240. Applying it clears 350 overdue. Reading the account creates zero applications, journal entries or stock movements.

## Evidence

- The first [re-merge full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46579397277) flagged the ESLint toolchain dependency and reached the commercial PostgreSQL job limit. The lockfile now resolves cross-spawn to 7.1.2, and the X38 accounts test runs in shard 26 at an estimated 255 seconds. [Passing re-merge CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46583474277)

Fix round 2 (X38-S1 check): The reader checks the selected customer against the directory grant before reading open items. The clerk receives the same 404 for a restricted customer with or without an item. For an authorized customer with no open items, the clerk sees the customer’s name and “Nothing owed” across balance views and reloads. [PostgreSQL and browser regressions](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46565679324)

Fix round (X38-S1 review): Scoped directory counterparties and bounded source reads by customer, added customer selection on refusal, required query-eligible joins and required titles, retained source currency codes and withheld mixed-currency amounts, isolated report precision by currency, carried declared coverage into REPORTS, and checked Previous links against the list revision. PostgreSQL/browser tests distinguish CAD 240 in North from CAD 75 in South and assert each displayed record balance.

- Local TypeScript and ESLint checks plus seven account unit tests. The fixtures exercise mixed scales, overflow, currency ambiguity, the age-band edges, DST, five renamed business definitions, lineage and changed continuations. The record checker reports a pre-existing missing commit trailer in LINE-ROWS-1 under its build-mode setting.
- [Fix-round PostgreSQL and script-free Chromium](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46560003292) and [all 17 expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46560680401) target executable commit `78552bad5`.
- [PostgreSQL, script-free Chromium and gateway and renderer architecture checks on the executable tip](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46520181569). Includes two real company calendars, colliding item IDs, hidden credit, concurrent payment and a second invoice/remittance release. All data is synthetic. The fixture needs no external service.
- [Expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46520190986) cover credit sign, currency, precision, due today, company predicate, effective day, source rights, complete population, report lineage and concurrent payment. SQL mutations retain their bound parameters.
- The first [full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46518112350) found locale-dependent ordering, repeated predicate discrimination and markup outside the component registry. Its gateway test also flagged the report registration vocabulary. The corrected tip uses the canonical predicate kernel, code-unit ordering and the closed renderer registry.
- [Language coverage](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46520199507) checks the reviewed account declaration axes.
- [Full CI for this packet branch](https://github.com/rainerp-com/2rain-greenfield/actions/workflows/ci.yml?query=branch%3Apacket%2FX38-STATEMENTS-S1). Full CI is dispatched on the final record commit.

## Test it yourself

Run `node --import tsx --test test/postgres/open-item-accounts.test.ts` in the repository with its PostgreSQL and Chromium test prerequisites. In the browser journey, North → All balances → Aspen shows CAD 590 net, 450 overdue and 100 unapplied. Open FN-000001 to inspect the charge. The allocation test then records 350 overdue before the new receipt clears it.

## Owed and review focus

- Coverage is the released receivable population for the selected company and typed counterparty. X35 cutover and X37 item-level opening reconciliation are prerequisites for certifying first-party balances wherever those sources apply. Customer copies and dunning belong to later slices.
- X36 can consume the registered current aging query through REPORTS. Its accounting workbench, historical aging and broader report-authoring choices remain with X36.
- Review release-to-source lineage, cross-company joins for shared parties, field grants, snapshot coherence and disclosure at the bounds.
- The existing X4 calendar function supplies all required metadata. This slice adds no migration. The merge from main moved the query reader from 13 to 16 and the surface reader from 76 to 78.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X38-STATEMENTS-S1","base":"b3b23c0ccf2c637c86d1d32c068e31a8a893ea2d","head":"8e86fcf57c8dc27ac1119f76c1e7185f288a3338","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","docs/design-notes/X38-STATEMENTS.md","docs/execution/packets/X38-STATEMENTS-S1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/open-item-detail.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/open-item-detail.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/declared-report.ts","packages/runtime/src/semantic-query-gateway.ts","pnpm-lock.yaml","test/agent/agent-world.ts","test/architecture/engines.manifest.json","test/architecture/repository-hygiene.test.ts","test/evidence/X38-STATEMENTS-S1.expected-red.json","test/fixtures/g2/language-conformance/decisions/X38-STATEMENTS-S1.json","test/helpers/open-item-account-fixture.ts","test/helpers/open-item-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/open-item-accounts.test.ts","test/unit/open-item-detail.test.ts"],"symbols":[{"path":"packages/canonical-model/src/open-item-detail.ts","name":"bindOpenItemDetail"},{"path":"packages/canonical-model/src/open-item-detail.ts","name":"summarizeOpenItems"},{"path":"packages/canonical-model/src/open-item-detail.ts","name":"accountAgingReport"},{"path":"packages/postgres-provider/src/open-item-detail.ts","name":"readOpenItemDetail"},{"path":"packages/runtime/src/declared-report.ts","name":"registeredReportReadModelFromPinnedView"},{"path":"apps/web/src/component-registry.ts","name":"openItemAccountsHtml"}]}
```
