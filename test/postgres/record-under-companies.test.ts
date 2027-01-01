// postgres-suite: postgres-874 (estimate 150 s)
/**
 * RECORD-TREE-5 on PostgreSQL: sums from below over companies, currencies and
 * many records. Every company shares the sites; a crate stands on one, or in a
 * crate, and has a cost in a currency of its own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  UNDER_LIMIT,
  underBeside,
  underFigureId,
} from '../../packages/canonical-model/src/record-under-source.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { NOT_ONE_CURRENCY } from '../../packages/postgres-provider/src/record-under-read.js';
import { NS } from '../agent/agent-world.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import {
  entity,
  field,
  hide,
  relation,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';

const SITE = 'custom_site';
/** A built-in type every company shares; a role can open one by a tick. */
const PLACE = 'location';
const CRATE = 'custom_crate';
const TREE = `${NS}:record_tree.custom_belongs_to`;
const under = (type: string, fieldId: string) =>
  underFigureId(TREE, entity(type), fieldId);
const COST = under(CRATE, field(`${CRATE}_cost`));
const WEIGHT = under(CRATE, field(`${CRATE}_weight`));
const SITE_COST = under(SITE, field(`${CRATE}_cost`));
const SITE_WEIGHT = under(SITE, field(`${CRATE}_weight`));
const PLACE_WEIGHT = under(PLACE, field(`${CRATE}_weight`));
const SITE_AREA = under(SITE, field(`${SITE}_area`));

const type = (label: string, companyOwnership: string, fields: unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (of: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
});
/** The page of a type shows these in one part, as a company places them. */
const placed =
  (type: string, figures: readonly string[]) =>
  (authored: Record<string, unknown>) => {
    const page = `${NS}:surface.${type}_detail`;
    const known = knownForPages(
      authored,
      engineCatalogue(authored),
    )(
      (authored.surfaces as Record<string, unknown>[]).find(
        (one) => one.surfaceId === page,
      )!,
    );
    return layoutCommand(
      { ...layoutOf(authored, page, 'detail'), known },
      {
        action: 'addPart',
        part: {
          label: 'All of it',
          entries: [
            {
              source: 'page:figures',
              show: 'figures',
              columns: figures.map((columnId) => ({ columnId })),
            },
          ],
        },
      },
    );
  };

test('sums from below, for each company its own', async (t) => {
  const release = roleReadsRelease(
    type('Site', 'tenantShared', [
      { label: 'Area', type: 'decimal', scale: 2 },
    ]),
    type('Crate', 'entityOwned', [
      { label: 'Currency', type: 'currency' },
      {
        label: 'Cost',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
      { label: 'Weight', type: 'decimal', scale: 3 },
    ]),
    link(SITE, SITE, 'Inside'),
    link(SITE, 'party', 'Warden'),
    { ...hide(SITE), ownBy: relation(`${SITE}_warden`) },
    link(CRATE, SITE, 'On site'),
    link(CRATE, CRATE, 'In crate'),
    link(CRATE, PLACE, 'At place'),
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Belongs to',
      links: [
        relation(`${SITE}_inside`),
        relation(`${CRATE}_on_site`),
        relation(`${CRATE}_in_crate`),
        relation(`${CRATE}_at_place`),
      ],
    },
    {
      kind: 'saveListView',
      surface: `${NS}:surface.${CRATE}_list`,
      label: 'With all in it',
      columns: [`${NS}:list_column.${CRATE}_list_name`, COST, WEIGHT],
      sort: [],
      filters: [],
    },
    placed(SITE, [SITE_COST, SITE_WEIGHT, SITE_AREA]),
    placed(PLACE, [PLACE_WEIGHT]),
  );
  const w = await roleReadsWorldOf('record-under-companies', release);
  try {
    const add = async (
      local: string,
      values: Record<string, string>,
      links: Record<string, string>,
      company: string | null,
      recordId: string = randomUUID(),
    ) => {
      const result = await w.invokeAs(w.ana, `${local}_create`, {
        recordId,
        ...(company && { legalEntityId: company }),
        values: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([k, v]) => [relation(`${local}_${k}`), v]),
        ),
      });
      assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      return recordId;
    };
    const site = (name: string, area: string, inside?: string) =>
      add(SITE, { name, area }, inside ? { inside } : {}, null);
    const crate = (
      name: string,
      [cost, currency, weight]: readonly [string, string, string],
      at: Record<string, string>,
      company: string = COMPANY,
      id?: string,
    ) =>
      add(
        CRATE,
        { name, weight, ...(cost && { cost }), ...(currency && { currency }) },
        at,
        company,
        id,
      );
    const north = await site('North', '10');
    const pier = await site('Pier', '2.5', north);
    const big = await crate('Big', ['10', 'CAD', '1'], { on_site: pier });
    const box = await crate('Box', ['5.25', 'CAD', '0.125'], { in_crate: big });
    const there = w.companyB;

    const page = (
      company: string,
      recordId: string,
      ids: readonly string[],
      who = w.ana,
    ) =>
      w.run(who.actor, async (view) =>
        (
          await w.world.runtime.figuresOfRecord(view as never, {
            company,
            recordId,
            figureIds: ids,
          })
        ).map(({ figure: { figureId }, state, values }) => [
          state ?? values[figureId],
          values[underBeside(figureId).currency] ?? null,
          values[underBeside(figureId).note] ?? null,
        ]),
      );
    const list = async (company: string, figureId: string, who = w.ana) =>
      Object.fromEntries(
        (await w.list(who, CRATE, { engine: [figureId] }, company)).records.map(
          ({ values }) => [
            values[field(`${CRATE}_name`)],
            [
              values[figureId],
              values[underBeside(figureId).currency],
              values[underBeside(figureId).note],
            ]
              .filter(Boolean)
              .join(' '),
          ],
        ),
      );

    await t.test('one company never counts what is another’s', async () => {
      // The other company has a crate under the ID of one here.
      await crate('Twin', ['700', 'CAD', '7'], {}, there, box);
      // Capture this read before adding a second matching ID, but finish
      // both companies before checking it. The page needs both branches.
      const withTwin = await list(COMPANY, COST);
      // And one that holds another, where this company has a whole branch.
      await crate('Big', ['700', 'USD', '70'], { on_site: pier }, there, big);
      await crate('Bin', ['33', 'USD', '3'], { in_crate: big }, there);
      assert.deepEqual(
        withTwin,
        {
          Big: '15.25 CAD',
          Box: '5.25 CAD',
        },
        'the list counted a namesake from another company',
      );
      assert.deepEqual(await list(COMPANY, COST), {
        Big: '15.25 CAD',
        Box: '5.25 CAD',
      });
      assert.deepEqual(await list(there, COST), {
        Big: '733 USD',
        Bin: '33 USD',
        Twin: '700 CAD',
      });
      const all = [SITE_COST, SITE_WEIGHT, SITE_AREA];
      // The sites are everybody's; what stands on them is each company's own.
      assert.deepEqual(await page(COMPANY, north, all), [
        ['15.25', 'CAD', null],
        ['1.125', null, null],
        ['12.5', null, null],
      ]);
      assert.deepEqual(await page(there, north, all), [
        ['733', 'USD', null],
        ['73', null, null],
        ['12.5', null, null],
      ]);
    });

    await t.test('a shared type is asked for as a whole', async () => {
      const all = [SITE_COST, SITE_WEIGHT, SITE_AREA];
      const told = async () => {
        const site = await page(COMPANY, north, all, w.ben);
        const crates = await list(COMPANY, WEIGHT, w.ben);
        return [site.map(([value]) => value), crates.Big];
      };
      const every = { key: 'all', may: () => true };
      await w.holdsOnly(w.ben, every);
      assert.deepEqual(await told(), [['15.25', '1.125', '12.5'], '1.125']);
      // All the same rights in this company alone: every crate, but not where
      // the sites of all companies stand.
      await w.holdsOnly(w.ben, { ...every, in: COMPANY });
      assert.deepEqual(
        await told(),
        [['withheld', 'withheld', 'withheld'], '1.125'],
        'a right in one company told where a shared record stands',
      );
      // Kept to their own sites in all companies, and a role that sees every one
      // in this company: the list of sites shows their own, so no sum is told.
      await w.holdsOnly(
        w.ben,
        { key: TECHNICIAN, may: () => true },
        { ...every, in: COMPANY },
      );
      assert.deepEqual(
        await told(),
        [['withheld', 'withheld', 'withheld'], '1.125'],
        'a role in one company told more than the list of the sites',
      );

      const recordId = randomUUID();
      const made = await w.invokeAs(w.ana, `${PLACE}_create`, {
        recordId,
        values: {
          [field('location_code')]: 'RACK',
          [field('location_name')]: 'Rack',
          [field('location_type')]: `${NS}:option.warehouse`,
        },
        relations: {},
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      await crate('Shelved', ['', '', '3'], { at_place: recordId });
      const weighs = async () =>
        (await page(COMPANY, recordId, [PLACE_WEIGHT], w.ben))[0]![0];
      await w.holdsOnly(w.ben, every);
      assert.equal(await weighs(), '3');
      // Every right but the one to the list of places, and a tick for that.
      await w.holdsOnly(w.ben, {
        key: 'ticked',
        may: (id) => id !== `${NS}:permission.${PLACE}_read`,
      });
      await w.admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT tenant_id, environment_id, role_id, $2, $3
           FROM platform.current_policy_memberships
          WHERE principal_id = $1 AND revoked_at IS NULL`,
        [
          w.ben.principal,
          sharedRecordPermissionId(entity(PLACE))!,
          entity(PLACE),
        ],
      );
      const { records } = await w.ask(w.ben, `${PLACE}_get`, { recordId });
      assert.equal(records.length, 1, 'the tick opens the place itself');
      assert.equal(
        await weighs(),
        'withheld',
        'a tick told what stands under a shared record',
      );
    });

    await t.test('the page of a record all companies share', async () => {
      const app = await startComposedApplication({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: release as never,
      });
      try {
        /** The part of a site: a row for each company, and whose it is. */
        const shows = async (record: string, actor: string) => {
          const response = await fetch(
            `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.${SITE}_detail`, record }).toString()}`,
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
          );
          const html = await response.text();
          assert.equal(response.status, 200, html.slice(0, 400));
          const [, known = ''] = html.split('data-known="page:figures">');
          return Object.fromEntries(
            [
              ...known.matchAll(
                /<dl class="record-fields" data-known-row="([^"]+)">(.*?)<\/dl><p>In ([^<]+)<\/p>/gu,
              ),
            ].map(([, company, cells, called]) => [
              company,
              [
                called,
                ...[...cells!.matchAll(/<dd>(.*?)<\/dd>/gu)].map(
                  ([, cell]) => cell,
                ),
              ],
            ]),
          );
        };
        const told = await shows(north, w.ana.actor);
        assert.deepEqual(
          told[COMPANY]?.slice(1),
          ['CAD 15.25', '1.125', '12.5'],
          'the shared page lost the first company’s own figures',
        );
        assert.deepEqual(told[there], [
          'Company B',
          'USD 733.00',
          '73',
          '12.5',
        ]);
      } finally {
        await app.close();
      }
    });

    await t.test(
      'two currencies are not added up, and it says so',
      async () => {
        const mixed = await crate('Mixed', ['1', 'CAD', '1'], {
          on_site: north,
        });
        await crate('Abroad', ['2', 'USD', '1'], { in_crate: mixed });
        const free = await crate('Free', ['', '', '1'], { in_crate: box });
        const costs = await list(COMPANY, COST);
        assert.equal(costs.Mixed, NOT_ONE_CURRENCY);
        assert.equal(costs.Abroad, '2 USD');
        // A record without an amount says nothing of the currency.
        assert.equal(costs.Big, '15.25 CAD');
        assert.equal(costs.Free, '');
        assert.deepEqual(await page(COMPANY, north, [SITE_COST]), [
          [null, null, NOT_ONE_CURRENCY],
        ]);
        assert.deepEqual(await page(COMPANY, free, [COST]), [
          [null, null, null],
        ]);
        assert.equal((await list(COMPANY, WEIGHT)).Mixed, '2');
      },
    );

    await t.test('many records, and one too many', async () => {
      const table = `north_star_module."${physicalNameFor('table', entity(CRATE))}"`;
      const at = (local: string) =>
        physicalNameFor('column', `${relation(local)}/target-record-id`);
      const { rows } = await w.admin.query<{ columns: string }>(
        `SELECT string_agg(quote_ident(column_name), ', ') AS columns
           FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND table_name = $1
            AND is_generated = 'NEVER'`,
        [physicalNameFor('table', entity(CRATE))],
      );
      const { columns } = rows[0]!;
      const made = (n: string) => `md5('crate ' || (${n})::text)::uuid`;
      /** Each stands in the one of a tenth of its number: six deep. */
      const many = async (from: number, to: number) => {
        const client = await w.admin.connect();
        try {
          await client.query('SET session_replication_role = replica');
          await client.query(
            `INSERT INTO ${table} (${columns})
             SELECT ${columns} FROM (
               SELECT (jsonb_populate_record(c, jsonb_build_object(
                        'record_id', ${made('n')}, $3::text, NULL,
                        $4::text, CASE WHEN n < 10 THEN $1::uuid ELSE ${made('n / 10')} END))).*
                 FROM ${table} c, generate_series($5::int, $6::int) n
                WHERE c.record_id = $1::uuid AND c.legal_entity_id = $2::uuid) made`,
            [
              box,
              COMPANY,
              at(`${CRATE}_on_site`),
              at(`${CRATE}_in_crate`),
              from,
              to,
            ],
          );
        } finally {
          await client.query('RESET session_replication_role');
          client.release();
        }
      };
      // Eight records stand in these types already.
      const { count } = (
        await w.admin.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM ${table} WHERE legal_entity_id = $1`,
          [COMPANY],
        )
      ).rows[0]!;
      const timed = async <T>(what: string, work: () => Promise<T>) => {
        const before = performance.now();
        const answer = await work();
        const took = Math.round(performance.now() - before);
        t.diagnostic(`${what}: ${String(took)} ms`);
        return { answer, took };
      };
      const asked = { engine: [WEIGHT], search: 'Big' };
      const weight = async () =>
        (await w.list(w.ana, CRATE, asked)).records[0]!.values[WEIGHT];
      await many(1, 99_999);
      const first = await timed('100,000 records', weight);
      // Big and Free weigh 1 each, Box and 99,999 like it 0.125.
      assert.equal(first.answer, '12502');
      const [one] = await page(COMPANY, box, [WEIGHT]);
      assert.equal(one![0], '12501');
      await many(100_000, UNDER_LIMIT - count);
      const full = await timed('200,000 records', weight);
      // 2.6 s here. A read that goes from record to record takes minutes; a
      // busy machine twice as long as a free one.
      assert.ok(full.took < 20_000, `it took ${String(full.took)} ms`);
      await many(UNDER_LIMIT - count + 1, UNDER_LIMIT - count + 1);
      assert.match(await w.said(weight()), /SOURCE_LIST_TOO_MANY/u);
    });
  } finally {
    await w.close();
  }
});
