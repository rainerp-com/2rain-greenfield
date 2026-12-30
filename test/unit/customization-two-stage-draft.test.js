"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const contact_http_js_1 = require("../../apps/api/src/contact-http.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
/**
 * DRAFT-BUDGET-1: two-stage drafting. The first call reads only the compact
 * catalog and chooses kinds; the second reads the full description and schema
 * of those kinds alone. Scripted models only (no key, no spend).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const index_js_3 = require("../../packages/operations-agent/src/index.js");
const application = (0, index_js_1.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
const targets = (0, index_js_2.customizationTargets)(application);
/** A model that answers each call from the script and records the request. */
function scripted(answers, seen = []) {
    let index = 0;
    const model = {
        modelId: 'two-stage',
        next(request) {
            seen.push(request);
            const answer = answers[index] ?? null;
            index += 1;
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [
                        {
                            id: `c${String(index)}`,
                            input: answer.input,
                            name: answer.tool,
                        },
                    ]
                    : [],
            });
        },
    };
    return { model, seen };
}
const choose = (...kinds) => ({
    tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
    input: { kinds },
});
const draft = (input) => ({
    tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
    input,
});
const offeredKinds = (request) => request.tools[0].inputSchema.properties.kind.enum;
const equipment = {
    kind: 'addRecordType',
    label: 'Equipment',
    fields: [
        { label: 'Name', type: 'text' },
        { label: 'Serial number', type: 'text' },
    ],
};
(0, node_test_1.default)('stage 1 reads the catalog only; stage 2 is offered exactly the chosen kinds', async () => {
    const { model, seen } = scripted([choose('addRecordType'), draft(equipment)]);
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Add an Equipment record with a name and a serial number', targets);
    strict_1.default.equal(result.status, 'parsed');
    strict_1.default.equal(seen.length, 2);
    const [first, second] = seen;
    strict_1.default.deepEqual(first.tools.map((tool) => tool.name), [index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL]);
    // The catalog names every kind but describes none of their keys.
    for (const kind of index_js_2.DRAFTER_CATALOG_KINDS)
        strict_1.default.match(first.system, new RegExp(`- ${kind}: `, 'u'), kind);
    strict_1.default.doesNotMatch(first.system, /companyOwnership/u);
    const fullPrompt = (0, index_js_2.draftingSystemPrompt)(targets);
    // This catalog has unrelated list choices. A record request must keep
    // the record and document choices without sending the whole catalog.
    strict_1.default.ok(targets.lists.length > 0);
    const recordPrompt = (0, index_js_2.draftingSystemPrompt)({
        recordTypes: targets.recordTypes,
        choiceFields: targets.choiceFields,
        lists: [],
        linkTargets: targets.linkTargets ?? [],
        forms: targets.forms ?? [],
        documentTargets: targets.documentTargets ?? [],
        documentFields: targets.documentFields ?? [],
        signatureTargets: targets.signatureTargets ?? [],
    });
    strict_1.default.ok(recordPrompt.length < fullPrompt.length);
    strict_1.default.ok(!first.system.includes(fullPrompt));
    strict_1.default.ok(!first.system.includes(recordPrompt));
    strict_1.default.ok(second.system.startsWith(recordPrompt));
    strict_1.default.ok(!second.system.includes(fullPrompt));
    strict_1.default.deepEqual(second.tools.map((tool) => tool.name), [index_js_2.DRAFT_CUSTOMIZATION_TOOL]);
    strict_1.default.deepEqual(offeredKinds(second), [
        'addRecordType',
        'changeSet',
        'unsupported',
        'needKinds',
    ]);
    strict_1.default.match(second.tools[0].description, /- addRecordType \{kind, /u);
    strict_1.default.doesNotMatch(second.tools[0].description, /- addReportRevision \{/u);
    strict_1.default.ok(JSON.stringify(second.tools[0]).length <
        JSON.stringify(index_js_2.DRAFTING_TOOL).length / 4);
});
(0, node_test_1.default)('several chosen kinds load each schema, and a change set may use only them', async () => {
    const change = {
        kind: 'changeSet',
        patches: [
            equipment,
            {
                kind: 'declareLifecycle',
                entity: 'northstar.app:entity.custom_equipment',
                initial: 'In service',
                states: [
                    { label: 'In service', role: 'success' },
                    { label: 'Retired', role: 'blocked' },
                ],
                actions: [{ label: 'Retire', from: ['In service'], to: 'Retired' }],
            },
        ],
    };
    const { model, seen } = scripted([
        choose('declareLifecycle', 'addRecordType', 'changeSet'),
        draft(change),
    ]);
    await (0, index_js_2.draftPatchFromRequest)(model, 'Equipment that can be retired', targets);
    const offered = offeredKinds(seen[1]);
    strict_1.default.deepEqual(offered.slice(0, 3), [
        'addRecordType',
        'declareLifecycle',
        'changeSet',
    ]);
    const members = seen[1].tools[0].inputSchema.properties.patches.items.properties.kind.enum;
    strict_1.default.deepEqual(members, ['addRecordType', 'declareLifecycle']);
});
(0, node_test_1.default)('an unknown kind in stage 1 is refused, repaired once, and never reaches stage 2', async () => {
    const { model, seen } = scripted([
        choose('addSpaceship'),
        choose('addSpaceship', 'addField'),
    ]);
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Add a spaceship', targets);
    strict_1.default.deepEqual(result, {
        status: 'invalid',
        issues: ['unknown kind "addSpaceship"; choose only kinds from the list'],
    });
    strict_1.default.equal(seen.length, 2);
    strict_1.default.ok(seen.every((request) => request.tools[0].name === index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL));
    const feedback = seen[1].conversation.at(-1);
    strict_1.default.ok(feedback?.role === 'tool' && feedback.results[0].isError);
    // An empty choice and one over the cap are refused too.
    for (const kinds of [
        [],
        index_js_2.DRAFTER_CATALOG_KINDS.slice(0, index_js_2.MAX_CHOSEN_DRAFTER_KINDS + 1),
    ]) {
        const refused = await (0, index_js_2.draftPatchFromRequest)(scripted([choose(...kinds)]).model, 'Anything', targets, { maximumRepairs: 0 });
        strict_1.default.equal(refused.status, 'invalid');
    }
    // Text instead of a choice is never taken as one.
    const text = await (0, index_js_2.draftPatchFromRequest)(scripted([null, null]).model, 'Add a field', targets);
    strict_1.default.deepEqual(text, {
        status: 'invalid',
        issues: ['the model answered in text instead of choosing kinds'],
    });
});
(0, node_test_1.default)('a kind the first stage did not choose cannot be used in the second', async () => {
    const field = {
        kind: 'addField',
        entity: 'northstar.app:entity.party',
        field: { label: 'Region', type: 'text' },
    };
    const { model, seen } = scripted([
        choose('addRecordType'),
        draft(field),
        draft(field),
        draft({ kind: 'changeSet', patches: [equipment, field] }),
    ]);
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Add a region to parties', targets);
    strict_1.default.equal(result.status, 'invalid');
    strict_1.default.ok(result.status === 'invalid' &&
        result.issues[0].startsWith('"addField" is not offered for this request'), JSON.stringify(result));
    // Each refusal went back as a repair, and no turn was offered addField.
    strict_1.default.equal(seen.length, 4);
    for (const request of seen.slice(1))
        strict_1.default.ok(!offeredKinds(request).includes('addField'));
});
(0, node_test_1.default)('stage 2 may ask once for further kinds by name and is then offered them', async () => {
    const field = {
        kind: 'addField',
        entity: 'northstar.app:entity.party',
        field: { label: 'Region', type: 'text' },
    };
    const { model, seen } = scripted([
        choose('addRecordType'),
        draft({ kind: 'needKinds', needKinds: ['addField'] }),
        draft(field),
    ]);
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Add a region', targets);
    strict_1.default.equal(result.status, 'parsed');
    strict_1.default.deepEqual(offeredKinds(seen[2]), [
        'addRecordType',
        'addField',
        'changeSet',
        'unsupported',
    ]);
    // A second widening is not offered, and an unknown name is never granted.
    const again = await (0, index_js_2.draftPatchFromRequest)(scripted([
        choose('addRecordType'),
        draft({ kind: 'needKinds', needKinds: ['addField'] }),
        draft({ kind: 'needKinds', needKinds: ['addChoice'] }),
    ]).model, 'Add a region', targets, { maximumRepairs: 0 });
    strict_1.default.equal(again.status, 'invalid');
    const unknown = await (0, index_js_2.draftPatchFromRequest)(scripted([
        choose('addRecordType'),
        draft({ kind: 'needKinds', needKinds: ['addSpaceship'] }),
    ]).model, 'Add a spaceship', targets, { maximumRepairs: 0 });
    strict_1.default.equal(unknown.status, 'invalid');
});
(0, node_test_1.default)('refusals are unchanged: unsupported in stage 2 is returned, never repaired', async () => {
    const { model, seen } = scripted([
        choose('saveWorkflow'),
        draft({ kind: 'unsupported', missingCapability: 'email sending' }),
    ]);
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Email the customer', targets);
    strict_1.default.equal(result.status, 'unsupported');
    strict_1.default.equal(seen.length, 2);
});
/** The bytes of a request as the provider receives it, before any reply. */
const requestBytes = (system, tools) => Buffer.byteLength(JSON.stringify({ system, tools }));
(0, node_test_1.default)('size: stage 1 grows by at most 2 kB when a member is added; the single call would grow by its whole schema', () => {
    // A simulated new member larger than the largest today: the keys of the
    // two largest members together.
    const bySize = Object.entries(index_js_2.DRAFTER_KINDS).sort((a, b) => (0, index_js_2.describeDrafterSpec)(...b).length - (0, index_js_2.describeDrafterSpec)(...a).length);
    const [largestKind, largest] = bySize[0];
    const second = bySize[1][1];
    const simulated = {
        input: largest.input.extend(second.input.shape),
        guidance: `A simulated member drafted like ${largestKind}. ${largest.guidance}`,
    };
    const table = { ...index_js_2.DRAFTER_KINDS, addSimulatedMember: simulated };
    const stage1 = (names, catalog) => requestBytes((0, index_js_2.kindChoiceSystemPrompt)(targets, catalog), [
        (0, index_js_2.kindChoiceTool)(names),
    ]);
    const before = stage1(index_js_2.DRAFTER_CATALOG_KINDS, (0, index_js_2.drafterCatalogLines)());
    const after = stage1([...index_js_2.DRAFTER_CATALOG_KINDS, 'addSimulatedMember'], (0, index_js_2.drafterCatalogLines)(table));
    const fullGrowth = Buffer.byteLength((0, index_js_2.describeDrafterSpec)('addSimulatedMember', simulated));
    strict_1.default.ok(after - before <= 2_048, `stage 1 grew ${String(after - before)}`);
    strict_1.default.ok(fullGrowth > 2_048, `the simulated member is realistic (${String(fullGrowth)} B)`);
    // Stage 1 is small in absolute terms too, and the real tool matches it.
    strict_1.default.ok(before < 16_384, `stage 1 is ${String(before)} B`);
    strict_1.default.deepEqual(index_js_2.KIND_CHOICE_TOOL, (0, index_js_2.kindChoiceTool)());
});
(0, node_test_1.default)('budget: the estimate is an upper bound at the measured ratio, not one token a byte', () => {
    const request = {
        system: (0, index_js_2.draftingSystemPrompt)(targets),
        tools: [index_js_2.DRAFTING_TOOL],
        conversation: [{ role: 'user', text: 'Add a custom workflow' }],
    };
    const bytes = Buffer.byteLength(JSON.stringify({ system: request.system, tools: request.tools }));
    const tokens = (0, index_js_3.estimateInputTokens)(request);
    // Measured on this content: ~2.2 bytes a token (ASCII_BYTES_PER_TOKEN).
    strict_1.default.ok(tokens >= bytes / 2.2, `${String(tokens)} under ${String(bytes)} B`);
    strict_1.default.ok(tokens <= bytes / 1.4, `${String(tokens)} for ${String(bytes)} B`);
    // Non-ASCII still counts a token a byte.
    const accented = (0, index_js_3.estimateInputTokens)({
        ...request,
        system: 'é'.repeat(10_000),
    });
    const plain = (0, index_js_3.estimateInputTokens)({ ...request, system: 'e'.repeat(10_000) });
    strict_1.default.ok(accented - plain >= 20_000 - 10_000 / 1.5 - 1);
    // Stage 1 leaves almost the whole USD 1.50 cap at USD 5/M in, 20/M out.
    const one = (0, index_js_3.estimateInputTokens)({
        system: (0, index_js_2.kindChoiceSystemPrompt)(targets),
        tools: [index_js_2.KIND_CHOICE_TOOL],
        conversation: request.conversation,
    });
    strict_1.default.ok(1.5 - (one * 5) / 1e6 - (1_024 * 20) / 1e6 > 1.4, String(one));
});
(0, node_test_1.default)('five business publications reach the same contact Task through the two-stage drafter and Customize', async () => {
    const id = (suffix) => 'northstar.app:' + suffix;
    const cases = [
        {
            label: 'Bay docket',
            type: 'custom_bay_docket',
            recipient: 'Handback delegate',
            field: 'name',
            heading: 'Bench report ready',
        },
        {
            label: 'Shipment',
            type: 'shipment',
            recipient: 'Consignee',
            field: 'shipment_number',
            heading: 'Packing bulletin',
        },
        {
            label: 'Plate register',
            type: 'custom_plate_register',
            recipient: 'Checker',
            field: 'name',
            heading: 'Cut sheet issued',
        },
        {
            label: 'Drop point',
            type: 'custom_drop_point',
            recipient: 'Receiving delegate',
            field: 'name',
            heading: 'Stop notice',
        },
        {
            label: 'Call sheet',
            type: 'custom_call_sheet',
            recipient: 'Site representative',
            field: 'name',
            heading: 'Visit bulletin',
        },
    ];
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (change) => {
        const result = (0, index_js_2.applyCustomizationPatches)(authored, [
            index_js_2.CustomizationPatchSchema.parse(change),
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
        authored = result.authored;
    };
    for (const c of cases) {
        const entityId = id('entity.' + c.type);
        const fieldId = id('field.' + (c.type === 'shipment' ? c.field : c.type + '_' + c.field));
        const relationId = id('relation.' +
            c.type +
            '_' +
            c.recipient.toLowerCase().replaceAll(' ', '_'));
        const revisionId = id('revision.custom_' + c.type + '_1');
        if (c.type !== 'shipment')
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
                ],
            });
        apply({
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: id('template.custom_' + c.type),
            revisionId,
            previousRevisionId: null,
            entityId,
            label: c.heading,
            documentKind: 'workOrder',
            headerQueryId: id('query.' + c.type + '_get'),
            identityFieldId: fieldId,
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
                { kind: 'heading', text: c.heading },
                { kind: 'field', label: 'Reference', fieldId },
            ],
            pageNumbers: true,
        });
        const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
        const offers = (0, index_js_2.customizationTargets)(normalized);
        const choice = {
            kind: 'declareCustomerLink',
            label: c.heading,
            revisionId,
            contactRelationId: relationId,
            maximumLifetimeHours: 12,
        };
        const visual = (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], choice);
        const { model, seen } = scripted([
            choose('declareCustomerLink'),
            draft(choice),
        ]);
        const proposal = await (0, index_js_2.draftPatchFromRequest)(model, 'Let the ' + c.recipient + ' read ' + c.heading, offers);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        strict_1.default.deepEqual(proposal.patch, visual);
        strict_1.default.equal(seen.length, 2);
        if (c.type === 'shipment') {
            const wrong = id('relation.shipment_order');
            strict_1.default.throws(() => (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
                ...choice,
                contactRelationId: wrong,
            }), 'the sales order was offered as a contact');
            const declaration = { ...visual };
            delete declaration.kind;
            const invalid = (0, index_js_1.normalizeApplicationPackage)({
                ...authored,
                customerLinks: [
                    { ...declaration, schemaVersion: 'v6', contactRelationId: wrong },
                ],
            });
            const rejected = (0, documents_js_1.compileDocuments)(invalid);
            strict_1.default.ok(rejected && 'message' in rejected, 'the compiler accepted a sales order as a contact');
        }
        apply(visual);
        const released = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(authored));
        strict_1.default.ok(released && 'payload' in released, JSON.stringify(released));
        const task = released.payload.contactTasks?.find((s) => s.definitionId === visual.definitionId);
        strict_1.default.ok(task);
        const heading = (0, contact_http_js_1.contactTaskHeading)(task);
        strict_1.default.equal(heading, c.heading);
        if (c.type === 'shipment') {
            const revision = authored.documentTemplateRevisions.find((r) => r.revisionId === revisionId);
            apply({
                ...revision,
                kind: 'addDocumentTemplateRevision',
                schemaVersion: 'northstar.document-template-revision/v1',
                revisionId: revisionId + '_2',
                previousRevisionId: revisionId,
                retireCustomerLinks: [visual.definitionId],
            });
            const revised = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(authored));
            strict_1.default.ok(revised && 'payload' in revised);
            strict_1.default.ok(!revised.payload.contactTasks?.some((t) => t.definitionId === visual.definitionId));
        }
        strict_1.default.deepEqual(task.primaryAction, {
            slot: 'primaryAction',
            operation: 'readIssuedVersion',
        });
        strict_1.default.throws(() => (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
            ...choice,
            contactRelationId: id('relation.unrelated'),
        }));
        strict_1.default.throws(() => (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
            ...choice,
            maximumLifetimeHours: 25,
        }));
    }
});
