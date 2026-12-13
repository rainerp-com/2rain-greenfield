# BUILDER-LINE-FORMATS-1 — Choose required codes and exact decimals on linked document lines

Status: Merged in [PR #291](https://github.com/rainerp-com/2rain-greenfield/pull/291) at `80b48009e`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148126680).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49123623380

## Claims

An author can give up to three required columns their own names and formats when creating a new linked record. The signed-in choices are a 32-character code, an 80-character code or an exact decimal with 38 digits and 18 decimal places.

## Decisions

Use optional additional fields on the existing line table. Code values preserve case. The typed patch also supports other valid code lengths and decimal precision. Existing text, quantities, money and priced line behavior retain their original definitions. The signed-in form offers three formats and reconstructs only those exact choices before review.

## Slices

Focused tests normalized a new linked record with three owner-named columns, lowered it to storage and resolved the resulting fields as item, unit and quantity. Swapped roles were refused. The form tests retained the selected names and formats through save and review. The database test checks the saved patch and approved release separately.

## Controls

[All six mutation checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49121083472). They changed length, precision, scale validation, the number of columns, the generated field format and a submitted choice.

## Gates

Astra accepted `e162d4d24`. Ten focused tests passed. The [combined entry test](BUILDER-DOCUMENT-ENTRY-1.md) corrects the expected status of a fourth form key and verifies stored values. The full run above uses that integrated candidate. The full run includes PostgreSQL and browser tests.

## Test it yourself

Run `node --import tsx --test --test-name-pattern="line formats|a linked document" test/unit/customization.test.ts`.

## Filed

Compatible columns alone cannot post stock. The released operation must also declare the chosen fields, document relationships, permissions and transition. The complete purchase and sale cycles from blank remain open. The renderer and proposal service ship together.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-LINE-FORMATS-1","base":"853042e56159b6812a9e4033c24ac09114d01ae3","head":"e162d4d24f832d95fe4e6704320c95b3ec639a08","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-field.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/line-table.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/patch.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-LINE-FORMATS-1.expected-red.json","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/canonical-model/src/record-field.ts","name":"fieldDefinition"},{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"apps/web/src/app-server.ts","name":"previewColumns"}]}
```
