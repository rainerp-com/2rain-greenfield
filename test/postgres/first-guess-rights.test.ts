// postgres-suite: postgres-858 (estimate 50 s)
/**
 * FIRST-GUESS-1 on PostgreSQL: what a model is told, and what may be guessed,
 * is only what the person who asks may read. Ana sees every job; Ben is kept
 * to the jobs that name him, and one field is hidden from him. Jobs are a test
 * case only; no code names them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHECKED,
  CHOSEN,
} from '../../packages/canonical-model/src/starting-value.js';
import type { ReleaseRoutingOperationGateway } from '../../packages/postgres-provider/src/serving-gateways.js';
import { guessModel, type Script } from '../helpers/guess-model.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  ownJobs,
  relation,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorld } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const CAUSE = field(`${JOB}_cause`);
const ZONE = field(`${JOB}_zone`);
const PART = field(`${JOB}_part`);
const ON = relation(`${JOB}_machine`);
let shared: ReturnType<typeof roleReadsWorld> | undefined;
const world = () =>
  (shared ??= roleReadsWorld(
    'first-guess-rights',
    {
      kind: 'changeSet',
      patches: ['Cause', 'Zone', 'Part'].map((label) => ({
        kind: 'addField',
        entity: entity(JOB),
        field: { label, type: 'text' },
      })),
    },
    {
      kind: 'changeSet',
      patches: [
        [CAUSE, ON],
        [PART, ZONE],
      ].map(([fieldId, same]) => ({
        kind: 'declareStartingValue',
        entity: entity(JOB),
        fieldId,
        from: 'chosenBefore',
        same: [same],
        guess: 'yes',
      })),
    },
    { ...ownJobs, hiddenFields: [ZONE] },
  ));
type World = Awaited<ReturnType<typeof world>>;

const guess = async (
  w: World,
  who: Person,
  relations: Record<string, string>,
  values: Record<string, string>,
  script: Script,
) => {
  const gateway = w.world.runtime
    .operationGateway as ReleaseRoutingOperationGateway;
  const { model, asked } = guessModel(script);
  gateway.guessWith(model);
  const [found] = await w.run(who.actor, (view) =>
    gateway.guessStarts(
      view,
      [{ operationId: `${N}operation.${JOB}_create`, relations, values }],
      COMPANY,
    ),
  );
  return { found: found!, asked };
};

test('the list to guess from holds only what stands on records this person may open', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Lathe' });
  const other = await w.made(MACHINE, { name: 'Press' });
  const job = (cause: string, technician: string) =>
    w.made(
      JOB,
      { name: 'Job', value: '1', cause },
      { machine: other, technician },
    );
  await job('Hers alone', w.ana.worker);
  await job('His too', w.ben.worker);
  const all: Script = () => 'Hers alone';
  const name = { [field(`${JOB}_name`)]: 'It rattles' };
  const hers = await guess(w, w.ana, { [ON]: machine }, name, all);
  assert.equal(hers.found[0]?.value, 'Hers alone');
  const his = await guess(w, w.ben, { [ON]: machine }, name, all);
  assert.equal(his.asked.length, 1);
  assert.doesNotMatch(JSON.stringify(his.asked), /Hers alone/u);
  assert.match(JSON.stringify(his.asked), /His too/u);
  assert.deepEqual(his.found, []);
});

test('who is not shown a field it goes by gets no guess, and no model is asked', async () => {
  const w = await world();
  await w.made(
    JOB,
    { name: 'Job', value: '1', zone: 'Quay', part: 'Seal' },
    { technician: w.ben.worker },
  );
  const values = { [field(`${JOB}_name`)]: 'Leaks', [ZONE]: 'Dock' };
  const seal: Script = () => 'Seal';
  const hers = await guess(w, w.ana, {}, values, seal);
  assert.equal(hers.found[0]?.fieldId, PART);
  const his = await guess(w, w.ben, {}, values, seal);
  assert.deepEqual([his.found, his.asked], [[], []]);
});
void CHECKED;
void CHOSEN;
