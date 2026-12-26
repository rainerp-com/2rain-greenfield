// postgres-suite: postgres-352 (estimate 150 s)
/**
 * BATCH-271, a joined test on PostgreSQL: "cancelled" is one rule
 * (`isCalledOff`) for the button that makes a record once
 * (SECTIONS-ONE-BILL-1) and for the total of what that button made
 * (MADE-PLAN-1), in the pages and in the database: a stage that only
 * cancelling actions lead to, also where a record may be brought back from it.
 * A request that is cancelled and made again counts once, and one that is
 * brought back counts once; a second one never stands beside it.
 *
 * The first stage is never cancelled, though a cancelling action leads back to
 * it (join review, B1): a new call stands in the way of another and counts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  draftMadeTotal,
  madeTotalOffers,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { changed } from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { N, entity, field, relation } from '../helpers/proof-names.js';
import { link, recordType, set } from '../helpers/three-in-one-setup.js';

const JOB = 'custom_visits';
const REQUEST = 'custom_requests';
const CALL = 'custom_calls';
const named = { label: 'Name', type: 'text', required: true };
const design = set([
  recordType('Visits', [named]),
  recordType('Requests', [named]),
  recordType('Calls', [named]),
  link(entity(REQUEST), 'Visit', entity(JOB), false),
  link(entity(CALL), 'Visit', entity(JOB), false),
  {
    kind: 'declareLifecycle',
    entity: entity(CALL),
    initial: 'New',
    states: ['New', 'Planned', 'Dropped'].map((label) => ({ label })),
    transitions: [
      { label: 'Plan', from: 'New', to: 'Planned' },
      // Called off, it is a new one again.
      { label: 'Call off', from: 'Planned', to: 'New', cancels: true },
      { label: 'Drop', from: 'Planned', to: 'Dropped', cancels: true },
      { label: 'Take up again', from: 'Dropped', to: 'Planned' },
    ],
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make call',
    source: entity(JOB),
    target: {
      kind: 'create',
      entity: entity(CALL),
      backLink: relation(`${CALL}_visit`),
      header: [{ from: field(`${JOB}_name`), to: field(`${CALL}_name`) }],
      repeat: 'once',
    },
  },
  {
    kind: 'declareLifecycle',
    entity: entity(REQUEST),
    initial: 'New',
    states: ['New', 'Cancelled'].map((label) => ({ label })),
    transitions: [
      { label: 'Cancel', from: 'New', to: 'Cancelled', cancels: true },
      { label: 'Take up again', from: 'Cancelled', to: 'New' },
    ],
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make request',
    source: entity(JOB),
    target: {
      kind: 'create',
      entity: entity(REQUEST),
      backLink: relation(`${REQUEST}_visit`),
      header: [{ from: field(`${JOB}_name`), to: field(`${REQUEST}_name`) }],
      repeat: 'once',
    },
  },
]);
const total = (now: typeof firstPartyAuthored, made: string, label: string) =>
  draftMadeTotal(madeTotalOffers(normalizeApplicationPackage(now)), {
    entityId: entity(JOB),
    madeEntityId: entity(made),
    measure: 'count',
    label,
  });
const drawn = changed(firstPartyAuthored, design);
const requestsMade = total(drawn, REQUEST, 'Requests made');
const callsMade = total(changed(drawn, requestsMade), CALL, 'Calls made');

test(
  'a request cancelled and made again counts once, and so does one brought back',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'batch-271-cancelled',
      async ({ connection: c, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'batch-271-cancelled',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          for (const change of [design, set([requestsMade, callsMade])]) {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const done = await opened.service.activate(drafted.patchId);
            assert.equal(done.status, 'activated', JSON.stringify(done));
          }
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
          const make = (id: string) =>
            press(`${JOB}_requests_generate`, id, JOB);
          const move = (action: string, id: string) =>
            press(`${REQUEST}_action_${action}`, id, REQUEST);
          const visit = async (name: string) => {
            const recordId = randomUUID();
            await world.invoke(`${JOB}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [field(`${JOB}_name`)]: name },
              relations: {},
            } as never);
            return recordId;
          };
          /** What the visit's own page counts. */
          const counted = async (id: string) =>
            String(
              (await world.read(JOB, id)).values[field(`${JOB}_requests_made`)],
            );
          const requests = async (name: string) =>
            (await world.list(`${N}query.${REQUEST}_list`))
              .filter(({ values }) => values[field(`${REQUEST}_name`)] === name)
              .map(({ recordId, values }) => ({
                recordId,
                stands: !JSON.stringify(values).includes(
                  `${REQUEST}_cancelled`,
                ),
              }));

          const a = await visit('A');
          assert.equal(await make(a), 'done');
          assert.equal(await counted(a), '1');
          const [first] = await requests('A');
          assert.equal(await move('cancel', first!.recordId), 'done');
          assert.equal(await counted(a), '0', 'a cancelled request is counted');
          assert.equal(
            await make(a),
            'done',
            'a cancelled request that may come back stands in the way',
          );
          assert.equal(await counted(a), '1');
          // It comes back only while no other stands in its place.
          assert.match(
            await move('take_up_again', first!.recordId),
            /another one was made in its place/u,
            'two requests stand for one visit',
          );
          const second = (await requests('A')).find(
            ({ recordId }) => recordId !== first!.recordId,
          )!;
          assert.equal(await move('cancel', second.recordId), 'done');
          assert.equal(await move('take_up_again', first!.recordId), 'done');
          assert.equal(
            await counted(a),
            '1',
            'a request that was brought back does not count once',
          );
          assert.match(await make(a), /this record already raised one/u);

          // Made again and brought back at one moment: one of the two.
          for (let round = 1; round <= 6; round += 1) {
            const name = `Round ${String(round)}`;
            const id = await visit(name);
            assert.equal(await make(id), 'done');
            const [one] = await requests(name);
            assert.equal(await move('cancel', one!.recordId), 'done');
            const said = await Promise.all([
              make(id),
              move('take_up_again', one!.recordId),
            ]);
            assert.equal(
              said.filter((answer) => answer === 'done').length,
              1,
              said.join(' | '),
            );
            assert.equal(
              (await requests(name)).filter(({ stands }) => stands).length,
              1,
              'two requests stand for one visit after both at once',
            );
            assert.equal(await counted(id), '1');
          }
          const { rows } = await pool.query<{ n: string }>(
            `SELECT count(*)::text AS n FROM platform.docgen_raised_records
              WHERE released_at IS NULL AND target_entity_id=$1
              GROUP BY source_record_id HAVING count(*) > 1`,
            [entity(REQUEST)],
          );
          assert.deepEqual(rows, []);

          // B1: only a cancelling action leads back to New, where every new
          // call stands: it is made once, and it counts.
          const b = await visit('B');
          const call = () => press(`${JOB}_calls_generate`, b, JOB);
          const step = (action: string, id: string) =>
            press(`${CALL}_action_${action}`, id, CALL);
          const calls = async () =>
            String(
              (await world.read(JOB, b)).values[field(`${JOB}_calls_made`)],
            );
          const ids = async () =>
            (await world.list(`${N}query.${CALL}_list`)).map(
              ({ recordId }) => recordId,
            );
          const once = /this record already raised one/u;
          assert.equal(await call(), 'done');
          assert.equal(await calls(), '1', 'a new call is not counted');
          assert.match(await call(), once, 'a new call is made twice');
          const [one, ...more] = await ids();
          assert.deepEqual(more, []);
          assert.equal(await step('plan', one!), 'done');
          assert.equal(await step('call_off', one!), 'done');
          assert.equal(await calls(), '1', 'a call that is new again is lost');
          assert.match(await call(), once);
          // Dropped, it makes room; the new one then stands in its way at New.
          assert.equal(await step('plan', one!), 'done');
          assert.equal(await step('drop', one!), 'done');
          assert.equal(await calls(), '0');
          assert.equal(await call(), 'done');
          assert.match(
            await step('take_up_again', one!),
            /another one was made in its place/u,
            'the database let go of a new call',
          );
          assert.equal(await calls(), '1');
          assert.equal((await ids()).length, 2);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
