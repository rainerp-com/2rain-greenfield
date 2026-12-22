/**
 * THREE-IN-ONE-1: the configuration of the one company that sells, repairs
 * and rents is data over existing change kinds, and it says what the three
 * PostgreSQL journeys rely on. They run it; this file reads it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CUSTOMIZATION_MEMBER_SCHEMAS,
  recordCostJournal,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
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
  assert.equal(own.length, 28);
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
  assert.equal(buttons.length, 2);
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

test('the technician holds no permission on money, prices or approvals', () => {
  const technician = (
    (authored.staffRoles as Row | undefined)?.roles as Row[] | undefined
  )?.find((role) => role.label === TECHNICIAN_ROLE.name);
  const held = JSON.stringify(technician ?? authored.staffRoles);
  assert.ok(held.includes('custom_jobs_clock'));
  if (technician)
    for (const word of [
      'invoices',
      'payments',
      'pay_rates',
      'approve',
      'books',
    ])
      assert.ok(!held.includes(word), `the technician holds ${word}`);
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
  // Only the approval of the quote is left out of the usual steps.
  assert.deepEqual(
    STEPS.map((step) => step.name).filter(
      (name) => !COST_STEPS.some((step) => step.name === name),
    ),
    ['Staff role Rental approver', 'The named role approves a rental quote'],
  );
  // The manual journal still names the type it named.
  const journal = (of: Row) =>
    list(of, 'operations').filter(
      (o) => (o.documentPosting as Row | undefined)?.costObject,
    );
  assert.equal(journal(more).length, 1);
  assert.deepEqual(journal(more), journal(authored));
});
