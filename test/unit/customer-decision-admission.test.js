"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X14 slice 3 (ADR-0081 amendment 2026-12-05): the Decide purpose. Visual
 * Customize and the two-stage drafter (scripted model, no key) produce the
 * same declaration; the compiler admits only ordinary customer-designated
 * moves (design read A7). Declared definitions only: two businesses below.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const id = (suffix) => 'northstar.app:' + suffix;
function scripted(answers) {
    let index = 0;
    const model = {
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
    (0, node_test_1.default)(`${c.business}: Customize and the drafter declare the same decision`, async () => {
        let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        const apply = (change) => {
            const result = (0, index_js_2.applyCustomizationPatches)(authored, [
                index_js_2.CustomizationPatchSchema.parse(change),
            ]);
            strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
            authored = result.authored;
        };
        const entityId = id('entity.' + c.type);
        const relationId = id('relation.' + c.type + '_' + c.recipient.toLowerCase());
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
        const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
        const offers = (0, index_js_2.customizationTargets)(normalized);
        const target = offers.customerLinkTargets?.find((t) => t.revisionId === revisionId);
        strict_1.default.ok(target?.moves, 'the record offers its moves');
        const operation = (label) => target.moves.find((m) => m.label === label).operationId;
        const choice = {
            kind: 'declareCustomerLink',
            label: c.label + ' decision',
            revisionId,
            contactRelationId: relationId,
            maximumLifetimeHours: 8,
            approveOperationId: operation(c.moves[0]),
            declineOperationId: operation(c.moves[1]),
        };
        const visual = (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], choice);
        const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted([
            {
                tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareCustomerLink'] },
            },
            { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: choice },
        ]), c.request, offers);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        strict_1.default.deepEqual(proposal.patch, visual);
        strict_1.default.equal(visual.purpose.kind, 'decide');
        // An unlisted move, one move twice, or only one outcome is refused.
        for (const wrong of [
            { ...choice, declineOperationId: choice.approveOperationId },
            { ...choice, declineOperationId: id('operation.unrelated') },
            { ...choice, declineOperationId: undefined },
        ])
            strict_1.default.throws(() => (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], wrong));
        const declared = { ...authored };
        apply(visual);
        const released = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(authored));
        strict_1.default.ok(released && 'payload' in released, JSON.stringify(released));
        strict_1.default.deepEqual(released.payload.contactTasks?.find((t) => t.definitionId === visual.definitionId)?.primaryAction, { slot: 'primaryAction', operation: 'decideIssuedVersion' });
        const v6 = (0, index_js_1.normalizeApplicationPackage)(declared);
        const pair = [
            choice.approveOperationId,
            choice.declineOperationId,
        ];
        strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(v6, entityId, pair), null);
        const refused = (change, ids = pair) => {
            const copy = structuredClone(v6);
            change(copy);
            return (0, documents_js_1.customerDecisionRefusal)(copy, entityId, ids);
        };
        const machine = (d) => d.stateMachines.find((m) => m.entity.targetId === entityId);
        // NUMBER-OWN-1: a move that also makes a record (a step, or one it opens)
        // is a staff press, so a customer's link makes none that needs a number.
        strict_1.default.match(refused((d) => {
            machine(d).transitions[0].linkedSteps = [
                { opens: { entity: { targetId: entityId } } },
            ];
        }) ?? 'admitted', /needs two different ordinary moves/u);
        const states = machine(v6).transitions;
        const approveMove = states.find((t) => t.label === c.moves[0]);
        strict_1.default.ok(refused(() => undefined, [pair[0], pair[0]]), 'one move for both outcomes');
        strict_1.default.ok(refused(() => undefined, [pair[0], operation('Reopen')]), 'a move from another state');
        strict_1.default.ok(refused((d) => {
            machine(d).transitions.find((t) => t.label === c.moves[0]).approval = {
                decider: {
                    kind: 'permissionReference',
                    schemaVersion: 'v6',
                    targetId: id('permission.approver'),
                },
                kind: 'moveApproval',
                schemaVersion: 'v6',
            };
        }), 'an internal approval block on the customer move');
        for (const fromStateId of [
            undefined,
            approveMove.fromState.targetId,
        ])
            strict_1.default.ok(refused((d) => {
                d.workflows = [
                    {
                        schemaVersion: 'v6',
                        workflowId: 'customer-yes',
                        trigger: {
                            kind: 'recordTransitioned',
                            triggerVersion: 'v1',
                            recordTypeId: entityId,
                            toStateId: approveMove.toState
                                .targetId,
                            ...(fromStateId ? { fromStateId } : {}),
                        },
                        bodyDigest: 'sha256:' + '0'.repeat(64),
                        grants: { operations: [], queries: [] },
                    },
                ];
            }), 'a workflow trigger on the customer move, from ' + String(fromStateId));
        strict_1.default.ok(refused((d) => {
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
        }), 'a conditionOnRecord workflow on the record type');
        strict_1.default.equal(refused((d) => {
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
        }), null, 'a condition on another record type leaves the decision admitted');
        const header = (d) => d.operations.find((o) => o.effect.kind ===
            'updateRecordEffect' &&
            o.effect.entity.targetId ===
                entityId);
        strict_1.default.ok(refused((d) => {
            header(d).precondition = {
                kind: 'booleanPredicate',
                schemaVersion: 'v6',
                value: true,
            };
        }), 'header and lines editable in every state');
        strict_1.default.ok(refused((d) => {
            header(d).precondition.value.value = approveMove.toState.targetId;
        }), 'header and lines editable once approved');
        // A change approval on a write of the record or of its lines in the
        // landing state lets a staff-approved edit through the header guard.
        const approvalOn = (table) => refused((d) => {
            const lineEntity = d.relations.find((r) => r.ownership === 'parentScopedChild' &&
                r.targetEntity.targetId === entityId).sourceEntity.targetId;
            const target = table === 'header'
                ? header(d)
                : d.operations.find((o) => o.lifecycle === 'active' &&
                    o.effect.kind ===
                        'updateRecordEffect' &&
                    o.effect.entity
                        .targetId === lineEntity);
            strict_1.default.ok(target, 'an update operation on the ' + table);
            target.changeApproval = {
                kind: 'changeApproval',
                whileIn: [approveMove.toState],
            };
        });
        strict_1.default.ok(approvalOn('header'), 'a staff-approved edit of the header in the approved state');
        strict_1.default.ok(approvalOn('line table'), 'a staff-approved edit of a line table in the approved state');
        strict_1.default.ok(refused((d) => {
            d.operations.splice(d.operations.indexOf(header(d)), 1);
        }), 'lines with no header guard');
        strict_1.default.ok(refused((d) => {
            d.relations.push({
                ownership: 'parentScopedChild',
                relationId: id('relation.' + c.type + '_as_child'),
                sourceEntity: { targetId: entityId },
                targetEntity: { targetId: id('entity.party') },
            });
        }), 'a parent-scoped child record type');
        strict_1.default.ok(refused((d) => {
            d.formulaRules = [{ boundOperationIds: [pair[0]] }];
        }), 'a guard rule on the customer move');
        strict_1.default.ok(refused((d) => {
            d.operations.push({
                operationId: id('operation.engine_move'),
                lifecycle: 'active',
                effect: {
                    kind: 'registeredCapabilityEffect',
                    transitions: [{ targetId: approveMove.transitionId }],
                },
            });
        }), 'an engine-owned customer move');
        strict_1.default.ok(refused((d) => {
            const op = d.operations.find((o) => o.operationId === pair[0]);
            op.stockBinding = {};
        }), 'a posting binding on the customer move');
    });
}
