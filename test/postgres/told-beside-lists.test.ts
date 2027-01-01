// postgres-suite: postgres-756 (estimate 120 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: with a list over an engine made, nothing that
 * waits for a person is told nowhere. A request on a record
 * every company shares, a request in the person's other company and a plan the
 * list keeps from them are named at the address of before; the list says how
 * many there are. The record types are a workshop's own, named nowhere else.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { rowsTold } from '../../apps/web/src/list-told.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import {
  APPROVAL_SOURCES,
  approvalFigureId,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import {
  permission,
  clockOnJobs,
  entity,
  field,
  JOB,
  jobApprovals,
  ownJobs,
  shop,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { outcome, type Person } from '../helpers/time-clock-world.js';
import { COMPANY, openShop } from '../helpers/told-beside-world.js';

const N = 'northstar.app:';
const KIT = 'custom_tool_kits';
const WAITS = approvalFigureId(entity(JOB));
const WAITING = `${N}surface.custom_approvals_list`;

/** Visits are nobody's own, and need a yes too. */
const visits = [
  {
    kind: 'declareLifecycle',
    entity: entity(VISIT),
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Agreed' }],
    transitions: [{ label: 'Confirm', from: 'Planned', to: 'Agreed' }],
  },
  { kind: 'requireApproval', entity: entity(VISIT), action: 'Confirm' },
];
/** A tool kit is lent between the companies: it belongs to none of them. */
const kits = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Tool kits',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(KIT),
        initial: 'In store',
        states: [{ label: 'In store' }, { label: 'Out' }],
        transitions: [{ label: 'Issue', from: 'In store', to: 'Out' }],
      },
    ],
  },
  { kind: 'requireApproval', entity: entity(KIT), action: 'Issue' },
];
/** The names under what an address says beside the list. */
const named = (html: string) =>
  [
    ...(/<ul data-waits>(.*?)<\/ul>/su.exec(html)?.[1] ?? '').matchAll(
      /<li>(?:<a [^>]*>)?([^<]+)/gu,
    ),
  ].map(([, label]) => label!);

test('a request that the list does not tell is named at its address', async (t) => {
  const w = await openShop(
    'told-beside-lists',
    ...jobApprovals,
    ownJobs,
    ...kits,
    ...visits,
    clockOnJobs,
    readyList(APPROVAL_SOURCES.waiting),
    {
      kind: 'saveListView',
      surface: `${N}surface.${JOB}_list`,
      label: 'With approvals',
      columns: [`${N}list_column.${JOB}_list_name`, WAITS],
      sort: [],
      filters: [],
    },
  );
  const { runtime, open, list } = w;
  const FINISH = `${N}operation.${JOB}_action_finish`;
  const kit = async (name: string) => {
    const recordId = randomUUID();
    const made = await w.invokeAs(w.ana, `${KIT}_create`, {
      recordId,
      values: { [field(`${KIT}_name`)]: name },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const ask = (local: string, recordId: string, company: string | null) =>
    w.run(w.ben.actor, (view) =>
      runtime.recordApprovals.submit(
        view,
        `${N}operation.${local}`,
        { recordId, expectedRevision: 1 } as never,
        company,
      ),
    );
  const job = (name: string, who: Person, company: string = COMPANY) =>
    w.made(
      JOB,
      { name, value: '10' },
      { technician: who.worker },
      w.ana,
      company,
    );

  try {
    const alpha = await job('Alpha', w.ben);
    await ask(`${JOB}_action_finish`, alpha, COMPANY);
    await t.test(
      'where the list tells all, the address leads to it',
      async () => {
        const page = await open(w.ana, '/?recordApprovals');
        assert.deepEqual([page.status, page.to.includes(WAITING)], [303, true]);
        assert.ok(page.to.includes(COMPANY));
        const told = await list(w.ana, WAITING, 'Mine to decide');
        assert.deepEqual([told.total, told.untold], [1, undefined]);
      },
    );

    await t.test(
      'the menu leads to no list that is not there and cannot be made',
      async () => {
        const menu = /<a href="\/\?myTime">/u;
        // With several companies the first page leads to the main one.
        const first = async () => {
          const { status, to } = await open(w.ana, '/');
          assert.deepEqual([status, to.includes(COMPANY)], [303, true], to);
          return open(w.ana, to);
        };
        const { html } = await first();
        assert.match(html, /<a href="\/\?recordApprovals">/u);
        assert.doesNotMatch(html, menu, 'My time leads where nobody can go on');
        const typed = await open(w.ana, '/?myTime');
        assert.match(typed.html, /stands on its own page/u);
        assert.doesNotMatch(typed.html, /Customize, under/u);
        // "Add it" is said only to whom Customize offers this very list.
        for (const [sources, says] of [
          [[TIME_SOURCES.entries], true],
          [[APPROVAL_SOURCES.decided], false],
          [null, false],
        ] as const) {
          w.makesLists(true, sources);
          assert.match((await first()).html, menu);
          assert.equal(
            (await open(w.ana, '/?myTime')).html.includes(
              'Lists that are ready for you',
            ),
            says,
            JSON.stringify(sources),
          );
        }
        w.makesLists(false);
      },
    );

    const seven = await kit('Kit 7');
    await ask(`${KIT}_action_issue`, seven, null);
    await t.test(
      'a request on a record every company shares is named, and counted by the list',
      async () => {
        const told = await list(w.ana, WAITING, 'Mine to decide');
        assert.equal(told.total, 1);
        assert.match(String(told.untold), /^1 more request waits outside/u);
        const page = await open(w.ana, '/?recordApprovals');
        assert.equal(
          page.status,
          200,
          'it leads past what the list keeps back',
        );
        assert.equal(named(page.html).length, 1);
        assert.match(named(page.html)[0]!, /Issue.*asked by Ben Okafor/su);
        assert.ok(page.html.includes(seven), 'the kit cannot be opened');
        assert.ok(page.html.includes('data-beside-list'));
      },
    );

    const there = await job('Elsewhere', w.ben, w.companyB);
    await ask(`${JOB}_action_finish`, there, w.companyB);
    await t.test('and so is one in their other company', async () => {
      const told = await list(w.ana, WAITING, 'Mine to decide');
      assert.equal(told.total, 1);
      assert.match(String(told.untold), /^2 more requests wait outside/u);
      const other = await list(w.ana, WAITING, 'Mine to decide', w.companyB);
      assert.equal(other.total, 1);
      assert.match(String(other.untold), /^2 more requests wait outside/u);
      const page = await open(w.ana, '/?recordApprovals');
      const names = named(page.html);
      assert.equal(page.status, 200);
      // The list has one in each company and opens in one of them: the other
      // company's is named here, with the kit.
      assert.equal(names.length, 2);
      assert.ok(page.html.includes(seven));
      const inB = page.html.includes(`legal_entity_scope=${w.companyB}">Open`);
      assert.ok(page.html.includes(inB ? alpha : there));
    });

    await t.test(
      'what was answered in a request is not told as waiting after it',
      () =>
        w.run(w.ana.actor, async (view) => {
          const untold = async () => {
            let said: string | undefined;
            await readSourceView(
              {
                invoke: async (...asked) => {
                  const answer = await runtime.queryGateway.invoke(...asked);
                  said = answer.listCoverage?.untold;
                  return answer;
                },
              },
              view,
              WAITING,
              'Mine to decide',
              COMPANY,
            );
            return said;
          };
          assert.match(String(await untold()), /^2 more requests/u);
          const request = (await runtime.recordApprovals.worklist(view)).find(
            ({ recordId }) => recordId === seven,
          )!;
          assert.equal(
            await runtime.recordApprovals.decide(
              view,
              request.approvalId,
              'DECLINED',
              'It is lent out already',
            ),
            'decided',
          );
          assert.match(
            String(await untold()),
            /^1 more request waits/u,
            'the answered request still waits',
          );
        }),
    );
    await ask(`${KIT}_action_issue`, seven, null);

    await t.test(
      'an answer sent from a record is said at the address, over what still waits',
      async () => {
        const nine = await kit('Kit 9');
        await ask(`${KIT}_action_issue`, nine, null);
        const [request] = await w.run(w.ana.actor, async (view) =>
          (await runtime.recordApprovals.worklist(view)).filter(
            ({ recordId }) => recordId === nine,
          ),
        );
        const page = await open(w.ana, '/?recordApprovals', {
          approvalId: request!.approvalId,
          decision: 'DECLINED',
          reason: 'It is broken',
        });
        assert.equal(page.status, 200);
        assert.match(page.html, /<p role="status" data-done>[^<]+<\/p>/u);
        const back = /<a href="([^"]+)">Back to the record<\/a>/u.exec(
          page.html,
        );
        assert.ok(back?.[1]!.includes(nine), 'no way back to the kit');
        assert.equal(named(page.html).length, 2);
        assert.ok(!named(page.html).some((name) => name.includes('Kit 9')));
      },
    );

    await t.test(
      'somebody else’s record is told to nobody kept to their own, by no count either',
      async () => {
        const hers = await job('Hers', w.ana, w.companyB);
        await w.run(w.ana.actor, (view) =>
          runtime.recordApprovals.submit(
            view,
            FINISH,
            { recordId: hers, expectedRevision: 1 } as never,
            w.companyB,
          ),
        );
        // He asked for the others, so none of them is his to answer.
        const his = await list(w.ben, WAITING, 'All that wait');
        assert.equal(his.untold, undefined, 'a job that is not his is counted');
        const page = await open(w.ben, '/?recordApprovals');
        assert.ok(!page.html.includes(hers));
      },
    );

    await t.test(
      'with 500 waiting, the page, the figure and the address',
      async () => {
        // The table of the jobs is the one that holds this job.
        const { rows: tables } = await w.admin.query<{ name: string }>(
          `SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
        );
        let jobs = '';
        for (const { name } of tables)
          if (
            (
              await w.admin.query(
                `SELECT FROM north_star_module."${name}" r WHERE r.record_id = $1 AND r::text LIKE '%Alpha%'`,
                [alpha],
              )
            ).rowCount
          )
            jobs = name;
        assert.ok(jobs, 'the table of the jobs');
        const client = await w.admin.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role = 'replica'");
          const { rows } = await client.query<{ columns: string }>(
            `SELECT string_agg(quote_ident(column_name), ', ') AS columns FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
            [jobs],
          );
          const { columns } = rows[0]!;
          await client.query(
            `CREATE TEMP TABLE more ON COMMIT DROP AS SELECT gen_random_uuid() AS id FROM generate_series(1, 500);
           INSERT INTO north_star_module."${jobs}" (${columns})
             SELECT ${columns.replace(/\brecord_id\b/u, 'more.id')} FROM north_star_module."${jobs}" r, more WHERE r.record_id = '${alpha}';
           INSERT INTO platform.record_move_approvals
             SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(), 'record_id', more.id))).*
               FROM platform.record_move_approvals a, more WHERE a.record_id = '${alpha}'`,
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
        const timed = async <T>(
          what: string,
          most: number,
          work: () => Promise<T>,
        ) => {
          let best = Infinity;
          let answer!: T;
          for (let n = 0; n < 3; n += 1) {
            const began = performance.now();
            answer = await work();
            best = Math.min(best, performance.now() - began);
          }
          t.diagnostic(`${what}, 500 waiting: ${best.toFixed(0)} ms`);
          assert.ok(best < most, `${what}: ${best.toFixed(0)} ms`);
          return answer;
        };
        const told = await timed('the first page', 1_000, () =>
          list(w.ana, WAITING, 'Mine to decide'),
        );
        assert.equal(told.total, 501);
        assert.match(String(told.untold), /^2 more requests wait outside/u);
        const other = await timed(
          'the first page of the other company',
          1_000,
          () => list(w.ana, WAITING, 'Mine to decide', w.companyB),
        );
        assert.match(String(other.untold), /^502 more requests wait outside/u);
        const beside = await timed('the figure', 1_000, () =>
          w.records(w.ana, JOB, { engine: [WAITS] }),
        );
        assert.ok(beside.records.some(({ values }) => values[WAITS]));
        const page = await timed('the address', 2_000, () =>
          open(w.ana, '/?recordApprovals'),
        );
        const third = await w.invokeAs(w.ana, 'legal_entity_create', {
          recordId: randomUUID(),
          values: {
            [field('legal_entity_code')]: 'TC-C',
            [field('legal_entity_name')]: 'Company C',
            [field('legal_entity_is_default')]: false,
            [field('legal_entity_status')]:
              `${N}option.legal_entity_status_active`,
          },
        });
        assert.equal(third.outcome, 'succeeded');
        await timed('the address with three companies', 2_000, () =>
          open(w.ana, '/?recordApprovals'),
        );
        assert.ok(named(page.html).length < 10, 'it names what the list tells');
      },
    );

    await t.test(
      'no clock stands on a record every company shares, so no time is left out',
      () => {
        const { authored } = shop(...kits);
        assert.throws(
          () =>
            draftTimeEntries(authored as never, { entityId: entity(KIT) }, []),
          /company-owned record type/u,
        );
      },
    );

    const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await w.clock(`${day}T14:00:00Z`);
    await w.clockIn(w.ana, JOB, alpha);
    await w.clock(`${day}T15:00:00Z`);
    await w.settle();
    await t.test(
      'when people were clocked in is told to nobody without the right to the time',
      async () => {
        const spans = (who: Person, entityId: string, right: string) =>
          outcome(
            w.asRuntime(who.actor, async (client) => {
              await client.query('SET LOCAL ROLE north_star_module_runtime');
              const { rows } = await client.query(
                `SELECT * FROM north_star_internal.time_spans_of($1::jsonb, $2::uuid, $3::uuid[], '2020-01-01')`,
                [
                  JSON.stringify([{ entity: entityId, permission: right }]),
                  COMPANY,
                  [w.ana.principal],
                ],
              );
              assert.ok(rows.length);
            }),
          );
        const right = await w.run(w.ana.actor, (view) =>
          Promise.resolve(
            (
              view.projections.query.payload as {
                queries: {
                  sourceEntityId: string;
                  permissionId: string;
                  readModel?: { binding: string };
                }[];
              }
            ).queries.find(
              (one) =>
                one.sourceEntityId === entity(JOB) &&
                one.readModel?.binding.includes('entries'),
            )!.permissionId,
          ),
        );
        assert.equal(await spans(w.ben, entity(JOB), right), 'succeeded');
        await w.holdsOnly(w.ben, {
          key: TECHNICIAN,
          may: (id) => id !== right,
        });
        assert.equal(
          await spans(w.ben, entity(JOB), right),
          'timeClock.readRefused',
          'the times of another person are told without the right',
        );
      },
    );
    await t.test('a list that fails tells nothing, so all of it stays', () =>
      w.run(w.ana.actor, async (view) => {
        const surface = readCompiledSurfaceManifest(view).surfaces.find(
          ({ surfaceId }) => surfaceId === WAITING,
        )!;
        const told = async (gateway: Parameters<typeof rowsTold>[1]) =>
          (await rowsTold(view, gateway, surface, [COMPANY])).size;
        assert.ok((await told(runtime.queryGateway)) > 0);
        assert.equal(
          await told({ invoke: () => Promise.reject(new Error('gone')) }),
          0,
        );
      }),
    );

    await t.test(
      'a request they may not open, in their other company, keeps the address and gives no name',
      async () => {
        const visit = await w.made(
          VISIT,
          { name: 'Quiet visit' },
          {},
          w.ana,
          w.companyB,
        );
        await ask(`${VISIT}_action_confirm`, visit, w.companyB);
        await w.holdsOnly(w.ana, {
          key: 'office',
          may: (id) => id !== permission(`${VISIT}_read`),
        });
        const page = await open(w.ana, '/?recordApprovals');
        assert.equal(page.status, 200);
        assert.match(
          page.html,
          /1 more request waits on a record you may not open\./u,
        );
        for (const word of [visit, 'Quiet visit', 'Confirm'])
          assert.ok(!page.html.includes(word), `the page tells ${word}`);
        const here = await list(w.ana, WAITING, 'Mine to decide');
        assert.match(String(here.untold), /outside this list/u);
        assert.ok(!String(here.untold).includes('may not open'));
      },
    );
  } finally {
    await w.close();
  }
});
