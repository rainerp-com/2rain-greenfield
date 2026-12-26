# PRICES-HOME-1 — The price finder and the customer's page have a home outside the built-in orders

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/PRICES-HOME-1` from `packet/BATCH-274` 610cd3762. Money is read, nothing is posted. No migration, permission, grant, role, account, tax rule, change kind or AI exception. For distribution and repair parts alike; no trade word in the code.

## What existed, what was missing
- The catalog owned lists, dated prices, quantity breaks and customers of a list, and the finder worked for any line with the declaration. But "Price lines from the catalog" copied that declaration from the ONE supplied document that had it: the sales order.
- The customer's page (`party_credit_get`) was made by the sales module and read only its invoices and orders.

## What changed
- **(a) The catalog says itself how it prices a line.** A new optional part of the definition, `catalogPricing` (`canonical-model/src/catalog-pricing.ts`), declared by `domain/src/catalog/price-source.ts` out of the one binding the sales order uses, so the two cannot differ. The builder (`linePricing`) writes it only where there is no sales order line. `addPricedRecord` takes the supplied document where there is one, else the catalog's word, else refuses with the sentence of before. A declaration that names a list, link, field or type that is not there prices nothing and does not compile.
- **(b) The customer's page belongs to the customer** (`domain/src/party/credit.ts`); it names invoices, orders and lines only where they are there.
- **(b) Its figures** come from the company's own types where the owner named them with "Credit limit": the rule's own functions, plus the built-in documents where they are there, in one snapshot (`own-credit-read.ts`). "Closest price wins" and every finder rule are untouched. **The shipped application and release are the same to the byte** (`check:app-release`).

## (c) Everything that needed the sales module for one of the two
| What | Now |
|---|---|
| "Price lines from the catalog" with its pickers, currency and schedule | moved |
| `party_credit_get`, all figures of the customer's page, the assistant's read of that page | moved |
| Menu: Price lists, Customers and their pages; reports, statements, open accounts, prices for time and hire | none leaned on it |
| The credit figures on a sales order's page, "Price basis" of its lines | go with the order |
| Words: six sentences on the customer's page and two on a price list's say "sales order" | stay: other words would change the shipped bytes. For the packet that takes the module out |

The exit list is shorter by both lines; its list of changes that fail is empty and became a list of changes that must work.

## Stated figures, the same with and without the sales module (`prices-home`, PostgreSQL)
Item price 12.50; 9.00 from 100 for a group of two customers; 8.75 for one of them from 1 July.
| Customer, day | Pieces | Price | Amount |
|---|---|---|---|
| the named one, 30 June | 10 / 100 | 12.50 / 9.00 | 125.00 / 900.00 |
| the named one, 1 July | 10 / 100 | 8.75 / 8.75 | 87.50 / 875.00 |
| the other, 1 July | 99 / 100 | 12.50 / 9.00 | 1,237.50 / 900.00 |

The bill of 1 July: 87.50 + 875.00 = 962.50. The customer's page: limit 5,000.00, open 962.50, agreed 1,000.00, available 3,037.50; an order of 3,037.51 is stopped with 0.01 over.

## What an owner sees
Nothing new without the "Credit limit" rule. With it, on the built-in customer, the page showed the limit and blanks (CREDIT-LIMIT-2 could not read the own types there); it now shows the figures the rule decides by. The brief asks for it; it is no new choice. The test that asked for blanks now asks for the sum.
Told only to a person who may read every type that counts and, for built-in orders, their lines, in every company, with no agreed rate and no own-records-only role in the way. Anybody else reads the limit and blanks.
One untruth less: a company that bills with invoices of its own and has no "Credit limit" rule read open 0.00 and its whole limit as available, for only built-in papers are read. It now reads the limit, blanks and "Not worked out: your own invoices are not counted here"; "On hold" and "No limit" stay. Known at run time from the design's open amounts (`openItems`), so no shipped byte changes. The credit figures on a sales order's page say the same.

## Review (`origin/claude/review-PRICES-HOME-1`)
- **Round 1, REVISE at ebc7c0faa. B1:** with the rule the page told what built-in orders are worth to a person who may not read their lines (`sales_order_line_read`). Red first (95.00 where blanks belong), cured by `builtInCreditReads`: the reads the page itself declares are asked too.
- **The same gap in the rule's sentence on an action**, older than this packet, cured in a commit of its own: such a person reads that the limit stops it, without the amounts.
- **Round 2, ACCEPT at 8f5327edc. Round 3, ACCEPT at 2f4465d0d** (the own invoices). After it, as that read asks and without a further one: a customer without a limit keeps "No limit", and the order's page is in the same test.

## Controls (`test/evidence/PRICES-HOME-1.expected-red.json`; money, permissions, company separation)
Eight, all run red for their declared reason and restored at 2f4465d0d: `ph1-supplier-priced-as-customer`, `ph1-page-figures-to-anyone`, `ph1-page-counts-hidden-company`, `ph1-page-built-in-left-out`, `ph1-page-own-records-only`, `ph1-page-tells-agreed-rate`, and from round 1 `ph1-page-built-in-lines-unasked`, `ph1-sentence-built-in-lines-unasked`.
Repaired: `credit-limit-page-too-much-room` (CREDIT-LIMIT-2) moved to `prices-home`, red again; `priced-lines-default` (PRICE-SOURCE-2) follows its line, red again. PRICE-SOURCE-1's three are unchanged: two red again at ebc7c0faa, `price-source-evidence` earlier, while its text stood in another file.

## Gates
- **PostgreSQL 16 in the sandbox, 20 files, 135 tests, all green** at 2f4465d0d: `prices-home`, `prices-home-own-records`, four `credit-limit*`, `customer-credit`, `commercial-totals`, `price-lists`, `priced-supply`, `bill-taken-credits` (again at the end), `batch-270-joined`, `role-choices`, `shared-names`, `acct-doc-baseline`, `order-pages`, `counter-sale`, `holds-without-shipment`, `open-accounts`, `line-account`.
- **Architecture (all files), compiler, unit, agent: 146 files, 2,162 tests green.** Red only here, for want of a real Docker or because the lane is root, for the orchestrator to run: `dependency-boundaries` 3 (matrix pre-lock guard, two; a planted container), `repository-hygiene` 1 (lock waits fail busy), `test-lock-observability` 2 (lease cannot be recorded). `performance-budget` green alone on an idle machine.
- Typecheck, ESLint, Prettier, `check:app-release`, `check:demo-release`, `check:boundaries`, `regen-shared --check`, expected-red (7,763 entries): clean. No migration, so no schema picture. **Not verified:** hosted CI, a real browser, a real model. A release without EITHER order module was compiled, not installed.

## Limits
- Without a "Credit limit" rule nothing says which own types count: the page states the limit and no figure for them, never 0.00.
- Amounts in another currency are not added and, on the page, not named; the rule's own sentence names them.
- A sales order's page still shows blanks in a company with the rule, as before.
- The Amount of a priced line is stated by a person, with or without the sales module: Count × Unit price into a money field is refused, for the catalog's price carries no currency of its own. Not from here.

## Decisions and join
- An optional key and no new language version, as `monthlyBooks` and others before it: absent, every byte stays. No shipped release has it. An older runtime refuses such a release in its strict reader, loudly.
- The first version put the lists' names into generic code; the architecture law refused that rightly, so the catalog declares them. The read model keeps its old name `northstar.sales:read_model.party_credit`: it is stored in releases.
- Shards 594 and 595 are also taken in BATCH-275: pack, then `regen-shared`. The review names what to keep in each shared file.
- No control where a break announces itself (a missing part of the catalog is refused): normal tests.

## Test it yourself
1. Nothing looks different: Customize, new record "Site visit" with a line table priced from the catalog; choose customer, day, item and count: price and schedule appear.
2. In a company with the "Credit limit" rule open a customer: open, agreed and available stand beside the limit.
3. `node --import tsx --test test/architecture/built-in-orders-exit.test.ts`.

## Filed
- With the rule the release's definition is parsed once more than needed (round 3, Filed 3). The rights on the page are asked one after the other (companies × reads); one snapshot around them would be faster (review, Filed 3).
- The packet that takes the sales module out calls `customerCreditQueries` from the builder and rewrites the eight sentences.
- The built-in Confirm still says by how much a limit is passed without asking for the right to read every own type; older than this packet.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PRICES-HOME-1","base":"610cd3762a7c8c3c02a6820f54b25b3632347264","head":"7ebb443f2c9e98e48407714861d02dc91c35e487","changedPaths":[".github/workflows/ci.yml","docs/execution/packets/PRICES-HOME-1.md","package.json","packages/canonical-model/src/catalog-pricing.ts","packages/canonical-model/src/credit-limit.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-totals-schema.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/record-fact.ts","packages/canonical-model/src/role-reads.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/customization/src/apply/priced-record.ts","packages/domain/src/app/builder.ts","packages/domain/src/app/order-entry.ts","packages/domain/src/catalog/price-source.ts","packages/domain/src/party/credit.ts","packages/domain/src/sales/workspace.ts","packages/postgres-provider/src/credit-limit-fact.ts","packages/postgres-provider/src/credit-read-model.ts","packages/postgres-provider/src/own-credit-read.ts","packages/postgres-provider/src/serving-gateways.ts","scripts/run-matrix.sh","test/architecture/built-in-orders-exit.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/CREDIT-LIMIT-2.expected-red.json","test/evidence/PRICE-SOURCE-2.expected-red.json","test/evidence/PRICES-HOME-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/PRICES-HOME-1.json","test/helpers/credit-limit-world.ts","test/helpers/prices-home-design.ts","test/helpers/reachability-producers.ts","test/helpers/taken-credit-world.ts","test/helpers/without-built-in-orders.ts","test/postgres/bill-taken-credits.test.ts","test/postgres/credit-limit-again.test.ts","test/postgres/credit-limit-together.test.ts","test/postgres/prices-home-own-records.test.ts","test/postgres/prices-home.test.ts","test/unit/merge-points-at.test.ts","test/unit/own-credit-read.test.ts","test/unit/prices-home.test.ts"],"symbols":[{"path":"packages/canonical-model/src/catalog-pricing.ts","name":"catalogPricingProblem"},{"path":"packages/domain/src/catalog/price-source.ts","name":"catalogPricing"},{"path":"packages/domain/src/app/builder.ts","name":"linePricing"},{"path":"packages/domain/src/party/credit.ts","name":"customerCreditQueries"},{"path":"packages/canonical-model/src/credit-limit.ts","name":"builtInCreditReads"},{"path":"packages/postgres-provider/src/own-credit-read.ts","name":"withOwnCredit"},{"path":"packages/postgres-provider/src/own-credit-read.ts","name":"billsWithOwn"}]}
```
