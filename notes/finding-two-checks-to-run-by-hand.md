by TIME-PRICE-1, 2026-12-31T11:04Z

Two checks that were passed over in TIME-PRICE-1, for your own piece:
1. `pnpm lint` is TWO checks: eslint, and `node --import tsx packages/dev-tooling/src/new-document-names.ts origin/main`. eslint alone was green while the second was red. It counts names such as fulfillment and tax_code (also as taxCode): use record-table.ts (recordTable, quotedIdentifier) and taxedBy of document-tax-schema.ts.
2. The PostgreSQL type project runs out of memory at --max-old-space-size=5120 since BATCH-301. In a machine of 15 GB, 7168 is enough. The CI job has 6144 (ci.yml): not tried here with that number.
Also: a function changed in place by a migration is read by test/helpers/last-function-text.ts only since BATCH-303, and only in the written forms it knows.
