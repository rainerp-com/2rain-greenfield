# BUILDER-DOCUMENT-1 — Design and publish a linked record and line table from Customize

Status: Merged in [PR #291](https://github.com/rainerp-com/2rain-greenfield/pull/291) at `80b48009e`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148126680).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49119231412

## Claims

From a record with an active Builder, an authorized staff member can name a new company record, its line table and one optional field per line. The line value can be text, a whole number, a date or a yes-or-no value. The proposal requires a link to the original record type. Each header needs a name and each line needs a description. A separate staff account can approve the saved change and publication can resume from the same decision.

## Decisions

The server builds one change set from three existing operations. It selects the target from the verified record and pairs the Builder with that record on the same query and module. The existing draft and review forms bind the proposed change to the reviewed generation. Before submitting a compound change, the service reconstructs the complete proposal from the parent release and compares its structure.

## Slices

Focused tests checked the proposed links and typed line field in the normalized definition. The form test exercised the preview, draft and review fields. The [PostgreSQL journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49116957667) verified the stored proposal, pending terms and unchanged release before separate approval. After approval it joined the serving generation to the swap receipt and inspected both required relationships and the typed field. A repeated activation preserved the same generation. [Chromium](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49119123767) opened the new form, selected a whole number, verified desktop and narrow previews and returned to the original record without saving a second draft.

## Controls

[Five mutation checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49114750747) at 04d1f01d6. They exercise the complete supported change, the unique Builder, the saved table label, refusal of other compound drafts before storage and the existing author check.

## Gates

Astra accepted `5f575a35f` and the complete publication and browser changes at `853042e56`. The shell inventory includes the new read-only preview button. The full build covers the staff journey and executed files. To keep room for the new journey, the independent reversal installation runs with the stock count suite. The forward and reversal test bodies match the earlier versions byte for byte. Both keep their existing time and volume limits.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-field-preview.test.ts`.

## Filed

The test host uses an injected proposal writer, a test passkey and an existing parent type. Entering data, granting access, selecting stock roles, posting, accounting and rollout to the pilot remain separate work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DOCUMENT-1","base":"8f918687a18ee3c65a68e1a24caab45f328cc36f","head":"853042e56159b6812a9e4033c24ac09114d01ae3","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/index.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DOCUMENT-1.expected-red.json","test/evidence/BUILDER-REVIEW-1.expected-red.json","test/helpers/staff-builder-preview.ts","test/postgres/composed-application-advancement.test.ts","test/postgres/composed-application-reversal.test.ts","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"},{"path":"apps/web/src/component-registry.ts","name":"renderFieldPreview"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"prepareStaffReview"}]}
```
