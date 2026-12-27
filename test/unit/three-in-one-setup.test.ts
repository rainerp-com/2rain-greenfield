/**
 * THREE-IN-ONE-1: the configuration of the one company that sells, repairs
 * and rents is data over existing change kinds, and it says what the
 * PostgreSQL journeys rely on. They run it; this file reads it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CUSTOMIZATION_MEMBER_SCHEMAS,
  recordCostJournal,
  staffRoleChoices,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  APPROVER_ROLE,
  CLERK_ROLE,
  composeThreeInOne,
  COST_STEPS,
  STEPS,
  TECHNICIAN_ROLE,
  TYPES,
} from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const { authored, base, changes } = composeThreeInOne();
const NS = 'northstar.app';
const list = (of: Row, key: string) => of[key] as Row[];
const target = (value: unknown) => (value as Row | undefined)?.targetId;
const members = (patch: CustomizationPatch) =>
  patch.kind === 'changeSet' ? patch.patches : [patch];

test('every step is an existing change kind, drafted in order, and none is skipped', () => {
  assert.deepEqual(
    changes.map((change) => change.name),
    STEPS.map((step) => step.name),
  );
  for (const { name, patch } of changes)
    for (const member of members(patch))
      assert.ok(
        member.kind in CUSTOMIZATION_MEMBER_SCHEMAS,
        `${name} uses ${member.kind}, which is no change kind`,
      );
});

test('the shipped record types keep their fields and moves; the company works on its own types', () => {
  const shipped = new Set(list(base, 'entities').map((e) => e.entityId));
  const own = list(authored, 'entities').filter(
    (e) => !shipped.has(e.entityId),
  );
  // CREDIT-PART-1 adds a credit with lines, its use, and a refund and its use.
  assert.equal(own.length, 34);
  assert.ok(own.every((e) => String(e.entityId).includes(':entity.custom_')));
  // No order, invoice or bill of the platform is linked to.
  const builtIn = new Set(
    list(authored, 'relations')
      .filter((r) => String(target(r.sourceEntity)).includes(':entity.custom_'))
      .map((r) => String(target(r.targetEntity)))
      .filter((id) => !id.includes(':entity.custom_')),
  );
  assert.deepEqual([...builtIn].sort(), [
    `${NS}:entity.item`,
    `${NS}:entity.location`,
    `${NS}:entity.party`,
  ]);
});

test('sales, jobs and rentals bill onto one customer invoice type', () => {
  const invoice = `${NS}:entity.${TYPES.invoice}`;
  const billing = members({
    kind: 'changeSet',
    patches: changes.flatMap(({ patch }) => members(patch)),
  } as CustomizationPatch) as unknown as Row[];
  const buttons = billing.filter((m) => m.kind === 'declareDocumentGeneration');
  assert.deepEqual(
    buttons.map((button) => button.label),
    ['Bill lines', 'Bill lines', 'Bill time'],
    'orders bill their lines, jobs their lines and their clocked time',
  );
  for (const button of buttons)
    assert.ok(JSON.stringify(button).includes(invoice));
  const rules = billing.filter((m) => m.kind === 'bindRatePlan');
  assert.deepEqual(
    rules.map((rule) => (rule.drafts as Row).documentType),
    [invoice, invoice],
  );
  assert.equal(
    billing.filter((m) => m.kind === 'declareLineStock').length,
    2,
    'sales and jobs take from the same stock',
  );
});

const roles = list(authored, 'staffRoles');
const heldBy = (name: string) => {
  const role = roles.find((one) => one.label === name);
  assert.ok(role, `there is no role ${name}`);
  return role.applicationPermissions as string[];
};

test('the technician reads the company’s own goods receipts for the cost of a part, and holds nothing on bills, customer money, prices or approvals', () => {
  const held = heldBy(TECHNICIAN_ROLE.name);
  // The six built-in reads it once named (receipts, orders, bills and their
  // lines) became the company's own two: goods receipts and their lines.
  assert.equal(held.length, TECHNICIAN_ROLE.permissions.length - 6 + 2);
  assert.ok(held.some((id) => id.includes('custom_jobs_clock')));
  // Confirming a slip at cost checks these inputs, so the role reads them.
  assert.deepEqual(
    held.filter((id) => id.includes('goods_receipt')),
    [
      `${NS}:permission.custom_goods_receipts_lines_read`,
      `${NS}:permission.custom_goods_receipts_read`,
    ],
  );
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
    assert.deepEqual(
      held.filter((id) => id.includes(word)),
      [],
    );
});

test('the clerk holds exactly the approver’s permissions, and only the approver is named', () => {
  assert.deepEqual(
    [...heldBy(CLERK_ROLE.name)].sort(),
    [...heldBy(APPROVER_ROLE.name)].sort(),
  );
});

test('one price rule holds the hour, day, week and month prices', () => {
  const plan = changes
    .flatMap(({ patch }) => members(patch) as unknown as Row[])
    .find((m) => m.kind === 'addRatePlanVersion')?.ratePlan as Row;
  assert.deepEqual(
    (plan.slots as Row[]).map((slot) => slot.id),
    ['hour', 'day', 'week', 'month'],
  );
});

test('gap R5: rentals and units collect cost beside the jobs, and no type loses its place', () => {
  assert.ok(recordCostJournal(base), 'the shipped application offers it');
  assert.deepEqual(authored.costObjects, [
    { entityId: `${NS}:entity.${TYPES.job}` },
  ]);
  const more = composeThreeInOne(COST_STEPS).authored;
  assert.deepEqual(
    (more.costObjects as Row[]).map((type) => type.entityId),
    [TYPES.job, TYPES.rental, TYPES.unit].map((type) => `${NS}:entity.${type}`),
  );
  // A rental always names its unit, so none is missing from the unit's page.
  assert.equal(
    list(more, 'relations').find(
      (r) => r.relationId === `${NS}:relation.${TYPES.rental}_rented_unit`,
    )?.required,
    true,
  );
  // Left out of the usual steps: the approval of the quote with the two roles
  // that hold the right to give it, and what no such journey presses.
  assert.deepEqual(
    STEPS.map((step) => step.name).filter(
      (name) => !COST_STEPS.some((step) => step.name === name),
    ),
    [
      'Credit notes',
      'Credit refunds',
      'Billing rates per person',
      'Jobs bill their clocked time',
      'Staff role Rental approver',
      'Staff role Rental clerk',
      'The named role approves a rental quote',
    ],
  );
  // The manual journal still names the type it named.
  const journal = (of: Row) =>
    list(of, 'operations').filter(
      (o) => (o.documentPosting as Row | undefined)?.costObject,
    );
  assert.equal(journal(more).length, 1);
  assert.deepEqual(journal(more), journal(authored));
});

test('BOOKING-EDGES-1 (C1): no two boxes of the role screen read the same', () => {
  const definition = normalizeApplicationPackage(
    structuredClone(composeThreeInOne().authored) as never,
  );
  const offered = staffRoleChoices(
    definition as never,
    new Set(definition.permissions.map((p) => String(p.permissionId))),
  );
  const words = offered.map((one) => one.label);
  assert.deepEqual(
    words.filter((one, index) => words.indexOf(one) !== index),
    [],
    'two boxes of the role screen read the same',
  );
  const named = (local: string) =>
    offered.find((one) => one.permissionId.endsWith(`:permission.${local}`))
      ?.label;
  assert.equal(
    named('custom_rental_orders_read'),
    'Rental orders read (Rental orders)',
  );
  assert.equal(
    named('custom_rental_orders_time_rates_billing_quote'),
    'Rental orders read (Rental orders), charge of Time rates',
  );
  assert.equal(
    named('custom_jobs_customer_invoices_generate'),
    'Customer invoices create (Customer invoices): Bill lines, on Jobs',
  );
  // None falls back to the ID, which is only the last resort.
  assert.ok(words.every((one) => !one.includes(':permission.')));
});
