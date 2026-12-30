"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const node_fs_1 = require("node:fs");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const targets = Object.freeze({
    choiceFields: [],
    lists: [
        {
            columns: [{ fieldId: 'northstar.app:field.party_name', label: 'Name' }],
            label: 'Party list',
            surfaceId: 'northstar.app:surface.party_list',
        },
    ],
    recordTypes: [
        {
            entityId: 'northstar.app:entity.party',
            label: 'Party',
            tenantAuthored: false,
        },
    ],
});
const equipment = {
    fields: [
        { label: 'Name', type: 'text' },
        { label: 'Serial number', type: 'text' },
        { label: 'Status', options: ['In service', 'Retired'], type: 'choice' },
    ],
    kind: 'addRecordType',
    label: 'Equipment',
};
(0, node_test_1.default)('plain English drafts item margin on the item page and Items list', async () => {
    const application = (0, index_js_2.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const options = (0, index_js_1.customizationTargets)(application);
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                kind: 'addCalculatedDisplayField',
                surface: 'northstar.app:surface.item_detail',
                calculation: {
                    label: 'Margin CAD',
                    operator: 'subtract',
                    leftFieldId: 'northstar.app:field.item_price_cad',
                    rightFieldId: 'northstar.app:field.item_standard_cost_cad',
                    listSurfaceId: 'northstar.app:surface.item_list',
                },
            },
        },
    ], seen), 'Show CAD margin as CAD price minus CAD standard cost on item details and in the Items list.', options);
    strict_1.default.match(seen[0]?.system ?? '', /Calculated display targets/u);
    strict_1.default.ok(result.status === 'parsed' &&
        result.patch.kind === 'addCalculatedDisplayField', JSON.stringify(result));
    strict_1.default.deepEqual(result.patch.field.resultType, {
        precision: 39,
        scale: 18,
        currency: 'CAD',
        unit: null,
    });
    strict_1.default.deepEqual(result.patch.field.displaySinks.map(({ kind }) => kind), ['record', 'list']);
    const grouped = (0, index_js_1.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [equipment, result.patch],
    });
    strict_1.default.ok(grouped.status === 'unsupported');
    strict_1.default.equal(grouped.missingCapability, 'calculated displays in a grouped draft');
});
(0, node_test_1.default)('plain English drafts a governed literal validation on the selected field', async () => {
    const entityId = 'northstar.app:entity.item';
    const fieldId = 'northstar.app:field.item_description';
    const message = 'Enter an inspection description.';
    const operations = [
        'northstar.app:operation.item_create',
        'northstar.app:operation.item_update',
    ];
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                kind: 'addValidation',
                entity: entityId,
                validation: { fieldId, check: 'required', message },
            },
        },
    ], seen), 'Require an inspection description before saving items.', {
        ...targets,
        validationTargets: [
            {
                entityId,
                label: 'Item',
                operationIds: operations,
                fields: [
                    { fieldId, label: 'Description', valueType: { kind: 'text' } },
                ],
            },
        ],
    });
    strict_1.default.match(seen[0]?.system ?? '', /Record types and fields that support validation/u);
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'addValidation');
    strict_1.default.equal(result.patch.rule.message, message);
    strict_1.default.deepEqual(result.patch.rule.boundOperationIds, operations);
    strict_1.default.deepEqual(result.patch.rule.fieldAnchors, [fieldId]);
    const grouped = (0, index_js_1.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [equipment, result.patch],
    });
    strict_1.default.ok(grouped.status === 'unsupported');
    strict_1.default.equal(grouped.missingCapability, 'validation in a grouped draft');
});
(0, node_test_1.default)('plain English drafts a comparison with the declared parent location field', async () => {
    const entityId = 'northstar.app:entity.location';
    const fieldId = 'northstar.app:field.location_name';
    const relationId = 'northstar.app:relation.location_parent';
    const message = 'Use a different name from the parent location.';
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                kind: 'addValidation',
                entity: entityId,
                validation: {
                    fieldId,
                    check: 'compareFields',
                    operator: 'notEqual',
                    otherFieldId: fieldId,
                    relationId,
                    message,
                },
            },
        },
    ], seen), 'Do not allow a location inside another to have the same name.', {
        ...targets,
        validationTargets: [
            {
                entityId,
                label: 'Location',
                operationIds: [
                    'northstar.app:operation.location_create',
                    'northstar.app:operation.location_update',
                ],
                fields: [{ fieldId, label: 'Name', valueType: { kind: 'text' } }],
                relatedFields: [
                    {
                        relationId,
                        fieldId,
                        label: 'Parent location name',
                        valueType: { kind: 'text' },
                    },
                ],
            },
        ],
    });
    strict_1.default.match(seen[0]?.system ?? '', /location_parent → northstar\.app:field\.location_name/u);
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'addValidation');
    const predicate = result.patch.rule.predicate;
    strict_1.default.ok(predicate.kind === 'comparison' && predicate.right.kind === 'path');
    strict_1.default.deepEqual(predicate.right.relationIds, [relationId]);
    strict_1.default.equal(predicate.right.fieldId, fieldId);
    strict_1.default.equal(result.patch.rule.message, message);
});
(0, node_test_1.default)('plain English drafts a limit read through a company-owned link (G16)', async () => {
    // The catalog offers a company-owned Account's field through its
    // company-scoped get; the drafter binds it exactly like a shared one.
    const entityId = 'northstar.app:entity.custom_job';
    const fieldId = 'northstar.app:field.custom_job_amount';
    const limitId = 'northstar.app:field.custom_account_credit_limit';
    const relationId = 'northstar.app:relation.custom_job_account';
    const message = 'The job amount is over the account credit limit.';
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                kind: 'addValidation',
                entity: entityId,
                validation: {
                    fieldId,
                    check: 'compareFields',
                    operator: 'lessThanOrEqual',
                    otherFieldId: limitId,
                    relationId,
                    message,
                },
            },
        },
    ], seen), "A job's amount can't be more than its account's credit limit.", {
        ...targets,
        validationTargets: [
            {
                entityId,
                label: 'Job',
                operationIds: [
                    'northstar.app:operation.custom_job_create',
                    'northstar.app:operation.custom_job_update',
                ],
                fields: [
                    { fieldId, label: 'Amount', valueType: { kind: 'integer' } },
                ],
                relatedFields: [
                    {
                        relationId,
                        fieldId: limitId,
                        label: 'Account credit limit',
                        valueType: { kind: 'integer' },
                    },
                ],
            },
        ],
    });
    strict_1.default.match(seen[0]?.system ?? '', /custom_job_account → northstar\.app:field\.custom_account_credit_limit/u);
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'addValidation');
    const predicate = result.patch.rule.predicate;
    strict_1.default.ok(predicate.kind === 'comparison' && predicate.right.kind === 'path');
    strict_1.default.deepEqual(predicate.right.relationIds, [relationId]);
    strict_1.default.equal(predicate.right.fieldId, limitId);
});
/** A model that answers each turn from a script and records what it saw. */
function scripted(turns, seen = []) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)(turns.slice(index).map((turn) => turn?.toolInput)));
            seen.push({
                system: request.system,
                toolNames: request.tools.map((tool) => tool.name),
                turns: request.conversation.length,
            });
            const turn = turns[index] ?? null;
            index += 1;
            return Promise.resolve({
                text: turn?.text ?? '',
                toolCalls: turn && 'toolInput' in turn
                    ? [
                        {
                            id: `call-${String(index)}`,
                            input: turn.toolInput,
                            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
                        },
                    ]
                    : [],
            });
        },
    };
}
(0, node_test_1.default)('a plain-English request becomes exactly the typed patch the model proposed', async () => {
    const seen = [];
    const outcome = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: equipment }], seen), 'Add an Equipment record with serial number and status', targets);
    strict_1.default.equal(outcome.status, 'parsed');
    strict_1.default.deepEqual(outcome.status === 'parsed' && outcome.patch, equipment);
    strict_1.default.deepEqual(seen[0].toolNames, [index_js_1.DRAFT_CUSTOMIZATION_TOOL]);
    strict_1.default.match(seen[0].system, /northstar\.app:entity\.party — Party/u);
    strict_1.default.match(seen[0].system, /Never answer in text/u);
});
(0, node_test_1.default)('the scripted assistant uses the exact role and operation for a restriction', async () => {
    const roleKey = 'warehouse-clerk';
    const id = 'northstar.app:operation.purchase_order_close';
    const change = {
        kind: 'narrowPermission',
        roleKey,
        target: { kind: 'operation', id },
    };
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: change }], seen), 'Keep warehouse clerks from closing a purchase order.', {
        ...targets,
        permissionRoleKeys: [roleKey],
        permissionActions: [{ id, label: 'Close purchase order' }],
    });
    strict_1.default.match(seen[0].system, /warehouse-clerk/u);
    strict_1.default.match(seen[0].system, /northstar\.app:operation\.purchase_order_close — Close purchase order/u);
    strict_1.default.deepEqual(result.status === 'parsed' && result.patch, change);
});
(0, node_test_1.default)('the scripted assistant drafts a Today metric from the declared list measures', async () => {
    const definition = (0, index_js_2.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const choices = (0, index_js_1.customizationTargets)(definition);
    const measure = {
        kind: 'addMetricCard',
        surface: 'northstar.app:surface.item_list',
        label: 'Catalog prices in CAD',
        sumField: 'northstar.app:field.item_price_cad',
    };
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: measure }], seen), 'On Today, sum the CAD prices of the items in the catalog.', choices);
    strict_1.default.match(seen[0].system, /sum northstar\.app:field\.item_price_cad "Price \(CAD\)"/u);
    strict_1.default.deepEqual(result.status === 'parsed' && result.patch, measure);
});
(0, node_test_1.default)('text is never taken as a change, and a malformed patch gets one repair turn', async () => {
    const textOnly = await (0, index_js_1.draftPatchFromRequest)(scripted([{ text: JSON.stringify(equipment) }, { text: 'Done.' }]), 'Add Equipment', targets);
    strict_1.default.equal(textOnly.status, 'invalid');
    const repaired = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                ...equipment,
                fields: [{ label: 'Status', type: 'choice' }],
            },
        },
        { toolInput: equipment },
    ]), 'Add Equipment', targets);
    strict_1.default.equal(repaired.status, 'parsed');
    const stillWrong = await (0, index_js_1.draftPatchFromRequest)(scripted([
        { toolInput: { kind: 'addRecordType', label: 'Equipment' } },
        { toolInput: { kind: 'addRecordType', label: 'Equipment', extra: 1 } },
    ]), 'Add Equipment', targets);
    strict_1.default.equal(stillWrong.status, 'invalid');
});
(0, node_test_1.default)('one tool call drafts an ordered change set and separate proposals cannot discard a requested edit', async () => {
    const change = {
        kind: 'changeSet',
        patches: [
            equipment,
            {
                kind: 'addField',
                entity: 'northstar.app:entity.custom_equipment',
                field: { label: 'Inspection date', type: 'date' },
            },
        ],
    };
    const request = 'Add Equipment and give it an inspection date';
    strict_1.default.deepEqual(await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: change }]), request, targets), { status: 'parsed', patch: change });
    const separate = {
        modelId: 'scripted',
        next: async (request) => (0, drafting_kind_choice_js_1.choosesKinds)(request)
            ? (0, drafting_kind_choice_js_1.kindChoice)(change.patches)
            : {
                text: '',
                toolCalls: change.patches.map((input, index) => ({
                    id: String(index),
                    input,
                    name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
                })),
            },
    };
    strict_1.default.deepEqual(await (0, index_js_1.draftPatchFromRequest)(separate, request, targets), {
        status: 'invalid',
        issues: ['propose the complete change in one tool call'],
    });
});
(0, node_test_1.default)('a request outside the four kinds comes back unsupported, naming what is missing', async () => {
    const outcome = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                kind: 'unsupported',
                missingCapability: 'approval workflow',
            },
        },
    ]), 'Make purchase orders over 5000 need two approvals', targets);
    strict_1.default.equal(outcome.status, 'unsupported');
    strict_1.default.equal(outcome.status === 'unsupported' && outcome.missingCapability, 'approval workflow');
});
(0, node_test_1.default)('the prompt names only targets the §10.6 rules allow', () => {
    const prompt = (0, index_js_1.draftingSystemPrompt)(targets);
    strict_1.default.match(prompt, /northstar\.app:surface\.party_list/u);
    strict_1.default.match(prompt, /\(none yet\)/u);
    strict_1.default.doesNotMatch(prompt, /inventory_movement/u);
});
(0, node_test_1.default)('drafting admits a link in the record creation change and refuses adding it later', async () => {
    const link = {
        kind: 'addLink',
        entity: 'northstar.app:entity.custom_equipment',
        label: 'Supplier',
        target: 'northstar.app:entity.party',
    };
    const change = { kind: 'changeSet', patches: [equipment, link] };
    strict_1.default.deepEqual(await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: change }]), 'Create Equipment with a supplier link', targets), { patch: change, status: 'parsed' });
    for (const toolInput of [
        link,
        {
            kind: 'unsupported',
            missingCapability: 'links on a published record type',
        },
    ]) {
        strict_1.default.deepEqual(await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput }]), 'Add a supplier link to our existing Equipment records', targets), {
            message: 'A link can be added when a record type is first created, or later to a record type or line table you built, or to a shared built-in record such as an item or location (optional only, to a record type you built)',
            missingCapability: 'links on a published record type',
            status: 'unsupported',
        });
    }
});
(0, node_test_1.default)('a scripted request to add a standard field as a list column uses its offered target', async () => {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const offered = (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(base));
    const input = {
        kind: 'arrangeLayout',
        surface: 'northstar.app:surface.item_list',
        order: ['northstar.app:field.item_standard_cost_usd'],
    };
    const seen = [];
    const outcome = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: input }], seen), 'Show standard cost in US dollars first on the product list', offered);
    strict_1.default.equal(outcome.status, 'parsed');
    strict_1.default.match(seen[0].system, /item_standard_cost_usd "Standard cost \(USD\)" \(available, hidden\)/u);
    if (outcome.status !== 'parsed')
        return;
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [outcome.patch]);
    strict_1.default.equal(applied.status, 'applied');
    if (applied.status !== 'applied')
        return;
    const model = (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    const surface = model.surfaces.find((s) => s.surfaceId === input.surface);
    strict_1.default.equal('list' in surface && surface.list.columns[0]?.field, input.order[0]);
});
(0, node_test_1.default)('a scripted request to save a warehouse view uses its declared columns and filter option', async () => {
    const definition = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const offered = (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(definition));
    const input = {
        kind: 'saveListView',
        surface: 'northstar.app:surface.location_list',
        label: 'Warehouses',
        columns: [
            'northstar.app:list_column.location_list_name',
            'northstar.app:list_column.location_list_code',
        ],
        sort: [
            {
                column: 'northstar.app:list_column.location_list_name',
                direction: 'descending',
            },
        ],
        filters: [
            {
                field: 'northstar.app:field.location_type',
                value: 'northstar.app:option.warehouse',
            },
        ],
    };
    const seen = [];
    const outcome = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: input }], seen), 'Give me a Warehouses tab on Locations with name then code, names from Z to A.', offered);
    strict_1.default.deepEqual(outcome, { status: 'parsed', patch: input });
    strict_1.default.match(seen[0].system, /location_list_code "Code" \(required title\)/u);
    strict_1.default.match(seen[0].system, /location_type "Type": northstar.app:option.warehouse "Warehouse"/u);
    strict_1.default.equal((0, index_js_1.applyCustomizationPatches)(definition, [outcome.patch]).status, 'applied');
});
(0, node_test_1.default)('the drafter binds a grouped Invoice balance from the generated report schema and refuses an unoffered source', async () => {
    const application = (0, index_js_2.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const options = (0, index_js_1.customizationTargets)(application);
    const list = options.reports.find((r) => r.source.queryId.endsWith(':query.customer_invoice_list'));
    const customer = 'northstar.app:field.customer_invoice_customer_party_id';
    const balance = 'northstar.app:field.customer_invoice_balance';
    const request = 'Make a Balance by customer report for Invoices, with currency totals and CSV.';
    const report = {
        listSurfaceId: list.source.listSurfaceId,
        label: 'Balance by customer',
        status: 'active',
        choices: {
            dimensions: [{ kind: 'direct', fieldId: customer }],
            filters: [],
            measures: [
                {
                    kind: 'inline',
                    measureId: 'northstar.app:measure.custom_balance',
                    label: 'Balance',
                    operator: { kind: 'sum', fieldId: balance },
                },
            ],
            outputs: [{ kind: 'table' }, { kind: 'csv' }],
        },
    };
    const seen = [];
    const result = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: { kind: 'addReportRevision', report } }], seen), request, options);
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'addReportRevision', JSON.stringify(result));
    strict_1.default.equal(result.patch.body.source.entityId, list.source.entityId);
    strict_1.default.deepEqual(result.patch.body.operands.map((f) => f.fieldId), [balance, 'northstar.app:field.customer_invoice_currency', customer].sort());
    const { describeDrafterKind } = await import('../../packages/customization/src/ai-draft-kinds.js');
    strict_1.default.ok(index_js_1.DRAFTING_TOOL.description.includes(describeDrafterKind('addReportRevision')));
    strict_1.default.match(seen[0].system, /"sum":true/u);
    const invalid = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            toolInput: {
                kind: 'addReportRevision',
                report: {
                    ...report,
                    listSurfaceId: 'northstar.app:surface.invented',
                },
            },
        },
    ]), request, options);
    strict_1.default.notEqual(invalid.status, 'parsed');
});
(0, node_test_1.default)('BOOKS-REPORT-1: the assistant drafts a report over an engine as the form saves it, from the sources and columns it is shown', async () => {
    const application = (0, index_js_2.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const options = (0, index_js_1.customizationTargets)(application);
    const over = options.sourceReports;
    const host = over.hosts[0];
    const { choices } = index_js_1.READY_SOURCE_REPORTS.find((r) => r.id === 'cash_flow');
    const draft = async (engine) => {
        const seen = [];
        const result = await (0, index_js_1.draftPatchFromRequest)(scripted([
            {
                toolInput: {
                    kind: 'addReportRevision',
                    report: {
                        listSurfaceId: host.source.listSurfaceId,
                        label: 'Where the money went',
                        status: 'active',
                        engine,
                    },
                },
            },
        ], seen), 'Make a cash flow statement.', options);
        return { result, seen };
    };
    const { result, seen } = await draft(choices);
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result));
    // The same member, but for the two IDs each new report gets of its own.
    const member = (patch) => ({
        ...patch,
        reportId: null,
        revisionId: null,
    });
    strict_1.default.deepEqual(member(result.patch), member((0, report_revision_js_1.draftSourceReport)(over, host.source.listSurfaceId, 'Where the money went', choices)));
    const { system } = seen[0];
    strict_1.default.ok(system.includes(host.source.listSurfaceId));
    // Every source a person can choose on the form, with each of its columns.
    strict_1.default.ok(over.sources.names.length > 7);
    for (const { sourceId } of over.sources.names)
        for (const { columnId } of over.sources.of(sourceId).columns)
            strict_1.default.ok(system.includes(columnId), `${sourceId} ${columnId}`);
    const invented = await draft({
        ...choices,
        sourceId: 'northstar.ledger:source.invented',
    });
    strict_1.default.notEqual(invented.result.status, 'parsed');
});
(0, node_test_1.default)('the drafter emits v2 reports and named measures from the generated schema: an aging report, a line report with distinct invoices, and a measure trial', async () => {
    const application = (0, index_js_2.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const options = (0, index_js_1.customizationTargets)(application);
    const invoices = options.reports.find((r) => r.source.queryId.endsWith(':query.customer_invoice_list'));
    const lines = options.reports.find((r) => r.source.queryId.endsWith(':query.customer_invoice_line_list'));
    const due = 'northstar.app:field.customer_invoice_due_date';
    const balance = 'northstar.app:field.customer_invoice_balance';
    const parent = lines.links.find((l) => l.parent).link.via;
    const draft = async (toolInput) => {
        const seen = [];
        const result = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput }], seen), 'Report it.', options);
        return { result, seen };
    };
    const aging = await draft({
        kind: 'addReportRevision',
        report: {
            listSurfaceId: invoices.source.listSurfaceId,
            label: 'Aging',
            status: 'active',
            choices: {
                dimensions: [
                    {
                        kind: 'age',
                        fieldId: due,
                        absentLabel: 'No due date',
                        bands: [
                            {
                                bandId: 'not_due',
                                label: 'Not yet due',
                                from: null,
                                through: -1,
                            },
                            { bandId: 'd0_30', label: '0–30', from: 0, through: 30 },
                            { bandId: 'd31', label: '31+', from: 31, through: null },
                        ],
                    },
                ],
                filters: [],
                measures: [
                    {
                        kind: 'inline',
                        measureId: 'northstar.app:measure.custom_balance',
                        label: 'Balance',
                        operator: { kind: 'sum', fieldId: balance },
                    },
                ],
                outputs: [{ kind: 'table' }],
            },
        },
    });
    strict_1.default.ok(aging.result.status === 'parsed' &&
        aging.result.patch.kind === 'addReportRevision', JSON.stringify(aging.result));
    strict_1.default.equal(aging.result.patch.version, 'report-revision/v2');
    // The prompt lists the offered links, grain and named measures it may bind.
    strict_1.default.ok(aging.seen[0].system.includes('"grain":"line"'));
    strict_1.default.ok(aging.seen[0].system.includes(JSON.stringify(parent)));
    const line = await draft({
        kind: 'addReportRevision',
        report: {
            listSurfaceId: lines.source.listSurfaceId,
            label: 'Lines by item',
            status: 'active',
            choices: {
                grain: 'line',
                dimensions: [
                    {
                        kind: 'direct',
                        fieldId: 'northstar.app:field.customer_invoice_line_item_id',
                    },
                ],
                filters: [],
                measures: [
                    {
                        kind: 'inline',
                        measureId: 'northstar.app:measure.custom_lines',
                        label: 'Lines',
                        operator: { kind: 'count' },
                    },
                    {
                        kind: 'inline',
                        measureId: 'northstar.app:measure.custom_invoices',
                        label: 'Invoices',
                        operator: { kind: 'distinctTargets', via: parent },
                    },
                ],
                outputs: [{ kind: 'table' }],
            },
        },
    });
    strict_1.default.equal(line.result.status, 'parsed', JSON.stringify(line.result));
    // Fan-out is refused before any patch exists.
    const fanOut = await draft({
        kind: 'addReportRevision',
        report: {
            listSurfaceId: lines.source.listSurfaceId,
            label: 'Balance per line',
            status: 'active',
            choices: {
                grain: 'line',
                dimensions: [
                    {
                        kind: 'direct',
                        fieldId: 'northstar.app:field.customer_invoice_line_item_id',
                    },
                ],
                filters: [],
                measures: [
                    {
                        kind: 'inline',
                        measureId: 'northstar.app:measure.custom_balance',
                        label: 'Balance',
                        operator: { kind: 'sum', fieldId: balance, via: parent },
                    },
                ],
                outputs: [{ kind: 'table' }],
            },
        },
    });
    strict_1.default.notEqual(fanOut.result.status, 'parsed');
    const measure = await draft({
        kind: 'addMeasureRevision',
        measure: {
            listSurfaceId: invoices.source.listSurfaceId,
            label: 'Invoiced amount',
            status: 'trial',
            operator: {
                kind: 'sum',
                fieldId: 'northstar.app:field.customer_invoice_total',
            },
        },
    });
    strict_1.default.ok(measure.result.status === 'parsed' &&
        measure.result.patch.kind === 'addMeasureRevision', JSON.stringify(measure.result));
    strict_1.default.equal(measure.result.patch.status, 'trial');
    const { describeDrafterKind } = await import('../../packages/customization/src/ai-draft-kinds.js');
    strict_1.default.ok(index_js_1.DRAFTING_TOOL.description.includes(describeDrafterKind('addMeasureRevision')));
});
(0, node_test_1.default)('LINE-ROWS-1: the drafter emits a line link, a line lifecycle, a line date-time and an add-only lifecycle extension', async () => {
    const job = 'northstar.app:entity.custom_job';
    const lines = `${job}_lines`;
    const module = {
        kind: 'changeSet',
        patches: [
            { ...equipment },
            {
                kind: 'addRecordType',
                label: 'Job',
                fields: [{ label: 'Name', type: 'text' }],
            },
            {
                kind: 'addLineTable',
                entity: job,
                label: 'Tasks',
                fields: [{ label: 'Description', type: 'text' }],
            },
            {
                kind: 'addLink',
                entity: lines,
                label: 'Equipment',
                target: 'northstar.app:entity.custom_equipment',
                required: true,
            },
            {
                kind: 'declareLifecycle',
                entity: lines,
                initial: 'Booked',
                states: [{ label: 'Booked' }, { label: 'Out' }],
                transitions: [{ label: 'Deliver', from: 'Booked', to: 'Out' }],
            },
            {
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: { kind: 'tenantRecordType', recordTypeId: lines },
                fieldId: 'northstar.app:field.custom_job_lines_starts_at',
                label: 'Starts at',
                required: false,
                zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            },
        ],
    };
    const drafted = await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: module }]), 'Jobs with task lines; each line names its equipment, goes out on its own and has its own start time', targets);
    strict_1.default.equal(drafted.status, 'parsed', JSON.stringify(drafted));
    const extension = {
        kind: 'extendLifecycle',
        entity: 'northstar.app:entity.custom_equipment',
        states: [{ label: 'Soft down', role: 'attention' }],
        transitions: [
            { label: 'Flag soft down', from: 'In service', to: 'Soft down' },
        ],
    };
    strict_1.default.deepEqual(await (0, index_js_1.draftPatchFromRequest)(scripted([{ toolInput: extension }]), 'Add a Soft down status to equipment', targets), { patch: extension, status: 'parsed' });
    // The tool states the new member to the model, generated from its schema.
    strict_1.default.match(index_js_1.DRAFTING_TOOL.description, /extendLifecycle/u);
    strict_1.default.match(index_js_1.DRAFTING_TOOL.description, /_lines/u);
});
