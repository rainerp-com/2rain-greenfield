// postgres-suite: postgres-221 (estimate 60 s)
/**
 * CHOICE-MEMORY-1 on PostgreSQL: a proposal tells nobody what they may not
 * read. Ana sees every job; Ben is kept to the jobs that name him, and one
 * field is hidden from him. Jobs are a test case only; no code names them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHECKED,
  FILLED_UNCHECKED,
  NOT_FILLED,
} from '../../packages/canonical-model/src/starting-value.js';
import {
  entity,
  ESTIMATE,
  field,
  JOB,
  MACHINE,
  ownJobs,
  relation,
  TASK,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorld } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const CAUSE = field(`${JOB}_cause`);
const ZONE = field(`${JOB}_zone`);
const ON = relation(`${JOB}_machine`);
const NOTE = field(`${TASK}_note`);
const PARENT = relation(`${TASK}_parent`);
let shared: ReturnType<typeof roleReadsWorld> | undefined;
const world = () =>
  (shared ??= roleReadsWorld(
    'choice-memory-rights',
    {
      kind: 'changeSet',
      patches: [
        [JOB, 'Cause'],
        [JOB, 'Zone'],
        [TASK, 'Note'],
      ].map(([of, label]) => ({
        kind: 'addField',
        entity: entity(of!),
        field: { label, type: 'text' },
      })),
    },
    {
      kind: 'changeSet',
      patches: [
        [JOB, CAUSE, ON],
        [JOB, ESTIMATE, ZONE],
        [TASK, NOTE, `${PARENT} ${ON}`],
      ].map(([of, fieldId, same]) => ({
        kind: 'declareStartingValue',
        entity: entity(of!),
        fieldId,
        from: 'chosenBefore',
        same: [same],
      })),
    },
    { ...ownJobs, hiddenFields: [ZONE] },
  ));
type World = Awaited<ReturnType<typeof world>>;

const asked = async (
  w: World,
  who: Person,
  fieldId: string,
  same: Record<string, string>,
) => {
  const [form, engine] = await w.run(who.actor, async (view) => {
    const { operationGateway } = w.world.runtime;
    const found = await operationGateway.suggestStarts(
      view,
      `${N}operation.${JOB}_create`,
      {
        relations: same[ON] ? { [ON]: same[ON] } : {},
        values: same[ZONE] ? { [ZONE]: same[ZONE] } : {},
      },
      COMPANY,
    );
    const [one] = await operationGateway.proposeChoices(view, {
      entityId: entity(JOB),
      fieldId,
      company: COMPANY,
      same: [same],
    });
    return [found.find((each) => each.fieldId === fieldId), one] as const;
  });
  // The form and the one function other engines ask never disagree.
  assert.deepEqual(
    form && [form.value, form.told?.times],
    engine ? [engine.value, engine.times] : undefined,
  );
  return engine ? ([engine.value, engine.times] as const) : null;
};
const words = async (w: World, id: string, fieldId = CAUSE) => {
  const { values } = (await w.get(w.ana, JOB, id))!;
  return [values[fieldId] ?? null, values[`${fieldId}_comes_from`] ?? null];
};

test('a person kept to their own records is proposed only what stands on those', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Lathe' });
  const other = await w.made(MACHINE, { name: 'Press' });
  const job = (cause: string | null, technician: string, on = machine) =>
    w.made(
      JOB,
      { name: 'Job', value: '1', ...(cause && { cause }) },
      { machine: on, technician },
    );
  await job('Hers', w.ana.worker);
  assert.deepEqual(await asked(w, w.ana, CAUSE, { [ON]: machine }), [
    'Hers',
    1,
  ]);
  assert.equal(await asked(w, w.ben, CAUSE, { [ON]: machine }), null);
  // The words on what he saves are the same, whether there is one or none.
  const said: unknown[] = [];
  for (const on of [machine, other])
    said.push(
      await words(
        w,
        await w.made(
          JOB,
          { name: 'Job', value: '1' },
          { machine: on, technician: w.ben.worker },
          w.ben,
        ),
      ),
    );
  assert.deepEqual(said, [
    [null, NOT_FILLED],
    [null, NOT_FILLED],
  ]);
  await job('His', w.ben.worker);
  await job('Hers again', w.ana.worker);
  assert.deepEqual(await asked(w, w.ben, CAUSE, { [ON]: machine }), ['His', 1]);
  // He says yes to the old one he was shown; her correction, which he cannot
  // see, stays what everybody else is proposed.
  const checked = await w.made(
    JOB,
    { name: 'Job', value: '1', cause: 'His' },
    { machine, technician: w.ben.worker },
    w.ben,
  );
  assert.deepEqual(await words(w, checked), ['His', CHECKED]);
  assert.deepEqual(await asked(w, w.ana, CAUSE, { [ON]: machine }), [
    'Hers again',
    1,
  ]);
  assert.deepEqual(await asked(w, w.ben, CAUSE, { [ON]: machine }), ['His', 2]);
});

test('who is not shown a field it goes by gets no proposal, and no words of it', async () => {
  const w = await world();
  await w.made(
    JOB,
    { name: 'Job', value: '1', zone: 'Dock', estimate: '75' },
    { technician: w.ben.worker },
  );
  const same = { [ZONE]: 'Dock' };
  const hers = await asked(w, w.ana, ESTIMATE, same);
  assert.deepEqual([Number(hers?.[0]), hers?.[1]], [75, 1]);
  assert.equal(await asked(w, w.ben, ESTIMATE, same), null);
  const filled = await w.made(JOB, { name: 'Job', value: '1', zone: 'Dock' });
  const [value, why] = await words(w, filled, ESTIMATE);
  assert.deepEqual([Number(value), why], [75, FILLED_UNCHECKED]);
});

test('a line on a record that is not theirs tells nothing of that record', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Saw' });
  const [his, hers] = await Promise.all(
    [w.ben, w.ana].map((who) =>
      w.made(
        JOB,
        { name: 'Job', value: '1' },
        { machine, technician: who.worker },
      ),
    ),
  );
  await w.made(
    TASK,
    { line_number: '1', what: 'Oil', hours: '1', note: 'Twice' },
    { parent: his! },
  );
  const proposed = (parent: string) =>
    w.run(w.ben.actor, async (view) =>
      (
        await w.world.runtime.operationGateway.suggestStarts(
          view,
          `${N}operation.${TASK}_create`,
          { relations: { [PARENT]: parent } },
          COMPANY,
        )
      ).map(({ value }) => value),
    );
  assert.deepEqual(await proposed(his!), ['Twice']);
  assert.deepEqual(
    await proposed(hers!),
    [],
    'it told which machine a job of somebody else is on',
  );
});
