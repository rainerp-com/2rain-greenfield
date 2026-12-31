// postgres-suite: postgres-954 (estimate 120 s)
/**
 * RECORD-TREE-4 on PostgreSQL: what stood in a record and when, and where a
 * record has stood, as each person may read it. The types are a made-up shore's
 * (`record-tree-types.ts`): trinkets and nooks, in nooks and cabins.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { staysAnswer } from '../../apps/web/src/engine-answers/record-tree.js';
import type { RecordStays } from '../../packages/canonical-model/src/record-tree-stays.js';
import {
  STOOD_HERE_COLUMNS,
  STOOD_HERE_SOURCE,
  WHERE_IT_WAS_COLUMNS,
  WHERE_IT_WAS_SOURCE,
} from '../../packages/canonical-model/src/record-tree-source.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  recordStaysRead,
  STAYS_ON_PAGE,
} from '../../packages/postgres-provider/src/record-tree-stays-read.js';
import { COMPANY } from '../agent/agent-world.js';
import { ITEM } from '../helpers/item-cost-people.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { linkLaterPages, type Preview } from '../helpers/link-later-world.js';
import {
  entity,
  link,
  shoreTypes,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';
import { nooksElsewhere } from '../helpers/record-tree-world.js';
import { roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

const NOOK = 'custom_nook';
const CABIN = 'custom_cabin';
const TRINKET = 'custom_trinket';
const YARD = 'custom_yard';
const ITEM_TYPE = 'item';
const entityOf = (type: string) => `northstar.app:entity.${type}`;
const pageOf = (type: string) => `northstar.app:surface.${type}_detail`;
/** The company places both on the page of a nook, and one on that of a yard, as its form sends it. */
const placed = (type: string) => (authored: Record<string, unknown>) =>
  layoutCommand(
    {
      ...layoutOf(authored, pageOf(type), 'detail'),
      known: knownForPages(authored as never)(
        (authored.surfaces as { surfaceId: string }[]).find(
          ({ surfaceId }) => surfaceId === pageOf(type),
        ) as never,
      ),
    },
    {
      action: 'addPart',
      part: {
        label: 'The past of this place',
        entries: [
          [STOOD_HERE_SOURCE, STOOD_HERE_COLUMNS] as const,
          // A yard stands in nothing.
          ...(type === YARD
            ? []
            : [[WHERE_IT_WAS_SOURCE, WHERE_IT_WAS_COLUMNS] as const]),
        ].map(([source, columns]) => ({
          source,
          show: 'table' as const,
          columns: columns.map(({ columnId }) => ({ columnId })),
        })),
      },
    },
  );

test('the past of a tree', { timeout: 600_000 }, async (t) => {
  const release = roleReadsRelease(
    ...(shoreTypes() as never[]),
    // A yard is shared by all companies; the nooks in it are of one each.
    {
      kind: 'addRecordType',
      label: 'Yard',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    } as never,
    {
      kind: 'addLink',
      entity: entity('nook'),
      target: entity('yard'),
      label: 'In yard',
    } as never,
    // An item is shared as well, and its page is open for a company.
    {
      kind: 'addLink',
      entity: entityOf(ITEM_TYPE),
      target: entity('yard'),
      label: 'In yard',
    } as never,
    {
      kind: 'addLink',
      entity: entity('nook'),
      target: entityOf(ITEM_TYPE),
      label: 'At item',
    } as never,
    WHERE_IT_IS as never,
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Yards',
      links: [link('nook_in_yard'), link('item_in_yard'), link('nook_at_item')],
    } as never,
    placed(NOOK) as never,
    placed(YARD) as never,
    placed(ITEM_TYPE) as never,
  );
  const w = await roleReadsWorldOf('record-tree-past', release);
  const { runtime } = w.world;
  const pages = linkLaterPages({
    run: w.run as never,
    gateway: runtime.linkChanges,
  });
  const add = (
    type: string,
    name: string,
    places: Record<string, string> = {},
  ) => w.made(type, { name }, places);
  const move = async (
    type: string,
    id: string,
    at: string,
    to: string | null,
  ) => {
    const ask = pages.ask(type, at, id, to);
    const seen = await pages.look(ask, w.ana.actor as never);
    assert.equal(seen.kind, 'preview', JSON.stringify(seen));
    const done = await pages.yes(ask, seen as Preview, w.ana.actor as never);
    assert.equal(done.kind, 'changed', JSON.stringify(done));
  };
  const read = (
    which: 'here' | 'there',
    type: string,
    recordId: string,
    who = w.ana,
    more: object = {},
  ) =>
    w.run(who.actor, (view) =>
      runtime.recordStays(view as never, {
        entityId: `northstar.app:entity.${type}`,
        recordId,
        company: COMPANY,
        which,
        ...more,
      }),
    ) as Promise<RecordStays>;
  /** Name, and whether its beginning and its end are known. */
  const told = async (...ask: Parameters<typeof read>) =>
    (await read(...ask)).stays.map(({ name, from, until }) => [
      name,
      from === null ? 'not recorded' : 'from',
      until === null ? 'not recorded' : until === 'now' ? 'now' : 'until',
    ]);
  const says = async (...ask: Parameters<typeof read>) =>
    staysAnswer(
      ask[0] === 'here' ? STOOD_HERE_SOURCE : WHERE_IT_WAS_SOURCE,
      await read(...ask),
      () => 'Thing',
      false,
    );
  /** Ben opens yards, which are of no company, and all else in one alone. */
  const inOneCompany = (company: string) =>
    w.holdsOnly(
      w.ben,
      { key: 'technician', may: (id) => /custom_yard_/u.test(id) },
      { key: 'helper', may: () => true, in: company },
    );
  /** Past every program: no document is left. */
  const behind = (type: string, id: string, at: string, to: string | null) =>
    w.admin.query(
      `UPDATE north_star_module."${physicalNameFor('table', `northstar.app:entity.${type}`)}"
          SET "${physicalNameFor('column', `northstar.app:relation.${type === ITEM_TYPE ? 'custom_item' : type}_${at}/target-record-id`)}" = $2
        WHERE record_id = $1`,
      [id, to],
    );

  try {
    const oak = await add(NOOK, 'Oak');
    const ash = await add(NOOK, 'Ash');
    const hut = await add(CABIN, 'Hut');
    const chest = await add(NOOK, 'Chest');
    const yard = randomUUID();
    // A yard of all, with a nook of each of two companies.
    const made = await w.invokeAs(w.ana, 'custom_yard_create', {
      recordId: yard,
      values: { 'northstar.app:field.custom_yard_name': 'Yard' },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    await add(NOOK, 'Ours', { in_yard: yard });
    await w.made(
      NOOK,
      { name: 'Theirs' },
      { in_yard: yard },
      w.ana,
      w.companyB,
    );
    const key = await add(TRINKET, 'Key', { in_nook: oak });

    await t.test('what stood in it, and where it stood, meet', async () => {
      const bell = await add(TRINKET, 'Bell', { in_nook: oak });
      await move(TRINKET, key, 'in_nook', ash);
      await move(TRINKET, key, 'in_nook', null);
      await move(TRINKET, key, 'in_cabin', hut);
      await move(NOOK, ash, 'in_nook', oak);
      assert.deepEqual(await told('here', NOOK, oak), [
        ['Ash', 'from', 'now'],
        ['Bell', 'from', 'now'],
        ['Key', 'from', 'until'],
      ]);
      assert.deepEqual(await told('here', NOOK, ash), [
        ['Key', 'from', 'until'],
      ]);
      assert.deepEqual(await told('here', CABIN, hut), [
        ['Key', 'from', 'now'],
      ]);
      const { stays } = await read('there', TRINKET, key);
      assert.deepEqual(
        stays.map(({ name }) => name),
        ['Hut', 'Ash', 'Oak'],
      );
      // It left Oak at the very moment it came to Ash.
      assert.equal(stays[2]!.until, stays[1]!.from);
      assert.deepEqual(stays[0]!.trees, ['Where it is']);
      assert.deepEqual(await told('there', TRINKET, bell), [
        ['Oak', 'from', 'now'],
      ]);
      assert.deepEqual(await told('there', NOOK, oak), []);
    });

    await t.test('a move without a document is not recorded', async () => {
      const elm = await add(NOOK, 'Elm');
      const fir = await add(NOOK, 'Fir');
      const drum = await add(TRINKET, 'Drum', { in_nook: elm });
      await behind(TRINKET, drum, 'in_nook', fir);
      assert.deepEqual(await told('here', NOOK, elm), [
        ['Drum', 'from', 'not recorded'],
      ]);
      // No document names Fir: it is found where it stands.
      assert.deepEqual(await told('here', NOOK, fir), [
        ['Drum', 'not recorded', 'now'],
      ]);
      const cells = (await says('there', TRINKET, drum)).rows.map((row) =>
        Object.values(row.cells).map(({ text }) => text),
      );
      assert.equal(cells[0]![2], 'Not recorded');
      assert.equal(cells[0]![3], 'Now');
      assert.equal(cells[1]![3], 'Not recorded');
    });

    await t.test('an ID typed in capitals is the same record', async () => {
      const pit = await add(NOOK, 'Pit');
      await add(TRINKET, 'Lead', { in_nook: pit.toUpperCase() });
      assert.deepEqual(await told('here', NOOK, pit), [
        ['Lead', 'from', 'now'],
      ]);
    });

    await t.test(
      'the function asks by the very text the index holds',
      async () => {
        const { rows } = await w.admin.query<{ index: string; asks: string }>(
          `SELECT pg_get_indexdef('platform.trust_business_change_documents_named_idx'::regclass) AS index,
                substring(prosrc FROM $1)::jsonpath::text AS asks
           FROM pg_proc WHERE proname = 'records_once_linked'`,
          ["jsonb_path_query_array\\(d\\.changes, '([^']+)'\\)"],
        );
        assert.ok(rows[0]!.asks);
        assert.ok(
          rows[0]!.index.includes(`'${rows[0]!.asks}'`),
          rows[0]!.index,
        );
      },
    );

    await t.test('a record a person may not read is not told of', async () => {
      const empty = await add(NOOK, 'Empty');
      await w.holdsOnly(w.ben, {
        key: 'technician',
        may: (id) => !/custom_(?:trinket|cabin)_/u.test(id),
      });
      const seen = await read('here', NOOK, oak, w.ben);
      assert.deepEqual(
        seen.stays.map(({ name }) => name),
        ['Ash'],
      );
      assert.doesNotMatch(JSON.stringify(seen), new RegExp(key, 'u'));
      // Of a nook that held a trinket he reads what he reads of an empty one.
      assert.deepEqual(
        await says('here', NOOK, ash, w.ben),
        await says('here', NOOK, empty, w.ben),
      );
      assert.match(
        (await says('here', NOOK, ash, w.ben)).say.join(' '),
        /There may be others you may not open\./u,
      );
      assert.match(
        (await says('here', NOOK, oak)).say.join(' '),
        /There may be others you may not open\./u,
        'it is said to everybody',
      );
      assert.equal(await read('there', TRINKET, key, w.ben), 'withheld');

      await w.holdsOnly(w.ben, {
        key: 'technician',
        may: (id) => !/custom_cabin_/u.test(id),
      });
      const [first, second] = (await says('there', TRINKET, key, w.ben)).rows;
      const [place] = Object.values(first!.cells);
      assert.deepEqual(place, { text: 'A record you may not open' });
      assert.doesNotMatch(JSON.stringify(first), new RegExp(`${hut}|Hut`, 'u'));
      assert.equal(Object.values(second!.cells)[0]!.text, 'Ash');
    });

    await t.test(
      'a page tells a page full, and says there is more',
      async () => {
        const coins: string[] = [];
        for (let at = 0; at <= STAYS_ON_PAGE; at += 1)
          coins.push(
            await add(TRINKET, `Coin ${String(at)}`, { in_nook: chest }),
          );
        const some = await read('here', NOOK, chest);
        assert.equal(some.stays.length, STAYS_ON_PAGE);
        assert.equal(some.older, true);
        assert.equal(some.stays[0]!.name, `Coin ${String(STAYS_ON_PAGE)}`);
        const all = await read('here', NOOK, chest, w.ana, { all: true });
        assert.equal(all.stays.length, STAYS_ON_PAGE + 1);
        assert.equal(all.older, false);
        // The first that came is the only one left: it is told before the rest.
        for (const coin of coins.slice(1))
          await behind(TRINKET, coin, 'in_nook', null);
        const [first] = (await read('here', NOOK, chest)).stays;
        assert.deepEqual([first!.name, first!.until], ['Coin 0', 'now']);
        // Who may open none of them is not told that there are so many.
        await w.holdsOnly(w.ben, {
          key: 'technician',
          may: (id) => !/custom_trinket_/u.test(id),
        });
        assert.equal((await read('here', NOOK, chest, w.ben)).older, false);
      },
    );

    await t.test(
      'what the read of a record does not answer is left out',
      async () => {
        const box = await add(NOOK, 'Box');
        const pin = await add(TRINKET, 'Pin', { in_nook: box });
        await add(TRINKET, 'Cup', { in_nook: box });
        const gateway = runtime.queryGateway;
        const pool = rolePool(w.world.databaseUrl, 'north_star_runtime', 2);
        /** The same read, for somebody whose own read keeps this from them. */
        const asSomebody = (
          kept: { records?: (id: string) => boolean; shared?: true },
          place = box,
        ) =>
          w.run(w.ana.actor, (view) =>
            recordStaysRead({
              pool,
              queryGateway: {
                previewEligibility: gateway.previewEligibility.bind(gateway),
                // Whoever reads a type by a tick alone.
                previewSharedRecord: async (
                  ...ask: Parameters<typeof gateway.previewSharedRecord>
                ) =>
                  kept.shared
                    ? ({} as never)
                    : gateway.previewSharedRecord(...ask),
                invoke: async (...ask: Parameters<typeof gateway.invoke>) => {
                  const answer = await gateway.invoke(...ask);
                  return answer.records.some(({ recordId }) =>
                    kept.records?.(recordId),
                  )
                    ? { ...answer, outcome: 'notFound', records: [] }
                    : answer;
                },
              } as never,
              storage: () => storageOf(pool, view as never),
            })(view as never, {
              entityId: entity('nook'),
              recordId: place,
              company: COMPANY,
              which: 'here',
            }),
          ) as Promise<RecordStays>;
        try {
          const names = async (kept: Parameters<typeof asSomebody>[0]) =>
            (await asSomebody(kept)).stays.map(({ name }) => name);
          assert.deepEqual(await names({}), ['Cup', 'Pin']);
          assert.deepEqual(await names({ records: (id) => id === pin }), [
            'Cup',
          ]);
          // Of a place that held more than a page he may open none: not a word
          // of older ones.
          const none = await asSomebody(
            { records: (id) => id !== chest },
            chest,
          );
          assert.deepEqual([none.stays.length, none.older], [0, false]);
          const ticked = await asSomebody({ shared: true });
          assert.deepEqual(ticked.stays, [], 'a link a tick does not show');
          assert.equal(ticked.passed, true);
        } finally {
          await pool.end();
        }
      },
    );

    await t.test(
      'another company and another tenant are never told',
      async () => {
        const bay = await add(NOOK, 'Bay');
        const cove = await add(NOOK, 'Cove');
        const inlet = await add(NOOK, 'Inlet', { in_nook: bay });
        // There the same record stands in Cove.
        await nooksElsewhere(w.admin as never)(
          [{ recordId: inlet }],
          [{ recordId: cove }],
          w.companyB,
        );
        assert.deepEqual(await told('here', NOOK, cove), []);
        assert.deepEqual(await told('there', NOOK, inlet), [
          ['Bay', 'from', 'now'],
        ]);
        assert.equal(
          await read('here', NOOK, bay, w.ana, {
            company: w.companyB,
          }),
          'withheld',
        );

        // A yard of all: whoever may read both companies reads both, and Ben,
        // who has his role in one, that one alone.
        const inYard = async (who = w.ana) =>
          (
            await read('here', 'custom_yard', yard, who, { company: null })
          ).stays.map(({ name }) => name);
        assert.deepEqual(await inYard(), ['Theirs', 'Ours']);
        for (const [company, name] of [
          [COMPANY, 'Ours'],
          [w.companyB, 'Theirs'],
        ] as const) {
          await inOneCompany(company);
          assert.deepEqual(await inYard(w.ben), [name]);
        }

        const found = async (tenant: string) => {
          const client = await w.admin.connect();
          try {
            await client.query('BEGIN');
            for (const [name, value] of [
              ['tenant_id', tenant],
              ['environment_id', w.environment],
              ['principal_id', w.ana.principal],
            ])
              await client.query('SELECT set_config($1, $2, true)', [
                `north_star.${name!}`,
                value,
              ]);
            await client.query('SET LOCAL ROLE north_star_runtime');
            const { rows } = await client.query<{ record_id: string }>(
              'SELECT * FROM north_star_internal.records_once_linked($1, $2, $3, 10)',
              [bay, [entity('nook')], [link('nook_in_nook').replace(':', '.')]],
            );
            return rows.map(({ record_id: id }) => id);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        assert.deepEqual(await found(w.tenant), [inlet]);
        assert.deepEqual(await found(COMPANY), []);
      },
    );

    await t.test('a page shows it where it is placed', async () => {
      const app = await startComposedApplication({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: release,
      });
      try {
        const page = async (local: string, id: string, who = w.ana) =>
          (
            await fetch(
              `${app.baseUrl}/?surface=${encodeURIComponent(pageOf(local))}&record=${id}${
                // A yard is of no company, and its page asks for none.
                local === YARD
                  ? ''
                  : local === ITEM_TYPE
                    ? `&${encodeURIComponent('northstar.app:parameter.on_hand_legal_entity_id')}=${COMPANY}`
                    : `&${encodeURIComponent(`northstar.app:parameter.${local}_get_legal_entity_scope`)}=${COMPANY}`
              }`,
              { headers: { cookie: `northstar-demo-actor=${who.actor}` } },
            )
          ).text();
        const shown = await page(NOOK, oak);
        assert.ok(shown.includes('The past of this place'));
        assert.ok(shown.includes(`data-known="${STOOD_HERE_SOURCE}"`));
        const [, table = ''] = shown.split(`data-known="${STOOD_HERE_SOURCE}"`);
        assert.match(table, /What was here[^]*Ash[^]*Now[^]*Bell[^]*Key/u);
        // Nobody placed it on the page of a cabin.
        assert.doesNotMatch(await page(CABIN, hut), /recordtree:source/u);
        // The nooks of two companies in a yard of all.
        const all = await page(YARD, yard);
        assert.match(all, /Theirs[^]*Now/u);
        assert.match(all, /Ours[^]*Now/u);
        // The page of an item, with a company chosen: the item is of none.
        await behind(ITEM_TYPE, ITEM, 'in_yard', yard);
        await add(NOOK, 'Our shelf', { at_item: ITEM });
        await w.made(
          NOOK,
          { name: 'Their shelf' },
          { at_item: ITEM },
          w.ana,
          w.companyB,
        );
        const item = await page(ITEM_TYPE, ITEM);
        const [, here = '', there = ''] = item.split(
          /data-known="northstar\.recordtree:source\.[a-z_]+"/u,
        );
        assert.match(here, /Their shelf[^]*Now/u);
        assert.match(here, /Our shelf[^]*Now/u);
        assert.match(there, /Yard[^]*Not recorded[^]*Now/u);
        await inOneCompany(COMPANY);
        const his = await page(YARD, yard, w.ben);
        assert.match(his, /Ours[^]*Now/u);
        assert.doesNotMatch(his, /Theirs/u);
      } finally {
        await app.close();
      }
    });
  } finally {
    await w.close();
  }
});
