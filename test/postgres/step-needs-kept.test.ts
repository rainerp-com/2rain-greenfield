// postgres-suite: postgres-1088 (estimate 60 s)
/**
 * OUTSIDE-1-A2 on PostgreSQL, what the random comparison cannot see: somebody
 * who sees only their own records, a role without the lines, and an action that
 * brings a value itself, by an approval or by a step of its own. Made-up types
 * only; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StepNeeds } from '../../packages/canonical-model/src/step-needs.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  asks,
  compares,
  field,
  money,
  NOTE,
  NS,
  operation,
  own,
  QUILLON,
  relation,
  through,
  today,
  TOTAL_ABOVE,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { differs } from '../helpers/needs-beside.js';
import {
  COMPANY,
  names,
  roleReadsWorldOf,
} from '../helpers/role-reads-world.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { releaseOf } from '../helpers/time-billing-fixture.js';

type World = Awaited<ReturnType<typeof roleReadsWorldOf>>;
const Z = 'custom_zibbet';
const TINKER = 'technician';
const QUILLON_LINES = `${NS}:entity.custom_quillon_lines`;
const ACTIONS = [
  'By the other',
  'If the other',
  'By its lines',
  'By their lines',
  'Sign off',
  'By the total',
  'Without one',
  'Without its like',
];
const actionOf = (label: string) =>
  `action_${label.toLowerCase().replaceAll(' ', '_')}`;
const link = (entity: string, label: string, target: string) => ({
  kind: 'addLink',
  entity,
  label,
  target,
});
const feeAbove = (value: string) =>
  compares(own('custom_zibbet_fee'), 'greaterThan', money(value));

/** "Has none": no record names it by this link and is in this stage. */
const hasNone = (by: string, stage: string) => ({
  kind: 'not',
  schemaVersion: 'v6',
  term: {
    kind: 'linkedHas',
    schemaVersion: 'v6',
    relationId: relation(by),
    stateIds: [`${NS}:state.${stage}`],
  },
});

const CHAIN: readonly unknown[] = [
  ...ZIBBET_DESIGN,
  link(ZIBBET, 'Keeper', `${NS}:entity.party`),
  link(ZIBBET, 'Replaces', ZIBBET),
  link(ZIBBET, 'Base', QUILLON),
  {
    kind: 'addLineTable',
    entity: QUILLON,
    label: 'Quillon lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Way', type: 'choice', options: ['Good', 'Bad'] },
    ],
  },
  link(QUILLON_LINES, 'Zibbet', ZIBBET),
  link(QUILLON, 'Of Zibbet', ZIBBET),
  {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: ACTIONS.map((label) => ({ label: `Done ${label}` })),
    transitions: ACTIONS.map((label) => ({
      label,
      from: 'Draft',
      to: `Done ${label}`,
    })),
  },
  // Another Zibbet, over a link of the type to itself.
  asks(
    {
      kind: 'linkedIn',
      link: relation('custom_zibbet_replaces'),
      states: ['Sent'],
      whenEmpty: 'allow',
    },
    undefined,
    { action: 'By the other' },
  ),
  asks(
    NOTE,
    compares(
      through('custom_zibbet_replaces', 'custom_zibbet_fee'),
      'greaterThan',
      money('100'),
    ),
    { action: 'If the other' },
  ),
  // The lines of a Quillon, from here and from there.
  asks(
    {
      kind: 'linkedActive',
      link: relation('custom_zibbet_base'),
      line: {
        lines: relation('custom_quillon_lines_parent'),
        answers: [{ field: field('custom_quillon_lines_way'), answer: 'Good' }],
      },
    },
    undefined,
    { action: 'By its lines' },
  ),
  asks(
    {
      kind: 'linkedHereIn',
      link: relation('custom_quillon_lines_zibbet'),
      throughLines: true,
      states: ['Open'],
    },
    undefined,
    { action: 'By their lines' },
  ),
  // The fee is typed in with the request for a yes.
  {
    kind: 'requireApproval',
    entity: ZIBBET,
    action: 'Sign off',
    argumentFields: [field('custom_zibbet_fee')],
    requesterMayDecide: true,
  },
  asks({ kind: 'numberGiven', field: field('custom_zibbet_fee') }, undefined, {
    action: 'Sign off',
  }),
  asks(NOTE, feeAbove('100'), { action: 'Sign off' }),
  // Its own step writes the day the note goes by. Of a type nobody is kept to
  // their own records of: there an action has no steps.
  {
    kind: 'addField',
    entity: QUILLON,
    field: { label: 'Back on', type: 'date' },
  },
  {
    kind: 'extendLifecycle',
    entity: QUILLON,
    states: [{ label: 'Stamped' }],
    transitions: [{ label: 'Stamp', from: 'Draft', to: 'Stamped' }],
  },
  {
    kind: 'addLinkedStep',
    entity: QUILLON,
    action: 'Stamp',
    operation: operation('custom_quillon_update'),
    setField: {
      fieldId: field('custom_quillon_back_on'),
      value: { kind: 'today' },
    },
  },
  asks(
    { kind: 'textGiven', field: field('custom_quillon_note') },
    compares(own('custom_quillon_back_on'), 'lessThan', today(7)),
    { entity: QUILLON, action: 'Stamp' },
  ),
  asks(NOTE, TOTAL_ABOVE('1000'), { action: 'By the total' }),
  // OUTSIDE-1-A3: only where no Quillon, and no other Zibbet, names it.
  asks(NOTE, hasNone('custom_quillon_of_zibbet', 'custom_quillon_open'), {
    action: 'Without one',
  }),
  asks(NOTE, hasNone('custom_zibbet_replaces', 'custom_zibbet_sent'), {
    action: 'Without its like',
  }),
];

const applied = (patches: readonly unknown[]) => {
  const done = applyCustomizationPatches(
    readApp() as never,
    patches.map((patch): CustomizationPatch => {
      const read = parseCustomizationPatch(patch);
      assert.ok(read.status === 'parsed', JSON.stringify([patch, read]));
      return read.patch;
    }),
  );
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
  return done.authored as unknown as Record<string, unknown>;
};
/** Somebody who sees only the Zibbets they keep. */
const release = () => {
  const permissions = (applied(CHAIN).permissions as { permissionId: string }[])
    .map(({ permissionId }) => permissionId)
    .filter((id) => id.includes(':permission.custom_'));
  return releaseOf({
    ...applied([
      ...CHAIN,
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: TINKER,
          label: 'Tinker',
          applicationPermissions: permissions,
        },
      },
      {
        kind: 'declareRoleReads',
        roleKey: TINKER,
        entity: ZIBBET,
        hiddenFields: [],
        ownBy: relation('custom_zibbet_keeper'),
      },
    ]),
    package: readApp().package,
  });
};

test(
  'what a step still needs, where a person or an action is special',
  { timeout: 600_000 },
  async (t) => {
    const w = await roleReadsWorldOf('needs-kept', release());
    const told = async (
      actor: World['ana']['actor'],
      recordId: string,
      action: string,
      local = Z,
    ): Promise<StepNeeds> => {
      const all = await w.run(actor, (view) =>
        w.world.runtime.operationGateway.whatIsNeeded(
          view as never,
          { entityId: `${NS}:entity.${local}`, recordId },
          [operation(`${local}_${actionOf(action)}`)],
          COMPANY,
        ),
      );
      assert.equal(all?.length, 1, 'the page of the record is theirs to read');
      return all![0]!;
    };
    /** All that the page tells of one thing. */
    const said = async (
      actor: World['ana']['actor'],
      recordId: string,
      action: string,
    ) =>
      (await told(actor, recordId, action)).needs.map(
        ({ state, asked, sentence }) => ({
          state,
          asked,
          ...(sentence !== undefined && { sentence }),
        }),
      );
    const states = async (...of: Parameters<typeof said>) =>
      (await said(...of)).map(({ state, asked }) => `${state} ${asked}`);
    /** Null, or why the press was refused. */
    const refusal = (work: Promise<{ readonly outcome: string }>) =>
      work.then(
        ({ outcome }) => {
          assert.equal(outcome, 'succeeded');
          return null;
        },
        (error: unknown) => {
          assert.equal(
            (error as { code?: string }).code,
            'MODULE_TRANSITION_GUARD_REFUSED',
            String(error),
          );
          return (error as Error).message;
        },
      );
    const mine = { keeper: w.ben.worker };

    await t.test(
      'another record of the same type is told to nobody who sees only their own',
      async () => {
        await w.holdsOnly(w.ben, { key: TINKER, may: () => true });
        const hers = await w.made(Z, { name: 'Hush', fee: '500' });
        const id = await w.made(
          Z,
          { name: 'His' },
          { ...mine, replaces: hers },
        );
        assert.deepEqual(names(await w.list(w.ben, Z), Z), ['His']);
        assert.deepEqual(await states('manager', id, 'By the other'), [
          'missing yes',
        ]);
        assert.deepEqual(await states('manager', id, 'If the other'), [
          'missing yes',
        ]);
        const seen = async () => ({
          thing: await said('buyer', id, 'By the other'),
          when: await said('buyer', id, 'If the other'),
        });
        const first = await seen();
        assert.deepEqual(
          first.thing,
          [{ state: 'looked', asked: 'yes' }],
          'OUTSIDE-1-A2 own thing',
        );
        assert.deepEqual(
          first.when.map(({ asked }) => asked),
          ['unknown'],
          'OUTSIDE-1-A2 own when',
        );
        // Hers is something else now, and Ben reads the same.
        await w.act(w.ana, Z, 'update', hers, {
          patch: { [field('custom_zibbet_fee')]: '5' },
        });
        await w.act(w.ana, Z, 'action_send', hers);
        assert.deepEqual(await states('manager', id, 'By the other'), [
          'met yes',
        ]);
        assert.deepEqual(await states('manager', id, 'If the other'), []);
        assert.deepEqual(await seen(), first, 'OUTSIDE-1-A2 own told');
        // What is asked by the record itself he is told as before.
        assert.deepEqual(await states('buyer', id, 'By the total'), []);
        await w.made(
          `${Z}_lines`,
          { line_number: '1', amount: '1000.01' },
          { parent: id },
        );
        assert.deepEqual(await states('buyer', id, 'By the total'), [
          'missing yes',
        ]);
      },
    );

    await t.test(
      'what rests on lines is told to nobody who may not read the lines',
      async () => {
        const base = await w.made('custom_quillon', { name: 'Q' });
        const id = await w.made(Z, { name: 'Lined' }, { base });
        const line = (way: string) =>
          w.made(
            'custom_quillon_lines',
            {
              line_number: way === 'good' ? '1' : '2',
              way: `${NS}:option.custom_quillon_lines_way_${way}`,
            },
            { parent: base, zibbet: id },
          );
        await line('bad');
        const both = ['By its lines', 'By their lines'] as const;
        // All of it but the lines of a Quillon.
        await w.holdsOnly(w.ben, {
          key: 'desk',
          may: (key) => !/custom_quillon_lines/u.test(key),
        });
        for (const action of both) {
          assert.deepEqual(await states('manager', id, action), [
            'missing yes',
          ]);
          assert.deepEqual(
            await said('buyer', id, action),
            [{ state: 'looked', asked: 'yes' }],
            'OUTSIDE-1-A2 lines',
          );
        }
        await line('good');
        await w.act(w.ana, 'custom_quillon', 'action_open_it', base);
        for (const action of both) {
          assert.deepEqual(await states('manager', id, action), ['met yes']);
          assert.deepEqual(
            await said('buyer', id, action),
            [{ state: 'looked', asked: 'yes' }],
            'OUTSIDE-1-A2 lines',
          );
        }
        // Nor a total of lines, by a thing that is asked above an amount.
        const sum = await w.made(Z, { name: 'Summed' });
        const add = (amount: string, at: string) =>
          w.made(`${Z}_lines`, { line_number: at, amount }, { parent: sum });
        await add('1000', '1');
        await w.holdsOnly(w.ben, {
          key: 'desk',
          may: (key) => !/custom_zibbet_lines/u.test(key),
        });
        const kept = await said('buyer', sum, 'By the total');
        assert.deepEqual(
          kept.map(({ asked }) => asked),
          ['unknown'],
          'OUTSIDE-1-A2 total',
        );
        assert.deepEqual(await states('manager', sum, 'By the total'), []);
        await add('0.01', '2');
        assert.deepEqual(await states('manager', sum, 'By the total'), [
          'missing yes',
        ]);
        assert.deepEqual(
          await said('buyer', sum, 'By the total'),
          kept,
          'OUTSIDE-1-A2 total',
        );
        // With the lines he is told.
        await w.holdsOnly(w.ben, { key: 'desk', may: () => true });
        for (const action of both)
          assert.deepEqual(await states('buyer', id, action), ['met yes']);
      },
    );

    await t.test(
      'whether something names the record is told to nobody who may not read it',
      async () => {
        const unseen = async (id: string, action: string) => {
          const all = await said('buyer', id, action);
          assert.deepEqual(
            all.map(({ asked }) => asked),
            ['unknown'],
            'OUTSIDE-1-A3 namers',
          );
          return all;
        };
        // All of it but the Quillons.
        await w.holdsOnly(w.ben, {
          key: 'desk',
          may: (key) => !/custom_quillon/u.test(key),
        });
        const id = await w.made(Z, { name: 'Named' }, mine);
        const first = await unseen(id, 'Without one');
        assert.deepEqual(await states('manager', id, 'Without one'), [
          'missing yes',
        ]);
        const one = await w.made(
          'custom_quillon',
          { name: 'Names it' },
          { of_zibbet: id },
        );
        await w.act(w.ana, 'custom_quillon', 'action_open_it', one);
        assert.deepEqual(await states('manager', id, 'Without one'), []);
        assert.deepEqual(await unseen(id, 'Without one'), first);
        // Another one of the same type, for somebody who sees only their own.
        await w.holdsOnly(w.ben, { key: TINKER, may: () => true });
        const before = await unseen(id, 'Without its like');
        assert.deepEqual(await states('manager', id, 'Without its like'), [
          'missing yes',
        ]);
        const like = await w.made(Z, { name: 'Like it' }, { replaces: id });
        await w.act(w.ana, Z, 'action_send', like);
        assert.deepEqual(await states('manager', id, 'Without its like'), []);
        assert.deepEqual(await unseen(id, 'Without its like'), before);
      },
    );

    await t.test(
      'what is typed in with the request for a yes is told as that',
      async () => {
        const signOff = async (
          values: Readonly<Record<string, string>>,
          fee: string,
        ) => {
          const id = await w.made(Z, { name: 'Asked', ...values });
          const page = await told('manager', id, 'Sign off');
          const { revision } = (await w.get(w.ana, Z, id))!;
          const input = {
            recordId: id,
            expectedRevision: revision,
            arguments: { [field('custom_zibbet_fee')]: fee },
          };
          const local = `${Z}_${actionOf('Sign off')}`;
          const { recordApprovals } = w.world.runtime;
          const refused = await refusal(
            (async () => {
              const approval = await w.run('manager', (view) =>
                recordApprovals.submit(view, operation(local), input, COMPANY),
              );
              await w.run('manager', (view) =>
                recordApprovals.decide(view, approval, 'APPROVED', 'ok'),
              );
              return w.invokeAs(w.ana, local, input);
            })(),
          );
          return { page, refused };
        };
        const small = await signOff({}, '100');
        assert.deepEqual(
          small.page.needs.map(({ state, asked }) => `${state} ${asked}`),
          ['press yes', 'missing press'],
          'OUTSIDE-1-A2 approval',
        );
        assert.equal(small.refused, null);
        const large = await signOff({ fee: '5' }, '100.01');
        assert.match(large.refused ?? '', /“Note” on Asked is empty/u);
        assert.equal(
          differs(large.page, large.refused),
          null,
          'OUTSIDE-1-A2 approval',
        );
      },
    );

    /** A step is read before the yes, and the yes carries what was read. */
    const stamp = (recordId: string) =>
      w.run('manager', async (view) => {
        const { operationGateway: gateway, operationMediation: mediation } =
          w.world.runtime;
        const operationId = operation('custom_quillon_action_stamp');
        const { review, input, grant } = await gateway.prepareMoveReview(
          view as never,
          mediation.issueInvocation(view as never, 'UI'),
          operationId,
          recordId,
          COMPANY,
        );
        // The look before the yes is refused as the press is.
        if (review.stopped) throw review.stopped as Error;
        assert.ok(input && grant, JSON.stringify(review));
        return gateway.invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant: grant,
          },
          mediation.issueInvocation(view as never, 'UI'),
        );
      });
    await t.test(
      'what the action’s own step writes is told as that',
      async () => {
        const Q = 'custom_quillon';
        const id = await w.made(Q, { name: 'Stamped', back_on: '2099-01-01' });
        const page = await told('manager', id, 'Stamp', Q);
        const refused = await refusal(stamp(id));
        assert.match(refused ?? '', /“Note” on Stamped is empty/u);
        assert.equal(differs(page, refused), null, 'OUTSIDE-1-A2 own step');
        assert.deepEqual(
          page.needs.map(({ state, asked }) => `${state} ${asked}`),
          ['missing press'],
          'OUTSIDE-1-A2 own step',
        );
      },
    );
  },
);
