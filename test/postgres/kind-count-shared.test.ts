// postgres-suite: postgres-654 (estimate 200 s)
/**
 * KIND-COUNT-1, a second trade: jobs take jigs from a store. Two companies
 * share the jigs, and neither learns what the other asked for; and a company
 * with two shops counts only what stands in the job's own shop.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  JIG,
  JIG_KIND,
  JIG_SLOT,
  JOB,
  jigSteps,
} from '../helpers/kind-count-steps.js';
import { field, N, type Json } from '../helpers/proof-names.js';
import {
  said,
  withRepairWorld,
  type CompanyWorld,
  type RepairWorld,
} from '../helpers/proof2-repair-world.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const day = (n: number) =>
  `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T09:00`;
const verb = (name: string) => `${JOB}_jig_kind_${name}`;

function store(w: RepairWorld) {
  const make = async (type: string, values: Json, of?: CompanyWorld) => {
    if (of) return of.create(type, values as never);
    const recordId = randomUUID();
    await w.press(`${type}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
      ),
    });
    return recordId;
  };
  const add = async (kind: string, jig: string) =>
    w.press(verb('add'), {
      recordId: kind,
      expectedRevision: 1,
      arguments: { resourceId: jig, reason: 'Ours', asNow: true },
    });
  /** What is asked for by a job of this company. */
  const ask = async (of: CompanyWorld, job: string, kind: string, n: string) =>
    of.press(verb('hold'), {
      ...(await of.onRecord(JOB, job)),
      arguments: {
        resourceId: kind,
        quantity: n,
        interval: { kind: 'time', start: day(5), end: day(7) },
      },
    });
  const free = (kind: string, company: string, job?: string) =>
    w.app.runtime.entry.run(manager, async (view) => {
      const queryId = `${N}query.${JIG_KIND}_availability`;
      const scope = (
        view.projections.query.payload as {
          queries: { queryId: string; legalEntityScope?: unknown }[];
        }
      ).queries.find((q) => q.queryId === queryId)!.legalEntityScope;
      const { records } = await w.app.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId: kind,
          ...(scope
            ? { [`${N}parameter.${JIG_KIND}_get_legal_entity_scope`]: company }
            : {}),
          availability: {
            from: new Date(Date.now() + 5.5 * 86_400_000).toISOString(),
            until: new Date(Date.now() + 6 * 86_400_000).toISOString(),
            ...(job && {
              work: {
                operationId: `${N}operation.${verb('hold')}`,
                recordId: job,
                companyId: company,
              },
            }),
          },
        },
      } as never);
      const answer = Object.values(records[0]!.values).find(
        (one) => typeof one === 'object' && one !== null && 'resources' in one,
      ) as unknown as { resources: { available: string }[] };
      return Number(answer.resources[0]!.available);
    });
  const short = (company: string, kind: string) =>
    w.app.runtime.entry.run(manager, (view) =>
      w.app.runtime.kindShort(view, company, {
        entityId: `${N}entity.${JIG_KIND}`,
        recordId: kind,
      }),
    );
  return { make, add, ask, free, short };
}

test('jigs that two companies share', { timeout: 600_000 }, () =>
  withRepairWorld('kind-shared', jigSteps({ shared: true }), async (w) => {
    const s = store(w);
    const northId = await w.secondCompany('North', 'NORTH');
    const north = w.over(northId);
    const kind = await s.make(JIG_KIND, { name: 'Frame jig' });
    for (const name of ['J-1', 'J-2'])
      await s.add(kind, await s.make(JIG, { name }));
    const [ours, theirs] = [
      await w.create(JOB, { name: 'Gate' }),
      await north.create(JOB, { name: 'Secret stair' }),
    ];
    await s.ask(north, theirs, kind, '1');
    // One count over both companies: the thing can only be in one place.
    assert.equal(await s.free(kind, COMPANY), 1);
    // A job has no lines, so it could never get more than one.
    assert.match(
      await said(s.ask(w as never, ours, kind, '2')),
      /booking\.kindNeedsLines/u,
    );
    await s.ask(w as never, ours, kind, '1');
    assert.equal(await s.free(kind, COMPANY), 0);
    assert.match(
      await said(
        s.ask(w as never, await w.create(JOB, { name: 'Fence' }), kind, '1'),
      ),
      /booking\.classCapacityTaken/u,
    );
    // Both go: each company reads of its own booking, and not even the number
    // of the other one's.
    await w.pool.query(
      `UPDATE platform.booking_class_member_rows SET removed_revision=99 WHERE removed_revision IS NULL`,
    );
    const mine = await s.short(COMPANY, kind);
    assert.deepEqual(
      [mine?.lines.map((one) => one.by.name), mine?.hidden],
      [['Gate'], 0],
    );
    const other = await s.short(northId, kind);
    assert.deepEqual(
      [other?.lines.map((one) => one.by.name), other?.hidden],
      [['Secret stair'], 0],
    );
  }),
);

test('two shops, each with its own', { timeout: 600_000 }, () =>
  withRepairWorld('kind-shops', jigSteps({ shops: true }), async (w) => {
    const s = store(w);
    const kind = await w.create(JIG_KIND, { name: 'Frame jig' });
    const jig = async (name: string, shop: string) => {
      const id = await w.create(JIG, { name, shop });
      await s.add(kind, id);
      return id;
    };
    const eastern = await jig('J-1', 'East');
    await jig('J-2', 'West');
    await jig('J-3', 'West');
    const job = (name: string, shop: string) => w.create(JOB, { name, shop });
    const [east, west] = [await job('Gate', 'East'), await job('Rail', 'West')];
    assert.equal(await s.free(kind, COMPANY, east), 1);
    assert.equal(await s.free(kind, COMPANY, west), 2);
    await s.ask(w as never, east, kind, '1');
    assert.match(
      await said(s.ask(w as never, await job('Hatch', 'East'), kind, '1')),
      /booking\.classCapacityTaken/u,
    );
    // The one in the east is spoken for; the west has both of its own.
    const byName = async (jobId: string, jigId: string) =>
      said(
        w.press(`${JOB}_jig_hold`, {
          ...(await w.onRecord(JOB, jobId)),
          arguments: {
            resourceId: jigId,
            quantity: '1',
            interval: { kind: 'time', start: day(5), end: day(7) },
          },
        }),
      );
    assert.match(
      await byName(await job('Door', 'East'), eastern),
      /booking\.classCapacityTaken/u,
    );
    for (const one of [west, await job('Post', 'West')])
      await s.ask(w as never, one, kind, '1');
    assert.equal(await s.free(kind, COMPANY, await job('Step', 'West')), 0);
    // Nobody picked anything yet: every one of them is still asked for.
    const { rows } = await w.pool.query(
      `SELECT slot_id, count(*)::int AS n FROM platform.booking_commitments GROUP BY 1`,
    );
    assert.deepEqual(rows, [{ slot_id: `${JIG_SLOT}_kind`, n: 3 }]);
  }),
);
