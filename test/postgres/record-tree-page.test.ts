// postgres-suite: postgres-676 (estimate 111 s)
/**
 * RECORD-TREE-3 on PostgreSQL: the tree on a page, read by two people. A site
 * all companies share holds machines, a machine jobs, a job jobs. Ana sees all;
 * Ben has a role that sees only its own jobs.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { linkedStart } from '../../apps/web/src/linked-start.js';
import { treeScopeParameters } from '../../apps/web/src/list-declaration.js';
import {
  TREE_KEPT,
  TREE_MAY_BE_MORE,
} from '../../apps/web/src/engine-answers/trees.js';
import { treeSourceId } from '../../packages/canonical-model/src/record-tree-level-source.js';
import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { LinkChangeAnswer } from '../../packages/postgres-provider/src/link-change-gateway.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import { treeOnPage, treeRows } from '../helpers/record-tree-part.js';
import { entity, ownJobs, relation } from '../helpers/role-reads-fixture.js';
import {
  COMPANY,
  JOB,
  MACHINE,
  roleReadsWorld,
  VISIT,
} from '../helpers/role-reads-world.js';
import { SCOPE } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const TREE = `${N}record_tree.custom_belongs_to`;
const SOURCE = treeSourceId(TREE);
const SITE = 'custom_site';
const PART_OF = relation(`${JOB}_part_of`);
const AT = relation(`${JOB}_machine`);
const LOCATION = `${N}entity.location`;
const IN_ZONE = relation('custom_location_in_zone');

test('a tree on a page', async (t) => {
  const w = await roleReadsWorld(
    'record-tree-page',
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
      kind: 'addLink',
      entity: LOCATION,
      target: entity(SITE),
      label: 'In zone',
    },
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Belongs to',
      links: [
        IN_ZONE,
        AT,
        PART_OF,
        relation(`${MACHINE}_on_site`),
        relation(`${SITE}_inside`),
      ],
    },
    {
      kind: 'declareLinkLater',
      entity: entity(JOB),
      links: [AT, PART_OF],
      change: 'yes',
    },
    ...[SITE, MACHINE, JOB].map((type) => treeOnPage(type, TREE, 'Below')),
  );
  try {
    const site = (name: string) => siteIn(null, name);
    const siteIn = async (inside: string | null, name: string) => {
      const recordId = randomUUID();
      const made = await w.invokeAs(w.ana, `${SITE}_create`, {
        recordId,
        values: { [`${N}field.${SITE}_name`]: name },
        relations: inside ? { [relation(`${SITE}_inside`)]: inside } : {},
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      return recordId;
    };
    const pier = await site('Pier');
    const loader = await w.made(MACHINE, { name: 'Loader' }, { on_site: pier });
    const pump = await w.made(MACHINE, { name: 'Pump' });
    const job = (
      name: string,
      at: Record<string, string>,
      worker = w.ana.worker,
    ) => w.made(JOB, { name, value: '1' }, { ...at, technician: worker });
    const top = await job('Secret top', { machine: loader });
    const mid = await job('Mid', { part_of: top }, w.ben.worker);
    const low = await job('Secret low', { part_of: mid });
    const lowest = await job('Lowest', { part_of: low }, w.ben.worker);
    await job('Plain', { machine: loader }, w.ben.worker);

    const rendered = async (
      who: typeof w.ana,
      query: Record<string, string>,
    ) => {
      const page = await w.run(who.actor, (view) =>
        renderSurfaceRuntimeWithData(
          view,
          `/?${new URLSearchParams(query).toString()}`,
          w.world.runtime as never,
        ),
      );
      return { ...page, html: page.html };
    };
    const at = (
      type: string,
      recordId: string,
      open: readonly string[] = [],
      more: Record<string, string> = {},
    ) => ({
      surface: `${N}surface.${type}_detail`,
      record: recordId,
      ...(type !== SITE && { [SCOPE(type)]: COMPANY }),
      ...(open.length && { [`open:${SOURCE}`]: open.join(',') }),
      ...more,
    });
    const tree = async (who: typeof w.ana, ...asked: Parameters<typeof at>) => {
      const { html, statusCode } = await rendered(who, at(...asked));
      assert.equal(statusCode, 200, html.slice(0, 400));
      return { html, rows: treeRows(html, TREE) };
    };
    const J = 'Jobs';

    await t.test('one level at a time, opened by the address', async () => {
      const closed = await tree(w.ana, MACHINE, loader);
      assert.deepEqual(closed.rows, [
        `Plain ${J} Machine`,
        `Secret top ${J} Machine`,
      ]);
      assert.ok(!closed.html.includes(mid), 'a level nobody opened was read');
      const { rows } = await tree(w.ana, MACHINE, loader, [top, mid]);
      assert.deepEqual(rows, [
        `Plain ${J} Machine`,
        `Secret top ${J} Machine`,
        `  Mid ${J} Part of`,
        `    Secret low ${J} Part of`,
      ]);
      assert.deepEqual((await tree(w.ana, JOB, lowest)).rows, [
        'Nothing that you may open stands here.',
      ]);
    });

    await t.test(
      'under a hidden record, without its name, type or ID',
      async () => {
        const { html, rows } = await tree(w.ben, MACHINE, loader, [mid]);
        assert.deepEqual(rows, [
          `Plain ${J} Machine`,
          TREE_KEPT,
          `  Mid ${J}`,
          `    ${TREE_KEPT}`,
          `      Lowest ${J}`,
        ]);
        for (const told of ['Secret', top, low])
          assert.ok(!html.includes(told), `${told} was told`);
      },
    );

    await t.test('that there may be more is always said', async () => {
      for (const [who, type, id] of [
        [w.ana, MACHINE, loader],
        [w.ana, MACHINE, pump],
        [w.ben, MACHINE, pump],
        [w.ben, MACHINE, loader],
      ] as const)
        assert.ok((await tree(who, type, id)).html.includes(TREE_MAY_BE_MORE));
    });

    await t.test('an address opens only what is shown', async () => {
      // The ID of a hidden record in the address tells nothing of it, nor of
      // where a visible one stands.
      const asked = await tree(w.ben, MACHINE, pump, [top, mid, low]);
      assert.deepEqual(asked.rows, ['Nothing that you may open stands here.']);
      const known = await tree(w.ben, MACHINE, loader, [top, low]);
      const plain = await tree(w.ben, MACHINE, loader);
      assert.deepEqual(known.rows, plain.rows);
    });

    await t.test('without the right to a type', async () => {
      await w.holdsOnly(w.ben, {
        key: 'reader',
        may: (id) => !id.includes(JOB),
      });
      const { html, rows } = await tree(w.ben, MACHINE, loader);
      assert.deepEqual(rows, ['Nothing that you may open stands here.']);
      assert.ok(!html.includes('Mid'));
      await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
    });

    await t.test('under a shared one, each company they may read', async () => {
      const crane = await w.made(
        MACHINE,
        { name: 'Crane abroad' },
        { on_site: pier },
        w.ana,
        w.companyB,
      );
      const lift = await w.made(
        JOB,
        { name: 'Lift', value: '1' },
        { machine: crane },
        w.ana,
        w.companyB,
      );
      // Ana may read both, and is told whose the other one is.
      const { html, rows } = await tree(w.ana, SITE, pier, [crane]);
      assert.deepEqual(rows.sort(), [
        '  Lift Jobs Machine TC-B',
        'Crane abroad Machines On site TC-B',
        'Loader Machines On site',
      ]);
      // It opens in its own company.
      const [, href = ''] =
        new RegExp(`href="([^"]*record=${lift}[^"]*)"`, 'u').exec(html) ?? [];
      assert.ok(href.includes(w.companyB) && !href.includes(COMPANY), href);
      // Ben may read the machines of one company, and the sites of all.
      await w.holdsOnly(
        w.ben,
        { key: 'here', may: (id) => !id.includes(SITE), in: COMPANY },
        { key: 'sites', may: (id) => !/custom_(?!site)/u.test(id) },
      );
      const his = await tree(w.ben, SITE, pier);
      assert.deepEqual(his.rows, ['Loader Machines On site']);
      assert.ok(!his.html.includes(crane) && !his.html.includes('Crane'));
      // A right to sites in one company is none to where a shared one stands.
      await w.holdsOnly(w.ben, { key: 'here', may: () => true, in: COMPANY });
      const page = await rendered(w.ben, at(SITE, pier));
      assert.ok(
        !page.html.includes('Loader'),
        'told by a right in one company',
      );
      await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
    });

    await t.test('a tick of a record tells no place', async () => {
      const yard = await site('Yard');
      const recordId = randomUUID();
      const made = await w.invokeAs(w.ana, 'location_create', {
        recordId,
        values: Object.fromEntries(
          Object.entries({
            code: 'BAY-9',
            name: 'Bay nine',
            type: `${N}option.warehouse`,
          }).map(([local, value]) => [`${N}field.location_${local}`, value]),
        ),
        relations: { [IN_ZONE]: yard },
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const hers = await tree(w.ana, SITE, yard);
      assert.equal(hers.rows.length, 1);
      assert.ok(hers.html.includes(recordId));
      // Ben may read every site, and of locations what a tick shows: that they
      // are there, and no link the company added.
      await w.holdsOnly(w.ben, {
        key: 'sites',
        may: (id) => id.startsWith('northstar.runtime:') || id.includes(SITE),
      });
      await w.admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT tenant_id, environment_id, role_id, $2, $3
           FROM platform.current_policy_memberships
          WHERE principal_id = $1 AND revoked_at IS NULL`,
        [w.ben.principal, sharedRecordPermissionId(LOCATION)!, LOCATION],
      );
      const { html, rows } = await tree(w.ben, SITE, yard);
      await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
      assert.ok(!html.includes(recordId), 'a tick told where a record stands');
      assert.deepEqual(rows, ['Nothing that you may open stands here.']);
    });

    await t.test('a list of everything under it', async () => {
      const list = (who: typeof w.ana, type: string, recordId: string) =>
        rendered(who, {
          surface: `${N}surface.${JOB}_list`,
          [`${N}parameter.${JOB}_list_legal_entity_scope`]: COMPANY,
          ...treeScopeParameters({
            treeId: TREE,
            queryId: `${N}query.${type}_list`,
            recordId,
          }),
        });
      const hers = await list(w.ana, MACHINE, loader);
      assert.match(
        hers.html,
        /Only what stands under Loader in “Belongs to”\./u,
      );
      for (const name of ['Secret top', 'Secret low', 'Plain', 'Lowest'])
        assert.ok(hers.html.includes(name), name);
      // Any link on the page that keeps the list keeps it to the same.
      for (const [, href] of hers.html.matchAll(
        /class="list-page-link" href="([^"]+)"/gu,
      ))
        assert.ok(href!.includes(loader));
      const his = await list(w.ben, JOB, top);
      assert.match(his.html, /stands under a record you may not open/u);
      for (const name of ['Mid', 'Secret'])
        assert.ok(!his.html.includes(name), name);
      const none = await list(w.ana, MACHINE, 'x');
      assert.ok(!none.html.includes('Secret top'), 'it showed every record');
    });

    await t.test('a new one below, with the link filled in', async () => {
      const form = async (
        who: typeof w.ana,
        type: string,
        link: string,
        recordId: string,
      ) =>
        (
          await rendered(who, {
            surface: `${N}surface.${type}_form`,
            [SCOPE(type)]: COMPANY,
            ...linkedStart({ [relation(`${type}_${link}`)]: recordId }),
          })
        ).html;
      const said = /The link had something for “[^”]+” that cannot be used/u;
      // The plain form of a type, and the one of a type with lines.
      for (const [type, link] of [
        [VISIT, 'job'],
        [JOB, 'part_of'],
      ] as const) {
        const hers = await form(w.ana, type, link, top);
        assert.ok(hers.includes(top) && hers.includes('Secret top'), type);
        assert.ok(!said.test(hers), type);
        const his = await form(w.ben, type, link, top);
        assert.ok(!his.includes('Secret top') && said.test(his), type);
        const nobody = await form(w.ben, type, link, randomUUID());
        assert.ok(said.test(nobody), type);
      }
      assert.match(
        await form(w.ana, VISIT, 'job', top),
        new RegExp(`value="${top}" selected`, 'u'),
      );
    });

    await t.test('a move out of a hidden record is refused', async () => {
      const pages = linkLaterPages({
        run: w.run,
        gateway: w.world.runtime.linkChanges,
      });
      const move = (who: typeof w.ana, link: string, to: string) =>
        pages.change(pages.ask(JOB, link, mid, to), who.actor);
      const said = (answer: LinkChangeAnswer) =>
        answer.kind === 'refused' ? answer.sentence : answer.kind;
      // By the same link, and by the other one.
      for (const [link, to, words] of [
        [
          'part_of',
          lowest,
          /It stands in a record that you may not open\. Somebody who may open both places has to move it/u,
        ],
        [
          'machine',
          pump,
          /It stands in a record that you may not open, so you cannot move it/u,
        ],
      ] as const)
        assert.match(String(said(await move(w.ben, link, to))), words);
      assert.equal(said(await move(w.ana, 'machine', pump)), 'changed');
      const moved = await w.get(w.ana, JOB, mid);
      assert.ok(moved);
      assert.deepEqual((await tree(w.ana, MACHINE, pump, [mid, low])).rows, [
        `Mid ${J} Machine`,
        `  Secret low ${J} Part of`,
        `    Lowest ${J} Part of`,
      ]);
    });

    await t.test('fifty at a time, and a large one in time', async () => {
      const table = physicalNameFor('table', entity(JOB));
      const column = (id: string) =>
        physicalNameFor('column', `${id}/target-record-id`);
      const { rows } = await w.admin.query<{ columns: string }>(
        `SELECT string_agg(quote_ident(column_name), ', ') AS columns
           FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND table_name = $1
            AND is_generated = 'NEVER'`,
        [table],
      );
      const { columns } = rows[0]!;
      const many = (like: string, place: string, count: number) =>
        w.admin.query(
          `INSERT INTO north_star_module."${table}" (${columns})
           SELECT ${columns} FROM (
             SELECT (jsonb_populate_record(j, jsonb_build_object(
                      'record_id', gen_random_uuid(), $2::text, NULL, $3::text, $4::text))).*
               FROM north_star_module."${table}" j, generate_series(1, $5::int)
              WHERE j.record_id = $1::uuid) made`,
          [like, column(AT), column(PART_OF), place, count],
        );
      const big = await job('Big', { machine: pump }, w.ben.worker);
      // Hers, which Ben may not open, with nothing under them.
      await many(top, big, 19_900);
      await many(lowest, big, 60);
      const timed = async (who: typeof w.ana, more = {}) => {
        const before = performance.now();
        const { rows: told } = await tree(who, JOB, big, [], more);
        return { told, took: performance.now() - before };
      };
      const hers = await timed(w.ana);
      const his = await timed(w.ben);
      t.diagnostic(
        `19,960 in one, a page of 50: ${String(Math.round(hers.took))} ms, with most of them hidden ${String(Math.round(his.took))} ms`,
      );
      assert.ok(hers.took < 5_000 && his.took < 5_000);
      assert.equal(his.told.length, 51);
      assert.match(his.told.at(-1)!, /Show the next 50/u);
      // Two lists on one page: sixty sites, and a hundred machines after them.
      const wide = await site('Wide');
      for (let n = 0; n < 60; n += 1) await siteIn(wide, `S${String(n)}`);
      for (let n = 0; n < 100; n += 1)
        await w.made(MACHINE, { name: `M${String(n)}` }, { on_site: wide });
      const met: string[] = [];
      for (const [n, count] of [50, 50, 50, 10].entries()) {
        const { rows: told } = await tree(
          w.ana,
          SITE,
          wide,
          [],
          n ? { [`from:${SOURCE}`]: `${wide}.${String(n)}` } : {},
        );
        const names = told.filter((one) => /^[SM]\d/u.test(one));
        assert.equal(names.length, count, `page ${String(n + 1)}`);
        met.push(...names);
      }
      assert.equal(new Set(met).size, 160, 'each one once');
      const second = await timed(w.ben, { [`from:${SOURCE}`]: `${big}.1` });
      assert.equal(second.told.length, 11);
      assert.match(second.told.at(-1)!, /Show the 50 before these/u);
    });
  } finally {
    await w.close();
  }
});
