// postgres-suite: postgres-894 (estimate 150 s)
/**
 * EXCEL-IN-1: whose job a file is, what its rows may write into the word of
 * where a record came from, a right that goes in the middle, two people with one
 * file, and numbers that a check does not use up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  commitRecordWrites,
  rehearseRecordWrites,
  withRecordWriterChildRequest,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { NS } from '../helpers/change-history-fixture.js';
import {
  jobRelease,
  LANTERN,
  lanternPage,
  MAKER,
  of,
  sheet,
  voyagePage,
  VOYAGE,
  withFileJobs,
} from '../helpers/file-jobs-world.js';
import { said } from '../helpers/file-import-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import type { Cell } from '../helpers/workbook.js';

const LIST = 'custom_lantern';
const CAD = { 'currency-3': 'CAD' };
const HEAD: Cell[] = ['Code', 'Name', 'Price'];
const lanterns = (mark: string, count: number) =>
  sheet([
    HEAD,
    ...Array.from({ length: count }, (_, at): Cell[] => [
      `${mark}-${String(at + 1)}`,
      `Lantern ${mark}`,
      { n: String(at + 1) },
    ]),
  ]);

test('a file is one person’s, in one company, with the rights of each moment', async (t) => {
  await withFileJobs(
    async (w) => {
      const second = await w.secondCompany();
      const { runtime } = w.f.app;
      const jobs = runtime.bulkJobs!;
      const pool = jobs['pool'];
      const as = <T>(
        actor: 'manager' | 'buyer',
        run: (view: RequestRuntimeView) => Promise<T>,
      ) =>
        runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          run as never,
        ) as Promise<T>;
      const live = async () => (await w.live(LANTERN)).length;
      /** A create as an import does it, in the transaction that is open. */
      const create = (
        view: RequestRuntimeView,
        entity: string,
        record: string,
      ) =>
        withRecordWriterChildRequest(view, (child) =>
          runtime.operationGateway.invoke(
            child as never,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: `${entity.replace(':entity.', ':operation.')}_create`,
              input: {
                recordId: record,
                legalEntityId: w.f.scope,
                values: {
                  [of(entity, 'field', 'name')]: 'Made here',
                  ...(entity === LANTERN && {
                    [of(entity, 'field', 'code')]: randomUUID(),
                  }),
                },
                ...(entity === LANTERN ? { relations: {} } : {}),
              } as never,
              idempotencyKey: randomUUID(),
              confirmationGrant: null,
            },
            runtime.operationMediation.issueInvocation(
              child as never,
              'IMPORT',
            ),
          ),
        );

      await t.test(
        'another person and another company see nothing of it',
        async () => {
          const page = await w.review(LIST, lanterns('A', 3), CAD);
          const { jobId } = page;
          assert.equal(
            (await w.look(LIST, jobId, { actor: 'buyer' })).status,
            409,
          );
          assert.equal(
            (await w.look(LIST, jobId, { company: second })).status,
            409,
          );
          for (const other of [
            await w.look(LIST, jobId, { actor: 'buyer' }),
            await w.look(LIST, jobId, { company: second }),
            await w.get(w.importPath(LIST), 'buyer'),
            await w.get(w.importPath(LIST, second)),
          ])
            assert.doesNotMatch(other.html, /lanterns\.xlsx|Lantern A/u);
          // Nor does a yes from there count.
          for (const how of [{ actor: 'buyer' as const }, { company: second }])
            assert.equal(
              (await w.pressJob(LIST, page, 'begin', how)).status,
              409,
            );
          assert.equal(await live(), 0);
          const done = await w.settle(
            LIST,
            await w.pressJob(LIST, page, 'begin'),
          );
          assert.match(said(done.html), /Saved: 3\./u);
          const list = await w.get(w.listPath(LIST, second));
          assert.doesNotMatch(list.html, /Lantern A/u);
          // The same file in the second company is another matter: three new ones.
          const there = await w.review(LIST, lanterns('A', 3), CAD, {
            company: second,
          });
          assert.match(said(there.html), /New 3 records/u);
        },
      );

      await t.test(
        'where a record came from is written only for one’s own running job, its type and its checked rows',
        async () => {
          const page = await w.review(
            LIST,
            sheet([
              HEAD,
              ['B-1', 'Lantern B', { n: '1' }],
              ['B-2', null, { n: '2' }],
            ]),
            CAD,
          );
          const job = await as('manager', (view) =>
            jobs.look(view, w.f.scope, page.jobId),
          );
          const file = job.description.file as Record<string, string>;
          const [good] = await as('manager', (view) =>
            jobs.records(view, w.f.scope, page.jobId, ['open']),
          );
          const [bad] = await as('manager', (view) =>
            jobs.records(view, w.f.scope, page.jobId, ['skipped']),
          );
          // Only the test does something with this job.
          const advance = jobs.advance.bind(jobs);
          jobs.advance = (view, company, id) => jobs.look(view, company, id);
          try {
            class Undone extends Error {}
            /** Makes the record as an import does, and says it is of this job. */
            const attempt = async ({
              actor = 'manager' as 'manager' | 'buyer',
              entity = LANTERN,
              record = good!.recordId,
              page: of_ = file.page!,
            } = {}) => {
              try {
                await as(actor, (view) =>
                  commitRecordWrites(
                    pool,
                    trustedContextForRequestRuntimeView(view),
                    randomUUID(),
                    async (client) => {
                      await create(view, entity, record);
                      await client.query(
                        'SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,$7,NULL,NULL)',
                        [
                          page.jobId,
                          entity,
                          w.f.scope,
                          file.name,
                          file.sha256,
                          JSON.stringify([{ e: entity, r: record, n: 2 }]),
                          of_,
                        ],
                      );
                      throw new Undone();
                    },
                  ),
                );
                return 'kept';
              } catch (error) {
                return error instanceof Undone
                  ? 'taken'
                  : (error as Error).message;
              }
            };
            assert.equal(
              await attempt(),
              'import.reviewChanged',
              'before the yes',
            );
            await as('manager', (view) =>
              jobs.begin(view, w.f.scope, page.jobId, randomUUID()),
            );
            assert.equal(
              await attempt(),
              'taken',
              'the row of the running job',
            );
            for (const [name, one] of [
              ['another person', { actor: 'buyer' }],
              ['another type', { entity: MAKER }],
              ['another page', { page: VOYAGE }],
              ['a row whose check refused it', { record: bad!.recordId }],
              ['a record of no row', { record: randomUUID() }],
            ] as const)
              assert.equal(
                await attempt(one as Parameters<typeof attempt>[0]),
                'import.reviewChanged',
                name,
              );
            await as('manager', (view) =>
              jobs.turn(view, w.f.scope, page.jobId, 'pause'),
            );
            assert.equal(
              await attempt(),
              'import.reviewChanged',
              'a job that waits',
            );
            await as('manager', (view) =>
              jobs.turn(view, w.f.scope, page.jobId, 'stop'),
            );
          } finally {
            jobs.advance = advance;
          }
        },
      );

      await t.test(
        'a right that goes in the middle stops it there; back again, it goes on',
        async () => {
          const buyer = await rolesOf(
            w.f.pool,
            runtime.identity,
            w.principals.buyer,
          );
          await buyer({ company: w.f.scope });
          const page = await w.review(LIST, lanterns('C', 160), CAD, {
            actor: 'buyer',
          });
          await as('buyer', (view) =>
            jobs.begin(view, w.f.scope, page.jobId, randomUUID()),
          );
          const first = await as('buyer', (view) =>
            jobs.advance(view, w.f.scope, page.jobId, 1),
          );
          assert.ok(first.done > 0 && first.done < 160, String(first.done));
          await buyer({
            company: w.f.scope,
            without: ['custom_lantern_create'],
          });
          // A piece under way ends before the change of the role does.
          const held = (
            await as('buyer', (view) => jobs.look(view, w.f.scope, page.jobId))
          ).done;
          const before = await live();
          const waits = await as('buyer', (view) =>
            jobs.advance(view, w.f.scope, page.jobId, 5_000),
          );
          assert.deepEqual([waits.state, waits.why], ['paused', 'noRight']);
          assert.equal(waits.done, held, 'a row came in without the right');
          assert.equal(await live(), before);
          await buyer({ company: w.f.scope });
          await as('buyer', (view) =>
            jobs.turn(view, w.f.scope, page.jobId, 'goOn'),
          );
          const last = await as('buyer', (view) =>
            jobs.advance(view, w.f.scope, page.jobId, 60_000),
          );
          assert.deepEqual([last.state, last.done], ['done', 160]);
          assert.equal(await live(), before + 160 - held);
        },
      );

      await t.test(
        'two people with one file, at one moment: each row is in once',
        async () => {
          const before = await live();
          const [mine, theirs] = await Promise.all([
            w.review(LIST, lanterns('D', 120), CAD),
            w.review(LIST, lanterns('D', 120), CAD, { actor: 'buyer' }),
          ]);
          const [one, other] = await Promise.all([
            w
              .pressJob(LIST, mine, 'begin')
              .then((page) => w.settle(LIST, page)),
            w
              .pressJob(LIST, theirs, 'begin', { actor: 'buyer' })
              .then((page) => w.settle(LIST, page, { actor: 'buyer' })),
          ]);
          const saved = [one, other].map(({ html }) =>
            Number(/Saved: (\d+)/u.exec(said(html))![1]),
          );
          assert.equal(saved[0]! + saved[1]!, 120, saved.join(' and '));
          assert.equal(await live(), before + 120);
        },
      );

      await t.test(
        'a check holds nobody up; a create that stays keeps its company as it is',
        async () => {
          class Undone extends Error {}
          const held = async (write: typeof commitRecordWrites) => {
            let free = false;
            await as('manager', (view) =>
              write(
                pool,
                trustedContextForRequestRuntimeView(view),
                randomUUID(),
                async () => {
                  await create(view, LANTERN, randomUUID());
                  free = await w.f.pool
                    .query(
                      `SELECT FROM north_star_module."${physicalNameFor('table', `${NS}:entity.legal_entity`)}" WHERE record_id=$1 FOR NO KEY UPDATE NOWAIT`,
                      [w.f.scope],
                    )
                    .then(
                      ({ rowCount }) => rowCount === 1,
                      (error: { code?: string }) => {
                        assert.equal(error.code, '55P03');
                        return false;
                      },
                    );
                  throw new Undone();
                },
              ),
            ).catch((error: unknown) => {
              if (!(error instanceof Undone)) throw error;
            });
            return !free;
          };
          assert.deepEqual(
            [await held(rehearseRecordWrites), await held(commitRecordWrites)],
            [false, true],
          );
        },
      );

      await t.test('a check uses up no number that people read', async () => {
        const makers = sheet([
          ['Name'],
          ...Array.from({ length: 70 }, (_, at): Cell[] => [
            `Maker ${String(at + 1)}`,
          ]),
        ]);
        const list = 'custom_lantern_maker';
        for (let times = 0; times < 2; times++)
          assert.match(
            said((await w.review(list, makers)).html),
            /New 70 records/u,
          );
        const done = await w.settle(
          list,
          await w.pressJob(list, await w.review(list, makers), 'begin'),
        );
        assert.match(said(done.html), /Saved: 70\./u);
        const columnOf = (name: string) =>
          physicalNameFor('column', of(MAKER, 'field', name));
        // The first number is still the first, and they follow the file.
        assert.deepEqual(
          (await w.live(MAKER))
            .map((row): [number, string] => [
              Number(String(row[columnOf('maker_number')]).replace(/\D/gu, '')),
              String(row[columnOf('name')]),
            ])
            .sort(([a], [b]) => a - b),
          Array.from({ length: 70 }, (_, at) => [
            at + 1,
            `Maker ${String(at + 1)}`,
          ]),
        );
      });
    },
    jobRelease([
      lanternPage(),
      voyagePage(),
      {
        kind: 'declareNumbering',
        entity: MAKER,
        label: 'Maker number',
        prefix: 'M',
        start: '1',
      },
      { kind: 'declareFileImport', entity: MAKER, take: true },
    ]),
  );
});
