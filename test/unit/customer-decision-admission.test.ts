/**
 * X14 slice 3 (ADR-0081 amendment 2026-12-05): the Decide purpose. Visual
 * Customize and the two-stage drafter (scripted model, no key) produce the
 * same declaration; the compiler admits only ordinary customer-designated
 * moves (design read A7). Declared definitions only: two businesses below.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compileDocuments,
  customerDecisionRefusal,
} from '../../packages/compiler/src/documents.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftPatchFromRequest,
  type DraftingModel,
} from '../../packages/customization/src/index.js';

const id = (suffix: string) => 'northstar.app:' + suffix;

function scripted(answers: readonly { tool: string; input: unknown }[]) {
  let index = 0;
  const model: DraftingModel = {
    modelId: 'decide-scripted',
    next() {
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: 'c' + String(index),
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
  return model;
}

const cases = [
  {
    business: 'rental and repair',
    type: 'custom_repair_estimate',
    label: 'Repair estimate',
    recipient: 'Approver',
    states: ['Awaiting customer', 'Accepted', 'Turned down'],
    moves: ['Accept', 'Turn down'],
    request: 'Let the approver accept or turn down the issued estimate',
  },
  {
    business: 'fabrication',
    type: 'custom_weld_drawing',
    label: 'Weld drawing',
    recipient: 'Reviewer',
    states: ['In review', 'Released', 'Returned'],
    moves: ['Release', 'Return'],
    request: 'Let the reviewer release or return the issued drawing',
  },
];

for (const c of cases) {
  test(`${c.business}: Customize and the drafter declare the same decision`, async () => {
    let authored: Record<string, unknown> = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    );
    const apply = (change: unknown) => {
      const result = applyCustomizationPatches(authored, [
        CustomizationPatchSchema.parse(change),
      ]);
      assert.equal(
        result.status,
        'applied',
        JSON.stringify(result.status === 'applied' ? null : result),
      );
      authored = result.authored;
    };
    const entityId = id('entity.' + c.type);
    const relationId = id(
      'relation.' + c.type + '_' + c.recipient.toLowerCase(),
    );
    const revisionId = id('revision.custom_' + c.type + '_1');
    apply({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: c.label,
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: entityId,
          target: id('entity.party'),
          recipientScope: 'tenantShared',
          label: c.recipient,
          required: false,
        },
        // Lines make the header editor: header and line edits stay in the
        // first state, so a decided version cannot change afterwards.
        {
          kind: 'addLineTable',
          entity: entityId,
          label: 'Lines',
          fields: [{ label: 'Description', type: 'text', required: true }],
        },
      ],
    });
    apply({
      kind: 'declareLifecycle',
      entity: entityId,
      initial: c.states[0],
      states: c.states.map((label) => ({ label })),
      transitions: [
        { label: c.moves[0], from: c.states[0], to: c.states[1] },
        { label: c.moves[1], from: c.states[0], to: c.states[2] },
        { label: 'Reopen', from: c.states[1], to: c.states[0] },
      ],
    });
    apply({
      kind: 'addDocumentTemplateRevision',
      schemaVersion: 'northstar.document-template-revision/v1',
      templateId: id('template.custom_' + c.type),
      revisionId,
      previousRevisionId: null,
      entityId,
      label: c.label + ' for decision',
      documentKind: 'workOrder',
      headerQueryId: id('query.' + c.type + '_get'),
      identityFieldId: id('field.' + c.type + '_name'),
      currencyFieldId: null,
      format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      },
      layout: [
        { kind: 'heading', text: c.label },
        {
          kind: 'field',
          label: 'Reference',
          fieldId: id('field.' + c.type + '_name'),
        },
      ],
      pageNumbers: true,
    });
    const normalized = normalizeApplicationPackage(authored);
    const offers = customizationTargets(
      normalized as unknown as Parameters<typeof customizationTargets>[0],
    );
    const target = offers.customerLinkTargets?.find(
      (t) => t.revisionId === revisionId,
    );
    assert.ok(target?.moves, 'the record offers its moves');
    const operation = (label: string) =>
      target.moves!.find((m) => m.label === label)!.operationId;
    const choice = {
      kind: 'declareCustomerLink',
      label: c.label + ' decision',
      revisionId,
      contactRelationId: relationId,
      maximumLifetimeHours: 8,
      approveOperationId: operation(c.moves[0]!),
      declineOperationId: operation(c.moves[1]!),
    };
    const visual = draftCustomerLink(offers.customerLinkTargets ?? [], choice);
    const proposal = await draftPatchFromRequest(
      scripted([
        {
          tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
          input: { kinds: ['declareCustomerLink'] },
        },
        { tool: DRAFT_CUSTOMIZATION_TOOL, input: choice },
      ]),
      c.request,
      offers,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    assert.deepEqual(proposal.patch, visual);
    assert.equal(visual.purpose.kind, 'decide');
    // An unlisted move, one move twice, or only one outcome is refused.
    for (const wrong of [
      { ...choice, declineOperationId: choice.approveOperationId },
      { ...choice, declineOperationId: id('operation.unrelated') },
      { ...choice, declineOperationId: undefined },
    ])
      assert.throws(() =>
        draftCustomerLink(offers.customerLinkTargets ?? [], wrong),
      );
    const declared = { ...authored };
    apply(visual);
    const released = compileDocuments(normalizeApplicationPackage(authored));
    assert.ok(released && 'payload' in released, JSON.stringify(released));
    assert.deepEqual(
      released.payload.contactTasks?.find(
        (t) => t.definitionId === visual.definitionId,
      )?.primaryAction,
      { slot: 'primaryAction', operation: 'decideIssuedVersion' },
    );

    // Design read A7: refusals at admission.
    type Admitted = Parameters<typeof customerDecisionRefusal>[0];
    const v6 = normalizeApplicationPackage(declared) as unknown as Admitted;
    const pair: [string, string] = [
      choice.approveOperationId,
      choice.declineOperationId,
    ];
    assert.equal(customerDecisionRefusal(v6, entityId, pair), null);
    const refused = (
      change: (d: Record<string, unknown>) => void,
      ids: [string, string] = pair,
    ) => {
      const copy = structuredClone(v6) as unknown as Record<string, unknown>;
      change(copy);
      return customerDecisionRefusal(
        copy as unknown as Admitted,
        entityId,
        ids,
      );
    };
    const machine = (d: Record<string, unknown>) =>
      (d.stateMachines as Record<string, unknown>[]).find(
        (m) => (m.entity as { targetId: string }).targetId === entityId,
      ) as {
        transitions: Record<string, unknown>[];
        stateField: { fieldId: string };
      };
    // NUMBER-OWN-1: a move that also makes a record (a step, or one it opens)
    // is a staff press, so a customer's link makes none that needs a number.
    assert.match(
      refused((d) => {
        machine(d).transitions[0]!.linkedSteps = [
          { opens: { entity: { targetId: entityId } } },
        ];
      }) ?? 'admitted',
      /needs two different ordinary moves/u,
    );
    const states = machine(
      v6 as unknown as Record<string, unknown>,
    ).transitions;
    const approveMove = states.find((t) => t.label === c.moves[0])!;
    assert.ok(
      refused(() => undefined, [pair[0], pair[0]]),
      'one move for both outcomes',
    );
    assert.ok(
      refused(() => undefined, [pair[0], operation('Reopen')]),
      'a move from another state',
    );
    assert.ok(
      refused((d) => {
        machine(d).transitions.find((t) => t.label === c.moves[0])!.approval = {
          decider: {
            kind: 'permissionReference',
            schemaVersion: 'v6',
            targetId: id('permission.approver'),
          },
          kind: 'moveApproval',
          schemaVersion: 'v6',
        };
      }),
      'an internal approval block on the customer move',
    );
    for (const fromStateId of [
      undefined,
      (approveMove.fromState as { targetId: string }).targetId,
    ])
      assert.ok(
        refused((d) => {
          d.workflows = [
            {
              schemaVersion: 'v6',
              workflowId: 'customer-yes',
              trigger: {
                kind: 'recordTransitioned',
                triggerVersion: 'v1',
                recordTypeId: entityId,
                toStateId: (approveMove.toState as { targetId: string })
                  .targetId,
                ...(fromStateId ? { fromStateId } : {}),
              },
              bodyDigest: 'sha256:' + '0'.repeat(64),
              grants: { operations: [], queries: [] },
            },
          ];
        }),
        'a workflow trigger on the customer move, from ' + String(fromStateId),
      );
    assert.ok(
      refused((d) => {
        d.workflows = [
          {
            schemaVersion: 'v6',
            workflowId: 'customer-condition',
            trigger: {
              kind: 'conditionOnRecord',
              triggerVersion: 'v1',
              recordTypeId: entityId,
              condition: { kind: 'required', field: 'any' },
              rearm: 'once',
            },
            bodyDigest: 'sha256:' + '0'.repeat(64),
            grants: { operations: [], queries: [] },
          },
        ];
      }),
      'a conditionOnRecord workflow on the record type',
    );
    assert.equal(
      refused((d) => {
        d.workflows = [
          {
            schemaVersion: 'v6',
            workflowId: 'other-condition',
            trigger: {
              kind: 'conditionOnRecord',
              triggerVersion: 'v1',
              recordTypeId: id('entity.party'),
              condition: { kind: 'required', field: 'any' },
              rearm: 'once',
            },
            bodyDigest: 'sha256:' + '0'.repeat(64),
            grants: { operations: [], queries: [] },
          },
        ];
      }),
      null,
      'a condition on another record type leaves the decision admitted',
    );
    const header = (d: Record<string, unknown>) =>
      (d.operations as Record<string, unknown>[]).find(
        (o) =>
          (o.effect as { kind: string; entity?: { targetId: string } }).kind ===
            'updateRecordEffect' &&
          (o.effect as { entity: { targetId: string } }).entity.targetId ===
            entityId,
      )!;
    assert.ok(
      refused((d) => {
        header(d).precondition = {
          kind: 'booleanPredicate',
          schemaVersion: 'v6',
          value: true,
        };
      }),
      'header and lines editable in every state',
    );
    assert.ok(
      refused((d) => {
        (header(d).precondition as { value: { value: string } }).value.value = (
          approveMove.toState as { targetId: string }
        ).targetId;
      }),
      'header and lines editable once approved',
    );
    // A change approval on a write of the record or of its lines in the
    // landing state lets a staff-approved edit through the header guard.
    const approvalOn = (table: 'header' | 'line table') =>
      refused((d) => {
        const lineEntity = (
          (d.relations as Record<string, unknown>[]).find(
            (r) =>
              r.ownership === 'parentScopedChild' &&
              (r.targetEntity as { targetId: string }).targetId === entityId,
          )!.sourceEntity as { targetId: string }
        ).targetId;
        const target =
          table === 'header'
            ? header(d)
            : (d.operations as Record<string, unknown>[]).find(
                (o) =>
                  o.lifecycle === 'active' &&
                  (o.effect as { kind: string }).kind ===
                    'updateRecordEffect' &&
                  (o.effect as { entity: { targetId: string } }).entity
                    .targetId === lineEntity,
              )!;
        assert.ok(target, 'an update operation on the ' + table);
        target.changeApproval = {
          kind: 'changeApproval',
          whileIn: [approveMove.toState],
        };
      });
    assert.ok(
      approvalOn('header'),
      'a staff-approved edit of the header in the approved state',
    );
    assert.ok(
      approvalOn('line table'),
      'a staff-approved edit of a line table in the approved state',
    );
    assert.ok(
      refused((d) => {
        (d.operations as Record<string, unknown>[]).splice(
          (d.operations as Record<string, unknown>[]).indexOf(header(d)),
          1,
        );
      }),
      'lines with no header guard',
    );
    assert.ok(
      refused((d) => {
        (d.relations as Record<string, unknown>[]).push({
          ownership: 'parentScopedChild',
          relationId: id('relation.' + c.type + '_as_child'),
          sourceEntity: { targetId: entityId },
          targetEntity: { targetId: id('entity.party') },
        });
      }),
      'a parent-scoped child record type',
    );
    assert.ok(
      refused((d) => {
        d.formulaRules = [{ boundOperationIds: [pair[0]] }];
      }),
      'a guard rule on the customer move',
    );
    assert.ok(
      refused((d) => {
        (d.operations as Record<string, unknown>[]).push({
          operationId: id('operation.engine_move'),
          lifecycle: 'active',
          effect: {
            kind: 'registeredCapabilityEffect',
            transitions: [{ targetId: approveMove.transitionId }],
          },
        });
      }),
      'an engine-owned customer move',
    );
    assert.ok(
      refused((d) => {
        const op = (d.operations as Record<string, unknown>[]).find(
          (o) => o.operationId === pair[0],
        )!;
        op.stockBinding = {};
      }),
      'a posting binding on the customer move',
    );
  });
}
