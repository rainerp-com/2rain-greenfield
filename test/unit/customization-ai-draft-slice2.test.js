"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * AI-BUILD-1 slice 2: the drafter's generated kind descriptions and their
 * fail-closed coverage, the bounded repair loop, and the members the drafter
 * now converts from choices (address, map, files, and a board on a record
 * type created in the same change set).
 */
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const NS = 'northstar.app';
const application = (0, index_js_1.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
const targets = (0, index_js_2.customizationTargets)(application);
function scripted(inputs, seen = []) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)(inputs.slice(index)));
            seen.push({
                conversation: [...request.conversation],
                system: request.system,
            });
            const input = inputs[index];
            index += 1;
            if (index > inputs.length)
                throw new Error('scripted model exhausted');
            return Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: `call-${String(index)}`,
                        input,
                        name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                    },
                ],
            });
        },
    };
}
const lastFeedback = (seen) => {
    const entry = seen.at(-1)?.conversation.at(-1);
    return entry?.role === 'tool' ? entry.results[0].content : '';
};
// ---------------------------------------------------------------- coverage
(0, node_test_1.default)('every patch kind is drafted or carries a dated, named exception (fail closed)', () => {
    const coverage = (0, index_js_2.drafterCoverage)();
    strict_1.default.deepEqual(coverage.missing, [], 'patch kinds the drafter cannot emit');
    strict_1.default.deepEqual(coverage.unknown, [], 'drafter kinds that are not patch kinds');
    for (const [kind, exception] of Object.entries(index_js_2.DRAFTER_EXCEPTIONS)) {
        strict_1.default.match(exception.since, /^\d{4}-\d{2}-\d{2}$/u, kind);
        strict_1.default.ok(exception.owner.trim() && exception.reason.trim(), kind);
        strict_1.default.ok(!index_js_2.DRAFTER_KIND_NAMES.includes(kind), kind);
    }
    // Each covered kind is offered by the tool and described in it.
    const offered = index_js_2.DRAFTING_TOOL.inputSchema.properties.kind.enum;
    for (const kind of index_js_2.CUSTOMIZATION_PATCH_KINDS)
        if (!(kind in index_js_2.DRAFTER_EXCEPTIONS)) {
            strict_1.default.ok(offered.includes(kind), `${kind} not offered by the tool`);
            strict_1.default.ok(index_js_2.DRAFTING_TOOL.description.includes((0, index_js_2.describeDrafterKind)(kind)), `${kind} not described`);
        }
});
(0, node_test_1.default)('the kind descriptions are generated from the patch schemas', () => {
    // The limits stated to the model are the schema's own.
    strict_1.default.match((0, index_js_2.describeDrafterKind)('addRecordType'), /\(1 to 24\)/u);
    strict_1.default.match((0, index_js_2.describeDrafterKind)('addLineTable'), /\(1 to 15\)/u);
    strict_1.default.match((0, index_js_2.describeDrafterKind)('declareLifecycle'), /\(2 to 12\)/u);
    strict_1.default.match((0, index_js_2.describeDrafterKind)('saveWorkflow'), /workflowId: text matching \^\[a-z\]\[a-z0-9-\]\{0,63\}\$/u);
    const block = (0, index_js_2.describeDrafterKind)('declareResourceBlock');
    for (const key of ['resourceEntity', 'fieldId', 'values', 'retire'])
        strict_1.default.ok(block.includes(key), key);
    const eligibility = (0, index_js_2.describeDrafterKind)('declareResourceEligibility');
    for (const key of [
        'holdOperationId',
        'workFields',
        'required',
        'relationId',
        'queryId',
        'retire',
    ])
        strict_1.default.ok(eligibility.includes(key), key);
    strict_1.default.match(eligibility, /blank.*no candidate is eligible/u);
    strict_1.default.doesNotMatch((0, index_js_2.describeDrafterKind)('addField'), /screens/u);
});
(0, node_test_1.default)('the tool schema is one top-level object a provider accepts', () => {
    const schema = index_js_2.DRAFTING_TOOL.inputSchema;
    strict_1.default.equal(schema.type, 'object');
    strict_1.default.ok(!('oneOf' in schema) && !('anyOf' in schema));
    const text = JSON.stringify(schema);
    strict_1.default.doesNotMatch(text, /\\\\p\{/u, 'no Unicode property escapes');
    strict_1.default.doesNotMatch(text, /\$schema/u);
    // A key that is an object in one kind and text in another invites the
    // model to send the object as a JSON string (live F01, 2026-11-21). Only
    // the long-standing `target` (a link's ID, a permission's operation) may.
    const kinds = (node) => {
        const value = node;
        return value.anyOf ? value.anyOf.flatMap(kinds) : [String(value.type)];
    };
    const mixed = (properties) => Object.entries(properties)
        .filter(([, node]) => {
        const types = new Set(kinds(node));
        return types.has('object') && types.has('string');
    })
        .map(([key]) => key);
    const top = schema.properties;
    const member = top.patches.items.properties;
    strict_1.default.deepEqual(mixed(top), ['target']);
    strict_1.default.deepEqual(mixed(member), []);
});
(0, node_test_1.default)('the platform rules name every patch refusal code, and the distinct-label rule', () => {
    for (const [code, rules] of Object.entries(index_js_2.AUTHORING_RULES))
        strict_1.default.ok(rules.length > 0, code);
    strict_1.default.match(index_js_2.DRAFTING_TOOL.description, /every action \(transition\) label is distinct/u);
});
// ---------------------------------------------------------------- repair loop
const equipment = {
    kind: 'addRecordType',
    label: 'Equipment',
    fields: [{ label: 'Name', type: 'text' }],
};
(0, node_test_1.default)('a draft the check refuses goes back with its diagnostics, at most twice', async () => {
    const seen = [];
    const checks = [];
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([equipment, equipment, equipment], seen), 'Add equipment', targets, {
        check: (draft) => {
            checks.push(draft);
            return Promise.resolve({
                status: 'repair',
                diagnostics: ['CUSTOMIZE_DUPLICATE_LABEL: Use distinct names.'],
                value: `refused ${String(checks.length)}`,
            });
        },
    });
    strict_1.default.equal(seen.length, 1 + index_js_2.MAXIMUM_DRAFT_REPAIRS);
    strict_1.default.equal(checks.length, 3);
    strict_1.default.deepEqual(outcome, {
        status: 'checked',
        value: 'refused 3',
        repairs: 2,
    });
    strict_1.default.match(lastFeedback(seen), /CUSTOMIZE_DUPLICATE_LABEL: Use distinct names/u);
});
(0, node_test_1.default)('a repaired draft is accepted on the turn it passes, and records the turn', async () => {
    const seen = [];
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([{ kind: 'addRecordType', label: 'Equipment' }, equipment], seen), 'Add equipment', targets, {
        check: () => Promise.resolve({ status: 'accepted', value: 'drafted' }),
    });
    strict_1.default.deepEqual(outcome, {
        status: 'checked',
        value: 'drafted',
        repairs: 1,
    });
    strict_1.default.match(lastFeedback(seen), /fields/u);
});
(0, node_test_1.default)('a final outcome and an unsupported answer are never repaired', async () => {
    const seen = [];
    const final = await (0, index_js_2.draftPatchFromRequest)(scripted([equipment, equipment], seen), 'Add equipment', targets, {
        check: () => Promise.resolve({ status: 'final', value: 'author required' }),
    });
    strict_1.default.equal(seen.length, 1);
    strict_1.default.equal(final.status === 'checked' && final.value, 'author required');
    const refusal = await (0, index_js_2.draftPatchFromRequest)(scripted([
        { kind: 'unsupported', missingCapability: 'booking' },
        equipment,
    ]), 'Make equipment bookable', targets, { check: () => Promise.reject(new Error('never checked')) });
    strict_1.default.equal(refusal.status, 'unsupported');
});
(0, node_test_1.default)('diagnostics are bounded in count and length', () => {
    const shown = (0, index_js_2.boundedDiagnostics)(Array.from({ length: 20 }, (_, i) => `${String(i)} ${'x'.repeat(900)}`));
    strict_1.default.equal(shown.length, 9);
    strict_1.default.ok(shown.slice(0, 8).every((line) => line.length <= 401));
    strict_1.default.match(shown[8], /12 more not shown/u);
});
// ---------------------------------------------------------------- new members
const parsedChange = async (input) => {
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([input]), 'request', targets, {
        definition: application,
    });
    strict_1.default.equal(outcome.status, 'parsed', JSON.stringify(outcome));
    return outcome.patch;
};
(0, node_test_1.default)('the AI Calendar chooses date fields created earlier in the same change set', async () => {
    const patch = await parsedChange({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Visit',
                fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Due', type: 'date' },
                ],
            },
            {
                kind: 'addCalendarViewRevision',
                entity: NS + ':entity.custom_visit',
                label: 'Visits',
                choices: {
                    startFieldId: NS + ':field.custom_visit_due',
                    factFieldIds: [],
                    axis: { kind: 'iana', zone: 'America/Edmonton' },
                },
            },
        ],
    });
    strict_1.default.equal((0, index_js_2.applyCustomizationPatches)(application, [patch]).status, 'applied');
    strict_1.default.equal(patch.kind, 'changeSet');
    if (patch.kind === 'changeSet')
        strict_1.default.equal(patch.patches.at(-1)?.kind, 'addCalendarViewRevision');
});
(0, node_test_1.default)('a board drafts in the same change as its new record type, and rule 10 holds after', async () => {
    const entity = `${NS}:entity.custom_rental_contract`;
    const patch = await parsedChange({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Rental contract',
                fields: [
                    { label: 'Contract number', type: 'text' },
                    { label: 'Start date', type: 'date' },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity,
                initial: 'Quote',
                states: [
                    { label: 'Quote' },
                    { label: 'On rent', role: 'inProgress' },
                    { label: 'Closed', role: 'success' },
                ],
                transitions: [
                    { from: 'Quote', to: 'On rent', label: 'Start rental' },
                    { from: 'On rent', to: 'Closed', label: 'Close' },
                ],
            },
            { kind: 'addBoardViewRevision', entity, label: 'Contracts board' },
        ],
    });
    strict_1.default.ok(patch.kind === 'changeSet');
    const board = patch.patches.at(-1);
    strict_1.default.equal(board.kind, 'addBoardViewRevision');
    const applied = (0, index_js_2.applyCustomizationPatches)(application, [patch]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    // Rule 10: with the board active, adding a field and arranging the list
    // on that type still apply.
    const later = [
        patch,
        {
            kind: 'addField',
            entity,
            field: { label: 'Site', type: 'text' },
        },
        {
            kind: 'arrangeLayout',
            surface: `${NS}:surface.custom_rental_contract_list`,
            relabel: [
                {
                    field: `${NS}:field.custom_rental_contract_start_date`,
                    label: 'Starts',
                },
            ],
        },
    ];
    const after = (0, index_js_2.applyCustomizationPatches)(application, later);
    strict_1.default.equal(after.status, 'applied', JSON.stringify(after));
});
(0, node_test_1.default)('a board on a record type with no lifecycle earlier in the change is invalid, not guessed', async () => {
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([
        {
            kind: 'changeSet',
            patches: [
                equipment,
                {
                    kind: 'addBoardViewRevision',
                    entity: `${NS}:entity.custom_equipment`,
                    label: 'Board',
                },
            ],
        },
    ]), 'request', targets, { definition: application, maximumRepairs: 0 });
    strict_1.default.equal(outcome.status, 'invalid');
});
(0, node_test_1.default)('an address field and its map draft from a record type and a label', async () => {
    const party = `${NS}:entity.party`;
    const patch = await parsedChange({
        kind: 'changeSet',
        patches: [
            { kind: 'addAddressField', entity: party, label: 'Delivery address' },
            { kind: 'addMapPlacement', addressField: 'Delivery address' },
        ],
    });
    strict_1.default.ok(patch.kind === 'changeSet');
    const [address, map] = patch.patches;
    strict_1.default.ok(address?.kind === 'addAddressField');
    strict_1.default.equal(address.fieldId, `${NS}:field.custom_party_delivery_address`);
    strict_1.default.ok(map?.kind === 'addMapPlacement');
    strict_1.default.equal(map.fieldId, address.fieldId);
    const applied = (0, index_js_2.applyCustomizationPatches)(application, [patch]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
});
(0, node_test_1.default)('a file or record draft keeps the relevant choices without unrelated action catalogs', async () => {
    const item = NS + ':entity.item';
    const seen = [];
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted([
        { kind: 'addDocumentField', entity: item, label: 'Photos' },
        equipment,
        { kind: 'addLink' },
    ], seen), 'Add a file and link to a new type', {
        ...targets,
        permissionRoleKeys: ['independentRole'],
        permissionActions: [
            { id: 'independentAction', label: 'Unrelated operation' },
        ],
        linkTargets: [
            { entityId: item, label: 'Linkable product', companyOwned: true },
        ],
        documentTargets: [{ entityId: item, label: 'Product files' }],
    });
    strict_1.default.equal(result.status, 'parsed');
    strict_1.default.equal(seen.length, 1);
    strict_1.default.match(seen[0].system, /Linkable product/u);
    strict_1.default.match(seen[0].system, /Product files/u);
    strict_1.default.ok(!seen[0].system.includes('independentAction'), 'included unrelated permissions');
});
(0, node_test_1.default)('mixed drafts include saved view choices only when the kind is offered', async () => {
    const prompt = async (extra) => {
        const seen = [];
        const result = await (0, index_js_2.draftPatchFromRequest)(scripted([equipment, { kind: extra }], seen), 'Add a record and another change', {
            ...targets,
            lists: [
                {
                    surfaceId: 'currentList',
                    label: 'Current list',
                    columns: [],
                    savedView: {
                        columns: [
                            {
                                columnId: 'viewOnlyColumn',
                                label: 'View column',
                                title: false,
                                sortable: true,
                            },
                        ],
                        filters: [],
                    },
                },
            ],
        });
        strict_1.default.equal(result.status, 'parsed');
        return seen[0].system;
    };
    const layout = await prompt('arrangeLayout');
    strict_1.default.match(layout, /currentList/u);
    strict_1.default.ok(!layout.includes('viewOnlyColumn'), 'included an unrelated saved view');
    strict_1.default.match(await prompt('saveListView'), /viewOnlyColumn/u);
});
(0, node_test_1.default)('a document-only draft can still choose the signature template and signer', async () => {
    const item = NS + ':entity.item';
    const seen = [];
    await (0, index_js_2.draftPatchFromRequest)(scripted([{ kind: 'addDocumentField', entity: item, label: 'Files' }], seen), 'Add a signature', {
        ...targets,
        signatureTargets: [
            {
                entityId: item,
                label: 'Products',
                templates: [
                    {
                        templateId: 'handoff',
                        revisionId: 'handoff_revision',
                        label: 'Handoff',
                        locale: 'en',
                    },
                ],
                signers: [
                    {
                        relationId: 'recipient_link',
                        label: 'Recipient',
                        contactLabel: 'Contact',
                    },
                ],
            },
        ],
    });
    strict_1.default.ok(seen[0].system.includes('handoff_revision'), 'missing template revision');
    strict_1.default.ok(seen[0].system.includes('recipient_link'), 'missing signer relation');
});
(0, node_test_1.default)('a files field drafts with its categories as one change', async () => {
    const item = `${NS}:entity.item`;
    const patch = await parsedChange({
        kind: 'addDocumentField',
        entity: item,
        label: 'Spec sheets',
        maxCount: 3,
        categories: ['Datasheet', 'Certificate'],
    });
    strict_1.default.ok(patch.kind === 'changeSet');
    strict_1.default.deepEqual(patch.patches.map((member) => member.kind), ['addDocumentField', 'addUploadCategory', 'addUploadCategory']);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(patch).status, 'parsed');
    const single = await parsedChange({
        kind: 'addDocumentField',
        entity: item,
        label: 'Photos',
    });
    strict_1.default.equal(single.kind, 'addDocumentField');
});
// ---------------------------------------------------------------- scorer
(0, node_test_1.default)('capability buckets match whole words (the baseline refusal texts)', () => {
    const buckets = (text) => Object.entries(build_eval_cases_js_1.CAPABILITY_BUCKETS)
        .filter(([, pattern]) => pattern.test(text))
        .map(([name]) => name);
    strict_1.default.deepEqual(buckets('Date-range booking of equipment units, with checks for overlapping bookings and availability'), ['booking']);
    strict_1.default.deepEqual(buckets('links on a published record type A link can be added when a record type is first created, or later to a record type or line table you built, or to a shared built-in record such as an item or location (optional only, to a record type you built)'), ['linkLater']);
    strict_1.default.deepEqual(buckets('address field with map pin on customers (party)'), [
        'address',
    ]);
    strict_1.default.deepEqual(buckets('scheduled customer email reminders before a rental end date'), ['email']);
    strict_1.default.deepEqual(buckets('PDF document generation from sales orders with customer e-signature'), ['template']);
    strict_1.default.deepEqual(buckets('board view for a record type created in the same change set'), ['board']);
});
// ---------------------------------------------------------------- workflows
(0, node_test_1.default)('a workflow call envelope refusal names the missing and unexpected keys', async () => {
    const { workflowKeyProblem, WORKFLOW_CALL_ENVELOPES } = await import('../../packages/postgres-provider/src/workflow-sdk.js');
    // Live W02: the approval fixture sent `id` where the envelope needs
    // `operationId`; the old message named neither.
    const problem = workflowKeyProblem({ kind: 'requestApproval', summary: 'Done?', id: 'x', input: {} }, WORKFLOW_CALL_ENVELOPES.requestApproval);
    strict_1.default.match(problem ?? '', /missing "operationId"/u);
    strict_1.default.match(problem ?? '', /unexpected "id"/u);
    strict_1.default.match(problem ?? '', /expected exactly \{kind, summary, operationId, input\}/u);
    strict_1.default.equal(workflowKeyProblem({ kind: 'sleep', milliseconds: 1 }, WORKFLOW_CALL_ENVELOPES.sleep), null);
});
(0, node_test_1.default)('the drafter states every workflow call envelope, generated from the admission table', async () => {
    const { workflowAuthoringRules } = await import('../../packages/postgres-provider/src/workflow-compile.js');
    const { WORKFLOW_CALL_ENVELOPES } = await import('../../packages/postgres-provider/src/workflow-sdk.js');
    const rules = workflowAuthoringRules().join('\n');
    for (const [kind, keys] of Object.entries(WORKFLOW_CALL_ENVELOPES))
        strict_1.default.ok(rules.includes(`${kind} {${keys.map((key) => (key === 'kind' ? `kind: "${kind}"` : key)).join(', ')}}`), kind);
});
(0, node_test_1.default)('the drafting tool builds a rate plan version and keeps amounts and source authority out of the patch', async () => {
    const ratePlan = {
        schemaVersion: 'v6',
        id: 'subscription',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'account',
        schedule: { kind: 'anniversary', months: 1 },
        slots: [
            { id: 'copies', kind: 'quantity', unit: 'copy', scale: 0 },
            { id: 'rate', kind: 'money', currency: 'CAD', scale: 2 },
        ],
        components: [
            {
                id: 'excess',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'printer',
                unit: 'copy',
                overageRate: 'rate',
                allowanceBasis: { kind: 'perCycle', quantity: 'copies' },
            },
        ],
    };
    const input = { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan };
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([input], []), 'Declare a usage-only CAD printing subscription', targets);
    strict_1.default.deepEqual(outcome, { status: 'parsed', patch: input });
    strict_1.default.equal(outcome.status, 'parsed');
    const applied = (0, index_js_2.applyCustomizationPatches)(application, [outcome.patch]);
    strict_1.default.equal(applied.status, 'applied');
    strict_1.default.deepEqual(applied.authored.billingPlans, [ratePlan]);
    for (const extra of [{ bindings: {} }, { amount: '123.00' }])
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({ ...input, ratePlan: { ...ratePlan, ...extra } })
            .status, 'invalid');
    // Source attachment has its own authority: even a fully valid bindings
    // object (one the plan schema itself admits) stays out of the member.
    const bindings = {
        quoteQueryId: 'northstar.app:query.quote',
        evidenceQueryId: 'northstar.app:query.source',
        agreedInterval: {
            customerFieldId: 'northstar.app:field.customer',
            currencyFieldId: 'northstar.app:field.currency',
            startFieldId: 'northstar.app:field.start',
            endFieldId: 'northstar.app:field.end',
            zone: 'UTC',
        },
        publishOperationId: 'northstar.app:operation.publish',
        overrideOperationId: 'northstar.app:operation.override',
        assignmentOperationId: 'northstar.app:operation.assign',
        termsQueryId: 'northstar.app:query.source',
        termsFieldId: 'northstar.app:field.terms',
    };
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse({ ...ratePlan, bindings }).success, true);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({ ...input, ratePlan: { ...ratePlan, bindings } })
        .status, 'invalid');
});
(0, node_test_1.default)('the drafter sees every variant of a discriminated union (oneOf), so rate rules are draftable', () => {
    const description = (0, index_js_2.describeDrafterKind)('addRatePlanVersion');
    for (const variant of [
        '{rule: "ladder", capAtNextTier: true|false}',
        '{rule: "prorate"}',
        'perQuantity?: true',
        '{rate: "hour"|"day"|"week"|"fourWeek"|"month", times: number 1-1000}',
        'kind: "meter"',
        '{kind: "onServiceEnd"}',
    ])
        strict_1.default.ok(description.includes(variant), variant);
    strict_1.default.doesNotMatch(description, /components: \[value\]/u);
});
