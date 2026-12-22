# STAGE-TOTAL-FORM — Count or sum linked records by stage

Status: BUILT against TIME-TOTALS-1-JOIN, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

Behavioral, Band B. The visual builder drafts an existing stage-filtered total.
The binder, release format, permission grants, database and approval path are unchanged.

## Test it yourself

1. Create a Visit record type with a required decimal Hours field. Link it to a
   Work order. Give Visit the stages Planned and Done.
2. In Customize, open Record types and fields. Under Total by stage, choose
   Visit → Work order. Select Set up total.
3. Name it Done hours, choose Sum of Hours, check Done and draft it.
   The preview names Hours and Done. Leave it as a draft or approve and activate it.
4. For a count, choose Number of records and select one or more stages.

## Scope

The picker uses the current actor's record lists and direct links between custom
record types. It offers a count and required decimal fields. It offers up to 12
selected stages. The service rechecks the patch under the actor supplied to the
screen. A removed link, field or selected stage refuses the draft. The clocked
total form now forwards that actor too and rejects unknown measures.

## Evidence

- [Browser](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49033623049)
  passed at 74fb01955. A real tenant published the Visit and Work order setup.
  An outside origin received 403. The owner drafted a sum at 1280 pixels and read
  its stage summary at 390 pixels without horizontal overflow. The test stops
  before activating the total. Only a unit test changed after that run.
- [Stage and time unit tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49033861871)
  passed at 0edae22fd. The form test binds the submitted sum and count. The
  workspace typecheck, changed-file lint and formatting passed locally.
- Local negative controls changed one thing at a time. Posting every stage
  instead of the selection changed the captured patch. Ignoring a removed
  stage returned 200 instead of 409. Dropping the actor failed the draft
  assertion. Restoring the source made the same test pass.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STAGE-TOTAL-FORM","base":"1984261e23fdc6df08e874e6cb6e92feccc786b8","head":"0edae22fd994d8d2ad577276d3864cb3989a9f66","changedPaths":["apps/web/src/customize-screen.ts","apps/web/test/browser/stage-total.spec.ts","test/unit/fab-gaps-3-s1.test.ts"],"symbols":[{"path":"apps/web/src/customize-screen.ts","name":"stageOffers"},{"path":"apps/web/src/customize-screen.ts","name":"stageTotalForm"}]}
```
