// postgres-suite: postgres-852 (estimate 300 s)
// BULK-1: one change to many records, on the real database and the real
// operation gateway: a type the product ships and types a company made.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import {
  BULK_SAYS,
  BulkJobs,
  type BulkDeed,
  type BulkJob,
} from '../../packages/postgres-provider/src/bulk-jobs.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  commitRecordWrites,
  withRecordWriterChildRequest,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  BOX,
  BOX_AT,
  BOX_OPENS,
  boxField,
  bulkRelease,
  CLAIM,
} from '../helpers/bulk-fixture.js';
import { JOB } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';
import {
  BILL,
  DUE,
  fieldOf,
  HOURS,
  LEFT,
  NOTE,
} from '../helpers/view-condition-fixture.js';

const of = (kind: string, local: string) => `${NS}:${kind}.${local}`;
const own = (fieldId: string) => ({ kind: 'field', fieldId });
const literal = (value: string) => ({ kind: 'decimalLiteral', value });
const worked = (operator: string, fieldId: string, by: string) => ({
  work: {
    kind: 'arithmetic',
    operator,
    left: own(fieldId),
    right: literal(by),
  },
});

/** Types whose records every company shares. */
const OF_ALL = new Set(['item']);

class Killed extends Error {
  override readonly name = 'Killed';
}

test('one change to many records', async (t) => {
  const w = await roleReadsWorldOf('bulk-jobs', bulkRelease());
  const { runtime } = w.world;
  const bulkJobs = runtime.bulkJobs!;
  const { ana, ben } = w;

  const describe = (
    type: string,
    search: string,
    change: Record<string, unknown>,
    more: Record<string, unknown> = {},
    company: string = COMPANY,
  ) => ({
    operationId: of('operation', `${type}_update`),
    queryId: of('query', `${type}_list`),
    list: {
      ...(OF_ALL.has(type)
        ? {}
        : { [of('parameter', `${type}_list_legal_entity_scope`)]: company }),
      list: { search },
    },
    change,
    ...more,
  });
  const prepare = (
    who: Person,
    described: unknown,
    company: string = COMPANY,
  ) => w.run(who.actor, (view) => bulkJobs.prepare(view, company, described));
  const begin = (
    who: Person,
    jobId: string,
    key: string = randomUUID(),
    deed: BulkDeed | null = null,
  ) =>
    w.run(who.actor, (view) => bulkJobs.begin(view, COMPANY, jobId, key, deed));
  /** What an AI says of a job it begins. */
  const deedOn = (type: string, more: Partial<BulkDeed> = {}): BulkDeed => ({
    kinds: ['createUpdate'],
    recordTypeIds: [of('entity', type)],
    amount: null,
    byPerson: false,
    ...more,
  });
  /** One right of this person goes, for everything they do from now on. */
  const without = async (who: Person, permission: string) => {
    const set = (at: string) =>
      w.admin.query(
        `UPDATE platform.current_policy_permission_grants g SET revoked_at = ${at}
           FROM platform.current_policy_memberships m
          WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
            AND (g.tenant_id, g.environment_id, m.principal_id, g.permission_id) = ($1, $2, $3, $4)`,
        [w.tenant, w.environment, who.principal, permission],
      );
    const { rowCount } = await set('clock_timestamp()');
    assert.ok(rowCount, permission);
    return () => set('NULL');
  };
  const look = (jobId: string, who = ana) =>
    w.run(who.actor, (view) => bulkJobs.look(view, COMPANY, jobId));
  const advance = (
    jobId: string,
    milliseconds = 60_000,
    who = ana,
    engine: BulkJobs = bulkJobs,
  ) =>
    w.run(who.actor, (view) =>
      engine.advance(view, COMPANY, jobId, milliseconds),
    );
  const records = (jobId: string, states: string[], who = ana) =>
    w.run(who.actor, (view) =>
      bulkJobs.records(view, COMPANY, jobId, states as never, 0, 1000),
    );
  const tally = ({ state, total, done, skipped, failed }: BulkJob) => ({
    state,
    total,
    done,
    skipped,
    failed,
  });
  /** Many records of a type, through the writer that imports use. */
  const many = async (
    type: string,
    count: number,
    values: (index: number) => Record<string, unknown>,
    company: string = COMPANY,
    links: (index: number) => Record<string, string> = () => ({}),
  ) => {
    const ids = Array.from({ length: count }, () => randomUUID());
    const some = (from: number) =>
      w.run(ana.actor, (view) =>
        commitRecordWrites(
          runtimePool,
          trustedContextForRequestRuntimeView(view),
          randomUUID(),
          async () => {
            for (const [at, recordId] of ids.slice(from, from + 100).entries())
              await withRecordWriterChildRequest(
                view,
                (child) =>
                  runtime.operationGateway.invoke(
                    child,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: of('operation', `${type}_create`),
                      input: {
                        recordId,
                        ...(OF_ALL.has(type) ? {} : { legalEntityId: company }),
                        values: Object.fromEntries(
                          Object.entries(values(from + at)).map(([k, v]) => [
                            of('field', `${type}_${k}`),
                            v,
                          ]),
                        ),
                        relations: Object.fromEntries(
                          Object.entries(links(from + at)).map(([k, v]) => [
                            of('relation', `${type}_${k}`),
                            v,
                          ]),
                        ),
                      } as never,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: null,
                    },
                    runtime.operationMediation.issueInvocation(child, 'UI'),
                  ),
                'once',
              );
          },
          { statementMs: 30_000, lockMs: 5_000, totalMs: 120_000 },
        ),
      );
    const next = { from: 0 };
    await Promise.all(
      [1, 2, 3].map(async () => {
        while (next.from < count) await some((next.from += 100) - 100);
      }),
    );
    return ids;
  };
  /** Every record of a type that is found by a text, by its id. */
  const all = async (
    type: string,
    search: string,
    company: string = COMPANY,
  ) => {
    const found = new Map<
      string,
      { revision: number; values: Record<string, unknown> }
    >();
    let cursor: string | null = null;
    do {
      const page = await w.ask(ana, `${type}_list`, {
        ...(OF_ALL.has(type)
          ? {}
          : {
              [of('parameter', `${type}_list_legal_entity_scope`)]: company,
            }),
        includeArchived: false,
        list: {
          cursor,
          matchMode: 'substring',
          pageSize: 100,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search,
          sort: [],
        },
      });
      for (const one of page.records) found.set(one.recordId, one);
      cursor = page.listCoverage?.nextCursor ?? null;
    } while (cursor !== null);
    return found;
  };
  // The pool that the gateways write on: what shares a transaction shares it.
  const runtimePool = bulkJobs['pool'];
  /** The process dies at one word it says to the database: before the database
   * heard it, or after it was done and before the answer. From then on nothing
   * of it says a word, neither the engine nor the gateways; `end` is the next
   * process, with connections of its own. */
  const mortal = (
    dies: (
      said: number,
      text: string,
      marked: boolean,
    ) => boolean | Promise<boolean>,
    answered: boolean,
  ) => {
    const life = { said: 0, dead: false, last: '', marked: false };
    const own = runtimePool.connect;
    const connect = own.bind(runtimePool) as () => Promise<pg.PoolClient>;
    const clients = new Set<pg.PoolClient>();
    const cut = (client: pg.PoolClient) =>
      (
        client as unknown as { connection: { stream: { destroy(): void } } }
      ).connection.stream.destroy();
    runtimePool.connect = (async () => {
      if (life.dead) throw new Killed();
      const client = await connect();
      if (clients.has(client)) return client;
      clients.add(client);
      const query = client.query.bind(client) as (
        ...input: unknown[]
      ) => Promise<unknown>;
      const die = () => {
        life.dead = true;
        cut(client);
        throw new Killed();
      };
      client.query = (async (...input: unknown[]) => {
        if (life.dead) throw new Killed();
        life.said += 1;
        const [text] = input as [string | { text: string }];
        life.last = typeof text === 'string' ? text : text.text;
        const mine = await dies(life.said, life.last, life.marked);
        if (life.last.includes('bulk_job_mark')) life.marked = true;
        if (mine && !answered) die();
        const answer = await query(...input);
        if (mine) die();
        return answer;
      }) as never;
      return client;
    }) as never;
    return {
      life,
      end: async () => {
        for (const client of clients) cut(client);
        runtimePool.connect = own;
        // The server notices that they are gone, and lets go of their locks.
        await new Promise((done) => setTimeout(done, 200));
      },
    };
  };

  try {
    await t.test(
      'both doors leave the same behind: record, history, events, keys',
      async () => {
        // The proof of the assistant differs by nature: one of an act that names
        // none says so, and a job has one for all its records.
        const tables = (
          await w.admin.query<{ name: string }>(
            `SELECT format('%I.%I', n.nspname, c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE c.relkind IN ('r','p') AND NOT c.relispartition AND n.nspname NOT IN ('pg_catalog','information_schema')
                AND n.nspname NOT LIKE 'pg_%' AND c.relname NOT IN ('bulk_jobs','bulk_job_records','agent_trail','agent_trail_contents','agent_trail_ties') ORDER BY 1`,
          )
        ).rows.map(({ name }) => name);
        /** Every row that names the record, without what differs by nature. */
        const traces = async (recordId: string) => {
          const found: string[] = [];
          for (const name of tables) {
            const { rows } = await w.admin.query<{ row: string }>(
              `SELECT to_jsonb(x)::text AS row FROM ${name} x WHERE to_jsonb(x)::text LIKE $1`,
              [`%${recordId}%`],
            );
            for (const { row } of rows)
              found.push(
                `${name} ${row
                  .replaceAll(recordId, 'RECORD')
                  .replace(
                    /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu,
                    (id) =>
                      [COMPANY, ana.principal, w.tenant, w.environment].indexOf(
                        id,
                      ) >= 0
                        ? id
                        : 'ID',
                  )
                  .replace(/\b[0-9a-f]{64}\b/gu, 'DIGEST')
                  .replace(
                    /\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::\d\d)?)?/gu,
                    'TIME',
                  )
                  .replace(
                    /"(?:position|sequence|[a-z]+_order|[a-z_]*_xid|xid)": ?"?\d+"?/gu,
                    'NUMBER',
                  )
                  .replace(/twin(?: [ab]|-[01]|[ab01])/giu, 'Twin')}`,
              );
          }
          return found.sort();
        };
        const counts = async () => {
          const found: Record<string, number> = {};
          for (const name of tables)
            found[name] = Number(
              (await w.admin.query(`SELECT count(*) AS n FROM ${name}`)).rows[0]
                .n,
            );
          return found;
        };
        const grown = (
          before: Record<string, number>,
          after: Record<string, number>,
        ) =>
          Object.fromEntries(
            Object.keys(after).flatMap((name) =>
              after[name] === before[name]
                ? []
                : [[name, after[name]! - before[name]!]],
            ),
          );
        // The history says of each record whether a person did it or an AI.
        for (const [type, values, price, channel, deed] of [
          [BILL, { name: 'Twin', left: '10', hours: '2' }, LEFT, 'UI', null],
          [
            'item',
            { name: 'Twin', base_unit: 'EA', price_cad: '10' },
            of('field', 'item_price_cad'),
            'AGENT',
            deedOn('item'),
          ],
        ] as const) {
          const [a, b] = await many(type, 2, (index) => ({
            ...values,
            name: `Twin ${'AB'[index]!}`,
            ...(type === 'item' ? { sku: `TWIN-${String(index)}` } : {}),
          }));
          const start = await counts();
          await w.run(ana.actor, (view) =>
            runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: of('operation', `${type}_update`),
                input: {
                  recordId: a!,
                  expectedRevision: 1,
                  patch: { [price]: '10.5' },
                },
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              },
              runtime.operationMediation.issueInvocation(view, channel),
            ),
          );
          const between = await counts();
          const { job, examples } = await prepare(
            ana,
            describe(type, 'Twin B', {
              [price]: worked('multiply', price, '1.05'),
            }),
          );
          assert.equal(job.together, true);
          assert.deepEqual(
            examples.map(({ recordId, before, after }) => ({
              recordId,
              before: Number(before[price]),
              after,
            })),
            [
              {
                recordId: b,
                before: 10,
                after: { [price]: '10.5' },
              },
            ],
          );
          await begin(ana, job.jobId, randomUUID(), deed);
          assert.deepEqual(tally(await advance(job.jobId)), {
            state: 'done',
            total: 1,
            done: 1,
            skipped: 0,
            failed: 0,
          });
          const end = await counts();
          // The writer's own note that this transaction was kept: one for
          // each transaction, whatever is in it.
          const { 'platform.record_writer_attempts': kept, ...batch } = grown(
            between,
            end,
          );
          assert.equal(kept, 1);
          assert.deepEqual(batch, grown(start, between), type);
          const [left, right] = [await traces(a!), await traces(b!)];
          assert.ok(left.length >= 4, 'the ordinary door leaves traces');
          assert.deepEqual(
            right.map((row) => row.replaceAll('TWIN-1', 'TWIN-0')),
            left,
            type,
          );
        }
      },
    );

    await t.test('three thousand parts, five percent up', async (step) => {
      const price = of('field', 'item_price_cad');
      const count = Number(process.env.BULK_RECORDS ?? 3000);
      await many('item', count, (index) => ({
        name: `Bolt ${String(index)}`,
        sku: `BULK-${String(index)}`,
        base_unit: 'EA',
        // Every hundredth has no price.
        ...(index % 100 === 0 ? {} : { price_cad: String(10 + (index % 90)) }),
      }));
      const empty = Math.ceil(count / 100);
      const before = await all('item', 'BULK-');
      let from = performance.now();
      const { job, left, examples } = await prepare(
        ana,
        describe('item', 'BULK-', {
          [price]: worked('multiply', price, '1.05'),
        }),
      );
      const looked = performance.now() - from;
      assert.equal(examples.length, 5);
      assert.deepEqual(left, [
        { state: 'skipped', why: BULK_SAYS.empty, count: empty },
      ]);
      await begin(ana, job.jobId);
      from = performance.now();
      const done = await advance(job.jobId, 600_000);
      const ran = performance.now() - from;
      step.diagnostic(
        `${String(count)} records: preview ${(looked / 1000).toFixed(1)} s, changes ${(ran / 1000).toFixed(1)} s, ${(ran / (count - empty)).toFixed(1)} ms each`,
      );
      assert.deepEqual(tally(done), {
        state: 'done',
        total: count,
        done: count - empty,
        skipped: empty,
        failed: 0,
      });
      const after = await all('item', 'BULK-');
      for (const [recordId, { revision, values }] of after) {
        const was = before.get(recordId)!.values[price];
        assert.equal(revision, was == null ? 1 : 2);
        if (was != null)
          assert.equal(
            Number(values[price]),
            Math.round(Number(was) * 105) / 100,
          );
      }
    });

    await t.test('killed at every kind of moment, nothing twice', async () => {
      const ids = await many(BILL, 160, (index) => ({
        name: `Kill ${String(index)}`,
        left: '100',
      }));
      const { job } = await prepare(
        ana,
        describe(BILL, 'Kill ', { [LEFT]: worked('add', LEFT, '1') }),
      );
      await begin(ana, job.jobId);
      const nth = (n: number) => (said: number) => said === n;
      const commit = (_: number, text: string, marked: boolean) =>
        marked && /^\s*COMMIT/iu.test(text);
      const mark = (_: number, text: string) => text.includes('bulk_job_mark');
      for (const [name, dies, answered] of [
        ['at once', nth(2), false],
        [
          'records were taken',
          (_: number, text: string) => text.includes('bulk_job_take'),
          true,
        ],
        ['in the first changes', nth(60), false],
        ['in the middle', nth(400), true],
        ['before they are marked', mark, false],
        ['after they are marked', mark, true],
        ['before they are kept', commit, false],
        ['kept, without an answer', commit, true],
      ] as const) {
        const before = (await look(job.jobId)).done;
        const { life, end } = mortal(dies, answered);
        await assert.rejects(advance(job.jobId, 60_000), name);
        assert.ok(life.dead, `it died: ${name}`);
        await end();
        const { done } = await look(job.jobId);
        const now = [...(await all(BILL, 'Kill ')).values()];
        assert.equal(
          now.filter(({ revision }) => revision === 2).length,
          done,
          `changed and counted are one: ${name}`,
        );
        assert.equal(done > before, name.startsWith('kept'), name);
      }
      let last = await advance(job.jobId, 600_000);
      // What a dead process had sent by itself is asked again after its time.
      for (let tries = 0; last.state === 'running' && tries < 3; tries += 1) {
        await w.admin.query(
          `UPDATE platform.bulk_job_records SET held_until = clock_timestamp() - interval '1 second' WHERE job_id = $1 AND state = 'begun'`,
          [job.jobId],
        );
        last = await advance(job.jobId, 600_000);
      }
      assert.deepEqual(tally(last), {
        state: 'done',
        total: 160,
        done: 160,
        skipped: 0,
        failed: 0,
      });
      const now = await all(BILL, 'Kill ');
      assert.equal(now.size, ids.length);
      for (const { revision, values } of now.values())
        assert.deepEqual([revision, Number(values[LEFT])], [2, 101]);
      // The same yes again, as after a lost answer, and one more turn.
      assert.equal((await advance(job.jobId)).done, 160);
    });

    await t.test(
      'one by one: a status, killed before, between and after',
      async (step) => {
        await many(JOB, 12, (index) => ({
          name: `Move ${String(index)}`,
          value: '5',
        }));
        const described = {
          ...describe(JOB, 'Move ', {}),
          operationId: of('operation', `${JOB}_action_finish`),
        };
        const { job } = await prepare(ana, described);
        assert.equal(job.together, false);
        await begin(ana, job.jobId);
        for (const [at, when] of [
          [1, 'before'],
          [2, 'after'],
          [5, 'after'],
        ] as const) {
          let calls = 0;
          let dead = false;
          const pool = rolePool(w.world.databaseUrl, 'north_star_runtime', 2);
          const connect = pool.connect.bind(pool) as () => Promise<unknown>;
          pool.connect = (() =>
            dead ? Promise.reject(new Killed()) : connect()) as never;
          const gateway = new Proxy(runtime.operationGateway, {
            get(target, name) {
              const value = Reflect.get(target, name, target) as unknown;
              if (typeof value !== 'function') return value;
              if (name !== 'invoke') return value.bind(target) as unknown;
              return async (...input: Parameters<typeof target.invoke>) => {
                calls += 1;
                const mine = calls === at;
                if (dead) throw new Killed();
                if (mine && when === 'before') {
                  dead = true;
                  throw new Killed();
                }
                const answer = await target.invoke(...input);
                if (mine) dead = true;
                if (dead) throw new Killed();
                return answer;
              };
            },
          });
          const engine = new BulkJobs(
            pool,
            gateway,
            runtime.queryGateway,
            runtime.operationMediation,
            (work) => work(),
            () => Promise.reject(new Killed()),
            () => Promise.resolve([]),
          );
          await assert.rejects(advance(job.jobId, 60_000, ana, engine));
          await pool.end();
          // Nobody takes what may still be under way.
          assert.equal((await advance(job.jobId, 0)).state, 'running');
          await w.admin.query(
            `UPDATE platform.bulk_job_records SET held_until = clock_timestamp() - interval '1 second' WHERE job_id = $1 AND state = 'begun'`,
            [job.jobId],
          );
        }
        assert.deepEqual(tally(await advance(job.jobId)), {
          state: 'done',
          total: 12,
          done: 12,
          skipped: 0,
          failed: 0,
        });
        for (const { revision } of (await all(JOB, 'Move ')).values())
          assert.equal(revision, 2);
        // Once more: each is finished already, and that is said beforehand.
        const again = await prepare(ana, described);
        assert.deepEqual(
          [again.job.total, again.job.skipped, again.left[0]?.why],
          [12, 12, BULK_SAYS.notInState],
        );
        await many(JOB, 100, (index) => ({
          name: `Pace ${String(index)}`,
          value: '5',
        }));
        const pace = await prepare(ana, {
          ...described,
          ...{ list: describe(JOB, 'Pace ', {}).list },
        });
        await begin(ana, pace.job.jobId);
        const from = performance.now();
        assert.equal((await advance(pace.job.jobId)).done, 100);
        step.diagnostic(
          `100 records one by one: ${((performance.now() - from) / 100).toFixed(1)} ms each`,
        );
      },
    );

    await t.test('two jobs over the same records, both at once', async () => {
      await many(BILL, 120, (index) => ({
        name: `Both ${String(index)}`,
        left: '100',
        hours: '1',
      }));
      const [up, set] = await Promise.all([
        prepare(
          ana,
          describe(BILL, 'Both ', { [LEFT]: worked('multiply', LEFT, '2') }),
        ),
        prepare(ana, describe(BILL, 'Both ', { [HOURS]: { set: '7' } })),
      ]);
      await Promise.all([begin(ana, up.job.jobId), begin(ana, set.job.jobId)]);
      const [first, second] = await Promise.all([
        advance(up.job.jobId),
        advance(set.job.jobId),
        advance(up.job.jobId),
        advance(set.job.jobId),
      ]);
      void first;
      void second;
      const ends = [await look(up.job.jobId), await look(set.job.jobId)];
      assert.deepEqual(
        ends.map(({ state, failed }) => [state, failed]),
        [
          ['done', 0],
          ['done', 0],
        ],
      );
      assert.equal(ends[0]!.done + ends[1]!.done, 120, 'each by one of them');
      assert.equal(ends[0]!.skipped + ends[1]!.skipped, 120);
      for (const { revision, values } of (await all(BILL, 'Both ')).values()) {
        assert.equal(revision, 2);
        assert.ok(
          (Number(values[LEFT]) === 200 && Number(values[HOURS]) === 1) ||
            (Number(values[LEFT]) === 100 && Number(values[HOURS]) === 7),
          JSON.stringify(values),
        );
      }
      const [why] = await w.run(ana.actor, (view) =>
        bulkJobs.reasons(
          view,
          COMPANY,
          ends.find(({ skipped }) => skipped > 0)!.jobId,
        ),
      );
      assert.equal(why!.why, BULK_SAYS.changed);
    });

    await t.test('one that cannot does not stop the others', async () => {
      const ids = await many(BILL, 60, (index) => ({
        name: `Odd ${String(index)}`,
        note: `was ${String(index)}`,
      }));
      const { job } = await prepare(
        ana,
        describe(BILL, 'Odd ', { [NOTE]: { set: 'checked' } }),
      );
      await w.act(ana, BILL, 'update', ids[3]!, { patch: { [NOTE]: 'mine' } });
      await w.act(ana, BILL, 'archive', ids[4]!);
      await begin(ana, job.jobId);
      const end = await advance(job.jobId);
      assert.deepEqual(
        [end.state, end.done, end.skipped + end.failed],
        ['done', 58, 2],
      );
      const left = await records(job.jobId, ['skipped', 'failed']);
      assert.deepEqual(
        new Set(left.map(({ recordId }) => recordId)),
        new Set([ids[3], ids[4]]),
      );
      assert.equal((await w.get(ana, BILL, ids[3]!))!.values[NOTE], 'mine');
    });

    await t.test('pause, go on and stop', async () => {
      // More than two turns take, however fast the machine is.
      await many(BILL, 250, (index) => ({ name: `Stop ${String(index)}` }));
      const { job } = await prepare(
        ana,
        describe(BILL, 'Stop ', { [NOTE]: { set: 'x' } }),
      );
      const turn = (what: 'pause' | 'goOn' | 'stop') =>
        w.run(ana.actor, (view) =>
          bulkJobs.turn(view, COMPANY, job.jobId, what),
        );
      const changed = async () =>
        [...(await all(BILL, 'Stop ')).values()].filter(
          ({ revision }) => revision > 1,
        ).length;
      assert.equal(await changed(), 0, 'a preview changes nothing');
      assert.equal((await advance(job.jobId)).state, 'shown');
      const key = randomUUID();
      await begin(ana, job.jobId, key);
      const some = await advance(job.jobId, 0);
      assert.ok(some.done > 0 && some.done < 250, 'one piece');
      assert.equal((await turn('pause')).state, 'paused');
      assert.equal((await advance(job.jobId)).done, some.done);
      // The same yes a second time does not wake it.
      assert.equal((await begin(ana, job.jobId, key)).state, 'paused');
      await assert.rejects(begin(ana, job.jobId), /cannot do that now/u);
      await turn('goOn');
      const more = await advance(job.jobId, 0);
      assert.ok(more.done > some.done && more.done < 250);
      const end = await turn('stop');
      assert.deepEqual([end.state, end.done], ['stopped', more.done]);
      assert.equal((await turn('goOn')).state, 'stopped', 'a stop is a stop');
      assert.equal((await advance(job.jobId)).done, more.done);
      assert.equal(await changed(), more.done);
    });

    await t.test('put back, but not what somebody changed since', async () => {
      const ids = await many(BILL, 80, (index) => ({
        name: `Undo ${String(index)}`,
        left: String(100 + index),
        ...(index % 2 === 0 ? { note: 'old' } : {}),
      }));
      const { job } = await prepare(
        ana,
        describe(BILL, 'Undo ', {
          [LEFT]: worked('multiply', LEFT, '1.1'),
          [NOTE]: { set: 'raised' },
        }),
      );
      const undo = () =>
        w.run(ana.actor, (view) => bulkJobs.undo(view, COMPANY, job.jobId));
      await assert.rejects(undo(), /cannot do that now/u);
      await begin(ana, job.jobId);
      await advance(job.jobId);
      await w.act(ana, BILL, 'update', ids[7]!, { patch: { [LEFT]: '1' } });
      const back = await undo();
      assert.equal(back.job.undoOf, job.jobId);
      await begin(ana, back.job.jobId);
      const undone = await advance(back.job.jobId);
      const reasons = await w.run(ana.actor, (view) =>
        bulkJobs.reasons(view, COMPANY, back.job.jobId),
      );
      assert.deepEqual(reasons, [
        { state: 'skipped', why: BULK_SAYS.changed, count: 1 },
      ]);
      assert.deepEqual(tally(undone), {
        state: 'done',
        total: 80,
        done: 79,
        skipped: 1,
        failed: 0,
      });
      const [kept] = await records(back.job.jobId, ['skipped']);
      assert.deepEqual(
        [kept!.recordId, kept!.why],
        [ids[7], BULK_SAYS.changed],
      );
      const now = await all(BILL, 'Undo ');
      for (const [index, id] of ids.entries())
        assert.deepEqual(
          [
            Number(now.get(id)!.values[LEFT]),
            now.get(id)!.values[NOTE] ?? null,
          ],
          index === 7
            ? [1, 'raised']
            : [100 + index, index % 2 === 0 ? 'old' : null],
        );
      // It is put back: not once more.
      const twice = await undo();
      await assert.rejects(
        begin(ana, twice.job.jobId),
        /being put back already/u,
      );
    });

    await t.test('a right that goes while it runs', async () => {
      await many(BILL, 160, (index) => ({ name: `Right ${String(index)}` }));
      const { job } = await prepare(
        ben,
        describe(BILL, 'Right ', { [NOTE]: { set: 'x' } }),
      );
      await begin(ben, job.jobId);
      const some = await advance(job.jobId, 0, ben);
      assert.ok(some.done > 0 && some.done < 160);
      const restore = await without(ben, of('permission', `${BILL}_update`));
      const halted = await advance(job.jobId, 60_000, ben);
      assert.deepEqual(
        [halted.state, halted.why, halted.done],
        ['paused', 'noRight', some.done],
      );
      assert.ok(halted.failed < 60, 'it does not try them all');
      assert.equal(
        [...(await all(BILL, 'Right ')).values()].filter(
          ({ revision }) => revision > 1,
        ).length,
        some.done,
      );
      await restore();
      await w.run(ben.actor, (view) =>
        bulkJobs.turn(view, COMPANY, job.jobId, 'goOn'),
      );
      const end = await advance(job.jobId, 60_000, ben);
      assert.deepEqual(
        [end.state, end.done, end.failed],
        ['done', 160 - halted.failed, halted.failed],
      );
    });

    await t.test(
      'a right that goes between two records of a piece',
      async () => {
        await many(BILL, 40, (index) => ({ name: `Between ${String(index)}` }));
        const { job } = await prepare(
          ben,
          describe(BILL, 'Between ', { [NOTE]: { set: 'x' } }),
        );
        await begin(ben, job.jobId);
        let writes = 0;
        let restore: (() => Promise<unknown>) | undefined;
        // Nothing dies here: somebody else takes the right away after the fifth
        // record was written, in the middle of the transaction.
        const { end } = mortal(async (_, text) => {
          if (/^\s*UPDATE north_star_module/u.test(text) && (writes += 1) === 6)
            restore = await without(ben, of('permission', `${BILL}_update`));
          return false;
        }, false);
        const halted = await advance(job.jobId, 60_000, ben).finally(end);
        const changed = [...(await all(BILL, 'Between ')).values()].filter(
          ({ revision }) => revision > 1,
        ).length;
        await restore!();
        assert.deepEqual([halted.state, halted.why], ['paused', 'noRight']);
        // The sixth had been decided; the seventh already asks again.
        assert.deepEqual([halted.done, changed], [6, 6]);
      },
    );

    await t.test('a limit set on the AI while it runs', async () => {
      await many(BILL, 130, (index) => ({ name: `Limit ${String(index)}` }));
      const limits = await w.run(ana.actor, (view) =>
        Promise.resolve(runtime.agentRuns!.limitsOf(view, COMPANY)),
      );
      const start = async (deed: BulkDeed | null) => {
        const { job } = await prepare(
          ana,
          describe(BILL, 'Limit ', { [NOTE]: { set: randomUUID() } }),
        );
        await begin(ana, job.jobId, randomUUID(), deed);
        const some = await advance(job.jobId, 0);
        assert.ok(some.done > 0 && some.done < 130);
        return some;
      };
      for (const [how, deed, goesOn] of [
        ['ask', deedOn(BILL), false],
        ['ask', deedOn(BILL, { byPerson: true }), true],
        ['never', deedOn(BILL, { byPerson: true }), false],
        // A limit is for the AI: what a person began goes on.
        ['never', null, true],
        // All records together are one amount: 60 times 100 is above 5,000.
        [
          'above',
          deedOn(BILL, { amount: { currency: 'CAD', total: '6000' } }),
          false,
        ],
        [
          'above',
          deedOn(BILL, { amount: { currency: 'CAD', total: '5000' } }),
          true,
        ],
        // A yes answers no limit with an amount that was set after it.
        [
          'above',
          deedOn(BILL, {
            amount: { currency: 'CAD', total: '6000' },
            byPerson: true,
          }),
          false,
        ],
      ] as const) {
        const some = await start(deed);
        const limitId = await limits.add({
          limitId: randomUUID(),
          kinds: ['bulk'],
          recordTypeIds: [of('entity', BILL)],
          how: how === 'above' ? 'ask' : how,
          when: 'always',
          above: how === 'above' ? { currency: 'CAD', amount: 500_000n } : null,
        });
        const now = await advance(some.jobId);
        await limits.lift(limitId);
        assert.deepEqual(
          [now.state, now.why, now.done],
          goesOn ? ['done', null, 130] : ['paused', 'limit', some.done],
          `${how} ${JSON.stringify(deed)}`,
        );
        if (goesOn) continue;
        const goOn = () =>
          w.run(ana.actor, (view) =>
            bulkJobs.turn(view, COMPANY, some.jobId, 'goOn'),
          );
        if (how === 'never') {
          // Going on after a pause asks again, and so does the engine of
          // another process that takes the job up after a restart.
          const again = await limits.add({
            limitId: randomUUID(),
            kinds: 'all',
            recordTypeIds: 'all',
            how,
            when: 'always',
            above: null,
          });
          const next = new BulkJobs(
            runtimePool,
            runtime.operationGateway,
            runtime.queryGateway,
            runtime.operationMediation,
            (work) => work(),
            () => Promise.resolve(null),
            () => limits.list(),
          );
          for (const engine of [bulkJobs, next]) {
            await goOn();
            const still = await advance(some.jobId, 60_000, ana, engine);
            assert.deepEqual(
              [still.state, still.why, still.done],
              ['paused', 'limit', some.done],
            );
          }
          await limits.lift(again);
        }
        await goOn();
        assert.equal((await advance(some.jobId)).done, 130);
      }
    });

    await t.test('what it moves is added up, and looked at again', async () => {
      const ids = await many(CLAIM, 4, (index) => ({
        name: `Claim ${String(index)}`,
      }));
      const part = async (index: number, amount: string, at = '1') =>
        assert.equal(
          (
            await w.invokeAs(ana, `${CLAIM}_lines_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [of('field', `${CLAIM}_lines_line_number`)]: at,
                [of('field', `${CLAIM}_lines_amount`)]: amount,
              },
              relations: {
                [of('relation', `${CLAIM}_lines_parent`)]: ids[index],
              },
            })
          ).outcome,
          'succeeded',
        );
      for (const [index, amount] of ['1200.5', '900', '2000', '100'].entries())
        await part(index, amount);
      const { job, amounts } = await prepare(ana, {
        ...describe(CLAIM, 'Claim ', {}),
        operationId: of('operation', `${CLAIM}_action_agree`),
      });
      assert.deepEqual(amounts, { CAD: '4200.5' });
      assert.equal(job.together, false);
      // A line of the last one comes between the preview and its turn.
      await part(3, '800', '2');
      await begin(ana, job.jobId);
      const end = await advance(job.jobId);
      // Nobody approved those above 1,000: they stay, and say why.
      assert.deepEqual([end.done, end.failed, end.skipped], [1, 2, 1]);
      const [why] = await records(job.jobId, ['failed']);
      assert.match(why!.why!, /approv/iu);
      const [left] = await records(job.jobId, ['skipped']);
      assert.deepEqual(
        [left!.recordId, left!.why],
        [ids[3], BULK_SAYS.changed],
      );
    });

    await t.test('every kind of field: set, taken over, put back', async () => {
      const moment = (civil: string, zone?: string) => ({
        schemaVersion: DATE_TIME_VALUE_VERSION,
        civil,
        ...(zone ? { zone } : {}),
      });
      const wood = of('option', `${BOX}_kind_wood`);
      const steel = of('option', `${BOX}_kind_steel`);
      const ids = await many(BOX, 3, (index) => ({
        name: `Box ${String(index)}`,
        ...(index === 2
          ? {}
          : {
              count: '7',
              weight: '2.5',
              size: '1.125',
              price: '10',
              kept: true,
              kind: wood,
              day: '2026-01-31',
              at: moment('2026-03-01T09:30', 'America/Edmonton'),
              opens: moment('2026-03-02T08:00'),
            }),
      }));
      const before = await all(BOX, 'Box ');
      const shift = (from: string, unit: string, by: string) => ({
        work: { kind: 'shift', unit, from: own(from), amount: literal(by) },
      });
      const { job, left } = await prepare(
        ana,
        describe(BOX, 'Box ', {
          [boxField('name')]: { set: 'Crate' },
          [boxField('count')]: worked('multiply', boxField('count'), '1.5'),
          [boxField('weight')]: { work: own(boxField('size')) },
          [boxField('size')]: worked('add', boxField('size'), '0.0004'),
          [boxField('price')]: worked('multiply', boxField('price'), '1.0333'),
          [boxField('kept')]: { set: false },
          [boxField('kind')]: { set: steel },
          [boxField('day')]: shift(boxField('day'), 'days', '28'),
          [BOX_AT]: shift(BOX_AT, 'days', '7'),
          [BOX_OPENS]: { work: own(BOX_AT) },
        }),
      );
      assert.deepEqual(left, [
        { state: 'skipped', why: BULK_SAYS.empty, count: 1 },
      ]);
      await begin(ana, job.jobId);
      const end = await advance(job.jobId);
      assert.deepEqual(
        [end.done, end.failed],
        [2, 0],
        JSON.stringify(await records(job.jobId, ['failed'])),
      );
      const { values } = (await w.get(ana, BOX, ids[0]!))!;
      const civil = (id: string) => (values[id] as { civil: string }).civil;
      assert.deepEqual(
        [
          values[boxField('name')],
          ...['count', 'weight', 'size', 'price'].map((one) =>
            Number(values[boxField(one)]),
          ),
          values[boxField('kept')],
          values[boxField('kind')],
          String(values[boxField('day')]).slice(0, 10),
          civil(BOX_AT).slice(0, 16),
          civil(BOX_OPENS).slice(0, 16),
        ],
        // Rounded once to the places of the field: 10.5 is 11 whole ones.
        [
          'Crate',
          ...[11, 1.13, 1.125, 10.33],
          false,
          steel,
          '2026-02-28',
          '2026-03-08T09:30',
          '2026-03-01T09:30',
        ],
      );
      const back = await w.run(ana.actor, (view) =>
        bulkJobs.undo(view, COMPANY, job.jobId),
      );
      await begin(ana, back.job.jobId);
      const undone = await advance(back.job.jobId);
      assert.deepEqual(
        [undone.done, undone.failed],
        [2, 0],
        JSON.stringify(await records(back.job.jobId, ['failed'])),
      );
      const now = await all(BOX, 'Box ');
      for (const id of ids)
        assert.deepEqual(now.get(id)!.values, before.get(id)!.values);
    });

    await t.test('only what this person sees, in this company', async () => {
      // A technician has their own jobs alone, and is not told of the others.
      await many(
        JOB,
        20,
        (index) => ({ name: `Seen ${String(index)}`, value: '5' }),
        COMPANY,
        (index) => ({
          technician: index < 7 ? ben.worker : ana.worker,
        }),
      );
      const value = of('field', `${JOB}_value`);
      const described = describe(JOB, 'Seen ', { [value]: { set: '6' } });
      const his = await prepare(ben, described);
      assert.equal(his.job.total, 7);
      await begin(ben, his.job.jobId);
      assert.equal((await advance(his.job.jobId, 60_000, ben)).done, 7);
      assert.equal(
        [...(await all(JOB, 'Seen ')).values()].filter(
          ({ values }) => Number(values[value]) === 6,
        ).length,
        7,
      );
      // Nobody has another's job, whatever they may do.
      for (const ask of [
        () => look(his.job.jobId),
        () => advance(his.job.jobId),
        () => records(his.job.jobId, ['done']),
      ])
        await assert.rejects(ask(), /not there, or not yours/u);

      // A hidden amount is neither shown nor worked out.
      await many(BILL, 3, (index) => ({
        name: `Hidden ${String(index)}`,
        left: '10',
      }));
      const said = await w.said(
        prepare(
          ben,
          describe(BILL, 'Hidden ', { [LEFT]: worked('multiply', LEFT, '2') }),
        ).then((preview) => {
          assert.doesNotMatch(JSON.stringify(preview), /"10"|"20"/u);
          assert.equal(preview.job.skipped, 3);
        }),
      );
      assert.ok(said === 'succeeded' || !said.includes('10'), said);

      // The same words in two companies.
      const mine = await many(BILL, 5, (index) => ({
        name: `Firm ${String(index)}`,
      }));
      const theirs = await many(
        BILL,
        5,
        (index) => ({ name: `Firm ${String(index)}` }),
        w.companyB,
      );
      const words = { [NOTE]: { set: 'ours' } };
      const { job } = await prepare(ana, describe(BILL, 'Firm ', words));
      assert.equal(job.total, 5);
      await begin(ana, job.jobId);
      await advance(job.jobId);
      const other = await all(BILL, 'Firm ', w.companyB);
      assert.deepEqual([...other.keys()].sort(), [...theirs].sort());
      for (const { revision } of other.values()) assert.equal(revision, 1);
      await assert.rejects(
        prepare(ana, describe(BILL, 'Firm ', words, {}, w.companyB)),
        /another company/u,
      );
      // Ticked rows: one of another company is not one of the list.
      const ticked = await prepare(
        ana,
        describe(
          BILL,
          '',
          { [NOTE]: { set: 'again' } },
          { recordIds: [mine[0]!, mine[1]!, theirs[0]!] },
        ),
      );
      assert.equal(ticked.job.total, 2);
      // A list that its address keeps to certain records, with and without
      // ticked rows.
      const kept = describe(BILL, '', { [NOTE]: { set: 'kept' } });
      const narrowed = {
        ...kept,
        list: {
          ...kept.list,
          list: { search: '', recordIds: [mine[1]!, mine[2]!, mine[3]!] },
        },
      };
      assert.equal((await prepare(ana, narrowed)).job.total, 3);
      const both = { ...narrowed, recordIds: [mine[0]!, mine[1]!] };
      assert.equal((await prepare(ana, both)).job.total, 1);
    });

    await t.test('the filters of a list, and what is no job', async () => {
      await many(BILL, 6, (index) => ({
        name: `Late ${String(index)}`,
        due: index < 4 ? '2026-01-05' : '2026-09-05',
      }));
      const { job } = await prepare(ana, {
        ...describe(BILL, '', {
          [DUE]: {
            work: {
              kind: 'shift',
              unit: 'days',
              from: own(DUE),
              amount: literal('30'),
            },
          },
        }),
        list: {
          [of('parameter', `${BILL}_list_legal_entity_scope`)]: COMPANY,
          list: {
            search: 'Late ',
            conditions: {
              where: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'lessThan',
                left: {
                  kind: 'field',
                  schemaVersion: 'v6',
                  fieldId: DUE,
                  select: 'value',
                },
                right: {
                  kind: 'literal',
                  schemaVersion: 'v6',
                  scalar: { kind: 'date', value: '2026-06-30' },
                },
              },
            },
          },
        },
      });
      assert.equal(job.total, 4);
      await begin(ana, job.jobId);
      assert.equal((await advance(job.jobId)).done, 4);
      assert.deepEqual(
        [...(await all(BILL, 'Late ')).values()]
          .map(({ values }) => JSON.stringify(values[DUE]).slice(1, 11))
          .sort(),
        [
          ...Array<string>(4).fill('2026-02-04'),
          ...Array<string>(2).fill('2026-09-05'),
        ],
      );
      for (const [described, words] of [
        [describe(BILL, '', {}), /Nothing is said/u],
        [
          describe(BILL, '', { [NOTE]: worked('multiply', NOTE, '2') }),
          /cannot be worked out/u,
        ],
        [
          describe(BILL, '', { [fieldOf(BILL, 'name')]: { set: null } }),
          /cannot be empty/u,
        ],
        [
          {
            ...describe(BILL, '', { [NOTE]: { set: 'x' } }),
            queryId: of('query', 'item_list'),
          },
          /does not show the records/u,
        ],
        [
          {
            ...describe(BILL, '', { [NOTE]: { set: 'x' } }),
            operationId: of('operation', `${BILL}_create`),
          },
          /not one that changes records/u,
        ],
      ] as const)
        await assert.rejects(prepare(ana, described), words);
    });
  } finally {
    await w.close();
  }
});
