// postgres-suite: postgres-621 (estimate 230 s)
/**
 * LINK-START-1 on PostgreSQL: a place kept from a role, because the record is
 * not one of its own or because the field is hidden from it, gives that person
 * nothing and says so, without a value or a name.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  entity,
  field,
  hide,
  installed,
  JOB,
  MACHINE,
  ownJobs,
  relation,
  roleReadsRelease,
  technicianRole,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import {
  roleReadsWorld,
  roleReadsWorldOf,
} from '../helpers/role-reads-world.js';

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

const REPAIR = 'custom_repairs';
/** An action changes the machine of a saved repair; no change kind writes it. */
const setsMachine = (authored: Record<string, unknown>) => {
  const operations = authored.operations as Record<string, unknown>[];
  const update = operations.find(
    (one) => one.operationId === `northstar.app:operation.${REPAIR}_update`,
  )!;
  return {
    ...authored,
    operations: [
      ...operations,
      {
        ...update,
        operationId: `northstar.app:operation.${REPAIR}_set_machine`,
        label: 'Another machine',
        confirmation: 'humanRequired',
        effect: {
          ...(update.effect as object),
          kind: 'setRelationEffect',
          relationId: relation(`${REPAIR}_machine`),
        },
      },
    ],
  };
};

test('the answer of a save tells nothing of a price that stayed to a person who may see neither price nor cost', async () => {
  const at = (local: string) => field(`${REPAIR}_${local}`);
  const amount = { type: 'decimal', scale: 2 };
  const w = await roleReadsWorldOf(
    'link-start-untold',
    installed(setsMachine, [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Repairs',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Remark', type: 'text' },
              { label: 'Cost', ...amount },
              { label: 'Price', ...amount, required: true },
            ],
          },
          {
            kind: 'addLink',
            entity: entity(REPAIR),
            label: 'Machine',
            target: entity(MACHINE),
            required: false,
          },
        ],
      },
      {
        ...start(REPAIR, at('price'), `this ${at('cost')}`),
        percent: '25',
        otherwise: `${relation(`${REPAIR}_machine`)} ${field(`${MACHINE}_sell_price`)}`,
      },
      // The role edits repairs, makes none, and sees no amount of them.
      (authored: Record<string, unknown>) => {
        const { kind, role } = technicianRole(authored);
        return {
          kind,
          role: {
            ...role,
            applicationPermissions: role.applicationPermissions.filter(
              (id) => !id.endsWith(`.${REPAIR}_create`),
            ),
          },
        };
      },
      hide(MACHINE, field(`${MACHINE}_sell_price`)),
      hide(REPAIR, at('cost'), at('price')),
    ]),
  );
  const [priced, bare] = [
    await w.made(MACHINE, { name: 'Loader', sell_price: '85' }),
    await w.made(MACHINE, { name: 'Pump' }),
  ];
  const repair = await w.made(REPAIR, { name: 'Leak' }, { machine: priced });
  const words = async () =>
    String(
      (await w.get(w.ana, REPAIR, repair))!.values[at('price_comes_from')],
    );
  assert.equal(await words(), 'Sell price of Machine');
  const input = {
    recordId: repair,
    expectedRevision: (await w.get(w.ana, REPAIR, repair))!.revision,
    target: bare,
  };
  await w.run(w.ana.actor, (view) => {
    const { operationMediation, operationGateway } = w.world.runtime;
    const operationId = `northstar.app:operation.${REPAIR}_set_machine`;
    return operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input as never,
        idempotencyKey: randomUUID(),
        confirmationGrant: operationMediation.issueConfirmationGrant(
          view,
          operationId,
          input as never,
        ),
      },
      operationMediation.issueInvocation(view, 'UI', COMPANY),
    );
  });
  assert.match(await words(), /^Stays at 85\.00: /u);
  await w.act(w.ana, REPAIR, 'update', repair, {
    patch: { [at('cost')]: '60' },
  });
  assert.match(
    await words(),
    /^Stays at 85\.00: .*Since then: Cost 60\.00 plus 25 %, which makes 75\.00, 10\.00 less/u,
  );
  const answer = await w.act(w.ben, REPAIR, 'update', repair, {
    patch: { [at('remark')]: 'Called back' },
  });
  assert.equal(answer.readBack!.values[at('remark')], 'Called back');
  assert.doesNotMatch(
    JSON.stringify(answer.readBack!.values),
    /Stays|Since then|85|60|75|10\.00|25 %/u,
    'the answer of the save tells what is hidden',
  );
  for (const local of ['cost', 'price', 'price_comes_from'])
    assert.ok(answer.readBack!.withheldFieldIds!.includes(at(local)), local);
  // Nor does the page, the list or the record as it is read.
  const seen = (await w.get(w.ben, REPAIR, repair))!;
  assert.doesNotMatch(JSON.stringify(seen.values), /Stays|85|60|75/u);
});
