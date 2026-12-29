/**
 * LOOK-ONLY-1: a role that is ready to be given is the role form filled in, for
 * whatever design a company has. The types here were made for this test: the
 * code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import {
  BANK_READ_GRANT,
  ROLE_LOOKS_OPERATION_READER,
  ROLE_CHOICES,
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/role-choices.js';
import {
  composeStaffRole,
  fillReadyRole,
  type ReadyRole,
} from '../../packages/customization/src/index.js';
import { READY_ROLES } from '../../packages/domain/src/starters/index.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';

const [ready] = READY_ROLES as readonly ReadyRole[];
const type = (local: string) => `${NS}:entity.custom_${local}`;
const right = (local: string) => `${NS}:permission.custom_${local}`;
const made = (label: string, fields: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const people = [
  made('Crewmate', [{ label: 'Hour costs', type: 'decimal', scale: 2 }]),
  {
    kind: 'addLink',
    entity: type('office_bill'),
    label: 'Asked for by',
    target: type('crewmate'),
  },
];
const authored = booksAuthored([
  supplierTypes(),
  ...people,
  made('Harbour diary'),
]);
const definition = normalizeApplicationPackage(authored);
const all = new Set<string>(definition.permissions.map((p) => p.permissionId));
const every = new Set<RoleChoice>(ROLE_CHOICES);
const fill = (
  held: ReadonlySet<string> = all,
  ticks: ReadonlySet<RoleChoice> = every,
  of: unknown = definition,
) => {
  const filled = fillReadyRole(of as never, ready!, { held, ticks });
  assert.ok(filled);
  return filled;
};

test('it reads what the books rest on in this design, and no act', () => {
  const { permissionIds, ticks, leftOut, label } = fill();
  for (const id of [
    `${NS}:permission.bookkeeping_report_read`,
    `${NS}:permission.bookkeeping_draft_read`,
    `${NS}:permission.bookkeeping_draft_line_read`,
    `${NS}:permission.legal_entity_read`,
    right('office_bill_read'),
    right('office_payment_read'),
    // Which payment settled which bill.
    right('office_allocation_read'),
  ])
    assert.ok(permissionIds.includes(id), id);
  // What has nothing to do with the books is not in it.
  assert.ok(!permissionIds.includes(right('harbour_diary_read')));
  assert.deepEqual([...ticks], [...ready!.choices]);
  assert.deepEqual(leftOut, []);
  const acts = new Set<string>(
    definition.operations.map((one) => one.permission.targetId),
  );
  assert.deepEqual(
    permissionIds.filter((id) => acts.has(id)),
    [],
  );
  // It is an ordinary role, which the ordinary form takes.
  const composed = composeStaffRole(definition, all, fill());
  assert.ok(composed.status === 'proposed', JSON.stringify(composed));
  assert.equal(composed.terms.label, label);
  assert.equal(composed.terms.idle, undefined, 'a right in it does nothing');
});

test('a right to read that an act asks as well is not in it', () => {
  const shared = structuredClone(authored) as unknown as {
    operations: { operationId: string; permission: { targetId: string } }[];
  };
  const act = shared.operations.find(
    ({ operationId }) =>
      operationId === `${NS}:operation.custom_office_bill_create`,
  )!;
  act.permission.targetId = right('office_bill_read');
  assert.ok(
    !fill(all, every, shared).permissionIds.includes(right('office_bill_read')),
    'an act asks this right',
  );
});

test('people a paper names are said apart, and what is given by name only never', () => {
  const { permissionIds, reached } = fill();
  assert.ok(permissionIds.includes(right('crewmate_read')));
  assert.ok(reached.includes(right('crewmate_read')));
  assert.ok(!reached.includes(right('office_bill_read')));
  const byName = booksAuthored([
    supplierTypes(),
    ...people,
    {
      kind: 'declarePermissionByName',
      permission: right('crewmate_read'),
      mark: 'byName',
    },
  ]);
  assert.ok(
    !fill(
      all,
      every,
      normalizeApplicationPackage(byName),
    ).permissionIds.includes(right('crewmate_read')),
    'what an hour of a person costs was given away',
  );
});

test('nobody drafts more than they hold, and a closed box is left out by name', () => {
  const bill = right('office_bill_read');
  const without = new Set([...all].filter((id) => id !== bill));
  assert.ok(!fill(without).permissionIds.includes(bill));
  const closed = fill(all, new Set<RoleChoice>(['customers']));
  assert.deepEqual([...closed.ticks], ['customers']);
  assert.ok(closed.leftOut.includes('readBank'));
  assert.equal(
    fillReadyRole(definition as never, ready!, {
      held: new Set(),
      ticks: every,
    }),
    null,
  );
});

test('the box for the bank brings one right to read, and waits for its own yes', () => {
  assert.deepEqual(
    roleChoiceGrants(definition, {
      applicationPermissions: [right('office_bill_read')],
      choices: ['readBank'],
    }),
    [BANK_READ_GRANT],
  );
  const composed = composeStaffRole(definition, all, fill());
  assert.ok(composed.status === 'proposed');
  const open = ['roleChoices'];
  assert.equal(partWaits(composed.change, openedKinds(open)), true);
  // Each of the two boxes waits by its own name.
  for (const [parts, waits] of [
    [['roleBankRead'], true],
    [['roleCompanyPage'], true],
    [['roleBankRead', 'roleCompanyPage'], false],
  ] as const)
    assert.equal(
      partWaits(composed.change, openedKinds([...open, ...parts])),
      waits,
      parts.join(),
    );
  assert.ok(
    postingOperationReaderFloors({
      staffRoles: [composed.change.role],
    } as never).includes(ROLE_LOOKS_OPERATION_READER),
  );
});
