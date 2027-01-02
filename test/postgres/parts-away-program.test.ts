// postgres-suite: postgres-653 (estimate 150 s)
/**
 * PARTS-1, slice 2: a program from outside at the real door, on a record type that
 * no code names, with the parts there and with them away: what it sends, what it is
 * told, what it reads; and the database itself, which refuses a box that is away when
 * the program that answers forgets to.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import { partAwayOf } from '../../packages/canonical-model/src/parts-away.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  authoredWith,
  baseAuthored,
} from '../helpers/change-history-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { fixed, kitePart, without } from '../helpers/parts-away-world.js';
import { NS, ZIBBETS } from '../helpers/program-door-world.js';
import {
  field,
  hides,
  TYPES,
  withSignedApp,
  ZIBBET,
} from '../helpers/signed-app-world.js';

const GALE = `${NS}option.custom_zibbet_wind_gale`;
const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
/** A box with a filler, one without, an answer. */
const PARTS = [
  kitePart('Weights', {
    boxes: () => [
      { fieldId: field('weight'), fill: fixed('1') },
      { fieldId: field('rate') },
    ],
  }),
  kitePart('Gales', {
    choices: () => [{ fieldId: field('wind'), optionId: GALE }],
  }),
];
const design = {
  ...authoredWith([
    ...TYPES.patches,
    {
      kind: 'addField',
      entity: ZIBBET,
      field: { label: 'Wind', type: 'choice', options: ['Calm', 'Gale'] },
    },
    // An app makes alone only what is still a draft.
    {
      kind: 'declareLifecycle',
      entity: ZIBBET,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Done' }],
      transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
    },
  ]),
  package: baseAuthored().package,
};
const releaseOf = (away: boolean) =>
  rentalApplication(
    (away ? without(design, ...PARTS) : design) as never,
    customPermissionBindings(design),
  );

for (const scope of ['there', 'away', 'by company'])
  test(`an app, with the parts ${scope}`, { timeout: 600_000 }, async () => {
    const away = scope === 'away';
    const byCompany = scope === 'by company';
    await withSignedApp(
      [
        {
          kind: 'saveStaffRole',
          role: {
            roleKey: 'yard-app',
            label: 'Yard app',
            applicationPermissions: ['create', 'read', 'update'].map(right),
            choices: ['app', 'appAlone'],
          },
        },
        // The app's signed terms do not offer either company box.
        ...(byCompany ? [hides(field('rate'), field('weight'))] : []),
      ],
      async (app) => {
        if (byCompany) {
          // The compiler runs in another process and cannot see the test
          // engine. Supply its declaration as in part-press-world. The owner
          // still has to choose the company, through the ordinary database door.
          const {
            partId: part,
            label,
            boxes,
          } = partAwayOf(
            design,
            registerEnginePart({
              ...PARTS[0]!,
              partId: 'made.up:part.local_weight',
              width: 'company',
            }),
          );
          await app.pool.query(
            `INSERT INTO platform.part_things
               (tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
             SELECT tenant_id,environment_id,$3,'company',$4,'{}','{}','{}','{}','{}',$5,release_id
               FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
            [app.tenant, app.environment, part, label, JSON.stringify(boxes)],
          );
          await app.byOwner(
            "SELECT platform.part_row_add($1,$2,NULL,NULL,'chosen',NULL,NULL)",
            [app.company, part],
          );
          const { rows } = await app.pool.query<{ state: string }>(
            `SELECT state FROM platform.part_rows
              WHERE (tenant_id, environment_id, company_id, part) = ($1,$2,$3,$4)
                AND thing_id IS NULL ORDER BY change_no DESC LIMIT 1`,
            [app.tenant, app.environment, app.company, part],
          );
          assert.equal(rows[0]?.state, 'chosen');
        }
        if ((await app.choose()) === 'needsPasskey') await app.sign();
        const table = await app.tableOf('custom_zibbet');
        const column = (name: string) => physicalNameFor('column', field(name));
        const stored = async (id: string) => {
          const { rows } = await app.pool.query<Record<string, unknown>>(
            `SELECT ${column('weight')}::float AS weight, ${column('rate')}::float AS rate, ${column('wind')} AS wind FROM ${table} WHERE record_id=$1`,
            [id],
          );
          const { weight, rate, wind } = rows[0]!;
          return [weight, rate, wind];
        };
        const count = async () =>
          (
            await app.pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM ${table}`,
            )
          ).rows[0]!.n;
        const send = async (
          values: Record<string, unknown>,
          asked: object = { act: act('create') },
          path: 'ask' | 'do' = 'do',
        ) => {
          await app.forgetCalls();
          return app.call(
            app.connection,
            app.key,
            { ...asked, key: randomUUID(), values },
            { path },
          );
        };
        const named = (name: string, more: Record<string, unknown> = {}) => ({
          [field('name')]: name,
          ...more,
        });
        const read = async () => {
          await app.forgetCalls();
          return JSON.stringify(
            (await app.call(app.connection, app.key, { list: ZIBBETS })).body,
          );
        };
        const everything = {
          [field('weight')]: '7',
          [field('rate')]: '3',
          [field('wind')]: GALE,
        };
        // The login that writes for an app asks the database, which has a list of
        // its own: nothing of a part that is away is on it, but a filler on what
        // is new. So it refuses too, should the program that answers forget.
        const past = async (
          name: 'create' | 'update',
          record: string,
          revision: number | null,
          given?: Record<string, unknown>,
        ) => {
          await app.forgetCalls();
          const held = await app.taken({
            connection: app.connection,
            company: app.company,
            key: app.key,
            principal: app.principal,
          });
          const live = (
            await app.pool.query<{ p: string; r: string; f: string }>(
              'SELECT pointer_id AS p, release_id AS r, fence::text AS f FROM platform.active_release_pointers',
            )
          ).rows[0]!;
          try {
            return await withTrustedRequestTransaction(
              app.pools.program,
              await app.contextOf(held),
              async (client) => {
                if (!given) {
                  const { rows } = await client.query<{ fills: string[] }>(
                    "SELECT platform.program_act_stand($1)->'fills' AS fills",
                    [act(name)],
                  );
                  assert.ok(rows[0]!.fills.includes(field('weight')));
                  assert.ok(
                    !rows[0]!.fills.includes(field('rate')),
                    'the signed line offered an empty box as a filler',
                  );
                  return;
                }
                await client.query(
                  'SELECT platform.program_act_open($1,$2,$3,$4,$5)',
                  [act(name), randomUUID(), live.p, live.r, live.f],
                );
                const { rows } = await client.query<{ done: boolean }>(
                  'SELECT platform.program_act_write($1,$2,$3) AS done',
                  [record, revision, JSON.stringify(given)],
                );
                assert.equal(rows[0]!.done, true);
                // Stop immediately after the write, before the deferred
                // history check can supply an unrelated refusal.
                throw new Error('direct write reached the row');
              },
            );
          } finally {
            await app.close(held);
          }
        };
        const withWeight = { [field('weight')]: '1' };
        const directCreate = (values: Record<string, unknown>) =>
          past('create', randomUUID(), null, named('Elm', values));

        if (byCompany) {
          const countBefore = await count();
          // This engine box is still in the release. Its company
          // has chosen it for later. Even a direct write has to use
          // its automatic value, although the app was never offered it.
          await assert.rejects(
            directCreate(withWeight),
            /direct write reached the row/u,
          );
          await assert.rejects(
            directCreate({}),
            /program\.beyondTheAct/u,
            'a program omitted the company filler',
          );
          for (const wrong of [
            { [field('weight')]: '3' },
            { [field('weight')]: null },
            { ...withWeight, [field('rate')]: '3' },
          ])
            await assert.rejects(directCreate(wrong), /program\.beyondTheAct/u);
          const made = await send(named('Willow'));
          assert.equal(made.status, 200, JSON.stringify(made.body));
          assert.deepEqual(await stored(made.body.record!), [1, null, null]);
          await assert.rejects(
            past('update', made.body.record!, 1, withWeight),
            /program\.beyondTheAct/u,
          );
          assert.equal(await count(), countBefore + 1);
          return;
        }
        if (!away) {
          const made = await send(named('Alder', everything));
          assert.equal(made.status, 200, JSON.stringify(made.body));
          assert.deepEqual(await stored(made.body.record!), [7, 3, GALE]);
          assert.ok((await read()).includes(field('weight')));
          return;
        }

        const quiet = await send(named('Birch'));
        assert.equal(quiet.status, 200, JSON.stringify(quiet.body));
        const old = quiet.body.record!;
        assert.deepEqual(await stored(old), [1, null, null]);
        // The filler itself is taken without a word.
        const same = await send(named('Cedar', { [field('weight')]: '1.00' }));
        assert.equal(same.status, 200, JSON.stringify(same.body));
        assert.deepEqual(await stored(same.body.record!), [1, null, null]);

        // As it lay there from before; what an edit would write over.
        await app.pool.query(
          `UPDATE ${table} SET ${column('weight')}=12.5, ${column('wind')}=$2 WHERE record_id=$1`,
          [old, GALE],
        );
        const before = await count();
        const edits = { act: act('update'), record: old, revision: 1 };
        for (const [values, asked, name, part, sent] of [
          [{ [field('weight')]: '7' }, null, 'Weight', 'Weights', 'weight'],
          [{ [field('rate')]: '3' }, null, 'Rate', 'Weights', 'rate'],
          [{ [field('wind')]: GALE }, null, 'Gale', 'Gales', 'wind'],
          [{ [field('weight')]: '1' }, edits, 'Weight', 'Weights', 'weight'],
          [{ [field('wind')]: GALE }, edits, 'Gale', 'Gales', 'wind'],
        ] as const)
          for (const path of ['do', 'ask'] as const) {
            const told = await send(
              asked ? values : named('Dogwood', values),
              asked ?? undefined,
              path,
            );
            assert.equal(told.status, 422, JSON.stringify(told.body));
            assert.deepEqual(told.body, {
              error: `“${name}” belongs to “${part}”, which this company does not have.`,
              field: field(sent),
            });
          }
        assert.equal(await count(), before);
        assert.deepEqual(await stored(old), [12.5, null, GALE]);
        const renamed = await send(named('Birch again'), edits);
        assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
        assert.deepEqual(await stored(old), [12.5, null, GALE]);

        const told = await read();
        assert.ok(told.includes('Birch again'), told);
        for (const gone of [field('weight'), field('rate'), '12.5'])
          assert.ok(!told.includes(gone), `${gone}: ${told}`);

        await past('create', randomUUID(), null);
        await assert.rejects(
          directCreate(withWeight),
          /direct write reached the row/u,
        );
        for (const [values, problem] of [
          [{ ...withWeight, [field('rate')]: '3' }, 'a box without a filler'],
          [{ [field('weight')]: '3' }, 'another filler'],
          [{}, 'an omitted filler'],
          [{ [field('weight')]: null }, 'a null filler'],
          [{ ...withWeight, [field('wind')]: GALE }, 'an absent answer'],
        ] as const)
          await assert.rejects(
            directCreate(values),
            /program\.beyondTheAct/u,
            `database accepted ${problem}`,
          );
        await assert.rejects(
          past('update', old, 2, { [field('wind')]: GALE }),
          /program\.beyondTheAct/u,
        );
        for (const sent of ['weight', 'rate'])
          await assert.rejects(
            past('update', old, 2, { [field(sent)]: '1' }),
            /program\.beyondTheAct/u,
          );
        assert.equal(await count(), before);
        assert.deepEqual(await stored(old), [12.5, null, GALE]);

        // A completed record with the same ID in another company is no
        // evidence of the state of the row that was just changed.
        const other = await send(named('Cedar across town'));
        assert.equal(other.status, 200, JSON.stringify(other.body));
        const finished = await app.invoke('custom_zibbet_action_finish', {
          recordId: other.body.record!,
          expectedRevision: 1,
        });
        assert.equal(finished.outcome, 'succeeded');
        const shadow = await app.pool.query(
          `UPDATE ${table} SET record_id = $1, legal_entity_id = $2 WHERE legal_entity_id = $3 AND record_id = $4`,
          [old, app.secondCompany, app.company, other.body.record!],
        );
        assert.equal(shadow.rowCount, 1);
        await assert.rejects(
          past('update', old, 2, named('Birch once more')),
          /direct write reached the row/u,
          'the writer used the other company’s state',
        );
        const after = await app.pool.query(
          `SELECT ${column('name')} AS name FROM ${table} WHERE record_id=$1 ORDER BY 1`,
          [old],
        );
        assert.deepEqual(after.rows, [
          { name: 'Birch again' },
          { name: 'Cedar across town' },
        ]);
      },
      releaseOf(away),
    );
  });
