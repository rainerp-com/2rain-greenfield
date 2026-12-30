"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generatedProof = generatedProof;
exports.installProof = installProof;
// The eval seed fixes the names and values. Both revisions receive the same
// declarations and prompts. Production code has no dependency on this module.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const catalog_js_1 = require("../../packages/operations-agent/src/catalog.js");
const agent_world_js_1 = require("./agent-world.js");
const arrange_js_1 = require("./arrange.js");
const dev_tasks_js_1 = require("./dev-tasks.js");
const shapes = ['record', 'link', 'lines', 'status'];
const nouns = [
    ['Badge desk', 'Access desk', 'Dispatch desk'],
    ['Asset tag', 'Stock tag', 'Service tag'],
    ['Packing sheet', 'Handover sheet', 'Delivery sheet'],
    ['Site permit', 'Travel permit', 'Workshop permit'],
];
function taskFor(journey, id, shape, group) {
    const query = (0, arrange_js_1.q)(`${journey.entity}_list`);
    return {
        id,
        shape,
        group,
        kind: group === 'generated' ? 'customized' : 'write',
        actor: 'manager',
        expectedOperation: (0, arrange_js_1.op)(journey.operation),
        title: `${group} ${shape}: ${journey.label}`,
        async arrange(world) {
            const context = await journey.prepare(world);
            return {
                ...context,
                beforeIds: (await (0, dev_tasks_js_1.listRows)(world, query)).map((r) => r.recordId),
            };
        },
        request: () => journey.request,
        ...(journey.screen
            ? {
                screen: (context) => ({
                    surfaceId: `${agent_world_js_1.NS}:surface.${journey.screen}_detail`,
                    recordId: String(context.parent),
                }),
            }
            : {}),
        async check(world, context) {
            if (journey.transition) {
                const effect = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => (0, catalog_js_1.pinnedCatalog)(view).operation(journey.operation)?.effect);
                strict_1.default.ok(effect?.kind === 'transitionStateEffect');
                const record = await (0, dev_tasks_js_1.readRecord)(world, journey.entity, String(context.parent));
                const pass = record.values[effect.stateFieldId] === effect.toStateId;
                return {
                    pass,
                    reason: pass
                        ? 'declared target state observed on the named record'
                        : 'target state missing',
                };
            }
            const scope = journey.scope;
            const filter = scope
                ? {
                    [scope.kind]: {
                        relationId: (0, arrange_js_1.rel)(scope.relation),
                        recordId: scope.target ?? String(context.parent),
                    },
                }
                : {};
            const rows = (await (0, dev_tasks_js_1.listRows)(world, query, filter)).filter((row) => !context.beforeIds.includes(row.recordId));
            const pass = rows.length === 1 &&
                Object.entries(journey.values).every(([field, value]) => {
                    const observed = rows[0].values[(0, arrange_js_1.f)(`${journey.entity}_${field}`)];
                    return (observed === value ||
                        (typeof observed === 'string' &&
                            /^-?\d+\.\d+$/u.test(observed) &&
                            Number(observed) === Number(value)));
                });
            return {
                pass,
                reason: pass
                    ? 'one new matching row with the declared values and ownership'
                    : 'row count, values or ownership differ',
            };
        },
    };
}
function generatedProof(seed) {
    const hash = (0, node_crypto_1.createHash)('sha256').update(seed).digest();
    const code = `EVAL-${hash.subarray(0, 3).toString('hex').toUpperCase()}`;
    const tasks = [];
    const changes = [];
    const noParent = async () => ({});
    const draftOrder = async (world) => ({
        parent: (await (0, arrange_js_1.purchaseOrder)(world, (0, arrange_js_1.ids)().cascade, [], false)).recordId,
    });
    for (const [i, shape] of shapes.entries()) {
        const members = [];
        const labels = nouns[i];
        const label = labels[hash[i] % labels.length];
        const entity = (0, index_js_1.recordTypeEntityId)(agent_world_js_1.NS, label);
        const local = (0, catalog_js_1.localName)(entity);
        const fields = [
            { label: 'Name', type: 'text' },
            ...(shape === 'record'
                ? [{ label: 'Code', type: 'text', required: true }]
                : []),
        ];
        members.push({
            kind: 'addRecordType',
            label,
            companyOwnership: shape === 'record' ? 'tenantShared' : 'entityOwned',
            fields,
        });
        const makeParent = async (world) => ({
            parent: (await world.create(local, { name: code })).recordId,
        });
        let generated;
        let control;
        switch (shape) {
            case 'record':
                generated = {
                    label,
                    entity: local,
                    operation: `${local}_create`,
                    prepare: noParent,
                    request: `Create a ${label} with ${fields[0].label} Pine Ridge and ${fields[1].label} ${code}.`,
                    values: { name: 'Pine Ridge', code },
                };
                control = {
                    label: 'Store location',
                    entity: 'location',
                    operation: 'location_create',
                    prepare: noParent,
                    request: `Create a store location with name Pine Ridge and code ${code}.`,
                    values: { name: 'Pine Ridge', code, type: `${agent_world_js_1.NS}:option.store` },
                };
                break;
            case 'link': {
                const link = {
                    kind: 'addLink',
                    entity,
                    label: 'Item',
                    target: `${agent_world_js_1.NS}:entity.item`,
                };
                members.push(link);
                generated = {
                    label,
                    entity: local,
                    operation: `${local}_create`,
                    prepare: noParent,
                    request: `Create a ${label} named ${code} linked to ${arrange_js_1.NAMES.notebook} as its ${link.label}.`,
                    values: { name: code },
                    scope: {
                        kind: 'referenceScope',
                        relation: `${local}_${(0, index_js_1.slug)(link.label)}`,
                        target: (0, arrange_js_1.ids)().notebook,
                    },
                };
                control = {
                    label: 'Item alias',
                    entity: 'item_alias',
                    operation: 'item_alias_create',
                    prepare: noParent,
                    request: `Create an alternate SKU alias with value ${code} for the item ${arrange_js_1.NAMES.notebook}.`,
                    values: {
                        value: code,
                        kind: `${agent_world_js_1.NS}:option.item_alias_kind_alternate_sku`,
                    },
                    scope: {
                        kind: 'parentScope',
                        relation: 'item_alias_item',
                        target: (0, arrange_js_1.ids)().notebook,
                    },
                };
                break;
            }
            case 'lines': {
                const line = {
                    kind: 'addLineTable',
                    entity,
                    label: 'Entries',
                    fields: [
                        { label: 'Description', type: 'text', required: true },
                        { label: 'Quantity', type: 'number', required: true },
                    ],
                };
                members.push(line);
                generated = {
                    label,
                    entity: `${local}_lines`,
                    operation: `${local}_lines_create`,
                    prepare: makeParent,
                    request: `Add line 1 to this ${label}'s ${line.label}: ${line.fields[0].label} ${code}, ${line.fields[1].label} 3.`,
                    values: { line_number: '1', description: code, quantity: '3' },
                    scope: { kind: 'parentScope', relation: `${local}_lines_parent` },
                    screen: local,
                };
                control = {
                    label: 'Purchase order',
                    entity: 'purchase_order_line',
                    operation: 'purchase_order_line_create',
                    prepare: draftOrder,
                    request: `Add line 1 to this purchase order for 3 ${arrange_js_1.NAMES.notebook} at CAD 12 each.`,
                    values: {
                        line_number: '1',
                        item_id: (0, arrange_js_1.ids)().notebook,
                        ordered_quantity: '3',
                        unit_price: '12',
                    },
                    scope: { kind: 'parentScope', relation: 'purchase_order_line_order' },
                    screen: 'purchase_order',
                };
                break;
            }
            case 'status': {
                const transition = { label: 'Close', from: 'Open', to: 'Closed' };
                members.push({
                    kind: 'declareLifecycle',
                    entity,
                    initial: transition.from,
                    states: [
                        { label: transition.from, role: 'inProgress' },
                        { label: transition.to, role: 'success' },
                    ],
                    transitions: [transition],
                });
                generated = {
                    label,
                    entity: local,
                    operation: `${local}_action_${(0, index_js_1.slug)(transition.label)}`,
                    prepare: makeParent,
                    request: `${transition.label} this ${label}.`,
                    values: {},
                    screen: local,
                    transition: true,
                };
                control = {
                    label: 'Purchase order',
                    entity: 'purchase_order',
                    operation: 'purchase_order_draft_cancel',
                    prepare: draftOrder,
                    request: 'Cancel this draft purchase order.',
                    values: {},
                    screen: 'purchase_order',
                    transition: true,
                };
                break;
            }
        }
        // Alternate which group is first, including which group sees a cold prompt.
        const pair = [
            taskFor(control, 200 + 2 * i, shape, 'first-party'),
            taskFor(generated, 201 + 2 * i, shape, 'generated'),
        ];
        tasks.push(...(i % 2 ? pair.reverse() : pair));
        const parsed = (0, index_js_1.parseCustomizationPatch)(members.length === 1
            ? members[0]
            : { kind: 'changeSet', patches: members });
        strict_1.default.equal(parsed.status, 'parsed');
        changes.push(parsed.patch);
    }
    return { tasks, changes };
}
async function installProof(world, changes) {
    const opened = await (0, composition_root_js_1.openCustomizeService)({
        databaseUrl: world.databaseUrl,
        tenantSlug: world.tenantSlug,
    });
    try {
        for (const change of changes) {
            const draft = await opened.service.draft(change, 'declarativeEditor');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft.status === 'drafted' ? null : draft));
            await opened.service.approve(draft.patchId);
            const result = await opened.service.activate(draft.patchId);
            strict_1.default.equal(result.status, 'activated');
            strict_1.default.equal(result.releaseId, draft.releaseId);
        }
    }
    finally {
        await opened.close();
    }
}
