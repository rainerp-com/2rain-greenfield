// postgres-suite: postgres-475 (estimate 130 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: the promises a wrong number would break in
 * silence, each by itself. Two companies never share a series; many people at
 * once never get one number twice, also where the database has no unique key
 * to stop them; an archived record's number is not given again; and "Give
 * numbers" goes from the oldest record on, over more than one press.
 *
 * Jobs and agreements are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { runNumbering } from '../../packages/postgres-provider/src/active-numbering.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  AGREEMENTS,
  JOBS,
  NUMBERED,
  numbersForm,
  NUMBER_SETUP,
} from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field, N, words } from '../helpers/proof-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const NUMBER = field(`${JOBS}_job_number`);
/** Shared by every company, so no company's row makes two people wait for each
 * other; and called by a field that was there, so no unique key helps either. */
const DEPOTS = 'custom_depots';
const DEPOT_STEPS = [
  {
    name: 'Depots, shared by every company',
    draft: () => ({
      kind: 'addRecordType',
      label: 'Depots',
      companyOwnership: 'tenantShared',
      fields: [
        { label: 'Depot number', type: 'text', required: true },
        { label: 'Place', type: 'text', required: false },
      ],
    }),
  },
  {
    name: 'Depots are numbered',
    draft: () => ({
      kind: 'declareNumbering',
      entity: `${N}entity.${DEPOTS}`,
      numberField: field(`${DEPOTS}_depot_number`),
      prefix: 'D',
      start: '0011',
      earlier: 'keep',
    }),
  },
];

test(
  'numbers that would be wrong in silence',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'own-numbering-guards',
      async ({ connection: c, pool }) => {
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            composeSteps([
              ...NUMBER_SETUP,
              NUMBERED.jobs,
              NUMBERED.agreements,
              ...DEPOT_STEPS,
            ]).changes.map(({ patch }) => patch),
          ),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'own-numbering-guards',
        });
        try {
          const world = worldOver(app.runtime, String(c.database));
          const company = async (code: string) => {
            const recordId = randomUUID();
            await world.invoke('legal_entity_create', {
              recordId,
              values: {
                [field('legal_entity_code')]: code,
                [field('legal_entity_name')]: `Company ${code}`,
                [field('legal_entity_is_default')]: false,
                [field('legal_entity_status')]:
                  `${N}option.legal_entity_status_active`,
              },
            });
            return recordId;
          };
          const make = async (
            type: string,
            of: string | null,
            values: Record<string, string>,
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${type}_create`, {
              recordId,
              ...(of === null ? {} : { legalEntityId: of }),
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  field(`${type}_${k}`),
                  v,
                ]),
              ),
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return { recordId, values: done.readBack!.values };
          };
          const job = async (of: string, title = 'Job') => {
            const { recordId, values } = await make(JOBS, of, { title });
            return { recordId, number: values[NUMBER] };
          };

          await t.test('two companies count apart', async () => {
            const [one, two] = [await company('G-1'), await company('G-2')];
            const given = [];
            for (const of of [one, one, one, two, one, two])
              given.push((await job(of)).number);
            assert.deepEqual(given, [
              'J-0101',
              'J-0102',
              'J-0103',
              'J-0101',
              'J-0104',
              'J-0102',
            ]);
          });

          await t.test(
            'twelve people at once get twelve numbers, with no unique key to help',
            async () => {
              const of = await company('G-3');
              const given = await Promise.all(
                Array.from(
                  { length: 12 },
                  async (_, at) =>
                    (
                      await make(AGREEMENTS, of, {
                        place: `Place ${String(at)}`,
                      })
                    ).values[field(`${AGREEMENTS}_agreement_number`)],
                ),
              );
              assert.deepEqual(
                given.toSorted(),
                Array.from({ length: 12 }, (_, at) => `A-0${String(151 + at)}`),
                'two people of one company got one number',
              );
            },
          );

          await t.test(
            'twelve people at once in a type every company shares: twelve numbers, with nothing but the lock',
            async () => {
              const given = await Promise.all(
                Array.from(
                  { length: 12 },
                  async (_, at) =>
                    (await make(DEPOTS, null, { place: `Yard ${String(at)}` }))
                      .values[field(`${DEPOTS}_depot_number`)],
                ),
              );
              assert.deepEqual(
                given.toSorted(),
                Array.from({ length: 12 }, (_, at) => `D-00${String(11 + at)}`),
                'two people got one number',
              );
            },
          );

          await t.test(
            'the number of an archived record is not given again',
            async () => {
              const of = await company('G-4');
              await job(of);
              const last = await job(of);
              assert.equal(last.number, 'J-0102');
              const done = await world.invoke(`${JOBS}_archive`, {
                recordId: last.recordId,
                expectedRevision: 1,
              });
              assert.equal(done.outcome, 'succeeded');
              assert.equal((await job(of)).number, 'J-0103');
            },
          );

          await t.test(
            'a number that is there is never written over, whoever asks',
            async () => {
              const { recordId, number } = await job(COMPANY);
              const answer = await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) => {
                  const assigned = parsePinnedOperationCatalog(
                    view.projections.operation.payload,
                  ).find(
                    ({ operationId }) =>
                      operationId === `${N}operation.${JOBS}_create`,
                  )!.inputContract!.assignedFields![0]!;
                  const operationId = `${N}operation.${JOBS}_update`;
                  const input = { recordId, expectedRevision: 1, patch: {} };
                  // What the press does, for a record that needs none.
                  return runNumbering(
                    {
                      entityId: `${N}entity.${JOBS}`,
                      recordId,
                      field: assigned,
                      number: 9000n,
                    },
                    () =>
                      app.runtime.operationGateway.invoke(
                        view,
                        {
                          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                          operationId,
                          input,
                          idempotencyKey: randomUUID(),
                          confirmationGrant: null,
                        },
                        app.runtime.operationMediation.issueInvocation(
                          view,
                          'UI',
                          COMPANY,
                        ),
                      ),
                  ).then(
                    (done) => `saved ${String(done.readBack?.values[NUMBER])}`,
                    (error: unknown) => (error as { code?: string }).code,
                  );
                },
              );
              assert.doesNotMatch(
                String(answer),
                /saved/u,
                'a number that was there is written over',
              );
              assert.equal(
                (await world.read(JOBS, recordId)).values[NUMBER],
                number,
              );
            },
          );

          await t.test(
            'old records get theirs oldest first, over two presses, a fault included, and the last press says there are none left',
            async () => {
              const of = await company('G-5');
              // Their IDs run against the order they were made in.
              const ids = Array.from({ length: 3 }, () => randomUUID())
                .toSorted()
                .reverse();
              for (const recordId of ids)
                assert.equal(
                  (
                    await world.invoke(`${JOBS}_create`, {
                      recordId,
                      legalEntityId: of,
                      values: { [field(`${JOBS}_title`)]: 'Old' },
                      relations: {},
                    })
                  ).outcome,
                  'succeeded',
                );
              const { rows: tables } = await pool.query<{ name: string }>(
                `SELECT DISTINCT table_name AS name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND column_name = 'legal_entity_id'`,
              );
              let table = '';
              for (const { name } of tables)
                if (
                  !table &&
                  (
                    await pool.query(
                      `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`,
                      [ids[0]],
                    )
                  ).rowCount
                )
                  table = name;
              const { rows: columns } = await pool.query<{ name: string }>(
                `SELECT column_name AS name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
                [table],
              );
              const [row] = (
                await pool.query<Record<string, unknown>>(
                  `SELECT * FROM north_star_module."${table}" WHERE record_id = $1`,
                  [ids[0]],
                )
              ).rows;
              const number = columns.find(
                ({ name }) => row![name] === 'J-0101',
              );
              assert.ok(number, 'a new company did not start at J-0101');
              // As they were before the type was numbered, and 57 more.
              await pool.query(
                `UPDATE north_star_module."${table}" SET "${number.name}" = NULL WHERE legal_entity_id = $1`,
                [of],
              );
              const list = columns.map(({ name }) => `"${name}"`).join(', ');
              await pool.query(
                `INSERT INTO north_star_module."${table}" (${list})
               SELECT ${columns.map(({ name }) => (name === 'record_id' ? 'gen_random_uuid()' : `one."${name}"`)).join(', ')}
                 FROM north_star_module."${table}" one, generate_series(1, 57)
                WHERE one.record_id = $1`,
                [ids[0]],
              );
              const url = `${app.baseUrl}/?numbers=${N}entity.${JOBS}&company=${of}`;
              const press = async (more: Record<string, string> = {}) =>
                (
                  await fetch(url, {
                    method: 'POST',
                    headers: {
                      cookie: 'northstar-demo-actor=manager',
                      origin: app.baseUrl,
                      'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams({
                      ...numbersForm(
                        await (
                          await fetch(url, {
                            headers: { cookie: 'northstar-demo-actor=manager' },
                          })
                        ).text(),
                      ),
                      numbersKey: randomUUID(),
                      ...more,
                    }).toString(),
                  })
                ).text();
              // Forty at first: three, then 37 in two transactions.
              const give = (most: number) =>
                app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) =>
                    app.runtime.recordNumbers.give(view, {
                      entityId: `${N}entity.${JOBS}`,
                      company: of,
                      requestKey: randomUUID(),
                      most,
                    }),
                );
              // An answer that does not show the number, as for somebody who
              // may not see the field, still moves on to the next number.
              const gateway = app.runtime.operationGateway;
              const shown = gateway.invoke.bind(gateway);
              const blind = t.mock.method(
                gateway,
                'invoke',
                async (...asked: Parameters<typeof gateway.invoke>) => {
                  const done = await shown(...asked);
                  const { [NUMBER]: _hidden, ...values } =
                    done.readBack?.values ?? {};
                  void _hidden;
                  return {
                    ...done,
                    readBack: done.readBack && { ...done.readBack, values },
                  };
                },
              );
              const unseen = await give(3);
              blind.mock.restore();
              assert.ok(typeof unseen === 'object');
              assert.deepEqual(
                [unseen.given, unseen.first, unseen.last, unseen.leftOut],
                [3, null, null, {}],
                'numbers nobody was shown were not counted',
              );
              const first = await give(37);
              assert.ok(typeof first === 'object');
              assert.deepEqual(
                [first.given, first.first, first.last, first.leftOut],
                [37, 'J-0104', 'J-0140', {}],
              );
              assert.ok(first.next && !first.stopped);
              const numbers = [];
              for (const id of ids)
                numbers.push(
                  (
                    await pool.query<{ number: string }>(
                      `SELECT "${number.name}" AS number FROM north_star_module."${table}" WHERE record_id = $1`,
                      [id],
                    )
                  ).rows[0]!.number,
                );
              assert.deepEqual(
                numbers,
                ['J-0101', 'J-0102', 'J-0103'],
                'not the oldest first',
              );
              // A fault at one record: what was given before it stays given,
              // and the page says how many, and that it stopped.
              const { rows: blank } = await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM north_star_module."${table}"
                  WHERE legal_entity_id = $1 AND "${number.name}" IS NULL ORDER BY record_id::text COLLATE "C"`,
                [of],
              );
              assert.equal(blank.length, 20);
              await pool.query(
                `CREATE FUNCTION public.fault() RETURNS trigger LANGUAGE plpgsql AS $f$
                 BEGIN RAISE EXCEPTION 'a fault'; END $f$;
                 CREATE TRIGGER fault BEFORE UPDATE ON north_star_module."${table}"
                   FOR EACH ROW WHEN (OLD.record_id = '${blank[12]!.id}') EXECUTE FUNCTION public.fault()`,
              );
              const place = {
                numbersMade: first.next.made,
                numbersAfter: first.next.recordId,
              };
              const stopped = await press(place);
              assert.match(
                words(stopped),
                /12 records got their number: J-0141 to J-0152\. It stopped there because of a fault\. What was given stays; press again to go on\. 8 records of “Jobs” have no number\. They get J-0153 to J-0160/u,
              );
              assert.doesNotMatch(stopped, /<form[^>]*data-numbers-go-on/u);
              await pool.query(
                `DROP TRIGGER fault ON north_star_module."${table}"`,
              );
              assert.match(
                words(await press(place)),
                /8 records got their number: J-0153 to J-0160\. Every record has its number\./u,
              );
              assert.equal((await job(of)).number, 'J-0161');
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
