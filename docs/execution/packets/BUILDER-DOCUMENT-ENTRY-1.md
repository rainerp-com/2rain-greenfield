# BUILDER-DOCUMENT-ENTRY-1 — Enter and reopen an owner-defined document with its required line fields

Status: Merged in [PR #291](https://github.com/rainerp-com/2rain-greenfield/pull/291) at `80b48009e`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148126680).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49137273311

## Claims

In a signed-in test environment an author created a new document type with its own parent link, line table and required fields. Another person approved it. After publication the author entered a document using the generated editor and reopened the saved record.

## Decisions

Keep the editor generic. Use the released storage projection to find the actual rows. The fixture grants the author access to the new type separately. Publication gives the author no automatic record access.

## Slices

The test follows the signed-in form through save and reopen. It joins the stored header to the child row and checks the chosen parent, resource code, unit code and exact numeric value of 7.125. The header link is set at creation.

## Controls

The test separately rejects a fourth format choice and a malformed format value. A failed lookup, a detached line or a changed decimal value breaks the stored-row assertion. The [format controls](packets/BUILDER-LINE-FORMATS-1.md) cover type construction.

## Gates

Astra accepted `92cf02173`. [All five staff PostgreSQL cases passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49123627517). The test submits actual TLS forms. The browser preview run is recorded in [BUILDER-DOCUMENT-1](BUILDER-DOCUMENT-1.md).

The [runner adjustment](POSTING-RUNNER-1.md) keeps the same tests. The linked full run covers the combined tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-field-preview.test.ts`.

## Filed

This proves data entry with test permissions. Authoring permissions for a blank pilot and connecting the stock and accounting operations remain separate work. No complete owner-built order cycle is claimed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DOCUMENT-ENTRY-1","base":"c69876929a154c94811934232d887e84be163fe3","head":"92cf02173b556dd05e7e9adbb15ee1dd49b71fdd","changedPaths":["test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"test/postgres/staff-field-preview.test.ts","name":"enterLinkedDocument"}]}
```
