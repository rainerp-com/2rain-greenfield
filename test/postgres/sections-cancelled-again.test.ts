// postgres-suite: postgres-360 (estimate 150 s)
/**
 * SECTIONS-ONE-BILL-1 on PostgreSQL, through the Customize service: a work
 * order that was cancelled for good makes room for another one. A later design
 * that lets a cancelled one be taken up again never gives a section two.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { N, entity, field, relation } from '../helpers/proof-names.js';
import { link, recordType, set } from '../helpers/three-in-one-setup.js';

const SECTION = 'custom_sections';
const WORK = 'custom_work_orders';
const named = { label: 'Name', type: 'text', required: true };
const design = () =>
  set([
    recordType('Sections', [named]),
    recordType('Work orders', [named]),
    link(entity(WORK), 'Section', entity(SECTION), false),
    {
      kind: 'declareLifecycle',
      entity: entity(WORK),
      initial: 'New',
      states: ['New', 'Done', 'Shut', 'Cancelled'].map((label) => ({ label })),
      transitions: [
        { label: 'Finish', from: 'New', to: 'Done' },
        // An end nobody marked as cancelled, whatever it is called.
        { label: 'Shut it', from: 'New', to: 'Shut' },
        { label: 'Cancel', from: 'New', to: 'Cancelled', cancels: true },
      ],
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make work order',
      source: entity(SECTION),
      target: {
        kind: 'create',
        entity: entity(WORK),
        backLink: relation(`${WORK}_section`),
        header: [{ from: field(`${SECTION}_name`), to: field(`${WORK}_name`) }],
        repeat: 'once',
      },
    },
  ]);

test(
  'a cancelled work order makes room, and never comes back beside another',
  {
    timeout: 900_000,
  },
  (t) =>
    withEphemeralPostgres(
      'sections-cancelled-again',
      async ({ connection: c, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'sections-cancelled-again',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const done = await opened.service.activate(drafted.patchId);
            assert.equal(done.status, 'activated', JSON.stringify(done));
          };
          await ship(design());
          const world = worldOver(
            app.runtime,
            String(c.database),
            '',
            options.tenantSlug,
            COMPANY,
          );
          const press = async (operation: string, id: string, type: string) =>
            world
              .invoke(operation, {
                recordId: id,
                expectedRevision: (await world.read(type, id)).revision,
              } as never)
              .then(
                (done) =>
                  done.outcome === 'succeeded' ? 'done' : JSON.stringify(done),
                (error: Error) => error.message,
              );
          const section = async (name: string) => {
            const recordId = randomUUID();
            await world.invoke(`${SECTION}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [field(`${SECTION}_name`)]: name },
              relations: {},
            } as never);
            return recordId;
          };
          const make = (id: string) =>
            press(`${SECTION}_work_orders_generate`, id, SECTION);
          const move = (action: string, id: string) =>
            press(`${WORK}_action_${action}`, id, WORK);
          const works = async (name: string) =>
            (await world.list(`${N}query.${WORK}_list`))
              .filter(({ values }) => values[field(`${WORK}_name`)] === name)
              .map(({ recordId }) => recordId);

          const again = /this record already raised one/u;
          await t.test(
            'cancelled: another one, once; done or only shut: none',
            async () => {
              const a = await section('A');
              assert.equal(await make(a), 'done');
              assert.match(await make(a), again);
              assert.equal(
                await move('cancel', (await works('A'))[0]!),
                'done',
              );
              const said = await Promise.all([make(a), make(a)]);
              assert.deepEqual(
                said.map((one) => one === 'done').sort(),
                [false, true],
                String(said),
              );
              assert.equal((await works('A')).length, 2);
              for (const [name, action] of [
                ['B', 'finish'],
                ['C', 'shut_it'],
              ] as const) {
                const id = await section(name);
                assert.equal(await make(id), 'done');
                assert.equal(
                  await move(action, (await works(name))[0]!),
                  'done',
                );
                assert.match(
                  await make(id),
                  again,
                  'a work order that was not cancelled made room for another',
                );
                assert.equal((await works(name)).length, 1);
              }
            },
          );
          await t.test(
            'the database lets go of a cancelled one only, whoever asks',
            async () => {
              const { rows } = await pool.query<{ t: string; e: string }>(
                'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.docgen_raised_records LIMIT 1',
              );
              const { rows: tables } = await pool.query<{ name: string }>(
                `SELECT v->>'physicalTableName' AS name
                 FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities') v
                WHERE v->>'entityId'=$3`,
                [rows[0]!.t, rows[0]!.e, entity(WORK)],
              );
              const client = await pool.connect();
              try {
                for (const name of ['B', 'C']) {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                    [rows[0]!.t, rows[0]!.e],
                  );
                  await assert.rejects(
                    client.query(
                      'SELECT platform.docgen_release_raised($1,$2,$3::uuid[])',
                      [tables[0]!.name, entity(WORK), await works(name)],
                    ),
                    /docgen\.releaseRefused/u,
                    'the database let go of a work order that stands',
                  );
                  await client.query('ROLLBACK');
                }
              } finally {
                client.release();
              }
            },
          );
          await t.test(
            'a design that takes a cancelled one up again: refused while another stands, and never two',
            async () => {
              await ship({
                kind: 'extendLifecycle',
                entity: entity(WORK),
                states: [],
                transitions: [
                  { label: 'Take up again', from: 'Cancelled', to: 'New' },
                  {
                    // No mark any more: today's design does not call it cancelled.
                    label: 'Set aside',
                    from: 'Done',
                    to: 'Cancelled',
                  },
                ],
              });
              const cancelled: string[] = [];
              const live: string[] = [];
              for (const id of await works('A')) {
                const { values } = await world.read(WORK, id);
                (JSON.stringify(values).includes(`${WORK}_cancelled`)
                  ? cancelled
                  : live
                ).push(id);
              }
              assert.deepEqual([cancelled.length, live.length], [1, 1]);
              assert.match(
                await move('take_up_again', cancelled[0]!),
                /another one was made in its place\. Cancel or archive that one before taking this one up again\./u,
                'two work orders stand for one section',
              );
              // Now that a cancelled one can come back, it stands in the way.
              const d = await section('D');
              assert.equal(await make(d), 'done');
              assert.equal(
                await move('cancel', (await works('D'))[0]!),
                'done',
              );
              assert.match(await make(d), again);
              assert.equal(
                await move('take_up_again', (await works('D'))[0]!),
                'done',
              );
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
