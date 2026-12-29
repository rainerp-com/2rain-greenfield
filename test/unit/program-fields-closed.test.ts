import assert from 'node:assert/strict';
import test from 'node:test';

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
const closed = (named: string[], hidden: string[]) =>
  [...fieldsClosed(design, { named, hidden, shown: [] }, JOB)].sort();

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
