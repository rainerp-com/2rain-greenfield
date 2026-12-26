// postgres-suite: postgres-619 (estimate 120 s)
/**
 * LINK-START-1 on PostgreSQL: a place kept from a role, because the record is
 * not one of its own or because the field is hidden from it, gives that person
 * nothing and says so, without a value or a name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  entity,
  field,
  hide,
  JOB,
  MACHINE,
  ownJobs,
  relation,
  roleReadsRelease,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorld } from '../helpers/role-reads-world.js';

const text = (of: string, label: string) => ({
  kind: 'addField',
  entity: entity(of),
  field: { label, type: 'text' },
});
const NOTE = field(`${JOB}_machine_note`);

const FIELDS = {
  kind: 'changeSet',
  patches: [
    text(JOB, 'Door code'),
    text(VISIT, 'Door code'),
    text(JOB, 'Machine note'),
  ],
};
const start = (of: string, fieldId: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId,
  from,
});

test('a role kept to its own jobs and a visit that starts from a job do not go together', () => {
  assert.throws(
    () =>
      roleReadsRelease(
        FIELDS,
        start(
          VISIT,
          field(`${VISIT}_door_code`),
          `${relation(`${VISIT}_job`)} ${field(`${JOB}_door_code`)}`,
        ),
        ownJobs,
      ),
    /cannot be kept to its own records of Jobs: a price or value looked up on another record of Visits/u,
  );
});

test('a field hidden from them gives nothing, in words that tell no value', async () => {
  const w = await roleReadsWorld(
    'link-start-seen',
    FIELDS,
    start(
      JOB,
      NOTE,
      `${relation(`${JOB}_machine`)} ${field(`${MACHINE}_remark`)}`,
    ),
    hide(MACHINE, field(`${MACHINE}_remark`)),
  );
  const machine = await w.made(MACHINE, { name: 'Loader', remark: 'Leaks' });
  const noteOf = async (who: typeof w.ben) => {
    const id = await w.made(
      JOB,
      { name: 'Made', value: '1' },
      { machine, technician: w.ben.worker },
      who,
    );
    const { values } = (await w.get(w.ana, JOB, id))!;
    return [values[NOTE] ?? null, values[`${NOTE}_comes_from`]];
  };
  assert.deepEqual(await noteOf(w.ana), ['Leaks', 'Remark of Machine']);
  assert.deepEqual(await noteOf(w.ben), [
    null,
    'Not filled in: “Remark of Machine” is not shown to you',
  ]);
});
