# SDG-S14 — a Customize document template can be a receipt, printed on 80 mm till-roll paper

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)

Build mode, tier **not Critical**: a printed copy only. Nothing in the issue, posting or signing paths checks the document kind;
the only kind with its own code path is `customerStatement`, and receipt does not take it. Base `origin/main` `aae9fe1a0`;
branch `packet/SDG-S14`; design authority: `SERVICE-DIST-GAPS.md` §3 "S14" (branch `packet/SERVICE-DIST-GAPS-DESIGN`).
No migration: `db/migrations` has no CHECK or enum listing document kinds or page sizes (only 0124 tests
`documentKind = 'customerStatement'`). No rung, no shard, no new test file. Stops: none.

**For a shop owner:** in Customize -> Document templates, pick "Receipt" as the document kind and "Till roll (80 mm,
receipts)" as the page size on a record type you built (a counter sale, a payment you record yourself). It prints a narrow
PDF that fits a receipt printer. A receipt for the built-in customer payment is refused with a sentence until S8b.

## Claims
1. C1: `addDocumentTemplateRevision` admits `documentKind: 'receipt'` (`document-template-schema.ts`); an unknown kind is
   still refused with `documentKind: Invalid option: expected one of …` (pinned in the test).
2. C2: a new page size, `ROLL_80MM`, renders an 80 mm wide page (226.77 x 841.89 pt) with a 12 pt margin. The renderer's
   margin and width are now computed from the paper. Letter and A4 render as before (46 pt margin).
3. C3: a receipt template on a built-in record type is refused at compile: "A receipt prints from a record type you built;
   receipts for built-in records are not available yet." The same template as an invoice on Letter paper compiles, so this
   rule alone refuses the built-in customer payment (S8b owns that).
4. C4: till-roll paper is for receipts only. Any other kind on it, customer statement included, is refused: "Till-roll paper
   (80 mm) is for receipts; choose Letter or A4 for this document kind."
5. Form: the Customize document-kind choice offers "Receipt", and the page-size choice offers "Till roll (80 mm, receipts)".
   This reuses the existing template form; there is no new screen.

## Decisions (one line each)
- The narrow layout is a generic page size (`format.pageSize`), not tied to the kind. A receipt may still print on Letter or A4
  (for example to e-mail it); only the reverse is refused (C4).
- "Built" means the `entity.custom_` prefix, the same test `compiler/src/date-time.ts` and `logical-fields.ts` use.
- Drafter: not reached. `addDocumentTemplateRevision` is a dated `DRAFTER_EXCEPTIONS` entry (AI-BUILD-1 slice 3), so the
  drafter emits no template kind at all and has no kind catalog to extend. "receipt" joins that catalog when the builder lands.
- Assistant (A20): it may print or e-mail a receipt the person could print themself. It uses the same document read and render
  path as any template, with no new grant.
- No PostgreSQL scene: the template binds in the compiler and renders in the Node PDF worker, and no SQL reads the kind or the
  paper. Compile and render are tested in `test/integration/document-pdf.test.ts`, which needs no database.

## Controls (`test/evidence/SDG-S14.expected-red.json`, 4; all `MUTATION_RED`, reproduced and restored locally)
- `sdg-s14-kind` -> C1 (receipt removed from the enum: "the receipt document kind was not admitted").
- `sdg-s14-narrow` -> C2 (roll size -> A4: "a receipt did not print at till-roll width").
- `sdg-s14-builtin` -> C3 ("a built-in payment printed a receipt before S8b").
- `sdg-s14-roll-kind` -> C4 ("a full-page document kind took till-roll paper").

## Gates
- Local (Node 22.23.5): `pnpm typecheck` clean. eslint and prettier clean on changed files.
- `test:unit`: 1416/1416 pass (`rental-customize-discovery` 51/51).
- `test/integration/document-pdf.test.ts`: 7/7. `rental-customize-discovery`: pass (161 s wall) under its unchanged limit.
- Expected-red: `validate` OK; `run` 4/4 reproduced and restored. `check-records.sh`: only the expected "CI tier" warning.
- Full CI not run (integration train).

## Discovery steps flipped (recorded, tests not on main)
- K01 (dist): `documentKind: Invalid option…` -> accepted, compiles.

## Test it yourself
1. `node --import tsx --test test/integration/document-pdf.test.ts` (about 10 s). You should see 7 passing tests, including
   "SDG-S14: a receipt prints from a record type you built, on till-roll paper".
2. `node --import tsx --test --test-name-pattern=SDG-S14 test/unit/customize-screen.test.ts`. The form offers Receipt and
   Till roll, and the drafted patch parses.
3. In the app: Customize -> Document templates -> a record type you built -> kind Receipt, page size Till roll -> Draft. The
   printed PDF is a narrow strip. Picking Receipt on a built-in record type is refused with the sentence in claim 3.

## Filed
- S8b: open the built-in customer payment to receipts by lifting the C3 refusal for that type, with its own control.
- AI-BUILD-1 slice 3: include "receipt" and the till-roll paper in the template builder's choices.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SDG-S14","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"bf5b0a6378452c27ceaabf2bf85a765d752a0de4","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/packets/SDG-S14.md","packages/canonical-model/src/document-template-schema.ts","packages/compiler/src/document-templates.ts","packages/postgres-provider/src/document-pdf-worker.ts","packages/postgres-provider/src/document-pdf.ts","test/evidence/SDG-S14.expected-red.json","test/integration/document-pdf.test.ts","test/unit/customize-screen.test.ts"],"symbols":[{"path":"packages/compiler/src/document-templates.ts","name":"compileDocumentTemplates"}]}
```
