// postgres-suite: postgres-180 (estimate 108 s)
/**
 * RECORD-TREE-1 on PostgreSQL: a list kept to everything under one record. A
 * machine holds jobs, a job holds jobs, and a visit names a job. Ana sees all;
 * Ben has a role that sees only its own jobs.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { RECORD_TREE_READ_LIMIT } from '../../packages/postgres-provider/src/record-tree-walk.js';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
  sharedRecordPermissionId,
} from '../../packages/canonical-model/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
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
const LOCATION = `${N}entity.location`;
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
    // A built-in type every company shares stands in a tree of its own.
    {
      kind: 'addField',
      entity: LOCATION,
      field: { label: 'Note', type: 'text' },
    },
    {
      kind: 'addLink',
      entity: LOCATION,
      target: entity(SITE),
      label: 'In zone',
    },
    {
      kind: 'addLink',
      entity: entity(VISIT),
      target: LOCATION,
      label: 'At',
    },
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Zones',
      links: [`${N}relation.custom_location_in_zone`],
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
    let abroad = randomUUID();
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
        // The visits name their job alone, and the answer tells of the machine too.
        const reader = session(ana);
        await reader.call('erp_query', {
          queryId: `${N}query.${VISIT}_list`,
          arguments: { under: { type: MACHINE, recordId: loader } },
        } as never);
        assert.ok(
          reader.used().includes(`${N}query.${MACHINE}_list`),
          'BATCH-303 the list of the record at the top was not noted',
        );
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
        // Its single rows are kept to the same records, never read over all.
        const single = JSON.stringify(
          await session(ana).call('erp_query', {
            queryId: `${N}query.${JOB}_list`,
            arguments: {
              rows: true,
              under: { type: MACHINE, recordId: loader },
            },
          } as never),
        );
        assert.ok(
          single.includes('"Low"') && !single.includes('"Apart"'),
          `BATCH-303 under a record was left out of a sum: ${single}`,
        );
        // A change to many never leaves out in silence what narrows it.
        assert.match(
          JSON.stringify(
            await session(ana).call('erp_plan', {
              intents: [
                {
                  operationId: `${N}operation.${JOB}_archive`,
                  selection: {
                    queryId: `${N}query.${JOB}_list`,
                    under: { type: MACHINE, recordId: loader },
                  },
                },
              ],
            }),
          ),
          /does not take .{0,3}under.{0,3}, so more records than were meant would change/u,
          'a change to many left a word out',
        );
      },
    );

    await t.test('a name or a tick of a record tells no place', async () => {
      const ZONES = `${N}record_tree.custom_zones`;
      const zone = {
        treeId: ZONES,
        queryId: `${N}query.${SITE}_list`,
        recordId: north,
      };
      const AT = relation(`${VISIT}_at`);
      const locations = (who: typeof w.ana, more: Record<string, unknown>) =>
        w.ask(who, 'location_list', {
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...more,
          },
        });
      const label = {
        relationLabels: [
          {
            relationId: AT,
            queryId: `${N}query.location_list`,
            fieldId: `${N}field.location_name`,
          },
        ],
      };
      const narrowed = { ...label, treeScope: { ...zone, relationId: AT } };
      await locations(w.ana, { treeScope: zone });
      await w.list(w.ana, VISIT, narrowed);

      // Ben reads visits and sites in full; of a location first its name only,
      // then what a tick shows, which is no link the company added.
      const always = (id: string) => id.startsWith('northstar.runtime:');
      const holds = async (
        permissionId: string,
        resourceId: string,
        reads = '-',
      ) => {
        await w.holdsOnly(
          w.ben,
          { key: 'sites', may: (id) => always(id) || id.includes(SITE) },
          {
            key: 'visits',
            may: (id) => always(id) || id.includes(VISIT) || id.endsWith(reads),
            in: COMPANY,
          },
        );
        await w.admin.query(
          `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT tenant_id, environment_id, role_id, $2, $3
             FROM platform.current_policy_memberships
            WHERE principal_id = $1 AND revoked_at IS NULL AND legal_entity_id IS NOT NULL`,
          [w.ben.principal, permissionId, resourceId],
        );
      };
      const denied = /denied/iu;
      /** The same asked as a figure: how many visits, and how many locations. */
      const figures = async (who: typeof w.ana, under?: object) =>
        w.run(who.actor, async (view) => {
          const told: string[] = [];
          for (const queryId of [
            `${N}query.${VISIT}_list`,
            `${N}query.location_list`,
          ]) {
            const answer = await w.world.runtime.queryGateway.invokeSource(
              view as never,
              {
                queryId,
                company: COMPANY,
                words: { figures: ['rows'], ...(under && { under }) },
                offset: 0,
                most: 25,
                letters: 15_000,
              },
            );
            told.push(
              `${String(answer!.content.outcome)} ${String(answer!.content.reason ?? '')}`,
            );
          }
          return told;
        });
      const inZone = { type: SITE, recordId: north, tree: ZONES };
      for (const one of await figures(w.ana, inZone))
        assert.match(one, /^(?:exact|nothing-there)/u);
      const keptBack = async (words: string) => {
        // What he may count without the tree is not told by a place in it.
        const plain = await figures(w.ben);
        const kept = await figures(w.ben, inZone);
        assert.match(plain[0]!, /^exact/u);
        for (const [at, one] of kept.entries())
          assert.match(
            one,
            /^refused no tree has records of/u,
            `${words}: ${plain[at]!} then ${one}`,
          );
      };
      // The mark counts in a role that reads locations in one company alone.
      await holds(
        SHARED_NAMES_PERMISSION_ID,
        SHARED_NAMES_RESOURCE_ID,
        'permission.location_read',
      );
      await w.list(w.ben, VISIT, label);
      assert.match(
        await w.said(w.list(w.ben, VISIT, narrowed)),
        denied,
        'a name told where the record stands',
      );
      await keptBack('a right in one company told a figure by place');
      await holds(sharedRecordPermissionId(LOCATION)!, LOCATION);
      await w.list(w.ben, VISIT, label);
      await locations(w.ben, {});
      assert.match(
        await w.said(w.list(w.ben, VISIT, narrowed)),
        denied,
        'a tick told where the record stands',
      );
      assert.match(
        await w.said(locations(w.ben, { treeScope: zone })),
        denied,
        'a tick told a link the company added',
      );
      await keptBack('a tick told a figure by place');
    });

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
      abroad = await w.made(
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

    await t.test('two companies with a job of the same ID', async () => {
      // There a job has the ID of Top and is on a machine of no site.
      const spare = await w.made(
        MACHINE,
        { name: 'Spare' },
        {},
        w.ana,
        w.companyB,
      );
      const twin = await w.invokeAs(w.ana, `${JOB}_create`, {
        recordId: top,
        legalEntityId: w.companyB,
        values: {
          [`${N}field.${JOB}_name`]: 'Twin',
          [`${N}field.${JOB}_value`]: '1',
        },
        relations: { [relation(`${JOB}_machine`)]: spare },
      });
      assert.equal(twin.outcome, 'succeeded', JSON.stringify(twin));
      for (const [name, on] of [
        ['Visit Twin', top],
        ['Visit Abroad', abroad],
      ] as const)
        await w.made(VISIT, { name }, { job: on }, w.ana, w.companyB);
      // The list of a type is of one company at a time.
      for (const [company, theirs] of [
        [COMPANY, ['Low', 'Mid', 'Top']],
        [w.companyB, ['Abroad']],
      ] as const) {
        const at = under(SITE, north);
        assert.deepEqual(
          names(await w.list(w.ana, JOB, at, company), JOB),
          theirs,
          'a record of another company was listed by its ID alone',
        );
        const byJob = under(SITE, north, BY_JOB);
        assert.deepEqual(
          names(await w.list(w.ana, VISIT, byJob, company), VISIT),
          theirs.map((name) => `Visit ${name}`),
          'a visit to a job of another company was listed by its ID alone',
        );
      }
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

    await t.test('deeper than a tree may be says so', async () => {
      // No writer stores this; a read still ends, and tells no part as whole.
      let last = await w.made(JOB, { name: 'D0', value: '1' });
      const first = last;
      for (let level = 1; level < 20; level += 1)
        last = await w.made(
          JOB,
          { name: `D${String(level)}`, value: '1' },
          { part_of: last },
        );
      const lowest = await w.made(JOB, { name: 'D20', value: '1' });
      await w.admin.query(
        `UPDATE north_star_module."${physicalNameFor('table', entity(JOB))}"
            SET "${physicalNameFor('column', `${PART_OF}/target-record-id`)}" = $2
          WHERE record_id = $1`,
        [lowest, last],
      );
      assert.match(
        await w.said(w.list(w.ana, JOB, under(JOB, first))),
        /goes deeper under this record than its 20 levels/u,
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
      const many = (from: number, to: number, at = mid) =>
        w.admin.query(
          `INSERT INTO north_star_module."${table}" (${columns})
           SELECT ${columns} FROM (
             SELECT (jsonb_populate_record(j, jsonb_build_object(
                      'record_id', gen_random_uuid(), $2::text, NULL, $3::text, $1::text))).*
               FROM north_star_module."${table}" j, generate_series($4::int, $5::int)
              WHERE j.record_id = $1::uuid) made`,
          [at, link(relation(`${JOB}_machine`)), link(PART_OF), from, to],
        );
      // What another company has under a site they share closes nobody's list.
      await many(1, RECORD_TREE_READ_LIMIT + 1, abroad);
      assert.deepEqual(await jobs(w.ana, SITE, north), ['Low', 'Mid', 'Top']);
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
