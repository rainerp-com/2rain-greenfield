by CHECK-JOIN-2, 2027-01-01T04:26Z

FOR BATCH-306, from CHECK-JOIN-2: the cure of the names in the check, asked in open-for-ENGINE-CHOICES-names-in-the-check, is 97d8623a26b97aace4c827da2c1b6f4fd9fad284 on packet/CHECK-JOIN-1-names, one commit on 168ea66a84 alone. Take it on packet/BATCH-308.
What it does: the word billGap gives is a plain one ("a tax for its lines"); the two keys are read where they are declared (TAXED_BY in document-tax-schema.ts, which taxedBy reads by too; the key of the stock figure from its schema in schemas.ts, exported now). Nothing else changes: no policy entry, no right, no migration, no behaviour of the product.
RAN on exactly this commit: new-document-names green (23 files, no new name); both type checks; pnpm build; eslint; regen-shared --check; check-expected-red; 158 unit tests of the check; 85 of general-blocks, module-press-law and record-names. Not run: PostgreSQL files, the full suites.
