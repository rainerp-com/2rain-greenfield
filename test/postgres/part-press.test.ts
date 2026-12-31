// postgres-suite: postgres-990 (estimate 120 s)
/**
 * PARTS-2 PRESS on a database: a made-up type that one own company lends and
 * another does not, and every way in after the lending was ended.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { inspect } from 'node:util';

import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { duringAct } from '../../packages/runtime/src/part-press.js';
import {
  atIsolation,
  withIdempotentTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { holdBusinessWriteFence } from '../../packages/postgres-provider/src/write-fence.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY as A, NS } from '../agent/agent-world.js';
import { lendingPart, type PartsWorld } from '../helpers/part-press-world.js';
import {
  act,
  button,
  date,
  entity,
  followsRelease,
  generate,
  id,
  life,
  link,
  type,
} from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';

const B = 'd0000000-0000-4000-8000-00000000000b';
const CREATE = id('operation', 'kite_loan_create');
const BACK = act('kite_loan', 'take_back');
const AGAIN = act('kite_loan', 'lend_again');
const EDIT = id('operation', 'kite_loan_update');
const AWAY = /This belongs to “Lending”, which this company does not have\./u;
const ENDING =
  /“Lending” is ending: nothing new begins\. What is open can still be finished\./u;

const chain = [
  type('Kite loan', [{ label: 'Pledge', type: 'text' }]),
  life(
    'kite_loan',
    [{ label: 'Out' }, { label: 'Back' }],
    [
      { label: 'Take back', from: 'Out', to: 'Back', cancels: true },
      { label: 'Lend again', from: 'Back', to: 'Out' },
    ],
  ),
  // Another record whose button moves a loan along, and one that makes one.
  type('Kite job', []),
  link('kite_job', 'Loan', 'kite_loan'),
  life(
    'kite_job',
    [{ label: 'Open' }, { label: 'Done' }],
    [{ label: 'Finish', from: 'Open', to: 'Done' }],
  ),
  {
    kind: 'addLinkedStep',
    entity: entity('kite_job'),
    action: 'Finish',
    link: id('relation', 'kite_job_loan'),
    operation: AGAIN,
  },
  link('kite_loan', 'Kite job', 'kite_job'),
  button('Lend for it', 'kite_job', 'kite_loan'),
  // And one that a loan follows by itself, once its stage is reached.
  type('Kite season', []),
  life(
    'kite_season',
    [{ label: 'Planned' }, { label: 'On' }],
    [
      { label: 'Begin', from: 'Planned', to: 'On' },
      { label: 'Not yet', from: 'On', to: 'Planned' },
    ],
  ),
  link('kite_loan', 'Kite season', 'kite_season'),
  button('Lend for the season', 'kite_season', 'kite_loan'),
  {
    kind: 'declareFollower',
    entity: entity('kite_season'),
    madeBy: generate('kite_season', 'kite_loan'),
    stages: [id('state', 'kite_season_on')],
    callOff: [BACK],
  },
  type('Kite note', [date('Day')]),
];

const release = followsRelease(chain as never);

test('one company lends, the other does not, and then it ends', () =>
  followsWorld(
    async (w) => {
      const { admin } = w;
      const { runtime } = w.app;
      // The login of the application, for a transaction of the test's own.
      const logins = new pg.Pool({
        ...admin.options,
        user: 'north_star_runtime',
        max: 2,
      });
      try {
        const scope = runtime.identity;
        const said = (done: Promise<unknown>) =>
          done.then(
            () => 'saved',
            (error: Error) =>
              /rejected|linkedStep|recordFollows/u.test(error.message)
                ? inspect(error, { depth: 4 })
                : error.message,
          );
        const press = (operationId: string, input: object, options = {}) =>
          said(w.press(operationId, input as never, options));
        const lend = (company: string, options = {}, recordId = randomUUID()) =>
          press(
            CREATE,
            {
              recordId,
              legalEntityId: company,
              relations: {},
              values: { [id('field', 'kite_loan_name')]: 'Kite' },
            },
            { ...options, company },
          );
        const move = (
          operationId: string,
          recordId: string,
          revision: number,
        ) => press(operationId, { recordId, expectedRevision: revision });
        const count = async (sql: string) =>
          Number((await admin.query<{ n: string }>(sql)).rows[0]!.n);

        assert.equal(
          await press(`${NS}:operation.legal_entity_create`, {
            recordId: B,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: 'Harbour Kites',
              [`${NS}:field.legal_entity_code`]: 'HARBOUR',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          }),
          'saved',
        );
        // Before any part has a width: as ever, in both.
        const before = randomUUID();
        assert.equal(await lend(A, {}, before), 'saved');
        const old = randomUUID();
        assert.equal(await lend(B, {}, old), 'saved');
        const job = async (loan: string | null) =>
          (await w.add('kite_job', { name: 'Job' }, loan ? { loan } : {}))
            .recordId;
        const jobBefore = await job(before);

        const parts: PartsWorld = await lendingPart(admin, scope, {
          acts: [CREATE, AGAIN, BACK, EDIT],
          finishes: [BACK, EDIT],
        });
        const eligible = (operationId: string, company: string) =>
          runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              runtime.operationGateway.previewTaskEligibility(
                view,
                [operationId],
                company,
              ),
          );

        await t('no row is not there, for either company', async () => {
          for (const company of [A, B]) assert.match(await lend(company), AWAY);
          assert.equal(await eligible(CREATE, A), 'ineligible');
          assert.match(await move(BACK, old, 1), AWAY);
          // What is of no part goes on.
          assert.equal(await said(w.add('kite_note', { name: 'n' })), 'saved');
        });

        await parts.row(A, 'begun');
        const red = randomUUID();
        const key = randomUUID();
        await t('one has it, the other has not', async () => {
          assert.equal(await lend(A, { key }, red), 'saved');
          assert.match(await lend(B), AWAY);
          assert.match(await move(BACK, old, 1), AWAY);
          assert.equal(await eligible(CREATE, A), 'eligible');
          assert.equal(await eligible(CREATE, B), 'ineligible');
          for (const channel of ['AGENT', 'API', 'IMPORT'] as const)
            assert.match(
              await lend(B, { channel, yes: 'none' }),
              AWAY,
              channel,
            );
        });
        const green = randomUUID();
        assert.equal(await lend(A, {}, green), 'saved');
        assert.equal(await move(BACK, green, 1), 'saved');
        const jobGreen = await job(green);
        const jobPlain = await job(null);
        const season = (await w.add('kite_season', { name: 'S' })).recordId;
        const seasonOn = (await w.add('kite_season', { name: 'T' })).recordId;
        assert.equal(
          await said(w.move('kite_season', seasonOn, 'begin')),
          'saved',
        );
        const loans = () =>
          count(
            `SELECT count(*) AS n FROM north_star_module."${w.tableOf('kite_loan')}"`,
          );
        const followed = await loans();

        await t(
          'a press that is under way is waited for, then counted',
          async () => {
            const client = await admin.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SELECT FROM platform.active_release_pointers FOR SHARE',
              );
              await assert.rejects(parts.row(A, 'ending'), /part\.busy/u);
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );

        await t('an older picture may not save', async () => {
          // It read before the ending and wants to write after it: done again from
          // the start, and then it reads the ending.
          let tries = 0;
          await assert.rejects(
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                duringAct({ acts: [CREATE], view, companies: [A] }, () =>
                  withIdempotentTransaction(
                    logins,
                    trustedContextForRequestRuntimeView(view),
                    atIsolation('REPEATABLE READ', async (client) => {
                      tries += 1;
                      await client.query(
                        'SELECT platform.stock_tracking_owner()',
                      );
                      if (tries === 1) await parts.row(A, 'ending');
                      await holdBusinessWriteFence(client, {
                        pointerId: view.pointer.pointerId,
                        releaseId: view.release.releaseId,
                        fence: view.pointer.fence,
                      });
                    }),
                  ),
                ),
            ),
            ENDING,
          );
          assert.equal(tries, 2);
          await parts.row(A, 'begun');
        });

        await t(
          'a press that comes while the yes is written waits, and reads it',
          async () => {
            let late: Promise<string> | undefined;
            let answered = false;
            await parts.alone(async (client) => {
              await parts.add(client, { company: A, becomes: 'ending' });
              late = lend(A);
              void late.then(() => (answered = true));
              await new Promise((resolve) => setTimeout(resolve, 700));
              assert.equal(answered, false, 'it did not wait');
            });
            assert.match(await late!, ENDING);
          },
        );

        await t('ending: only what finishes goes on', async () => {
          assert.match(await lend(A), ENDING);
          assert.match(await move(AGAIN, green, 2), ENDING);
          assert.equal(await eligible(CREATE, A), 'ineligible');
          assert.equal(await eligible(AGAIN, A), 'ineligible');
          assert.equal(await eligible(BACK, A), 'eligible');
          // The first answer of a key stands, and nothing is made by it.
          assert.equal(await lend(A, { key }, red), 'saved');
          assert.equal(await move(BACK, red, 1), 'saved');
          assert.equal(await move(BACK, before, 1), 'saved');
        });

        await t('the ways round it are closed', async () => {
          const here = await loans();
          assert.equal(here, followed);
          // A step of another record's button.
          for (const one of [jobGreen, jobBefore]) {
            assert.match(
              await said(w.pressSteps('kite_job', one, 'finish')),
              ENDING,
            );
            assert.equal((await w.stored('kite_job', one)).revision, 1);
          }
          // A button that makes one, and a rule by which one follows.
          assert.match(
            await press(generate('kite_job', 'kite_loan'), {
              recordId: jobPlain,
              expectedRevision: 1,
            }),
            ENDING,
          );
          assert.match(
            await said(w.move('kite_season', season, 'begin')),
            ENDING,
          );
          assert.equal((await w.stored('kite_season', season)).revision, 1);
          // What followed before is called off, for that ends it.
          assert.equal(
            await said(w.move('kite_season', seasonOn, 'not_yet')),
            'saved',
          );
          assert.equal(await loans(), here, 'nothing was made');
        });

        await t(
          'the other company begins it meanwhile, and A comes back',
          async () => {
            await parts.row(B, 'begun');
            assert.equal(await lend(B), 'saved');
            assert.match(await lend(A), ENDING);
            await parts.row(A, 'begun');
            assert.equal(await move(AGAIN, green, 2), 'saved');
            assert.equal(await lend(A), 'saved');
          },
        );
        await t(
          'a new version goes live while the part is ending in one company',
          async () => {
            await parts.row(B, 'ending');
            assert.match(await lend(B), ENDING);
            const { service, close } = await openCustomizeService({
              databaseUrl: w.world.databaseUrl,
              tenantSlug: 'part-press',
              compiledApplication: release,
            });
            try {
              const drafted = await service.draft(
                {
                  kind: 'addField',
                  entity: entity('kite_loan'),
                  field: { label: 'Later', type: 'text' },
                } as never,
                'visualBuilder',
              );
              assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
              const { patchId } = drafted as { patchId: string };
              await service.approve(patchId);
              assert.equal(
                (await service.activate(patchId)).status,
                'activated',
              );
              // It was tried on records of its own, though B may begin nothing.
              // This design says nothing of the part, so it is everybody's again.
              assert.equal(await lend(B), 'saved');
              assert.equal((await service.rollback()).status, 'rolledBack');
            } finally {
              await close();
            }
          },
        );

        assert.equal(wrong.length, 0);
      } catch (error) {
        throw new Error([...wrong, (error as Error).stack].join('\n\n'));
      } finally {
        await logins.end();
      }
    },
    'part-press',
    release,
  ));

/** Each step says its own; one that fails does not hide the others. */
const wrong: string[] = [];
const t = async (name: string, run: () => Promise<void>) => {
  await run().catch((error: unknown) => {
    wrong.push(
      `${name}: ${inspect(error, { depth: 6 })}`.replace(
        /\n +at .*(?:node_modules|node:).*/gu,
        '',
      ),
    );
  });
};
