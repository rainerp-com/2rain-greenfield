# PRICES-HOME-1 — The price finder and the customer's page have a home outside the built-in orders

Status: BUILDING (code final; the last database runs are under Gates)
CI tier: pending full
Branch `packet/PRICES-HOME-1` from `packet/BATCH-274` 610cd3762. Money is read, nothing is posted. No migration, permission, grant, role, account, tax rule, change kind or AI exception. For distribution and repair parts alike; no trade word in the code.

## What existed, what was missing
- The catalog owned lists, dated prices, quantity breaks and customers of a list, and the finder worked for any line with the declaration. But "Price lines from the catalog" copied that declaration from the ONE supplied document that had it: the sales order.
- The customer's page (`party_credit_get`) was made by the sales module and read only its invoices and orders.

## What changed
- **(a) The catalog says itself how it prices a line.** A new optional part of the definition, `catalogPricing` (`canonical-model/src/catalog-pricing.ts`), declared by `domain/src/catalog/price-source.ts` out of the one binding the sales order uses, so the two cannot differ. The builder (`linePricing`) writes it only where there is no sales order line. `addPricedRecord` takes the supplied document where there is one, else the catalog's word, else refuses with the sentence of before. A declaration that names a list, link, field or type that is not there prices nothing and does not compile.
- **(b) The customer's page belongs to the customer** (`domain/src/party/credit.ts`); it names invoices, orders and lines only where they are there.
- **(b) Its figures** come from the company's own types where the owner named them with "Credit limit": the rule's own functions, plus the built-in documents where they are there, in one snapshot (`own-credit-read.ts`). "Closest price wins" and every finder rule are untouched.
- **The shipped application and release are the same to the byte** (`check:app-release`).

## (c) Everything that needed the sales module for one of the two
| What | Now |
|---|---|
| "Price lines from the catalog" with its pickers, currency and schedule | moved |
| `party_credit_get`, all figures of the customer's page, the assistant's read of that page | moved |
| Menu: Price lists, Customers; the lists' own pages | already in Catalog and Customers |
| Reports, statements, open accounts, prices for time and hire | none leaned on it |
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
Told only to a person who may read every type that counts, in every company, with no agreed rate and no own-records-only role in the way: the rule's own test. Anybody else reads the limit and blanks, as before.

## Controls (`test/evidence/PRICES-HOME-1.expected-red.json`; money, permissions, company separation)
Results follow; see Gates.

## Gates
Running; filled in with the results.

## Limits
- Without the sales module and without a "Credit limit" rule the page states the limit and no figure, never 0.00: nothing says which types count.
- Amounts in another currency are not added and, on the page, not named; the rule's own sentence names them.
- A sales order's page still shows blanks in a company with the rule, as before.
- The Amount of a priced line is stated by a person, with or without the sales module: Count × Unit price into a money field is refused, for the catalog's price carries no currency of its own. Not from here.

## Decisions
- An optional key and no new language version, as `monthlyBooks` and others before it: absent, every byte stays. No shipped release has it. An older runtime refuses such a release in its strict reader, loudly.
- The first version put the lists' names into generic code; the architecture law refused that rightly, so the catalog declares them.
- The read model keeps its old name `northstar.sales:read_model.party_credit`: it is stored in releases.
- No control where a break announces itself (a missing part of the catalog is refused): normal tests.

## Test it yourself
1. Nothing looks different: Customize, new record "Site visit" with a line table priced from the catalog; choose customer, day, item and count: price and schedule appear.
2. In a company with the "Credit limit" rule open a customer: open, agreed and available stand beside the limit.
3. `node --import tsx --test test/architecture/built-in-orders-exit.test.ts`.

## Filed
Nothing.
