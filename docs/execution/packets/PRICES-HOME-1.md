# PRICES-HOME-1 — The price finder and the customer's page have a home outside the built-in orders

Status: BUILDING
CI tier: pending full
Branch `packet/PRICES-HOME-1` from `packet/BATCH-274` 610cd3762. Money is read, nothing is posted. No migration, permission, grant, role, account, tax rule, change kind or AI exception. For distribution and repair parts alike; no trade word in the code.

## What exists and is reused
- The catalog already owns price lists, dated prices, quantity breaks and the customers of a list. The finder (`resolvedValues`, `module-runtime-interpreter.ts`) works for any line that carries the declaration.
- "Price lines from the catalog" on an owner's new record copies that declaration, the pickers and the currency from the ONE supplied document that has it: the sales order. Without it: "needs one supplied catalog with dated prices".
- "Credit limit" (CREDIT-LIMIT-2) adds up a customer's open invoices and agreed work on the company's own types (`credit-exposure.ts`), and the built-in ones where they are there.

## What is new
- **(a) The finder's declaration belongs to the catalog.** `bindCatalogPricing` moves from the domain to `canonical-model/src/catalog-prices.ts`, with the customer, item and currency choices beside it. The sales order takes them from there: same bytes. `addPricedRecord` reads the supplied document where there is one, as before; where NO supplied document prices lines, it takes the catalog's own declaration, and only if every list, field and link it names is in the release. Otherwise the same refusal as today.
- **(b) The customer's page belongs to the customer.** `party_credit_get` is made in `party/workspace.ts`; it names invoices, orders and lines only where they are there. Same bytes with sales.
- **(b) Its figures** come from the company's own types where the owner named them with "Credit limit": one read in one snapshot, by the functions the rule itself uses, plus the built-in ones where they are there. Without that rule: the built-in figures where they are there, otherwise no figure (never 0.00).
- Who may read them: only a person who may read every type that counts, in every company, no agreed rate or own-records-only narrowing in the way (the rule's own test). Anybody else reads the limit and blanks, as today.

## Doors and functions that change
`bindCatalogPricing` (moved), `catalogPickers` (new), `orderEntrySurfaces`, `addPricedRecord`, `customerCreditQuery` (new), `salesWorkspaceQueries`, `readCreditPosition`, `withOwnCredit` (new, a reader set in `serving-gateways.ts`). No operation changes.

## What an owner sees
Nothing new without the "Credit limit" rule. With it, on the built-in customer, the page showed the limit and blanks; it now shows the figures the rule decides by. That is the brief's (b), not a new choice.

## Questions
None.
