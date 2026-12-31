// postgres-suite: postgres-905 (estimate 200 s)
// BULK-1, after its read: a yes counts for what was shown and for nothing else,
// what a stopped job did not do is done once, what it did comes back whole, and
// an owner sees what runs. On the real database and the running application,
// with types a company made that no code knows.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import {
  BULK_SAYS,
  BulkJobs,
  bulkJobsDue,
  type BulkJob,
  type BulkPreview,
} from '../../packages/postgres-provider/src/bulk-jobs.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { NO_OTHER_CURRENCIES } from '../helpers/books-design.js';
import { stopChangeButton, STOP_CHANGE } from '../helpers/bulk-stop-button.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import {
  BILL_TYPE,
  booksAuthored,
  NS,
  supplierTypes,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { COMPANY_PAGE, notAnOwner } from '../helpers/not-an-owner.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

const at = (kind: string, local: string) => `${NS}:${kind}.${local}`;
const CRATE = 'custom_crate';
const LOAD = 'custom_load';
const LINES = `${LOAD}_lines`;
const BILL = BILL_TYPE.split('.').at(-1)!;
const PRICE = at('field', `${CRATE}_price`);
const f = (type: string, field: string) => at('field', `${type}_${field}`);
const CAD = { kind: 'fixed', code: 'CAD' };

/** A type without lines, and one with lines, a status and no amount named. */
const types: readonly Json[] = [
  supplierTypes(),
  {
    kind: 'addRecordType',
    label: 'Crate',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Price', type: 'money', currency: CAD },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Load',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Customer', type: 'text' },
      { label: 'Deposit', type: 'money', currency: CAD },
    ],
  },
  {
    kind: 'addLineTable',
    entity: at('entity', LOAD),
    label: 'Lines',
    fields: [
      { label: 'Amount', type: 'money', currency: CAD, required: true },
      { label: 'Discount', type: 'decimal', scale: 2 },
      { label: 'Tax', type: 'text' },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: at('entity', LOAD),
    value: {
      kind: 'total',
      label: 'Total',
      relationId: at('relation', `${LINES}_parent`),
      operator: 'sum',
      aggregandFieldId: f(LINES, 'amount'),
    },
  },
  {
    kind: 'declareLifecycle',
    entity: at('entity', LOAD),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Sent' }],
    transitions: [{ label: 'Send', from: 'Open', to: 'Sent' }],
  },
];
const chain = (): readonly Json[] => {
  const authored = booksAuthored(types);
  return [
    NO_OTHER_CURRENCIES as unknown as Json,
    ...types,
    tickedButton(authored, {
      list: at('surface', `${CRATE}_list`),
      label: 'Reprice',
      action: at('operation', `${CRATE}_update`),
      together: 'each',
      askOnce: [PRICE],
    } as never),
    stopChangeButton(authored) as unknown as Json,
  ];
};

const tenUp = {
  [PRICE]: {
    work: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: PRICE },
      right: { kind: 'decimalLiteral', value: '1.1' },
    },
  },
};

test(
  'what a yes was given to, the rest of a job, and what an owner sees',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks('bulk-rest', chain(), async (w) => {
      const { runtime } = w.app;
      const bulkJobs = runtime.bulkJobs!;
      const pool = bulkJobs['pool'];
      // The application's own worker does jobs as well. Here only the test says
      // when a piece is done, so the worker finds that there is nothing to do.
      const really = BulkJobs.prototype.advance.bind(bulkJobs);
      bulkJobs.advance = (view, companyId, jobId) =>
        bulkJobs.look(view, companyId, jobId);

      const as =
        (actor: string) =>
        <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
          runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            work,
          );
      const mine = as('manager');
      const theirs = as('buyer');
      const describe = (
        type: string,
        verb: string,
        search: string,
        change: Record<string, unknown> = {},
      ) => ({
        operationId: at('operation', `${type}_${verb}`),
        queryId: at('query', `${type}_list`),
        list: {
          [at('parameter', `${type}_list_legal_entity_scope`)]: COMPANY,
          list: { search },
        },
        change,
      });
      const prepare = (described: unknown, who = mine) =>
        who((view) => bulkJobs.prepare(view, COMPANY, described));
      const begin = (jobId: string, who = mine) =>
        who((view) => bulkJobs.begin(view, COMPANY, jobId, randomUUID()));
      const turn = (jobId: string, how: 'pause' | 'goOn' | 'stop') =>
        mine((view) => bulkJobs.turn(view, COMPANY, jobId, how));
      const look = (jobId: string) =>
        mine((view) => bulkJobs.look(view, COMPANY, jobId));
      const advance = (jobId: string, milliseconds = 60_000, who = mine) =>
        who((view) => really(view, COMPANY, jobId, milliseconds));
      const undo = (jobId: string) =>
        mine((view) => bulkJobs.undo(view, COMPANY, jobId));
      const rest = (jobId: string) =>
        mine((view) => bulkJobs.rest(view, COMPANY, jobId));
      const doIt = async ({ job }: BulkPreview) => {
        await begin(job.jobId);
        return advance(job.jobId);
      };
      const rows = (jobId: string, ...states: string[]) =>
        mine((view) =>
          bulkJobs.records(view, COMPANY, jobId, states as never, 0, 1000),
        );
      const tally = ({ state, total, done, skipped, failed }: BulkJob) => [
        state,
        total,
        done,
        skipped,
        failed,
      ];

      const does = async (local: string, input: Json) => {
        const done = await w.world.invoke(local, input as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const make = async (
        type: string,
        values: Json,
        relations: Record<string, string> = {},
        recordId: string = randomUUID(),
      ) => {
        await does(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: Object.fromEntries(
            Object.entries(values).map(([k, v]) => [f(type, k), v]),
          ),
          relations: Object.fromEntries(
            Object.entries(relations).map(([k, v]) => [
              at('relation', `${type}_${k}`),
              v,
            ]),
          ),
        });
        return recordId;
      };
      const line = (
        type: string,
        parent: string,
        amount: string,
        number: string,
        more: Json = {},
      ) =>
        make(
          `${type}_lines`,
          { line_number: number, amount, ...more },
          { parent },
        );
      const change = (type: string, recordId: string, patch: Json, by = 1) =>
        does(`${type}_update`, {
          recordId,
          expectedRevision: by,
          patch: Object.fromEntries(
            Object.entries(patch).map(([k, v]) => [f(type, k), v]),
          ),
        });
      const crates = async (name: string, count: number) => {
        for (let from = 0; from < count; from += 6)
          await Promise.all(
            Array.from({ length: Math.min(6, count - from) }, (_, one) =>
              make(CRATE, {
                name: `${name} ${String(from + one)}`,
                price: '100',
              }),
            ),
          );
      };
      /** How many crates of this name have which price. */
      const prices = async (name: string) => {
        const crate = w.table(at('entity', CRATE));
        const { rows: found } = await w.pool.query<{ p: string; n: string }>(
          `SELECT trim_scale(${crate.column(PRICE)})::text AS p, count(*)::text AS n
             FROM ${crate.name} WHERE ${crate.column(f(CRATE, 'name'))} LIKE $1 GROUP BY 1 ORDER BY 1`,
          [`${name} %`],
        );
        return Object.fromEntries(found.map(({ p, n }) => [p, Number(n)]));
      };
      /** A job over these crates, done in part and then stopped. */
      const stopped = async (name: string) => {
        const { job } = await prepare(
          describe(CRATE, 'update', `${name} `, tenUp),
        );
        await begin(job.jobId);
        const some = await advance(job.jobId, 0);
        assert.ok(some.done > 0 && some.done < some.total, name);
        await turn(job.jobId, 'stop');
        return some;
      };
      /** The application's own worker sweeps too, twice a second, and a sweep
       * leaves out a job that another one has: that one is waited for here. */
      const sweep = async (worker: Parameters<typeof bulkJobsDue>[0]) => {
        const jobs = await bulkJobsDue(worker, runtime.agentRuns!.scope);
        await w.pool.query('SELECT FROM platform.bulk_jobs FOR UPDATE');
        return jobs;
      };
      /** What the database keeps never changes; only here it is set back. */
      const setBack = async (sql: string, values: readonly unknown[]) => {
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role = 'replica'");
          const { rowCount } = await client.query(sql, [...values]);
          await client.query('COMMIT');
          assert.ok(rowCount, sql);
        } finally {
          client.release();
        }
      };
      /** Something happens when the engine says such a word for the nth time,
       * before the database hears it. */
      const outside = AsyncLocalStorage.snapshot();
      const when = (
        word: RegExp,
        nth: number,
        what: () => Promise<unknown>,
      ) => {
        const own = pool.connect;
        const connect = own.bind(pool) as () => Promise<pg.PoolClient>;
        const known = new Set<pg.PoolClient>();
        let said = 0;
        pool.connect = (async () => {
          const client = await connect();
          if (known.has(client)) return client;
          known.add(client);
          const query = client.query.bind(client) as (
            ...input: unknown[]
          ) => Promise<unknown>;
          client.query = (async (...input: unknown[]) => {
            const [text] = input as [string | { text: string }];
            if (
              word.test(typeof text === 'string' ? text : text.text) &&
              (said += 1) === nth
            )
              // Somebody else's request, not a part of this one.
              await outside(what);
            return query(...input);
          }) as never;
          return client;
        }) as never;
        return () => {
          pool.connect = own;
          assert.ok(said >= nth, String(word));
        };
      };

      await t.test(
        'an invoice whose lines changed since is not issued',
        async () => {
          const supplier = await w.supplier('North Mill');
          const bill = async (name: string, ...amounts: string[]) => {
            const recordId = await make(
              BILL,
              { name, currency: 'CAD', document_date: today() },
              { supplier },
            );
            const lines: string[] = [];
            for (const [index, amount] of amounts.entries())
              lines.push(
                await line(BILL, recordId, amount, String(index + 1), {
                  item: 'Board',
                }),
              );
            return { recordId, lines };
          };
          const same = await bill('Bill same', '900');
          const more = await bill('Bill more', '900');
          const dearer = await bill('Bill dearer', '900');
          const less = await bill('Bill less', '500', '400');
          const moved = await bill('Bill moved', '900');
          const { job, amounts } = await prepare(
            describe(BILL, 'action_issue', 'Bill '),
          );
          assert.equal(job.together, false);
          // The review of each says what it books, so a limit can be asked.
          assert.deepEqual(amounts, { CAD: '4500.00' });

          await line(BILL, more.recordId, '4000', '2', { item: 'Beam' });
          await change(`${BILL}_lines`, dearer.lines[0]!, { amount: '901' });
          await does(`${BILL}_lines_archive`, {
            recordId: less.lines[1]!,
            expectedRevision: 1,
          });
          await change(BILL, moved.recordId, { name: 'Bill of somebody' });

          await begin(job.jobId);
          assert.deepEqual(tally(await advance(job.jobId)), [
            'done',
            5,
            1,
            4,
            0,
          ]);
          const left = await rows(job.jobId, 'skipped');
          assert.deepEqual(
            new Map(left.map(({ recordId, why }) => [recordId, why])),
            new Map(
              [more, dearer, less, moved].map(({ recordId }) => [
                recordId,
                BULK_SAYS.changed,
              ]),
            ),
          );
          const states = new Map(
            (await w.documents(BILL_TYPE)).map(({ id, state, total }) => [
              id,
              [state, total],
            ]),
          );
          assert.deepEqual(states.get(same.recordId), ['open', '900']);
          for (const { recordId } of [more, dearer, less, moved])
            assert.equal(states.get(recordId)![0], 'draft');
          // What is owed to suppliers is what was read, and no cent more.
          assert.deepEqual(
            Object.values(await w.books())
              .map(Number)
              .filter((cents) => cents !== 0)
              .sort((a, b) => a - b),
            [-90_000, 90_000],
          );
        },
      );

      await t.test(
        'a line that comes in the last moment waits, or is seen',
        async () => {
          const supplier = await w.supplier('East Mill');
          const recordId = await make(
            BILL,
            { name: 'Late one', currency: 'CAD', document_date: today() },
            { supplier },
          );
          await line(BILL, recordId, '900', '1', { item: 'Board' });
          const { job } = await prepare(
            describe(BILL, 'action_issue', 'Late one'),
          );
          await begin(job.jobId);
          // After everything was read for its turn, before its write begins.
          const end = when(/hold_business_write_fence/u, 1, () =>
            line(BILL, recordId, '4000', '2', { item: 'Beam' }),
          );
          const now = await advance(job.jobId).finally(end);
          assert.deepEqual(tally(now), ['done', 1, 0, 1, 0]);
          assert.equal(
            (await w.documents(BILL_TYPE)).find(({ id }) => id === recordId)!
              .state,
            'draft',
          );
        },
      );

      await t.test(
        'every operation that goes one by one, on a type without an amount',
        async () => {
          {
            const verb = 'action_send';
            const load = async (name: string) => {
              const recordId = await make(LOAD, {
                name: `${verb} ${name}`,
                customer: 'Ann',
              });
              return {
                recordId,
                first: await line(LOAD, recordId, '900', '1', {
                  tax: 'GST',
                  discount: '5',
                }),
              };
            };
            const same = await load('same');
            const changed = {
              added: await load('added'),
              dearer: await load('dearer'),
              taken: await load('taken'),
              taxed: await load('taxed'),
              discounted: await load('discounted'),
              customer: await load('customer'),
            };
            const { job } = await prepare(describe(LOAD, verb, `${verb} `));
            assert.deepEqual([job.together, job.total], [false, 7]);
            await line(LOAD, changed.added.recordId, '4000', '2');
            await change(LINES, changed.dearer.first, { amount: '901' });
            await does(`${LINES}_archive`, {
              recordId: changed.taken.first,
              expectedRevision: 1,
            });
            await change(LINES, changed.taxed.first, { tax: 'HST' });
            await change(LINES, changed.discounted.first, { discount: '6' });
            await change(LOAD, changed.customer.recordId, { customer: 'Bo' });
            await begin(job.jobId);
            assert.deepEqual(
              tally(await advance(job.jobId)),
              ['done', 7, 1, 6, 0],
              verb,
            );
            const [done] = await rows(job.jobId, 'done');
            assert.equal(done!.recordId, same.recordId);
            for (const { why } of await rows(job.jobId, 'skipped'))
              assert.equal(why, BULK_SAYS.changed);
          }
        },
      );

      await t.test(
        'the design changes on the way: the rest, each once',
        async () => {
          await crates('Oak', 140);
          const { job } = await prepare(
            describe(CRATE, 'update', 'Oak ', tenUp),
          );
          await begin(job.jobId);
          const some = await advance(job.jobId, 0);
          assert.ok(some.done > 0 && some.done < 140);
          await assert.rejects(rest(job.jobId), /cannot do that now/u);
          await setBack(
            'UPDATE platform.bulk_jobs SET contract = $2 WHERE job_id = $1',
            [job.jobId, '0'.repeat(64)],
          );
          const waits = await advance(job.jobId);
          assert.deepEqual(
            [waits.state, waits.why, waits.done],
            ['paused', 'changed', some.done],
          );
          const twice = await rest(job.jobId);
          const next = await rest(job.jobId);
          const over = await look(job.jobId);
          assert.deepEqual(
            [over.state, over.rest],
            ['stopped', 140 - some.done],
          );
          for (const { job: one, examples } of [twice, next]) {
            assert.deepEqual(
              [one.state, one.restOf, one.total, one.skipped],
              ['shown', job.jobId, 140 - some.done, 0],
            );
            for (const { before } of examples)
              assert.equal(Number(before[PRICE]), 100);
          }
          assert.deepEqual(tally(await doIt(next)), [
            'done',
            140 - some.done,
            140 - some.done,
            0,
            0,
          ]);
          assert.deepEqual(await prices('Oak'), { 110: 140 });
          // It is taken up once, whoever asks again and however.
          assert.equal((await look(job.jobId)).rest, 0);
          await assert.rejects(rest(job.jobId), /taken up already/u);
          await assert.rejects(begin(twice.job.jobId), /taken up already/u);
          // Both come back, each by its own button.
          await doIt(await undo(job.jobId));
          await doIt(await undo(next.job.jobId));
          assert.deepEqual(await prices('Oak'), { 100: 140 });
        },
      );

      await t.test('of the rest none goes missing without a word', async () => {
        await crates('Elm', 130);
        const some = await stopped('Elm');
        const [one, two] = await rows(some.jobId, 'open');
        await change(CRATE, one!.recordId, { name: 'Another name' });
        await change(CRATE, two!.recordId, { price: '50' });
        const { job, left } = await rest(some.jobId);
        assert.deepEqual([job.total, job.skipped], [130 - some.done, 1]);
        assert.deepEqual(left, [
          { state: 'skipped', why: BULK_SAYS.notInList, count: 1 },
        ]);
        // It is worked out anew from what is there now.
        await begin(job.jobId);
        await advance(job.jobId);
        assert.deepEqual(await prices('Elm'), { 110: 128, 55: 1 });
      });

      await t.test(
        'stop and put back while a piece is still under way',
        async () => {
          await crates('Ash', 130);
          const { job } = await prepare(
            describe(CRATE, 'update', 'Ash ', tenUp),
          );
          await begin(job.jobId);
          let asked = 0;
          const end = when(/bulk_job_mark/u, 1, async () => {
            await turn(job.jobId, 'stop');
            for (const press of [undo, rest]) {
              await assert.rejects(
                press(job.jobId),
                /^BulkNotNow: The last piece is just ending\. Press again in a moment\.$/u,
              );
              asked += 1;
            }
          });
          await advance(job.jobId).finally(end);
          assert.equal(asked, 2);
          const { done, state } = await look(job.jobId);
          assert.equal(state, 'stopped');
          assert.ok(done > 0 && done < 130);
          assert.equal((await prices('Ash'))['110'], done);
          const back = await doIt(await undo(job.jobId));
          assert.deepEqual([back.state, back.done], ['done', done]);
          assert.deepEqual(await prices('Ash'), { 100: 130 });
        },
      );

      await t.test(
        'a later undo takes what an earlier one did not get to',
        async () => {
          await crates('Yew', 130);
          const { job } = await prepare(
            describe(CRATE, 'update', 'Yew ', tenUp),
          );
          await begin(job.jobId);
          await advance(job.jobId);
          const first = await undo(job.jobId);
          await begin(first.job.jobId);
          const part = await advance(first.job.jobId, 0);
          assert.ok(part.done > 0 && part.done < 130);
          await turn(first.job.jobId, 'stop');
          // The rest of an undo is an undo: it never raises a price again.
          const second = await rest(first.job.jobId);
          assert.deepEqual(
            [second.job.undoOf, second.job.total],
            [job.jobId, 130 - part.done],
          );
          assert.equal((await doIt(second)).done, 130 - part.done);
          assert.deepEqual(await prices('Yew'), { 100: 130 });
          const third = await undo(job.jobId);
          assert.equal(third.job.total, 0);
          await assert.rejects(
            begin(third.job.jobId),
            /being put back already/u,
          );
        },
      );

      await t.test(
        'the application is published while a job runs',
        async () => {
          // For a job another release is live from this moment on. It comes back,
          // so that the next turn finds the application that is live then.
          const live = (by: 1 | -1) =>
            setBack(
              'UPDATE platform.active_release_pointers SET fence = fence + $2 WHERE tenant_id = $1',
              [w.tenantId, by],
            );
          await crates('Fir', 130);
          for (let one = 0; one < 9; one += 1)
            await make(LOAD, { name: `Fir ${String(one)}` });
          for (const [described, word] of [
            [describe(CRATE, 'update', 'Fir ', tenUp), 1],
            [describe(LOAD, 'action_send', 'Fir '), 3],
          ] as const) {
            const { job } = await prepare(described);
            await begin(job.jobId);
            if (job.together) await advance(job.jobId, 0);
            const end = when(/hold_business_write_fence/u, word, () => live(1));
            const now = await advance(job.jobId).finally(end);
            await live(-1);
            assert.deepEqual([now.state, now.failed], ['running', 0]);
            assert.ok(now.done < now.total);
            assert.deepEqual(tally(await advance(job.jobId)), [
              'done',
              job.total,
              job.total,
              0,
              0,
            ]);
          }
          assert.deepEqual(await prices('Fir'), { 110: 130 });
        },
      );

      /** Runs `work`, and tells in which order records were sent and answered. */
      const watched = async (
        work: () => Promise<unknown>,
        before: (recordId: string, nth: number) => void = () => undefined,
      ) => {
        const gateway = bulkJobs['operations'];
        const { invoke } = gateway;
        const sent: string[] = [];
        const said: string[] = [];
        gateway.invoke = (async (...input: Parameters<typeof invoke>) => {
          const { recordId } = (input[1] as { input: { recordId: string } })
            .input;
          sent.push(recordId);
          said.push(`+${recordId}`);
          try {
            before(recordId, sent.length);
            return await invoke.apply(gateway, input);
          } finally {
            said.push(`-${recordId}`);
          }
        }) as never;
        await work().finally(() => {
          gateway.invoke = invoke;
        });
        return { sent, said };
      };
      const oneAfterAnother = (ids: readonly string[]) =>
        ids.flatMap((id) => [`+${id}`, `-${id}`]);

      await t.test(
        'one by one: in the order of the day that it is booked by',
        async () => {
          const supplier = await w.supplier('Day Mill');
          const day = (ago: number) =>
            new Date(Date.parse(today()) - ago * 86_400_000)
              .toISOString()
              .slice(0, 10);
          /** Bills, the lowest id with the last of these days. */
          const bills = async (name: string, days: readonly number[]) => {
            const ids = days.map(() => randomUUID()).sort();
            const latest = [...days].sort((a, b) => a - b);
            for (const [index, id] of ids.entries()) {
              await make(
                BILL,
                {
                  name: `${name} ${String(index)}`,
                  currency: 'CAD',
                  document_date: day(latest[index]!),
                },
                { supplier },
                id,
              );
              await line(BILL, id, '10', '1', { item: 'Board' });
            }
            return ids;
          };
          const issue = (name: string) =>
            prepare(describe(BILL, 'action_issue', `${name} `));

          const mays = await bills(
            'May',
            Array.from({ length: 15 }, (_, index) => index + 1),
          );
          const byDay = [...mays].reverse();
          const { job, examples } = await issue('May');
          // The order is told to nobody: not everybody may see the day.
          assert.deepEqual(
            examples.map(({ recordId }) => recordId),
            mays.slice(0, 5),
          );
          assert.ok(!('wave' in examples[0]!));
          await begin(job.jobId);
          const first = await watched(() => advance(job.jobId, 0));
          assert.deepEqual(first.said, oneAfterAnother(byDay.slice(0, 12)));
          await turn(job.jobId, 'stop');
          const left = await rest(job.jobId);
          await begin(left.job.jobId);
          const then = await watched(() => advance(left.job.jobId));
          assert.deepEqual(then.said, oneAfterAnother(byDay.slice(12)));

          // Two who do it at once, as a page and the worker: no other order.
          const junes = await bills(
            'June',
            Array.from({ length: 16 }, (_, index) => index + 1),
          );
          const both = (await issue('June')).job.jobId;
          await begin(both);
          const { said } = await watched(async () => {
            for (let round = 0; round < 40; round += 1) {
              const [one] = await Promise.all([advance(both), advance(both)]);
              if (one.state === 'done') return;
            }
          });
          assert.deepEqual(said, oneAfterAnother([...junes].reverse()));

          // One whose answer was lost: nothing goes before it is known.
          const julys = await bills('July', [1, 2, 3, 4]);
          const lost = (await issue('July')).job.jobId;
          await begin(lost);
          const broken = await watched(
            () => advance(lost),
            (_, nth) => {
              if (nth === 2)
                throw Object.assign(new Error('gone'), { code: '57P01' });
            },
          );
          assert.deepEqual(broken.sent, [julys[3], julys[2]]);
          assert.deepEqual(tally(await advance(lost)), ['running', 4, 1, 0, 0]);
          await setBack(
            "UPDATE platform.bulk_job_records SET held_until = now() - interval '1 second' WHERE job_id = $1 AND state = 'begun'",
            [lost],
          );
          const on = await watched(() => advance(lost));
          assert.deepEqual(on.sent, [julys[2], julys[1], julys[0]]);

          // One without a day goes last, though its id is the lowest.
          const undated = await make(
            BILL,
            { name: 'Sept none', currency: 'CAD' },
            { supplier },
            '00000000-0000-4000-8000-00000000b111',
          );
          await bills('Sept', [2, 1]);
          const { rows: placed } = await w.pool.query<{ wave: number }>(
            'SELECT wave FROM platform.bulk_job_records WHERE job_id = $1 AND record_id = $2',
            [(await issue('Sept')).job.jobId, undated],
          );
          assert.deepEqual(placed, [{ wave: 3 }]);

          // Of one day they go beside each other.
          await bills('August', [1, 1, 1]);
          const same = (await issue('August')).job.jobId;
          await begin(same);
          const together = await watched(() => advance(same));
          assert.ok(together.said[1]!.startsWith('+'));
          for (const jobId of [left.job.jobId, both, lost, same]) {
            const over = await look(jobId);
            assert.deepEqual(
              [over.state, over.done],
              ['done', over.total],
              JSON.stringify(await rows(jobId, 'failed', 'skipped')),
            );
          }
        },
      );

      await t.test(
        'what was done in an order is put back the other way round',
        async () => {
          await crates('Rye', 4);
          const { job } = await prepare(
            describe(CRATE, 'update', 'Rye ', tenUp),
          );
          await doIt({ job } as BulkPreview);
          // No operation that posts can be put back today. The database is ready
          // for one that can.
          await setBack(
            'UPDATE platform.bulk_job_records SET wave = ordinal WHERE job_id = $1',
            [job.jobId],
          );
          const back = randomUUID();
          await mine((view) =>
            withTrustedRequestTransaction(
              pool,
              trustedContextForRequestRuntimeView(view),
              (client) =>
                client.query(
                  'SELECT platform.bulk_job_undo($1,$2,$3,$4,false,$5)',
                  [COMPANY, job.jobId, back, job.contract, BULK_SAYS.unread],
                ),
            ),
          );
          const { rows: order } = await w.pool.query<{ wave: number }>(
            'SELECT wave FROM platform.bulk_job_records WHERE job_id = $1 ORDER BY ordinal',
            [back],
          );
          assert.deepEqual(
            order.map(({ wave }) => wave),
            [4, 3, 2, 1],
          );
        },
      );

      await t.test('the two ways on, by the buttons of the list', async () => {
        await crates('Bay', 130);
        // Three are somebody else's by their turn: left as they are.
        const { job } = await prepare(describe(CRATE, 'update', 'Bay ', tenUp));
        for (const one of (await rows(job.jobId, 'open')).slice(0, 3))
          await change(CRATE, one.recordId, { price: '70' });
        await begin(job.jobId);
        const some = await advance(job.jobId, 0);
        assert.ok(some.done > 0 && some.done + 3 < 130);
        assert.equal(some.skipped, 3);
        await turn(job.jobId, 'stop');
        const page = w.listUrl(CRATE, { q: 'Bay' });
        const press = (step: string, jobId = some.jobId, more = {}) =>
          w.visit(page, { bulkJob: jobId, bulkStep: step, ...more });
        const standing = await press('look');
        assert.match(standing.html, /value="rest">Go on with the rest</u);
        assert.match(standing.html, /value="undo">Put back what was done</u);
        const read = await press('rest');
        const count = String(127 - some.done);
        assert.match(
          read.text,
          new RegExp(`${count} records of ${count} will change`, 'u'),
        );
        assert.match(read.text, /is not done a second time/u);
        assert.match(
          read.text,
          /3 that were left as they are stay so and are not in it\./u,
        );
        const jobId = /name="bulkJob"[^>]*value="([^"]+)"/u.exec(
          read.html,
        )![1]!;
        assert.notEqual(jobId, some.jobId);
        await press('begin', jobId, { bulkKey: randomUUID() });
        await advance(jobId);
        assert.deepEqual(await prices('Bay'), { 110: 127, 70: 3 });
        const now = await press('look');
        assert.doesNotMatch(now.html, /Go on with the rest/u);
        assert.match(now.html, /value="undo">Put it back</u);
      });

      await t.test(
        'an owner sees what runs, without a value, and stops it',
        async () => {
          await crates('Tea', 130);
          const { job } = await prepare(
            describe(CRATE, 'update', 'Tea ', tenUp),
            theirs,
          );
          await begin(job.jobId, theirs);
          const some = await advance(job.jobId, 0, theirs);
          const buyer = await theirs((view) =>
            Promise.resolve(view.principalId),
          );
          const seen = (who = mine) =>
            who((view) => bulkJobs.ofCompany(view, COMPANY).list());
          const [one, ...others] = await seen();
          assert.deepEqual(others, []);
          assert.deepEqual(
            [one!.jobId, one!.ownerId, one!.total, one!.done, one!.state],
            [job.jobId, buyer, 130, some.done, 'running'],
          );
          assert.deepEqual(Object.keys(one!).sort(), [
            ...['beganAt', 'byAi', 'done', 'failed', 'jobId', 'name'],
            ...['operationId', 'ownerId', 'skipped', 'state', 'total', 'why'],
          ]);

          // Somebody with every other right is told nothing, and stops nothing
          // of anybody else.
          const { rows: before } = await w.pool.query<{ id: string }>(
            'SELECT membership_id AS id FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL',
            [buyer],
          );
          assert.ok(before.length > 0);
          await notAnOwner(w.pool, w, buyer);
          await assert.rejects(seen(theirs));
          const own = await prepare(describe(CRATE, 'update', 'Bay ', tenUp));
          await begin(own.job.jobId);
          await assert.rejects(
            theirs((view) =>
              bulkJobs.ofCompany(view, COMPANY).stop(own.job.jobId),
            ),
          );
          assert.equal((await look(own.job.jobId)).state, 'running');
          await turn(own.job.jobId, 'stop');

          const url = `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: COMPANY }).toString()}`;
          const http = (actor: string) =>
            engineHttp(w.app.baseUrl, {
              cookie: `northstar-demo-actor=${actor}`,
            });
          const show = (actor: string) =>
            w.visit(new URL(url, w.app.baseUrl).toString(), undefined, actor);
          const page = await show('manager');
          assert.match(page.text, /Changes to many records/u);
          assert.match(page.text, /Crate/u);
          assert.match(
            page.text,
            new RegExp(`${String(some.done)} of 130`, 'u'),
          );
          const kept = await show('buyer');
          assert.doesNotMatch(kept.text, /Changes to many records/u);
          const action = new RegExp(
            `data-action-id="([^"]+)"[^>]*>${STOP_CHANGE}`,
            'u',
          ).exec(page.html)![1]!;
          const refused = await http('buyer').open(url, action, job.jobId);
          assert.ok(refused.status >= 403, String(refused.status));
          const review = await http('manager').open(url, action, job.jobId);
          assert.match(review.html, /It stops now/u);
          await http('manager').post(url, engineForm(review.html, 'review'));
          const over = await theirs((view) =>
            bulkJobs.look(view, COMPANY, job.jobId),
          );
          assert.deepEqual([over.state, over.why], ['stopped', 'owner']);
          assert.equal(
            (await advance(job.jobId, 60_000, theirs)).done,
            some.done,
          );
          assert.deepEqual(await seen(), []);
        },
      );

      await t.test(
        'a job of somebody who left the company waits, and its days run',
        async () => {
          const worker = rolePool(
            w.databaseUrl,
            'north_star_workflow_worker',
            1,
          );
          const due = () => sweep(worker);
          const kept = async (jobId: string) =>
            (
              await w.pool.query<{ state: string; why: string; days: number }>(
                `SELECT state, why, round(extract(epoch FROM keep_until - now()) / 86400)::int AS days
                   FROM platform.bulk_jobs WHERE job_id = $1`,
                [jobId],
              )
            ).rows[0]!;
          try {
            // What an earlier case left running, where it failed, is not of this one.
            const before = new Set(
              (
                await w.pool.query<{ id: string }>(
                  'SELECT job_id::text AS id FROM platform.bulk_jobs',
                )
              ).rows.map(({ id }) => id),
            );
            const buyer = await theirs((view) =>
              Promise.resolve(view.principalId),
            );
            await crates('Oat', 130);
            const { job } = await prepare(
              describe(CRATE, 'update', 'Oat ', tenUp),
              theirs,
            );
            await begin(job.jobId, theirs);
            const some = await advance(job.jobId, 0, theirs);
            const own = await prepare(describe(CRATE, 'update', 'Oat ', tenUp));
            await begin(own.job.jobId);
            const runs = async () =>
              (await due())
                .map(({ jobId }) => jobId)
                .filter((jobId) => !before.has(jobId));
            const running = [job.jobId, own.job.jobId].sort();
            assert.deepEqual((await runs()).sort(), running);

            const { rows: seats } = await w.pool.query<{ id: string }>(
              'SELECT membership_id AS id FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL',
              [buyer],
            );
            const seat = (sets: string) =>
              setBack(
                `UPDATE platform.current_policy_memberships SET ${sets} WHERE membership_id=ANY($1::uuid[])`,
                [seats.map(({ id }) => id)],
              );
            // Only in another company from now on; then in none at all.
            for (const [gone, back] of [
              ['legal_entity_id=gen_random_uuid()', 'legal_entity_id=NULL'],
              ['revoked_at=now()', 'revoked_at=NULL'],
            ] as const) {
              await seat(gone);
              assert.deepEqual(await runs(), [own.job.jobId]);
              assert.deepEqual(await kept(job.jobId), {
                state: 'paused',
                why: 'left',
                days: 90,
              });
              const told = async () =>
                (
                  await w.visit(
                    new URL(
                      `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: COMPANY }).toString()}`,
                      w.app.baseUrl,
                    ).toString(),
                  )
                ).text;
              const gonePerson =
                /whoever began it no longer works in this company/u;
              assert.match(await told(), gonePerson);
              // Whoever comes back goes on where it was, and until then it waits
              // without a word that is not true any more.
              await seat(back);
              const text = await told();
              assert.doesNotMatch(text, gonePerson);
              assert.match(text, /Waits/u);
              const on = await theirs((view) =>
                bulkJobs.turn(view, COMPANY, job.jobId, 'goOn'),
              );
              assert.deepEqual([on.state, on.done], ['running', some.done]);
            }

            await seat('revoked_at=now()');
            await due();
            const waits = () =>
              setBack(
                'UPDATE platform.bulk_jobs SET keep_until = keep_until - make_interval(days => 90) WHERE job_id = $1',
                [job.jobId],
              );
            await waits();
            await due();
            assert.deepEqual(await kept(job.jobId), {
              state: 'stopped',
              why: 'waited',
              days: 90,
            });
            await waits();
            await due();
            const { rows: values } = await w.pool.query(
              "SELECT FROM platform.bulk_job_records WHERE job_id = $1 AND (before <> '{}' OR after <> '{}')",
              [job.jobId],
            );
            assert.equal(values.length, 0);
            await seat('revoked_at=NULL');
            await turn(own.job.jobId, 'stop');
          } finally {
            await worker.end();
          }
        },
      );

      await t.test(
        'values go when a job can no longer be put back, counts stay',
        async () => {
          const worker = rolePool(
            w.databaseUrl,
            'north_star_workflow_worker',
            1,
          );
          const due = () => sweep(worker);
          const kept = async (jobId: string) =>
            (
              await w.pool.query<{ days: number; emptied: boolean }>(
                `SELECT round(extract(epoch FROM keep_until - coalesce(ended_at, made_at)) / 86400)::int AS days, emptied_at IS NOT NULL AS emptied
                   FROM platform.bulk_jobs WHERE job_id = $1`,
                [jobId],
              )
            ).rows[0]!;
          try {
            await crates('Fig', 4);
            const raised = await prepare(
              describe(CRATE, 'update', 'Fig ', tenUp),
            );
            // Only looked at: a week.
            assert.deepEqual(await kept(raised.job.jobId), {
              days: 7,
              emptied: false,
            });
            await begin(raised.job.jobId);
            await advance(raised.job.jobId);
            assert.deepEqual(await kept(raised.job.jobId), {
              days: 90,
              emptied: false,
            });
            // A status cannot be put back.
            const loads = await prepare(describe(LOAD, 'action_send', 'Part '));
            await doIt(loads);
            assert.equal((await kept(loads.job.jobId)).days, 1);
            // Before its time nobody can take them away, the installer neither.
            await due();
            assert.equal((await kept(raised.job.jobId)).emptied, false);
            await assert.rejects(
              w.pool.query(
                'UPDATE platform.bulk_jobs SET emptied_at = now() WHERE job_id = $1',
                [raised.job.jobId],
              ),
              /bulk\.kept/u,
            );
            await assert.rejects(
              w.pool.query(
                "UPDATE platform.bulk_job_records SET before = '{}', after = '{}', label = NULL, why = NULL, seen = NULL WHERE job_id = $1",
                [raised.job.jobId],
              ),
              /bulk\.kept/u,
            );
            await setBack(
              "UPDATE platform.bulk_jobs SET keep_until = now() - interval '1 second' WHERE job_id = $1",
              [raised.job.jobId],
            );
            await due();
            assert.equal((await kept(raised.job.jobId)).emptied, true);
            const over = await look(raised.job.jobId);
            assert.deepEqual(tally(over), ['done', 4, 4, 0, 0]);
            assert.deepEqual(
              [over.emptied, over.description.change],
              [true, {}],
            );
            for (const one of await rows(raised.job.jobId, 'done'))
              assert.deepEqual(
                [one.before, one.after, one.label],
                [{}, {}, null],
              );
            await assert.rejects(undo(raised.job.jobId), /not kept any more/u);
            // One that is paused waits 90 days, and not a day more.
            await crates('Gum', 130);
            const gums = await prepare(
              describe(CRATE, 'update', 'Gum ', tenUp),
            );
            await begin(gums.job.jobId);
            await advance(gums.job.jobId, 0);
            await turn(gums.job.jobId, 'pause');
            const seen = async () =>
              (
                await w.visit(w.listUrl(CRATE, { q: 'Gum' }), {
                  bulkJob: gums.job.jobId,
                  bulkStep: 'look',
                })
              ).text;
            assert.match(await seen(), /paused for 90 days at the most/u);
            await due();
            assert.equal((await look(gums.job.jobId)).state, 'paused');
            const waits = async (days: number) =>
              setBack(
                'UPDATE platform.bulk_jobs SET keep_until = keep_until - make_interval(days => $2) WHERE job_id = $1',
                [gums.job.jobId, days],
              );
            await waits(89);
            await due();
            assert.equal((await look(gums.job.jobId)).state, 'paused');
            // Whoever goes on and pauses again has the whole time again.
            await turn(gums.job.jobId, 'goOn');
            await turn(gums.job.jobId, 'pause');
            await waits(89);
            await due();
            assert.equal((await look(gums.job.jobId)).state, 'paused');
            await waits(1);
            await due();
            const ended = await look(gums.job.jobId);
            assert.deepEqual([ended.state, ended.why], ['stopped', 'waited']);
            assert.match(
              await seen(),
              /It was paused for 90 days, so it was stopped/u,
            );
            assert.deepEqual(await kept(gums.job.jobId), {
              days: 90,
              emptied: false,
            });
            await waits(90);
            await due();
            assert.equal((await kept(gums.job.jobId)).emptied, true);
            // Put back whole: its values are of no more use.
            await crates('Nut', 3);
            const nuts = await prepare(
              describe(CRATE, 'update', 'Nut ', tenUp),
            );
            await doIt(nuts);
            await doIt(await undo(nuts.job.jobId));
            assert.equal((await kept(nuts.job.jobId)).days, 1);
          } finally {
            await worker.end();
          }
        },
      );
    });
  },
);
