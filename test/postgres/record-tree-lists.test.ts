// postgres-suite: postgres-912 (estimate 150 s)
/**
 * RECORD-TREE-1 on PostgreSQL: a list kept to everything under one record. A
 * machine holds jobs, a job holds jobs, and a visit names a job. Ana sees all;
 * Ben has a role that sees only its own jobs.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { RECORD_TREE_READ_LIMIT } from '../../packages/postgres-provider/src/record-tree-walk.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { entity, ownJobs, relation } from '../helpers/role-reads-fixture.js';
import {
  COMPANY,
  JOB,
  MACHINE,
  names,
  roleReadsWorld,
  VISIT,
} from '../helpers/role-reads-world.js';

const N = 'northstar.app:';
const TREE = `${N}record_tree.custom_belongs_to`;
const SITE = 'custom_site';
const PART_OF = relation(`${JOB}_part_of`);

test('a list keeps to what stands under a record', async (t) => {
  const w = await roleReadsWorld(
    'record-tree-lists',
    ownJobs,
    {
      kind: 'addRecordType',
      label: 'Site',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    ...[
      [SITE, 'Inside'],
      [MACHINE, 'On site'],
    ].map(([of, label]) => ({
      kind: 'addLink',
      entity: entity(of!),
      target: entity(SITE),
      label,
    })),
    {
      kind: 'addLink',
      entity: entity(JOB),
      target: entity(JOB),
      label: 'Part of',
    },
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Belongs to',
      links: [
        relation(`${JOB}_machine`),
        PART_OF,
        relation(`${MACHINE}_on_site`),
        relation(`${SITE}_inside`),
      ],
    },
  );
  try {
    /** A site every company shares. */
    const site = async (name: string, inside?: string) => {
      const recordId = randomUUID();
      const result = await w.invokeAs(w.ana, `${SITE}_create`, {
        recordId,
        values: { [`${N}field.${SITE}_name`]: name },
        relations: inside ? { [relation(`${SITE}_inside`)]: inside } : {},
      });
      assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      return recordId;
    };
    const north = await site('North');
    const pier = await site('Pier', north);
    const loader = await w.made(MACHINE, { name: 'Loader' }, { on_site: pier });
    const pump = await w.made(MACHINE, { name: 'Pump' });
    const job = async (
      name: string,
      at: Record<string, string>,
      worker: string,
    ) => {
      const id = await w.made(
        JOB,
        { name, value: '1' },
        { ...at, technician: worker },
      );
      await w.made(VISIT, { name: `Visit ${name}` }, { job: id });
      return id;
    };
    const top = await job('Top', { machine: loader }, w.ana.worker);
    const mid = await job('Mid', { part_of: top }, w.ben.worker);
    await job('Low', { part_of: mid }, w.ana.worker);
    await job('Apart', { machine: pump }, w.ben.worker);

    const under = (
      type: string,
      recordId: string,
      relationId?: string,
      treeId = TREE,
    ) => ({
      treeScope: {
        treeId,
        queryId: `${N}query.${type}_list`,
        recordId,
        ...(relationId && { relationId }),
      },
      ...(relationId && {
        relationLabels: [
          {
            relationId,
            queryId: `${N}query.${JOB}_list`,
            fieldId: `${N}field.${JOB}_name`,
          },
        ],
      }),
    });
    const jobs = async (who: typeof w.ana, type: string, recordId: string) =>
      names(await w.list(who, JOB, under(type, recordId)), JOB);
    const BY_JOB = relation(`${VISIT}_job`);
    const visits = async (who: typeof w.ana, type: string, recordId: string) =>
      names(await w.list(who, VISIT, under(type, recordId, BY_JOB)), VISIT);

    await t.test('at any depth, and never the record itself', async () => {
      assert.deepEqual(await jobs(w.ana, MACHINE, loader), [
        'Low',
        'Mid',
        'Top',
      ]);
      assert.deepEqual(await jobs(w.ana, JOB, top), ['Low', 'Mid']);
      assert.deepEqual(await jobs(w.ana, MACHINE, pump), ['Apart']);
      const { listCoverage } = await w.list(w.ana, JOB, {
        ...under(MACHINE, loader),
        pageSize: 1,
      });
      assert.equal(listCoverage!.totalCount, 3, 'counted before the page');
      assert.ok(listCoverage!.nextCursor);
    });

    await t.test('by a link, with those of the record itself', async () => {
      assert.deepEqual(await visits(w.ana, JOB, top), [
        'Visit Low',
        'Visit Mid',
        'Visit Top',
      ]);
      assert.deepEqual(await visits(w.ana, MACHINE, pump), ['Visit Apart']);
    });

    await t.test(
      'who sees only their own is told of nothing else',
      async () => {
        assert.deepEqual(await jobs(w.ben, MACHINE, loader), ['Mid']);
        assert.deepEqual(
          await jobs(w.ben, JOB, top),
          [],
          'what stands under a hidden record was told',
        );
        // A job nobody made answers the same.
        assert.deepEqual(await jobs(w.ben, JOB, loader), []);
        // Every visit may be read, but not where a hidden job stands.
        assert.deepEqual(
          await visits(w.ben, MACHINE, loader),
          ['Visit Mid'],
          'the place of a hidden record was told',
        );
      },
    );

    await t.test(
      'the assistant asks for it, with the same rights',
      async () => {
        const session = (actor: 'manager' | 'buyer') =>
          new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            runtime: w.world.runtime,
            personHeaders: { cookie: `northstar-demo-actor=${actor}` },
            companyId: COMPANY,
            businessCalendar: {
              timeZone: 'America/New_York',
              businessDayBoundary: '00:00',
            },
            autoApproveReversible: true,
            approve: async () => true,
          });
        const told = async (
          actor: 'manager' | 'buyer',
          type: string,
          words: Record<string, string>,
        ) =>
          JSON.stringify(
            await session(actor).call('erp_query', {
              queryId: `${N}query.${type}_list`,
              arguments: { under: words },
            } as never),
          );
        const [ana, ben] = [w.ana.actor, w.ben.actor] as const;
        const map = await session(ana).businessMap();
        assert.match(map, /## trees: what stands in what/u);
        assert.match(map, /custom_jobs in custom_machines/u);
        const jobsUnder = await told(ana, JOB, {
          type: MACHINE,
          recordId: loader,
        });
        for (const name of ['Top', 'Mid', 'Low'])
          assert.ok(jobsUnder.includes(`"${name}"`), jobsUnder);
        assert.ok(!jobsUnder.includes('"Apart"'));
        const visitsUnder = await told(ana, VISIT, {
          type: JOB,
          recordId: mid,
        });
        assert.ok(visitsUnder.includes('"Visit Low"'), visitsUnder);
        assert.ok(!visitsUnder.includes('"Visit Top"'));
        // Ben: his own, and nothing under a job of somebody else.
        const his = await told(ben, JOB, { type: MACHINE, recordId: loader });
        assert.ok(his.includes('"Mid"') && !/"Top"|"Low"/u.test(his), his);
        assert.match(
          await told(ben, JOB, { type: JOB, recordId: top }),
          /not-found/u,
        );
        assert.match(
          await told(ana, JOB, { type: 'party', recordId: top }),
          /no tree has records of party/u,
        );
      },
    );

    await t.test('without the right to the type at the top', async () => {
      await w.alsoHolds(w.ben, 'reader', COMPANY);
      assert.deepEqual(await jobs(w.ben, JOB, top), ['Low', 'Mid']);
      await w.holdsOnly(w.ben, {
        key: 'reader',
        may: (id) => !id.includes(MACHINE),
      });
      assert.match(
        await w.said(w.list(w.ben, JOB, under(MACHINE, loader))),
        /DENIED|denied/u,
      );
    });

    await t.test('another company is another tree', async () => {
      const crane = await w.made(
        MACHINE,
        { name: 'Crane' },
        { on_site: pier },
        w.ana,
        w.companyB,
      );
      await w.made(
        JOB,
        { name: 'Abroad', value: '1' },
        { machine: crane },
        w.ana,
        w.companyB,
      );
      assert.deepEqual(await jobs(w.ana, MACHINE, crane), []);
      const there = await w.list(w.ana, JOB, under(MACHINE, crane), w.companyB);
      assert.deepEqual(names(there, JOB), ['Abroad']);
      // Both have a machine on one site: each list tells its own company's.
      assert.deepEqual(await jobs(w.ana, SITE, north), ['Low', 'Mid', 'Top']);
      assert.deepEqual(
        names(await w.list(w.ana, JOB, under(SITE, north), w.companyB), JOB),
        ['Abroad'],
      );
    });

    await t.test('only a tree and a link of the design', async () => {
      for (const asked of [
        under(MACHINE, loader, undefined, `${N}record_tree.custom_other`),
        under(VISIT, loader),
        // A link of the list that leads out of the tree.
        {
          ...under(MACHINE, loader, relation(`${JOB}_technician`)),
          relationLabels: [],
        },
      ])
        assert.match(
          await w.said(w.list(w.ana, JOB, asked)),
          /a list is kept to a tree its records stand in, or link into/u,
        );
    });

    await t.test('twenty thousand, and one more is refused', async () => {
      const table = physicalNameFor('table', entity(JOB));
      const link = (id: string) =>
        physicalNameFor('column', `${id}/target-record-id`);
      const { rows } = await w.admin.query<{ columns: string }>(
        `SELECT string_agg(quote_ident(column_name), ', ') AS columns
           FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND table_name = $1
            AND is_generated = 'NEVER'`,
        [table],
      );
      const { columns } = rows[0]!;
      const many = (from: number, to: number) =>
        w.admin.query(
          `INSERT INTO north_star_module."${table}" (${columns})
           SELECT ${columns} FROM (
             SELECT (jsonb_populate_record(j, jsonb_build_object(
                      'record_id', gen_random_uuid(), $2::text, NULL, $3::text, $1::text))).*
               FROM north_star_module."${table}" j, generate_series($4::int, $5::int)
              WHERE j.record_id = $1::uuid) made`,
          [mid, link(relation(`${JOB}_machine`)), link(PART_OF), from, to],
        );
      // Three stand under the loader already.
      await many(1, RECORD_TREE_READ_LIMIT - 3);
      const before = performance.now();
      const { listCoverage } = await w.list(w.ana, JOB, under(MACHINE, loader));
      const took = performance.now() - before;
      assert.equal(listCoverage!.totalCount, RECORD_TREE_READ_LIMIT);
      t.diagnostic(
        `${String(RECORD_TREE_READ_LIMIT)} under one: ${String(Math.round(took))} ms`,
      );
      assert.ok(took < 5_000, `it took ${String(Math.round(took))} ms`);
      await many(1, 1);
      assert.match(
        await w.said(w.list(w.ana, JOB, under(MACHINE, loader))),
        /More than 20,000 records stand under this one in “Belongs to”/u,
      );
    });
  } finally {
    await w.close();
  }
});
