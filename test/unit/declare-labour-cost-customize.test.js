"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LABOUR-COST-2: "Pay rates and labour cost" in Customize. The member writes
 * two permissions given by name only, the Add a pay rate operation (the time
 * capability's `setRate`) and its Task on the record page; it is refused off
 * a cost object with time entries; the compiler refuses a rate permission
 * any role with all permissions would hold; and the builder form and the
 * scripted AI drafter propose the same member through one schema.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const labour_cost_fixture_js_1 = require("../helpers/labour-cost-fixture.js");
const time_clock_fixture_js_1 = require("../helpers/time-clock-fixture.js");
const base = (0, labour_cost_fixture_js_1.readApp)();
const apply = (chain) => customization.applyCustomizationPatches(base, chain);
const refusedWith = (chain) => {
    const result = apply(chain);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    return result;
};
const rows = (a, key) => (a[key] ?? []);
(0, node_test_1.default)('declareLabourCost writes two by-name permissions, the rate operation and its Task', () => {
    const authored = (0, labour_cost_fixture_js_1.labourCostAuthored)(base);
    const permissions = rows(authored, 'permissions');
    for (const [id, label, action] of [
        [labour_cost_fixture_js_1.RATE_READ, 'See Repair order pay rates', 'read'],
        [labour_cost_fixture_js_1.RATE_ADD, 'Add Repair order pay rates', 'update'],
    ]) {
        const p = permissions.find((row) => row.permissionId === id);
        strict_1.default.equal(p?.label, label);
        strict_1.default.equal(p?.action, action);
        strict_1.default.equal(p?.byNameOnly, true, id + ' is given by name only');
    }
    const op = rows(authored, 'operations').find((row) => row.operationId === labour_cost_fixture_js_1.SET_RATE);
    strict_1.default.deepEqual(op.timeClock, {
        bindingVersion: 'time.entry/v1',
        operation: 'setRate',
        blockId: 'northstar.app:time.custom_repair_order',
        entityId: time_clock_fixture_js_1.repairOrderId,
        recordReadPermission: 'northstar.app:permission.custom_repair_order_read',
        rateReadPermission: labour_cost_fixture_js_1.RATE_READ,
        workerEntityId: labour_cost_fixture_js_1.PARTY,
    });
    strict_1.default.equal(op.permission.targetId, labour_cost_fixture_js_1.RATE_ADD);
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal((0, index_js_1.timeClockDeclarationProblem)(definition), null);
    strict_1.default.deepEqual((0, index_js_1.labourRateRead)(definition, time_clock_fixture_js_1.repairOrderId), {
        blockId: 'northstar.app:time.custom_repair_order',
        operationId: labour_cost_fixture_js_1.SET_RATE,
        rateReadPermission: labour_cost_fixture_js_1.RATE_READ,
        workerEntityId: labour_cost_fixture_js_1.PARTY,
    });
    strict_1.default.equal((0, index_js_1.labourRateRead)(definition, time_clock_fixture_js_1.deliveryId), null);
    strict_1.default.deepEqual([...(0, index_js_1.payRatePermissionIds)(definition)].sort(), [
        labour_cost_fixture_js_1.RATE_READ,
        labour_cost_fixture_js_1.RATE_ADD,
    ]);
});
(0, node_test_1.default)('no role with all permissions holds a pay-rate permission', async () => {
    const model = await import('../../packages/canonical-model/src/permission-by-name.js');
    const authored = (0, labour_cost_fixture_js_1.labourCostAuthored)(base);
    const marked = model.byNameOnlyPermissions(authored);
    for (const id of [labour_cost_fixture_js_1.RATE_READ, labour_cost_fixture_js_1.RATE_ADD]) {
        strict_1.default.ok(marked.has(id), id);
        strict_1.default.equal(model.selectionHolds('all', id, marked), false, 'a role with all permissions holds ' + id);
        strict_1.default.equal(model.selectionHolds([id], id, marked), true, id);
    }
});
(0, node_test_1.default)('pay rates leave the record type as it was, and marking it leaves them by name', () => {
    const authored = (0, labour_cost_fixture_js_1.labourCostAuthored)(base);
    const others = rows(authored, 'permissions').filter((p) => p.resource?.targetId === time_clock_fixture_js_1.repairOrderId &&
        p.permissionId !== labour_cost_fixture_js_1.RATE_READ &&
        p.permissionId !== labour_cost_fixture_js_1.RATE_ADD);
    strict_1.default.ok(others.length >= 4);
    for (const p of others)
        strict_1.default.equal(p.byNameOnly, undefined, String(p.permissionId));
    const read = 'northstar.app:permission.custom_repair_order_read';
    const mark = (m) => customization.CustomizationPatchSchema.parse({
        kind: 'declarePermissionByName',
        permission: read,
        mark: m,
    });
    for (const chain of [[mark('byName')]]) {
        const after = (0, labour_cost_fixture_js_1.labourCostAuthored)(base, [
            ...(0, labour_cost_fixture_js_1.labourCostChain)(base),
            ...chain,
        ]);
        for (const id of [labour_cost_fixture_js_1.RATE_READ, labour_cost_fixture_js_1.RATE_ADD])
            strict_1.default.equal(rows(after, 'permissions').find((p) => p.permissionId === id)
                ?.byNameOnly, true, id);
        strict_1.default.equal((0, index_js_1.timeClockDeclarationProblem)((0, index_js_1.normalizeApplicationPackage)(after)), null);
    }
});
(0, node_test_1.default)('the compiler refuses pay rates whose read any full role would hold', () => {
    const authored = (0, labour_cost_fixture_js_1.labourCostAuthored)(base);
    for (const id of [labour_cost_fixture_js_1.RATE_READ, labour_cost_fixture_js_1.RATE_ADD]) {
        const copy = structuredClone(authored);
        delete rows(copy, 'permissions').find((p) => p.permissionId === id)
            .byNameOnly;
        const problem = (0, index_js_1.timeClockDeclarationProblem)((0, index_js_1.normalizeApplicationPackage)(copy));
        strict_1.default.equal(problem?.rule, 'Pay rates need one Add a pay rate on a record type with time entries, under add and read permissions given by name only.', 'the compiler refuses a pay-rate permission a full role would hold: ' +
            id);
    }
});
(0, node_test_1.default)('declareLabourCost is refused off a cost object with time entries, and twice', () => {
    const clock = (0, time_clock_fixture_js_1.timeClockChain)(base);
    // Time entries but not a cost object.
    strict_1.default.equal(refusedWith([...clock, (0, labour_cost_fixture_js_1.labourCostMember)()]).code, 'CUSTOMIZE_LABOUR_COST_INVALID');
    // A cost object without time entries (Delivery has time; a fresh type has none).
    const plain = customization.CustomizationPatchSchema.parse({
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    strict_1.default.equal(refusedWith([
        plain,
        customization.CustomizationPatchSchema.parse({
            kind: 'declareLabourCost',
            entity: 'northstar.app:entity.custom_visit',
            worker: labour_cost_fixture_js_1.PARTY,
        }),
    ]).code, 'CUSTOMIZE_LABOUR_COST_INVALID');
    // Declared twice.
    strict_1.default.equal(refusedWith([...(0, labour_cost_fixture_js_1.labourCostChain)(base), (0, labour_cost_fixture_js_1.labourCostMember)()]).code, 'CUSTOMIZE_LABOUR_COST_INVALID');
    // A record type no sign-in is linked to: its rates would match no entry.
    strict_1.default.equal(refusedWith([
        ...clock,
        (0, labour_cost_fixture_js_1.costObjectMember)(),
        (0, labour_cost_fixture_js_1.labourCostMember)('northstar.app:entity.item'),
    ]).message, 'Choose the record type sign-ins are linked to as workers. (northstar.app:entity.item)');
    // A person type that is not a record type.
    strict_1.default.equal(refusedWith([
        ...clock,
        (0, labour_cost_fixture_js_1.costObjectMember)(),
        (0, labour_cost_fixture_js_1.labourCostMember)('northstar.app:entity.no_such_type'),
    ]).code, 'CUSTOMIZE_LABOUR_COST_INVALID');
});
(0, node_test_1.default)('declareLabourCost: the builder form and the AI drafter propose the same member', async () => {
    const prior = [...(0, time_clock_fixture_js_1.timeClockChain)(base), (0, labour_cost_fixture_js_1.costObjectMember)()];
    const before = apply(prior);
    strict_1.default.equal(before.status, 'applied');
    const definition = (0, index_js_1.normalizeApplicationPackage)(before.authored);
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.labourCostKind, targets);
    const offer = offers.find((o) => o.entityId === time_clock_fixture_js_1.repairOrderId);
    strict_1.default.ok(offer, 'the builder offers Repair order');
    strict_1.default.deepEqual(offer.people.map((p) => p.entityId), [labour_cost_fixture_js_1.PARTY], 'people are the record type sign-ins are linked to');
    strict_1.default.ok(!offers.some((o) => o.entityId === time_clock_fixture_js_1.deliveryId), 'Delivery is not a cost object, so it is not offered');
    const input = customization.changeKindFormInput(index_js_2.labourCostKind, offer, {
        worker: labour_cost_fixture_js_1.PARTY,
    });
    strict_1.default.deepEqual(input, {
        kind: 'declareLabourCost',
        entity: time_clock_fixture_js_1.repairOrderId,
        worker: labour_cost_fixture_js_1.PARTY,
        // MADE-COST-1: nothing ticked, so every rate names a person, as before.
        by: [],
    });
    const [built] = customization.changeKindMembers(index_js_2.labourCostKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareLabourCost'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-labour-cost',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Value the time on repair orders at pay rates only some people may see', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
    strict_1.default.equal(apply([...prior, built]).status, 'applied');
});
