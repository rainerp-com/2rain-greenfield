import assert from 'node:assert/strict';
import { readFileSync, globSync } from 'node:fs';
import test from 'node:test';

import {
  kindTitle,
  runStaffKindsCommand,
  staffKindsRequest,
} from '../../apps/api/src/staff-open-kinds.js';
import { StaffServicesRefusal } from '../../apps/api/src/staff-services.js';
import {
  CUSTOMIZATION_PATCH_KINDS,
  type CustomizationPatch,
} from '../../packages/customization/src/patch.js';
import {
  everyKindOpened,
  openedKinds,
  STAFF_KINDS_NEVER_OPENED,
  STAFF_KINDS_OPENABLE,
  staffReviewAdmits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';

const MIGRATION = 'db/migrations/0272_staff_change_admissions.sql';
const RULING = "the owner's yes of 2026-12-23, Q1";

test('every change kind is either openable by the command or never opened, and SQL holds the same closed list', () => {
  assert.deepEqual(
    [...STAFF_KINDS_OPENABLE, ...STAFF_KINDS_NEVER_OPENED].sort(),
    [...CUSTOMIZATION_PATCH_KINDS].sort(),
    'a new change kind must be put on one of the two lists',
  );
  const list = /kind=ANY\(ARRAY\[([^\]]*)\]\)\) IS NOT FALSE/u.exec(
    readFileSync(MIGRATION, 'utf8'),
  );
  assert.deepEqual(
    [...list![1]!.matchAll(/'(\w+)'/gu)].map((m) => m[1]).sort(),
    [...STAFF_KINDS_NEVER_OPENED].sort(),
  );
});

test('with nothing opened a review admits exactly the kinds it admitted before', () => {
  const nothing = openedKinds([]);
  const admitted = (channel: string) =>
    CUSTOMIZATION_PATCH_KINDS.filter((kind) =>
      staffReviewAdmits({ channel, kind }, nothing),
    ).sort();
  assert.deepEqual(admitted('visualBuilder'), [
    'addField',
    'changeSet',
    'requireApproval',
    'saveStaffRole',
  ]);
  assert.deepEqual(admitted('conversationalAi'), [
    'changeSet',
    'requireApproval',
    'saveStaffRole',
  ]);
  assert.deepEqual(admitted('reviewedCode'), []);
});

test('an opened kind is admitted, a closed member closes the whole set, and a closed kind stays closed', () => {
  const opened = openedKinds(['saveListView', ...STAFF_KINDS_NEVER_OPENED]);
  assert.deepEqual([...opened], ['saveListView']);
  const set = (...kinds: string[]) =>
    ({
      kind: 'changeSet',
      patches: kinds.map((kind) => ({ kind })),
    }) as unknown as CustomizationPatch;
  assert.equal(everyKindOpened(set('saveListView'), opened), true);
  assert.equal(everyKindOpened(set('saveListView', 'addField'), opened), false);
  assert.equal(
    everyKindOpened(set('saveListView', 'saveStaffRole'), opened),
    false,
  );
  assert.equal(everyKindOpened(set(), opened), false);
  assert.equal(
    everyKindOpened(
      {
        kind: 'addPopupActionRevision',
        target: { kind: 'workflowStart' },
      } as unknown as CustomizationPatch,
      openedKinds(['addPopupActionRevision']),
    ),
    false,
    'a button that starts a workflow is an automation',
  );
  const documents = openedKinds(['addDocumentField']);
  for (const [type, open] of [
    ['pdf', true],
    ['signature', false],
  ] as const)
    assert.equal(
      everyKindOpened(
        { kind: 'addDocumentField', type } as unknown as CustomizationPatch,
        documents,
      ),
      open,
      type,
    );
});

test('the command refuses without a named ruling, an unknown kind and a closed kind, before it opens a database', async () => {
  const refused = (args: string[], words: RegExp) =>
    assert.throws(
      () => staffKindsRequest('open-kinds', args),
      (error: unknown) =>
        error instanceof StaffServicesRefusal && words.test(error.message),
    );
  refused(['saveListView'], /needs the owner's ruling by name/u);
  refused(['saveListView', '--ruling'], /needs the owner's ruling by name/u);
  refused(
    ['saveListView', '--ruling', '  yes  '],
    /needs the owner's ruling by name/u,
  );
  refused(['--ruling', RULING], /at least one change kind/u);
  refused(['--ruling', RULING, 'saveListViews'], /not a change kind/u);
  refused(['--ruling', RULING, 'addLink', 'addLink'], /named twice/u);
  for (const kind of STAFF_KINDS_NEVER_OPENED)
    refused(['--ruling', RULING, kind], /stays closed/u);
  await assert.rejects(
    runStaffKindsCommand('open-kinds', {} as never, ['addLink'], () =>
      assert.fail('the database was opened'),
    ),
    StaffServicesRefusal,
  );
  assert.deepEqual(
    staffKindsRequest('open-kinds', [
      '--ruling',
      RULING,
      'saveListView',
      'addMetricCard',
    ]),
    { kinds: ['saveListView', 'addMetricCard'], ruling: RULING },
  );
  for (const kind of STAFF_KINDS_OPENABLE)
    assert.notEqual(kindTitle(kind), 'Changes ' + kind);
});

test('only the installer command writes the list: no migration, starter, release or service does', () => {
  const writers = globSync(
    [
      'db/migrations/*.sql',
      '{apps,packages,scripts}/**/*.{ts,mjs,js,sh,sql,json}',
    ],
    { exclude: (path) => String(path).includes('node_modules') },
  ).filter((file) =>
    /(?:INSERT\s+INTO|COPY|UPDATE|MERGE\s+INTO)\s+(?:north_star_internal\.)?staff_change_admissions/iu.test(
      readFileSync(file, 'utf8'),
    ),
  );
  assert.deepEqual(writers, ['apps/api/src/staff-open-kinds.ts']);
});
