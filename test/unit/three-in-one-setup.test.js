"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * THREE-IN-ONE-1: the configuration of the one company that sells, repairs
 * and rents is data over existing change kinds, and it says what the
 * PostgreSQL journeys rely on. They run it; this file reads it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const { authored, base, changes } = (0, three_in_one_setup_js_1.composeThreeInOne)();
const NS = 'northstar.app';
const list = (of, key) => of[key];
const target = (value) => value?.targetId;
const members = (patch) => patch.kind === 'changeSet' ? patch.patches : [patch];
(0, node_test_1.default)('every step is an existing change kind, drafted in order, and none is skipped', () => {
    strict_1.default.deepEqual(changes.map((change) => change.name), three_in_one_setup_js_1.STEPS.map((step) => step.name));
    for (const { name, patch } of changes)
        for (const member of members(patch))
            strict_1.default.ok(member.kind in index_js_2.CUSTOMIZATION_MEMBER_SCHEMAS, `${name} uses ${member.kind}, which is no change kind`);
});
(0, node_test_1.default)('the shipped record types keep their fields and moves; the company works on its own types', () => {
    const shipped = new Set(list(base, 'entities').map((e) => e.entityId));
    const own = list(authored, 'entities').filter((e) => !shipped.has(e.entityId));
    // CREDIT-PART-1 adds a credit with lines, its use, and a refund and its use.
    strict_1.default.equal(own.length, 34);
    strict_1.default.ok(own.every((e) => String(e.entityId).includes(':entity.custom_')));
    // No order, invoice or bill of the platform is linked to.
    const builtIn = new Set(list(authored, 'relations')
        .filter((r) => String(target(r.sourceEntity)).includes(':entity.custom_'))
        .map((r) => String(target(r.targetEntity)))
        .filter((id) => !id.includes(':entity.custom_')));
    strict_1.default.deepEqual([...builtIn].sort(), [
        `${NS}:entity.item`,
        `${NS}:entity.location`,
        `${NS}:entity.party`,
    ]);
});
(0, node_test_1.default)('sales, jobs and rentals bill onto one customer invoice type', () => {
    const invoice = `${NS}:entity.${three_in_one_setup_js_1.TYPES.invoice}`;
    const billing = members({
        kind: 'changeSet',
        patches: changes.flatMap(({ patch }) => members(patch)),
    });
    const buttons = billing.filter((m) => m.kind === 'declareDocumentGeneration');
    strict_1.default.deepEqual(buttons.map((button) => button.label), ['Bill lines', 'Bill lines', 'Bill time'], 'orders bill their lines, jobs their lines and their clocked time');
    for (const button of buttons)
        strict_1.default.ok(JSON.stringify(button).includes(invoice));
    const rules = billing.filter((m) => m.kind === 'bindRatePlan');
    strict_1.default.deepEqual(rules.map((rule) => rule.drafts.documentType), [invoice, invoice]);
    strict_1.default.equal(billing.filter((m) => m.kind === 'declareLineStock').length, 2, 'sales and jobs take from the same stock');
});
const roles = list(authored, 'staffRoles');
const heldBy = (name) => {
    const role = roles.find((one) => one.label === name);
    strict_1.default.ok(role, `there is no role ${name}`);
    return role.applicationPermissions;
};
(0, node_test_1.default)('the technician reads the company’s own goods receipts for the cost of a part, and holds nothing on bills, customer money, prices or approvals', () => {
    const held = heldBy(three_in_one_setup_js_1.TECHNICIAN_ROLE.name);
    // The six built-in reads it once named (receipts, orders, bills and their
    // lines) became the company's own two: goods receipts and their lines.
    strict_1.default.equal(held.length, three_in_one_setup_js_1.TECHNICIAN_ROLE.permissions.length - 6 + 2);
    strict_1.default.ok(held.some((id) => id.includes('custom_jobs_clock')));
    // Confirming a slip at cost checks these inputs, so the role reads them.
    strict_1.default.deepEqual(held.filter((id) => id.includes('goods_receipt')), [
        `${NS}:permission.custom_goods_receipts_lines_read`,
        `${NS}:permission.custom_goods_receipts_read`,
    ]);
    for (const word of [
        'bill',
        'invoices',
        'payments',
        'refunds',
        'deposits',
        'pay_rates',
        'approve',
        'books',
    ])
        strict_1.default.deepEqual(held.filter((id) => id.includes(word)), []);
});
(0, node_test_1.default)('the clerk holds exactly the approver’s permissions, and only the approver is named', () => {
    strict_1.default.deepEqual([...heldBy(three_in_one_setup_js_1.CLERK_ROLE.name)].sort(), [...heldBy(three_in_one_setup_js_1.APPROVER_ROLE.name)].sort());
});
(0, node_test_1.default)('one price rule holds the hour, day, week and month prices', () => {
    const plan = changes
        .flatMap(({ patch }) => members(patch))
        .find((m) => m.kind === 'addRatePlanVersion')?.ratePlan;
    strict_1.default.deepEqual(plan.slots.map((slot) => slot.id), ['hour', 'day', 'week', 'month']);
});
(0, node_test_1.default)('gap R5: rentals and units collect cost beside the jobs, and no type loses its place', () => {
    strict_1.default.ok((0, index_js_2.recordCostJournal)(base), 'the shipped application offers it');
    strict_1.default.deepEqual(authored.costObjects, [
        { entityId: `${NS}:entity.${three_in_one_setup_js_1.TYPES.job}` },
    ]);
    const more = (0, three_in_one_setup_js_1.composeThreeInOne)(three_in_one_setup_js_1.COST_STEPS).authored;
    strict_1.default.deepEqual(more.costObjects.map((type) => type.entityId), [three_in_one_setup_js_1.TYPES.job, three_in_one_setup_js_1.TYPES.rental, three_in_one_setup_js_1.TYPES.unit].map((type) => `${NS}:entity.${type}`));
    // A rental always names its unit, so none is missing from the unit's page.
    strict_1.default.equal(list(more, 'relations').find((r) => r.relationId === `${NS}:relation.${three_in_one_setup_js_1.TYPES.rental}_rented_unit`)?.required, true);
    // Left out of the usual steps: the approval of the quote with the two roles
    // that hold the right to give it, and what no such journey presses.
    strict_1.default.deepEqual(three_in_one_setup_js_1.STEPS.map((step) => step.name).filter((name) => !three_in_one_setup_js_1.COST_STEPS.some((step) => step.name === name)), [
        'Credit notes',
        'Credit refunds',
        'Billing rates per person',
        'Jobs bill their clocked time',
        'Staff role Rental approver',
        'Staff role Rental clerk',
        'The named role approves a rental quote',
    ]);
    // The manual journal still names the type it named.
    const journal = (of) => list(of, 'operations').filter((o) => o.documentPosting?.costObject);
    strict_1.default.equal(journal(more).length, 1);
    strict_1.default.deepEqual(journal(more), journal(authored));
});
(0, node_test_1.default)('BOOKING-EDGES-1 (C1): no two boxes of the role screen read the same', () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(structuredClone((0, three_in_one_setup_js_1.composeThreeInOne)().authored));
    const offered = (0, index_js_2.staffRoleChoices)(definition, new Set(definition.permissions.map((p) => String(p.permissionId))));
    const words = offered.map((one) => one.label);
    strict_1.default.deepEqual(words.filter((one, index) => words.indexOf(one) !== index), [], 'two boxes of the role screen read the same');
    const named = (local) => offered.find((one) => one.permissionId.endsWith(`:permission.${local}`))
        ?.label;
    strict_1.default.equal(named('custom_rental_orders_read'), 'Rental orders read (Rental orders)');
    strict_1.default.equal(named('custom_rental_orders_time_rates_billing_quote'), 'Rental orders read (Rental orders), charge of Time rates');
    strict_1.default.equal(named('custom_jobs_customer_invoices_generate'), 'Customer invoices create (Customer invoices): Bill lines, on Jobs');
    // None falls back to the ID, which is only the last resort.
    strict_1.default.ok(words.every((one) => !one.includes(':permission.')));
});
