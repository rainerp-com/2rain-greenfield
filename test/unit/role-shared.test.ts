/**
 * ROLE-SHARED-1: the two ticks that open a press of their own: the closed list
 * of what each may write, their words, the rights that do nothing for a role of
 * one company, and the wait where people sign in.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  PRESS_TICKS_OPERATION_READER,
  PRESS_TICK_NAMES,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  pressTickAllows,
  pressTickOf,
  roleChoiceGrants,
  sharedRecordFieldIds,
  sharedRecordPermissionId,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { partyPressPage } from '../../apps/web/src/role-party-press.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  composeStaffRole,
  roleChoiceOpens,
} from '../../packages/customization/src/index.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/patch.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { pageText } from '../helpers/visible-text.js';

const ns = 'northstar.app:';
const op = (name: string) => `${ns}operation.${name}`;
const f = (name: string) => `${ns}field.${name}`;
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
    .map(({ operationId }) => [operationId, pressTickOf(operationId)] as const)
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
      prepareMonth: [
        'bookkeeping_bank_match',
        'bookkeeping_bank_statement',
        'bookkeeping_recognition_run',
      ],
    },
  );
});

test('the input of a press holds only what its tick may write', () => {
  const recordId = '71000000-0000-4000-8000-000000000001';
  const add = (values: Record<string, unknown>, more: object = {}) =>
    pressTickAllows(op('party_create'), {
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
      !pressTickAllows(op('party_update'), {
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
    !pressTickAllows(op('party_update'), {
      recordId,
      expectedRevision: 1,
      patch: { [f('party_number')]: 'C-2' },
    }),
  );
  const kind = (value: string, status = 'active') =>
    pressTickAllows(op('party_role_create'), {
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
  assert.ok(!pressTickAllows(op('party_archive'), { recordId }));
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
    }).filter(([id]) => /adds_|prepares_/u.test(id));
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
    compose(['addParties', 'customers', 'prepareMonth']).change,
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
  assert.ok(text.includes(adds) && text.includes(month));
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
  assert.deepEqual(
    [...idle(['addParties', 'customers', 'prepareMonth'], rights)].sort(),
    [
      'bookkeeping_books_close',
      'item_create',
      'location_update',
      'party_archive',
    ],
  );
  assert.deepEqual(idle([], ['sales_order_read']), []);
});

test('each of the two waits for a name of its own where people sign in', () => {
  const waits = (ticks: readonly RoleChoice[], names: readonly string[]) =>
    partWaits(
      CustomizationPatchSchema.parse(compose(ticks).change),
      openedKinds(names),
    );
  const add = ['addParties', 'customers'] as const;
  assert.equal(waits(add, ['roleChoices']), true);
  assert.equal(waits(add, ['roleChoices', 'roleMonthPrepare']), true);
  assert.equal(waits(add, ['rolePartiesAdd']), true);
  assert.equal(waits(add, ['roleChoices', 'rolePartiesAdd']), false);
  assert.equal(waits(['prepareMonth'], ['roleChoices']), true);
  assert.equal(
    waits(['prepareMonth'], ['roleChoices', 'roleMonthPrepare']),
    false,
  );
  assert.equal(waits(['customers'], ['roleChoices']), false);
});

test('the contact page names its company, and asks where there are several', async () => {
  const company = (n: number) => ({
    companyId: `71000000-0000-4000-8000-00000000000${String(n)}`,
    code: `CO${String(n)}`,
    name: `Yard ${String(n)}`,
  });
  const contact = {
    recordId: company(9).companyId,
    number: 'C-1',
    name: 'Ruben Oak',
    contact: 'ruben@example.test',
    revision: 3,
    addresses: [],
  };
  const sent: unknown[] = [];
  const page = (
    companies: readonly ReturnType<typeof company>[],
    options: {
      readonly recordId?: string;
      readonly form?: Record<string, string>;
      readonly keepsContact?: boolean;
    } = {},
  ) =>
    partyPressPage({
      view: null as never,
      gateway: {
        companies: () => Promise.resolve(companies),
        standing: () => Promise.resolve(contact),
        correctable: () =>
          Promise.resolve({
            keepsName: false,
            keepsContact: options.keepsContact === true,
          }),
        add: (_view, press) => {
          sent.push(press);
          return Promise.resolve({ kind: 'done', recordId: contact.recordId });
        },
        correct: (_view, press) => {
          sent.push(press);
          return Promise.resolve({ kind: 'done', recordId: contact.recordId });
        },
      },
      recordId: options.recordId ?? null,
      form: options.form ?? null,
      newKey: company(8).companyId,
      link: () => null,
    });
  assert.match(
    pageText((await page([company(1)])).html),
    /For Yard 1 \(CO1\)/u,
  );
  const several = await page([company(1), company(2)]);
  assert.match(several.html, /<option value="">Choose a company<\/option>/u);
  assert.doesNotMatch(several.html, / selected/u);
  // Without a choice, or with a company that is not theirs, nothing is sent.
  const form = {
    pressKey: company(8).companyId,
    partyNumber: 'C-2',
    partyName: 'Pat',
    'partyKind-customer': 'yes',
  };
  for (const pressCompany of ['', company(3).companyId]) {
    const refused = await page([company(1), company(2)], {
      form: { ...form, pressCompany },
    });
    assert.equal(refused.statusCode, 422);
    assert.match(pageText(refused.html), /Choose the company this is for/u);
  }
  assert.equal(sent.length, 0);
  const done = await page([company(1), company(2)], {
    form: { ...form, pressCompany: company(2).companyId },
  });
  assert.equal(done.doneRecordId, contact.recordId);
  assert.equal(
    (sent[0] as { companyId: string }).companyId,
    company(2).companyId,
  );
  // An address emails go to is shown, and is no field to type in.
  const kept = await page([company(1)], {
    recordId: contact.recordId,
    keepsContact: true,
  });
  assert.match(kept.html, /data-party-kept>Contact: ruben@example\.test\./u);
  assert.doesNotMatch(kept.html, /<input name="partyContact"/u);
  assert.equal((await page([])).statusCode, 403);
});
