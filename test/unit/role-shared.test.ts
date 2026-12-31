/**
 * ROLE-SHARED-1: the two ticks that open a press of their own: the closed list
 * of what each may write, their words, the rights that do nothing for a role of
 * one company, and the wait where people sign in.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  PRESS_TICKS_OPERATION_READER,
  ROLE_PARTIES_OPERATION_READER,
  PRESS_TICK_NAMES,
  RoleChoicesSchema,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  pressOfOperation,
  pressTickAllows,
  pressTickOf,
  roleChoiceGrants,
  sharedRecordFieldIds,
  sharedRecordPermissionId,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  ROLE_CHOICE_ORDER,
  composeStaffRole,
  roleChoiceOpens,
} from '../../packages/customization/src/index.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/patch.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';

const ns = 'northstar.app:';
const op = (name: string) => `${ns}operation.${name}`;
const f = (name: string) => `${ns}field.${name}`;
/** The operation of that name in the release, as a tick sees it. */
const press = (name: string) =>
  pressOfOperation(
    definition.operations.find(({ operationId }) => operationId === op(name))!,
  );
const right = (name: string) => `${ns}permission.${name}`;
const authored = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Record<string, unknown>;
const definition = normalizeApplicationPackage(authored);
const all = new Set<string>(definition.permissions.map((p) => p.permissionId));
const compose = (
  ticks: readonly RoleChoice[],
  rights: readonly string[] = ['sales_order_read'],
) => {
  const made = composeStaffRole(definition, all, {
    label: 'Office',
    permissionIds: rights.map(right),
    ticks,
  });
  assert.ok(made.status === 'proposed', JSON.stringify(made));
  return made;
};

test('a tick opens exactly its own presses', () => {
  const opened = definition.operations
    .map(
      (one) =>
        [String(one.operationId), pressTickOf(pressOfOperation(one))] as const,
    )
    .filter(([, tick]) => tick !== null);
  assert.deepEqual(
    Object.fromEntries(
      PRESS_TICK_NAMES.map((tick) => [
        tick,
        opened
          .filter(([, of]) => of === tick)
          .map(([id]) => id.split(':operation.')[1])
          .sort(),
      ]),
    ),
    {
      addParties: [
        'party_address_create',
        'party_address_update',
        'party_create',
        'party_role_create',
        'party_update',
      ],
      closeMonth: ['bookkeeping_books_close'],
      prepareMonth: [
        'bookkeeping_bank_match',
        'bookkeeping_bank_statement',
        'bookkeeping_recognition_run',
      ],
    },
  );
});

test('the tick that closes the books goes by what the press does, not by what a design calls it', () => {
  const of = (capabilityId: string) =>
    pressTickOf({
      operationId: 'any.app:operation.shut_up_shop',
      capabilityId,
    });
  assert.equal(
    of('northstar.ledger:capability.ledger_books_close'),
    'closeMonth',
  );
  assert.equal(of('northstar.ledger:capability.ledger_books_reopen'), null);
  // The name alone gets no box: not on another act, and not on none.
  const named = { operationId: op('bookkeeping_books_close') };
  assert.equal(pressTickOf(named), null, 'the name alone got the box');
  assert.equal(
    pressTickOf({
      ...named,
      capabilityId: 'northstar.ledger:capability.ledger_books_reopen',
    }),
    null,
    'the name alone got the box',
  );
});

test('the input of a press holds only what its tick may write', () => {
  const recordId = '71000000-0000-4000-8000-000000000001';
  const add = (values: Record<string, unknown>, more: object = {}) =>
    pressTickAllows(press('party_create'), {
      recordId,
      values,
      relations: {},
      ...more,
    });
  assert.ok(add({ [f('party_number')]: 'C-1', [f('party_name')]: 'Ruben' }));
  for (const name of [
    'party_credit_limit',
    'party_credit_hold',
    'party_default_currency',
    'party_payment_terms',
    'party_default_salesperson_party_id',
    'party_default_ship_to_address_id',
    'party_default_tax_code_id',
    'custom_party_bank_account',
  ]) {
    assert.ok(!add({ [f(name)]: 'x' }), name);
    assert.ok(
      !pressTickAllows(press('party_update'), {
        recordId,
        expectedRevision: 1,
        patch: { [f(name)]: null },
      }),
      name,
    );
  }
  // Not a link the company added, and nothing beside what a write has.
  assert.ok(!add({}, { relations: { [`${ns}relation.custom_x`]: recordId } }));
  assert.ok(!add({}, { legalEntityId: recordId }));
  assert.ok(!add({}, { values: null }));
  // The number is given once.
  assert.ok(
    !pressTickAllows(press('party_update'), {
      recordId,
      expectedRevision: 1,
      patch: { [f('party_number')]: 'C-2' },
    }),
  );
  const kind = (value: string, status = 'active') =>
    pressTickAllows(press('party_role_create'), {
      recordId,
      values: {
        [f('party_role_kind')]: `${ns}option.${value}`,
        [f('party_role_status')]: `${ns}option.${status}`,
      },
      relations: { [`${ns}relation.party_role_party`]: recordId },
    });
  assert.ok(kind('customer') && kind('supplier'));
  assert.ok(!kind('worker') && !kind('salesperson'));
  assert.ok(!kind('customer', 'inactive'));
  // A press no tick opens is never allowed by one.
  assert.ok(!pressTickAllows(press('party_archive'), { recordId }));
  // The list is no wider than what the tick beside it shows.
  const shown = sharedRecordFieldIds(`${ns}entity.party`);
  for (const name of ['party_number', 'party_name', 'party_contact_summary'])
    assert.ok(shown.has(f(name)));
});

test('each tick brings one right, and adding needs to see contacts', () => {
  const grants = (choices: readonly RoleChoice[]) =>
    roleChoiceGrants(definition, {
      applicationPermissions: [right('sales_order_read')],
      choices,
    }).filter(([id]) => /adds_|prepares_|closes_/u.test(id));
  assert.deepEqual(grants(['addParties']), []);
  assert.deepEqual(grants(['addParties', 'customers']), [
    [
      'northstar.roles:permission.adds_parties',
      'northstar.roles:scope.adds_parties',
    ],
  ]);
  assert.deepEqual(grants(['prepareMonth']), [
    [
      'northstar.roles:permission.prepares_month',
      'northstar.roles:scope.prepares_month',
    ],
  ]);
  assert.deepEqual(grants(['closeMonth']), [
    [
      'northstar.roles:permission.closes_month',
      'northstar.roles:scope.closes_month',
    ],
  ]);
  // The company's own page: three fields, and no tick that lists companies.
  assert.deepEqual(
    [...sharedRecordFieldIds(`${ns}entity.legal_entity`)].sort(),
    [
      f('legal_entity_code'),
      f('legal_entity_name'),
      f('legal_entity_status'),
    ].sort(),
  );
  assert.equal(sharedRecordPermissionId(`${ns}entity.legal_entity`), null);
});

test('the words say what each tick does, and what it never does', () => {
  const said = (tick: RoleChoice, choices: readonly RoleChoice[]) =>
    roleChoiceOpens(definition, tick, [], choices);
  assert.match(
    said('addParties', ['addParties']),
    /this box gives it nothing\. Tick that box too/u,
  );
  const adds = said('addParties', ['addParties', 'customers']);
  for (const part of [
    /stands on the list of your other companies too/u,
    /only of a contact that no other company uses/u,
    /Never the credit limit, the hold, the currency, the payment terms, the tax code/u,
    /Items and locations stay with the owner/u,
  ])
    assert.match(adds, part);
  const month = said('prepareMonth', ['prepareMonth']);
  for (const part of [
    /books the months of prepaid costs that are due/u,
    /takes back a match it made itself/u,
    /lines and balances of the bank statement/u,
    /does not end a cost early, take back a booked month, book revenue or depreciate equipment/u,
    /does not complete, reopen or discard a reconciliation/u,
  ])
    assert.match(month, part);
  // The approver reads the same, and a runtime that knows no such tick refuses.
  const change = CustomizationPatchSchema.parse(
    compose(['customers', 'prepareMonth']).change,
  );
  const applied = applyCustomizationPatches(authored, [change]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const after = normalizeApplicationPackage(applied.authored);
  const { text } = renderReleaseDiff({
    diff: { changes: [] },
    from: definition,
    to: after,
    storage: [],
  } as never);
  assert.ok(text.includes(month));
  // Adding contacts is offered last of what a person may but for what may be held back from erasing, and is known to a later
  // reader only.
  assert.deepEqual(ROLE_CHOICE_ORDER.slice(-5), [
    'addParties',
    'app',
    'appAlone',
    'appShared',
    'holdErasing',
  ]);
  assert.ok(RoleChoicesSchema.safeParse(['addParties', 'customers']).success);
  assert.ok(
    !postingOperationReaderFloors(after).includes(
      ROLE_PARTIES_OPERATION_READER,
    ),
  );
  const adding = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(compose(['addParties', 'customers']).change),
  ]);
  assert.ok(adding.status === 'applied', JSON.stringify(adding));
  assert.ok(
    postingOperationReaderFloors(
      normalizeApplicationPackage(adding.authored),
    ).includes(ROLE_PARTIES_OPERATION_READER),
  );
  // A field the company made required on its form is said beside the tick.
  const needs = structuredClone(definition) as unknown as {
    fields: { fieldId: string; presence: string }[];
  };
  needs.fields.find(
    ({ fieldId }) => fieldId === f('party_payment_terms'),
  )!.presence = 'required';
  assert.match(
    roleChoiceOpens(
      needs as never,
      'addParties',
      [],
      ['addParties', 'customers'],
    ),
    /needs “Payment terms”, which this role does not fill in, so this box gives it nothing/u,
  );
  assert.ok(
    postingOperationReaderFloors(after).includes(PRESS_TICKS_OPERATION_READER),
  );
  assert.ok(
    !postingOperationReaderFloors(definition).includes(
      PRESS_TICKS_OPERATION_READER,
    ),
  );
});

test('the form names every right that does nothing for a role of one company', () => {
  const idle = (
    ticks: readonly RoleChoice[],
    rights: readonly string[],
  ): readonly string[] =>
    (compose(ticks, rights).terms.idle ?? []).map(
      ({ permissionId }) => permissionId.split(':permission.')[1]!,
    );
  const rights = [
    'sales_order_read',
    'sales_order_create',
    'legal_entity_read',
    'party_create',
    'party_archive',
    'item_create',
    'location_update',
    'bookkeeping_recognition_run',
    'bookkeeping_books_close',
    'bookkeeping_draft_post',
  ];
  assert.deepEqual([...idle([], rights)].sort(), [
    'bookkeeping_books_close',
    'bookkeeping_recognition_run',
    'item_create',
    'location_update',
    'party_archive',
    'party_create',
  ]);
  // Beside its tick the same press works, so it is not said of that one.
  assert.deepEqual([...idle(['customers', 'prepareMonth'], rights)].sort(), [
    'bookkeeping_books_close',
    'item_create',
    'location_update',
    'party_archive',
    'party_create',
  ]);
  assert.ok(!idle(['closeMonth'], rights).includes('bookkeeping_books_close'));
  assert.deepEqual(idle([], ['sales_order_read']), []);
});

test('each of the two waits for a name of its own where people sign in', () => {
  const waits = (ticks: readonly RoleChoice[], names: readonly string[]) =>
    partWaits(
      CustomizationPatchSchema.parse(compose(ticks).change),
      openedKinds(names),
    );
  const adding = ['addParties', 'customers'] as const;
  for (const names of [['roleChoices'], ['roleChoices', 'roleMonthPrepare']])
    assert.equal(waits(adding, names), true, 'adding waits');
  assert.equal(waits(adding, ['roleChoices', 'rolePartiesAdd']), false);
  assert.equal(waits(['prepareMonth'], ['roleChoices']), true);
  assert.equal(
    waits(['prepareMonth'], ['roleChoices', 'roleMonthPrepare']),
    false,
  );
  assert.equal(waits(['customers'], ['roleChoices']), false);
  // Nor does a yes to preparing the month let a role close it.
  assert.equal(
    waits(['closeMonth'], ['roleChoices', 'roleMonthPrepare']),
    true,
  );
  assert.equal(waits(['closeMonth'], ['roleChoices', 'roleMonthClose']), false);
});

test('no deployed process says what else a tick may write', () => {
  // The list is the contacts' alone. A test gives a type of its own by an
  // option of the runtime; what serves people never names that option.
  const naming = globSync(
    ['apps/**/*.ts', 'packages/**/*.ts', 'scripts/**/*'],
    {
      exclude: (path) => path.includes('node_modules'),
    },
  ).filter(
    (path) =>
      /\.(?:ts|mjs|js)$/u.test(path) &&
      readFileSync(path, 'utf8').includes('sharedPressList'),
  );
  assert.deepEqual(naming.sort(), [
    'packages/postgres-provider/src/composed-application-runtime.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
  ]);
});
