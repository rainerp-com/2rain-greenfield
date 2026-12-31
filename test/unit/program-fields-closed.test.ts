import assert from 'node:assert/strict';
import test from 'node:test';

import { roleReadsProblem } from '../../packages/canonical-model/src/role-reads.js';
import { fieldsClosed } from '../../packages/postgres-provider/src/program-lists.js';

const JOB = 'northstar.app:entity.custom_job';
const field = (name: string) => `northstar.app:field.custom_${name}`;
const of = (name: string, classification: string, entity = JOB) => ({
  fieldId: field(name),
  classification,
  entity: { targetId: entity },
});
const design = {
  fields: [
    of('name', 'internal'),
    of('rate', 'confidential'),
    of('health', 'restricted'),
    of('cost', 'internal'),
    { ...of('margin', 'internal'), tellsFieldId: field('cost') },
    { ...of('bonus', 'internal'), tellsFieldId: field('rate') },
  ],
};
const all = design.fields.map(({ fieldId }) => fieldId);
const closed = (named: string[], hidden: string[], told = all) =>
  [
    ...fieldsClosed(design, { told, named, hidden, shown: [], does: [] }, JOB),
  ].sort();

// DOOR-1: what the last yes of the owner does not cover, an app is not given.
test('a confidential field, and what tells it, waits until a yes names it', () => {
  assert.deepEqual(closed([], []), ['bonus', 'health', 'rate'].map(field));
  assert.deepEqual(closed([field('rate')], []), [field('health')]);
  assert.deepEqual(closed([field('rate'), field('health')], []), []);
});
test('a field hidden at the yes stays closed, with what tells it', () => {
  assert.deepEqual(
    closed([field('rate'), field('health')], [field('cost')]),
    ['cost', 'margin'].map(field),
  );
});
test('any field that the yes did not tell waits, also an ordinary new one', () => {
  const both = [field('rate'), field('health')];
  assert.deepEqual(
    closed(
      both,
      [],
      all.filter((id) => id !== field('cost')),
    ),
    ['cost', 'margin'].map(field),
  );
});
test('an app has no records of its own', () => {
  const problem = (choices?: string[]) =>
    roleReadsProblem({
      entities: [{ entityId: JOB, label: 'Job' }],
      staffRoles: [
        {
          roleKey: 'yard-app',
          label: 'Yard app',
          applicationPermissions: [],
          ...(choices && { choices }),
        },
      ],
      roleReads: [
        {
          roleKey: 'yard-app',
          entityId: JOB,
          ownRelationId: 'northstar.app:relation.custom_job_person',
        },
      ],
    })?.rule;
  assert.match(problem(['app'])!, /an app has no records of its own/u);
  assert.doesNotMatch(problem()!, /for an app/u);
});
