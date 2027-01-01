/**
 * READ-CHANGE-1-S1, its three musts, without a database: a calculation that
 * fills in a value is not ended as if it held nothing; no right comes back by an
 * ending, whatever gave it; and what an ending left behind does not make a later
 * one say that there is nothing to end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  endingMembers,
  reproducesLiveChange,
  returningRevisions,
} from '../../packages/customization/src/live-review.js';
import type { LiveChange } from '../../packages/customization/src/what-stands.js';
import {
  opensRights,
  restoredRights,
} from '../../packages/customization/src/live-rights.js';
import { holdsOnLive } from '../../packages/customization/src/live-change.js';
import { DESIGN, same } from '../helpers/live-chance.js';
import { company, type LiveCompany } from '../helpers/live-company.js';
import {
  entity,
  id,
  type Json,
  link,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const CLOSED = /is not open yet/u;
const last = (one: LiveCompany) => one.chain.at(-1)!.id;
const text = (stored: Uint8Array) => new TextDecoder().decode(stored);

test('a calculation that fills in a value holds money, and one that only checks does not', () => {
  const block = (sets: readonly Json[]) =>
    ({
      kind: 'saveLogicBlock',
      block: {
        logicBlockId: 'zorble-amount',
        label: 'Amount',
        description: 'x',
        inputs: [],
        outputs: [{ key: 'amount', label: 'Amount', type: 'integer' }],
        body: 'return { amount: 1 };',
        examples: [],
        uses: [{ entityId: ZORBLE, inputs: [], sets, guards: [] }],
      },
    }) as never;
  assert.ok(
    holdsOnLive(
      block([
        {
          port: 'amount',
          fieldId: id('field', 'zorble_amount'),
          when: 'always',
        },
      ]),
    ),
    'what it filled in stays as it was, and is booked so',
  );
  assert.equal(holdsOnLive(block([])), false);
});

test('what opens something for somebody is seen in the design, whatever kind wrote it', () => {
  const made = applyCustomizationPatches(DESIGN, [
    CustomizationPatchSchema.parse(type('Zorble', [])),
  ]);
  assert.ok(made.status === 'applied');
  const live = normalizeApplicationPackage(
    made.authored as never,
  ) as unknown as Json;
  const withRow = (table: string, row: Json) =>
    opensRights(
      live as never,
      {
        ...live,
        [table]: [...((live[table] ?? []) as Json[]), row],
      } as never,
    );
  const sort = (visibility: string) => ({
    categoryId: 'northstar.app:category.custom_zorble_evidence',
    label: 'Evidence',
    visibility,
  });
  // To send a paper by email; files that customers see.
  assert.match(
    withRow('documentEmails', { entityId: ZORBLE }) ?? 'nothing',
    CLOSED,
  );
  assert.match(
    withRow('documentCategories', sort('customer')) ?? 'nothing',
    CLOSED,
  );
  assert.equal(withRow('documentCategories', sort('internal')), null);
  // To write in a work log: a right on a type that was there all along.
  const right = (of: string) => ({
    permissionId: 'northstar.app:permission.custom_zorble_log_write',
    label: 'Add to work logs',
    resource: { targetId: of },
  });
  assert.match(withRow('permissions', right(ZORBLE)) ?? 'nothing', CLOSED);
  // One of a type that comes back with it is that type's own.
  assert.equal(withRow('permissions', right(entity('other'))), null);
});

test('a link that may be changed later ends, and is not opened again', () => {
  const one = company(DESIGN);
  one.ship(type('Zorble', []));
  one.ship(type('Shelf', []));
  one.ship(link('zorble', 'Shelf', 'shelf'));
  const later = one.ship({
    kind: 'declareLinkLater',
    entity: ZORBLE,
    links: [id('relation', 'zorble_shelf')],
    change: 'yes',
  });
  assert.equal(one.ends(later), 'live');
  assert.match(one.ends(last(one)), CLOSED);
});

test('after a number series ended, a change that a later one wrote over still ends', () => {
  const one = company(DESIGN);
  one.ship(type('Zorble', [{ label: 'Day', type: 'date' }]));
  const late = (days: string): Json => ({
    kind: 'declareFarDates',
    entity: ZORBLE,
    days,
  });
  const series = one.ship({
    kind: 'declareNumbering',
    entity: ZORBLE,
    label: 'Ticket',
    prefix: 'Q',
    start: '0007',
  });
  assert.equal(one.ends(series), 'live');
  const first = one.ship(late('31'));
  one.ship(late('41'));
  assert.equal(one.ends(first), 'live');
  same('our next version', text(one.upgraded()), text(one.stored()));
});

test('review works out the ending again, including what does not change the release', async () => {
  const a = company(DESIGN);
  const look = (accent: string) => ({
    kind: 'declareCompanyLook',
    accent,
    ground: 'white',
    corners: 'soft',
    rows: 'comfortable',
    mode: 'device',
  });
  const of = a.ship(look('teal'));
  const parent = parseNormalizedApplicationPackageJson(a.stored());
  const request = { kind: 'declareLiveChange', of, instead: look('plum') };
  const stored = a.drafted(request);
  assert.ok(typeof stored !== 'string' && stored.kind === 'declareLiveChange');
  assert.ok(stored.names && stored.difference);
  const verify = (change: LiveChange) =>
    reproducesLiveChange(change, parent, async (sent) => {
      assert.deepEqual(sent, request, 'a stored answer became an input');
      const made = a.drafted(sent);
      return typeof made !== 'string' && made.kind === 'declareLiveChange'
        ? made
        : null;
    });
  assert.equal(await verify(stored), true);
  assert.equal(
    await verify({ ...stored, names: { ...stored.names, of: 'Other change' } }),
    false,
    'review trusted an unverified description',
  );
  assert.equal(await verify({ ...stored, with: [{ of, member: 0 }] }), false);
  assert.equal(
    await verify({ ...stored, leaves: [{ member: 0, change: look('plum') }] }),
    false,
  );
  assert.equal(await verify({ ...stored, difference: [] }), false);
  assert.equal(
    await reproducesLiveChange(stored, parent, async () => null),
    false,
  );
});

test('restored rights come from what people can do after the ending', () => {
  const read = id('permission', 'zorble_read');
  const change = id('permission', 'zorble_change');
  const edit = id('operation', 'zorble_edit');
  const desk = {
    roleKey: 'desk',
    label: 'Desk',
    applicationPermissions: [read],
  };
  const small = {
    queries: [],
    entities: [{ entityId: ZORBLE }],
    staffRoles: [desk],
    permissions: [
      { permissionId: read, action: 'read', resource: { targetId: ZORBLE } },
      { permissionId: change, action: 'write', resource: { targetId: ZORBLE } },
    ],
    operations: [{ operationId: edit, permission: { targetId: change } }],
  };
  const compare = (before: Json, after: Json) =>
    restoredRights(
      { ...small, ...before } as never,
      { ...small, ...after } as never,
    );
  const wider = { ...desk, applicationPermissions: [read, change] };
  const role = compare({}, { staffRoles: [wider] });
  assert.ok(role && !role.owner && !role.problem);
  assert.deepEqual(
    role.grants,
    [
      { permission: read, resource: ZORBLE },
      { permission: change, resource: ZORBLE },
    ],
    'the whole returning role must be held',
  );
  assert.equal(compare({ staffRoles: [wider] }, {}), null);
  const shared = compare({}, { staffRoles: [{ ...wider, sharedNames: true }] });
  assert.ok(shared?.owner && shared.grants.every((grant) => grant.shared));
  const all = compare(
    {},
    { staffRoles: [{ ...desk, applicationPermissions: 'all' }] },
  );
  assert.ok(all?.owner && all.grants.length === 2);
  const allRole = { ...desk, applicationPermissions: 'all' };
  const booking = { ...small.operations[0], booking: { overbook: true } };
  const limited = { operations: [booking] };
  const general = compare(limited, { ...limited, staffRoles: [allRole] });
  assert.deepEqual(
    general?.grants,
    [{ permission: read, resource: ZORBLE }],
    'all gave the permission to overbook',
  );
  const generalAgain = compare(limited, {});
  assert.deepEqual(
    generalAgain?.grants,
    [{ permission: change, resource: ZORBLE }],
    'removing the last Overbook restriction was overlooked',
  );
  const special = compare(
    { ...limited, staffRoles: [allRole] },
    { ...limited, staffRoles: [wider] },
  );
  assert.ok(
    special?.grants.some((grant) => grant.permission === change),
    'an explicit permission hidden from all was overlooked',
  );
  assert.ok(
    compare(
      {},
      {
        staffRoles: [wider],
        permissions: [
          small.permissions[0],
          { ...small.permissions[1], resource: {} },
        ],
      },
    )?.problem,
    'a role returned without its permission resource',
  );
  const other = entity('another');
  const moved = compare(
    {},
    {
      permissions: [
        small.permissions[0],
        { ...small.permissions[1], resource: { targetId: other } },
      ],
    },
  );
  assert.deepEqual(
    moved?.grants,
    [{ permission: change, resource: other }],
    'a permission switched record types without a check',
  );
  const byName = compare(
    {
      permissions: [
        { ...small.permissions[0], byNameOnly: true },
        small.permissions[1],
      ],
    },
    {},
  );
  assert.deepEqual(byName?.grants, [{ permission: read, resource: ZORBLE }]);
  const open = compare(
    { operationRoleNarrowings: [{ roleKey: 'desk', operationId: edit }] },
    {},
  );
  assert.deepEqual(
    open?.grants,
    [{ permission: change, resource: ZORBLE }],
    'the ending lost the action permission',
  );
  assert.equal(
    compare(
      { operationRoleNarrowings: [{ roleKey: 'desk', operationId: edit }] },
      { operations: [] },
    ),
    null,
  );
  const gate = compare(
    { operations: [{ operationId: edit, permission: { targetId: read } }] },
    {},
  );
  assert.deepEqual(gate?.grants, [{ permission: change, resource: ZORBLE }]);
  for (const scope of [
    { ownTreeId: 'tree' },
    { ownRelationId: 'who' },
    { hiddenFieldIds: ['name'] },
  ]) {
    const old = { roleKey: 'desk', entityId: ZORBLE, ...scope };
    const more = compare({ roleReads: [old] }, {});
    assert.ok(more?.owner, 'restoring a wider view needs the owner');
    assert.deepEqual(more.grants, [{ permission: read, resource: ZORBLE }]);
    assert.ok(compare({ roleReads: [old] }, { permissions: [] })?.problem);
  }
  const shown = compare(
    {},
    {
      roleReads: [
        { roleKey: 'desk', entityId: ZORBLE, shownFieldIds: ['price'] },
      ],
    },
  );
  assert.deepEqual(shown?.grants, [{ permission: read, resource: ZORBLE }]);
  const outside = compare({}, { documentEmails: [{ entityId: ZORBLE }] });
  assert.equal(outside?.owner, true);
  const granted = compare(
    {},
    { staffRoles: [{ ...desk, choices: ['closeMonth'] }] },
  );
  assert.ok(
    granted?.grants.some((one) => one.resource !== ZORBLE),
    'the tick lost its exact resource',
  );
  const withoutTick = compare(
    { staffRoles: [{ ...desk, choices: ['closeMonth'] }] },
    {},
  );
  assert.ok(!withoutTick?.grants.some((one) => one.resource !== ZORBLE));
});

test('a returning button is checked from the resulting design', () => {
  const surface = id('surface', 'zorble');
  const operationId = id('operation', 'edit');
  const earlier = {
    schemaVersion: 'v6',
    surface,
    slot: id('slot', 'edit'),
    actionId: 'northstar.app:action.custom_try',
    revisionId: 'c8a0bad5-a1fa-407f-b149-220a29ce8c73',
    predecessor: null,
    status: 'active',
    label: { schemaVersion: 'v6', text: 'Edit' },
    target: {
      schemaVersion: 'v6',
      kind: 'update',
      operationId,
      contractVersion: 'a'.repeat(64),
    },
    inputs: [],
  };
  const now = {
    ...earlier,
    revisionId: '8f7bd348-6314-4d41-b278-bda75488ff70',
    predecessor: earlier.revisionId,
    target: { ...earlier.target, operationId: id('operation', 'another') },
  };
  const withButton = (one: Json) =>
    ({ surfaces: [{ surfaceId: surface, popupActions: [one] }] }) as never;
  const current = withButton(now);
  const retired = {
    surfaces: [
      { surfaceId: surface, lifecycle: 'retired', popupActions: [now] },
    ],
  } as never;
  assert.deepEqual(returningRevisions(current, retired), []);
  assert.deepEqual(
    returningRevisions(retired, current),
    [{ kind: 'addPopupActionRevision', ...now }],
    'a button came back with its surface',
  );
  assert.deepEqual(
    returningRevisions(current, withButton(earlier)),
    [{ kind: 'addPopupActionRevision', ...earlier }],
    'the binding that comes back was missed',
  );
  assert.deepEqual(returningRevisions(current, current), []);
  assert.deepEqual(
    returningRevisions(current, withButton({ ...now, status: 'retired' })),
    [],
  );
  assert.equal(
    returningRevisions(current, withButton({ ...earlier, target: {} })),
    null,
    'a malformed earlier binding was ignored',
  );
});

test('ending a later choice checks the earlier form that comes back', () => {
  const first = 'c8a0bad5-a1fa-407f-b149-220a29ce8c73';
  const later = '8f7bd348-6314-4d41-b278-bda75488ff70';
  const other = '86257eca-493e-4260-b00d-27af55195f4c';
  const role = {
    roleKey: 'desk',
    label: 'Desk',
    applicationPermissions: [id('permission', 'read')],
  };
  const narrow = { kind: 'saveStaffRole', role };
  const tick = { ...narrow, role: { ...role, choices: ['closeMonth'] } };
  const unrelated = { ...tick, role: { ...tick.role, roleKey: 'other' } };
  const old = {
    kind: 'declareRoleReads',
    roleKey: role.roleKey,
    entity: ZORBLE,
    hiddenFields: [],
  };
  const own = { ...old, ownUnder: id('tree', 'branches') };
  const before = { kind: 'requireApproval', entity: ZORBLE, action: 'Move' };
  const steps = { ...before, inOrder: [{ roleKey: 'desk' }] };
  for (const [earlier, edit] of [
    [tick, narrow],
    [own, old],
    [steps, before],
  ] as const) {
    const result = endingMembers(
      [earlier, edit, unrelated] as never,
      [first, later, other],
      [],
      { kind: 'declareLiveChange', of: later },
    );
    assert.deepEqual(
      result.applied,
      [earlier],
      'a prior choice came back without being checked',
    );
    assert.deepEqual(result.examined, [edit, earlier]);
    assert.deepEqual(
      endingMembers([earlier, edit] as never, [first, later], [], {
        kind: 'declareLiveChange',
        of: first,
      }).applied,
      [],
      'an earlier edit still covered by a later edit came back',
    );
  }
});

test('ending a removal checks the file import and its actual per-row action', () => {
  const operationId = id('operation', 'record');
  const page = { entityId: ZORBLE, id: id('page', 'rows') };
  const prior = { fileImports: [page] } as never;
  const later = { fileImports: [{ ...page, step: { operationId } }] } as never;
  assert.deepEqual(
    returningRevisions(prior, later),
    [
      {
        kind: 'declareFileImport',
        entity: ZORBLE,
        take: true,
        step: operationId,
      },
    ],
    'an earlier import action bypassed the draft check',
  );
  assert.deepEqual(returningRevisions(later, later), []);
  assert.deepEqual(returningRevisions(later, {} as never), []);
});
