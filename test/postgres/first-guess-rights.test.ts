// postgres-suite: postgres-807 (estimate 50 s)
/**
 * FIRST-GUESS-1 on PostgreSQL: what a model is told, and what may be guessed,
 * is only what the person who asks may read. Ana sees every job; Ben is kept
 * to the jobs that name him, and one field is hidden from him. Jobs are a test
 * case only; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CHECKED } from '../../packages/canonical-model/src/starting-value.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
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
const FOLLOWS = relation(`${JOB}_follows`);
const ON = relation(`${JOB}_machine`);
let shared: ReturnType<typeof roleReadsWorld> | undefined;
const world = () =>
  (shared ??= roleReadsWorld(
    'first-guess-rights',
    {
      kind: 'changeSet',
      patches: [
        ...['Cause', 'Zone', 'Part'].map((label) => ({
          kind: 'addField',
          entity: entity(JOB),
          field: { label, type: 'text' },
        })),
        {
          kind: 'addLink',
          entity: entity(JOB),
          label: 'Follows',
          target: entity(JOB),
        },
      ],
    },
    {
      kind: 'changeSet',
      patches: [
        [CAUSE, ON],
        [FOLLOWS, ON],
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

test('a linked record that is not theirs is on no list, and its name is told to nobody', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Mill' });
  for (const [name, technician] of [
    ['Job of Ana', w.ana.worker],
    ['Job of Ben', w.ben.worker],
  ] as const)
    await w.made(JOB, { name, value: '1' }, { technician });
  const ask = (who: Person) =>
    guess(
      w,
      who,
      { [ON]: machine },
      { [field(`${JOB}_name`)]: 'Goes on' },
      (_one, list) => (list === 'Follows' ? 'Job of Ana' : null),
    );
  assert.equal((await ask(w.ana)).found[0]?.fieldId, FOLLOWS);
  const his = await ask(w.ben);
  assert.match(JSON.stringify(his.asked), /Job of Ben/u);
  assert.doesNotMatch(JSON.stringify(his.asked), /Job of Ana/u);
  assert.deepEqual(his.found, []);
});

test('his yes to a guess is checked, and undoes no correction he could not see', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Kiln' });
  const other = await w.made(MACHINE, { name: 'Oven' });
  const job = (cause: string, technician: string, on = machine) =>
    w.made(
      JOB,
      { name: 'Job', value: '1', cause },
      { machine: on, technician },
    );
  await job('Soot', w.ben.worker, other);
  await job('Frost', w.ana.worker);
  const name = { [field(`${JOB}_name`)]: 'Smells' };
  const his = await guess(w, w.ben, { [ON]: machine }, name, () => 'Soot');
  assert.equal(his.found[0]?.value, 'Soot');
  // As his form sends it: what it had shown, and that he kept it.
  const recordId = randomUUID();
  const done = await w.run(w.ben.actor, (view) => {
    const { operationGateway, operationMediation } = w.world.runtime;
    return operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: `${N}operation.${JOB}_create`,
        input: {
          recordId,
          legalEntityId: COMPANY,
          values: { ...name, [field(`${JOB}_value`)]: '1', [CAUSE]: 'Soot' },
          relations: {
            [ON]: machine,
            [relation(`${JOB}_technician`)]: w.ben.worker,
          },
          proposed: { [CAUSE]: 'Soot' },
        } as never,
        idempotencyKey: randomUUID(),
        confirmationGrant: null,
      },
      operationMediation.issueInvocation(view, 'UI', COMPANY),
    );
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.equal(
    (await w.get(w.ana, JOB, recordId))!.values[`${CAUSE}_comes_from`],
    CHECKED,
  );
  const proposed = async (who: Person) =>
    w.run(who.actor, async (view) => {
      const [one] = await w.world.runtime.operationGateway.proposeChoices(
        view,
        {
          entityId: entity(JOB),
          fieldId: CAUSE,
          company: COMPANY,
          same: [{ [ON]: machine }],
        },
      );
      return one?.value;
    });
  assert.equal(await proposed(w.ana), 'Frost', 'a yes undid a correction');
  // To him it is the memory from now on.
  assert.equal(await proposed(w.ben), 'Soot');
});
