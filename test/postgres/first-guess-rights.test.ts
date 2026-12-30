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
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/index.js';
import { readRecordLabels } from '../../packages/postgres-provider/src/record-labels.js';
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
  TASK,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorld } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const CAUSE = field(`${JOB}_cause`);
const ZONE = field(`${JOB}_zone`);
const PART = field(`${JOB}_part`);
const FOLLOWS = relation(`${JOB}_follows`);
const ON = relation(`${JOB}_machine`);
const BY = relation(`${JOB}_technician`);
const NOTE = field(`${TASK}_note`);
const PARENT = relation(`${TASK}_parent`);
let shared: ReturnType<typeof roleReadsWorld> | undefined;
const world = () =>
  (shared ??= roleReadsWorld(
    'first-guess-rights',
    {
      kind: 'changeSet',
      patches: [
        ...[
          [JOB, 'Cause'],
          [JOB, 'Zone'],
          [JOB, 'Part'],
          [TASK, 'Note'],
        ].map(([of, label]) => ({
          kind: 'addField',
          entity: entity(of!),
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
        [JOB, CAUSE, ON],
        [JOB, FOLLOWS, ON],
        [JOB, PART, ZONE],
        [TASK, NOTE, `${PARENT} ${ON}`],
      ].map(([of, fieldId, same]) => ({
        kind: 'declareStartingValue',
        entity: entity(of!),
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
  type: string = JOB,
) => {
  const gateway = w.world.runtime
    .operationGateway as ReleaseRoutingOperationGateway;
  const { model, asked } = guessModel(script);
  gateway.guessWith(model);
  const [found] = await w.run(who.actor, (view) =>
    gateway.guessStarts(
      view,
      [{ operationId: `${N}operation.${type}_create`, relations, values }],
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

test('a new line on a record that is not theirs is told nothing, chosen before or not', async () => {
  const w = await world();
  const [known, fresh] = [
    await w.made(MACHINE, { name: 'Saw' }),
    await w.made(MACHINE, { name: 'Drill' }),
  ];
  const job = (machine: string, who: Person) =>
    w.made(
      JOB,
      { name: 'Job', value: '1' },
      { machine, technician: who.worker },
    );
  // For the saw he has chosen a note already, for the drill nobody has.
  await w.made(
    TASK,
    { line_number: '1', what: 'Oil', hours: '1', note: 'Twice' },
    { parent: await job(known, w.ben) },
  );
  const ask = (parent: string) =>
    guess(
      w,
      w.ben,
      { [PARENT]: parent },
      { [field(`${TASK}_what`)]: 'Oil it' },
      () => 'Twice',
      TASK,
    );
  const his = await ask(await job(fresh, w.ben));
  assert.equal(his.found[0]?.value, 'Twice');
  assert.deepEqual((await ask(await job(known, w.ben))).asked, []);
  for (const machine of [known, fresh]) {
    const hers = await ask(await job(machine, w.ana));
    assert.deepEqual(
      [hers.found, hers.asked],
      [[], []],
      'it told which machine a job of somebody else is on',
    );
  }
});

test('a field some role is not shown goes to no model, typed or on the record above', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Crane' });
  const parent = await w.made(
    JOB,
    { name: 'Job', value: '1', cause: 'Rust' },
    {
      machine: await w.made(MACHINE, { name: 'Hoist' }),
      technician: w.ben.worker,
    },
  );
  await w.made(
    TASK,
    { line_number: '1', what: 'Oil', hours: '1', note: 'Once' },
    { parent },
  );
  const ask = async (who: Person) => {
    const words = { [field(`${JOB}_name`)]: 'It squeaks', [ZONE]: 'Quay 7' };
    const typed = await guess(w, who, { [ON]: machine }, words, () => null);
    const gateway = w.world.runtime
      .operationGateway as ReleaseRoutingOperationGateway;
    const { model, asked } = guessModel(() => null);
    gateway.guessWith(model);
    await w.run(who.actor, (view) =>
      gateway.guessStarts(
        view,
        [
          {
            operationId: `${N}operation.${TASK}_create`,
            relations: {},
            values: { [field(`${TASK}_what`)]: 'Grease' },
            above: { ...words, [ON]: machine },
          },
        ],
        COMPANY,
      ),
    );
    return [typed.asked, asked].map((one) => JSON.stringify(one));
  };
  // Not for him, and for nobody else: no form waits for one right each.
  for (const who of [w.ben, w.ana])
    for (const said of await ask(who)) {
      assert.match(said, /It squeaks/u);
      assert.doesNotMatch(said, /Quay 7/u, 'a hidden field went to the model');
    }
});

// The last one: from here on Ben has another role.
test('who may read only the name of a linked record sends it to no model', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Pump' });
  await w.made(
    JOB,
    { name: 'Job', value: '1', cause: 'Sand' },
    {
      machine: await w.made(MACHINE, { name: 'Valve' }),
      technician: w.ben.worker,
    },
  );
  await w.holdsOnly(w.ben, {
    key: TECHNICIAN,
    may: (id) =>
      id.includes(':permission.custom_') || id === `${N}permission.party_read`,
  });
  // Held in one company alone, it opens no record that all companies share.
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, w.ben.principal, COMPANY],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT tenant_id, environment_id, role_id, $4, $5 FROM platform.current_policy_memberships
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
    [
      w.tenant,
      w.environment,
      w.ben.principal,
      SHARED_NAMES_PERMISSION_ID,
      SHARED_NAMES_RESOURCE_ID,
    ],
  );
  const nameFor = (who: Person) =>
    w.run(who.actor, async (view) =>
      (
        await readRecordLabels(
          w.world.runtime.queryGateway,
          view,
          entity('party'),
          [w.ben.worker],
          COMPANY,
        )
      ).get(w.ben.worker),
    );
  const name = (await nameFor(w.ana))!;
  console.error(
    'GRANTS',
    JSON.stringify(
      (
        await w.admin.query(
          `SELECT g.permission_id, g.resource_id, m.legal_entity_id, r.role_key FROM platform.current_policy_memberships m JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id) JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id) WHERE m.principal_id = $1 AND m.revoked_at IS NULL AND (g.permission_id LIKE '%party%' OR g.permission_id LIKE '%shared%' OR g.permission_id NOT LIKE '%custom_%')`,
          [w.ben.principal],
        )
      ).rows,
    ),
    await w.run(w.ben.actor, async (view) => {
      try {
        return JSON.stringify(
          await w.world.runtime.queryGateway.invoke(
            view,
            {
              schemaVersion: 'northstar.semantic-query-request/v1',
              queryId: `${N}query.party_get`,
              arguments: { recordId: w.ben.worker },
            } as never,
            { acceptNamesOnly: true },
          ),
        );
      } catch (e) {
        return String(e);
      }
    }),
  );
  assert.equal(await nameFor(w.ben), name, 'he does not see the name at all');
  const ask = async (who: Person) => {
    const { asked } = await guess(
      w,
      who,
      { [ON]: machine, [BY]: w.ben.worker },
      { [field(`${JOB}_name`)]: 'It drips' },
      () => null,
    );
    assert.equal(asked.length, 1);
    return Object.values(asked[0]!.cases[0]!.words);
  };
  assert.ok((await ask(w.ana)).some((said) => name.startsWith(said)));
  const his = await ask(w.ben);
  assert.ok(his.includes('It drips') && his.includes('Pump'));
  assert.ok(
    !his.some((said) => name.startsWith(said)),
    'a name he may only read went to the model',
  );
});
