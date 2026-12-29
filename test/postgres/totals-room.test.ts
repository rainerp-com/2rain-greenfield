// postgres-suite: postgres-860 (estimate 200 s)
/**
 * TOTALS-ROOM-1: a total that counts never closes a record's page, on the
 * made-up types Quarry, Blast and District. A quarry with 10,001 blasts opens
 * and says 10001, in its list, in a report and in the files too. What still
 * does not fit (a sum with too few places) is said to be that, and so is
 * whatever is worked out from it: no cut figure, none in which it counts as
 * nothing, no closed page. What is stored from such a total is still refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import {
  listAddress,
  recordAddress,
  said,
} from '../helpers/prove-1-company.js';
import { reportStep } from '../helpers/report-opens-design.js';
import {
  entity,
  field,
  relation,
  shopOf,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { releaseOf } from '../helpers/time-billing-fixture.js';

const DISTRICT = 'custom_districts';
const QUARRY = 'custom_quarries';
const BLAST = 'custom_blasts';
const CART = `${QUARRY}_lines`;
const TOO_LARGE = 'Too large to show here';
/** The largest number a field of two places holds. */
const MOST = '9999999999999999.99';

const type = (label: string, more: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const number = (label: string, required = true) => ({
  label,
  type: 'decimal',
  scale: 2,
  required,
});
const value = (on: string, what: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(on),
  value: what,
});
const total = (on: string, what: Record<string, unknown>) =>
  value(on, { kind: 'total', showOn: ['page', 'list'], ...what });
const formula = (label: string, more: Record<string, unknown>) =>
  value(QUARRY, {
    kind: 'derivedTotal',
    showOn: ['page', 'list'],
    label,
    scale: 0,
    ...more,
  });
const named = (label: string) => ({ kind: 'value', label });
const literal = (text: string) => ({ kind: 'decimalLiteral', value: text });
const both = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const blasts = relation(`${BLAST}_quarry`);
const TONNAGE = field(`${QUARRY}_tonnage`);
const LOAD = field(`${QUARRY}_load`);

const DESIGN = [
  {
    kind: 'changeSet',
    patches: [
      type('Districts'),
      type('Quarries', [number('Kept load', false)]),
      type('Blasts', [{ ...number('Weight'), type: 'quantity', unit: 'kg' }]),
      link(QUARRY, 'District', DISTRICT),
      link(BLAST, 'Quarry', QUARRY),
      {
        kind: 'addLineTable',
        entity: entity(QUARRY),
        label: 'Carts',
        fields: [
          { label: 'Cart', type: 'text', required: true },
          number('Weight'),
        ],
      },
    ],
  },
  {
    kind: 'changeSet',
    patches: [
      total(QUARRY, {
        label: 'Blasted',
        operator: 'count',
        relationId: blasts,
      }),
      total(QUARRY, {
        label: 'Tonnage',
        operator: 'sum',
        relationId: blasts,
        aggregandFieldId: field(`${BLAST}_weight`),
      }),
      total(QUARRY, {
        label: 'Load',
        operator: 'sum',
        relationId: relation(`${CART}_parent`),
        aggregandFieldId: field(`${CART}_weight`),
      }),
      formula('Twice blasted', {
        expression: both('multiply', named('Blasted'), literal('2')),
      }),
      // Two digits: the count has room, this has not.
      formula('Short one', {
        precision: 2,
        expression: both('add', named('Blasted'), literal('1')),
      }),
      formula('Twice the tonnage', {
        expression: both('multiply', named('Tonnage'), literal('2')),
      }),
      value(QUARRY, {
        kind: 'derived',
        fieldId: field(`${QUARRY}_kept_load`),
        expression: { kind: 'field', fieldId: LOAD },
      }),
    ],
  },
  total(DISTRICT, {
    label: 'Blasted in all',
    operator: 'sum',
    relationId: relation(`${QUARRY}_district`),
    aggregandFieldId: field(`${QUARRY}_blasted`),
  }),
  total(DISTRICT, {
    label: 'Busiest',
    operator: 'max',
    relationId: relation(`${QUARRY}_district`),
    aggregandFieldId: field(`${QUARRY}_blasted`),
  }),
];
const REPORT = 'Blasts by quarry';

test(
  'TOTALS-ROOM-1: a record with 10,001 counted records opens',
  { timeout: 900_000 },
  async (t) => {
    const { authored, said: refused } = shopOf(DESIGN, (so: unknown) =>
      reportStep({
        name: REPORT,
        on: BLAST,
        groups: ['Quarries (linked record)'],
        sums: ['Count records', 'Sum Weight'],
      }).draft(so as never),
    );
    assert.equal(refused, null);
    const compiledApplication = releaseOf({
      ...authored,
      package: readApp().package,
    });
    const w = await roleReadsWorldOf('totals-room', compiledApplication);
    const app = await startComposedApplication({
      databaseUrl: w.world.databaseUrl,
      port: 0,
      tenantSlug: w.world.tenantSlug,
      compiledApplication,
    });
    const { page, close } = await clicksOn(app.baseUrl);
    await page
      .context()
      .addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
      ]);
    try {
      const releaseId = await w.run(
        'manager',
        async (view) => view.release.releaseId,
      );
      const [{ storage }] = (
        await w.admin.query<{ storage: StorageTargetPayloadV1 }>(
          `SELECT north_star_internal.booking_projection($1, $2, $3, 'storageTargetPayload') AS storage`,
          [w.tenant, w.environment, releaseId],
        )
      ).rows as [{ storage: StorageTargetPayloadV1 }];
      /** So many more records, each like this one. */
      const more = async (of: string, recordId: string, many: number) => {
        const table = storage.entities.find(
          ({ entityId }) => entityId === entity(of),
        )!.physicalTableName;
        const { rows } = await w.admin.query<{ name: string }>(
          `SELECT quote_ident(column_name) AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
          [table],
        );
        const client = await w.admin.connect();
        try {
          await client.query("SET session_replication_role = 'replica'");
          const copied = await client.query(
            `INSERT INTO north_star_module."${table}" (${rows.map((one) => one.name).join(', ')})
             SELECT ${rows.map((one) => (one.name === 'record_id' ? 'gen_random_uuid()' : `one.${one.name}`)).join(', ')}
               FROM (SELECT * FROM north_star_module."${table}" WHERE record_id = $1) one,
                    generate_series(1, $2::int)`,
            [recordId, many],
          );
          assert.equal(copied.rowCount, many);
        } finally {
          await client.query("SET session_replication_role = 'origin'");
          client.release();
        }
      };
      const read = async (address: string) => {
        const answer = await page.context().request.get(address);
        return { status: answer.status(), text: await answer.text() };
      };
      /** What a record's page says beside each name. */
      const shown = async (of: string, id: string) => {
        await page.goto(recordAddress(app.baseUrl, of, id));
        const rows = await page
          .locator('main dl > div')
          .evaluateAll((all) =>
            all.map((one) => [
              one.querySelector('dt')?.textContent?.trim() ?? '',
              one.querySelector('dd')?.textContent?.trim() ?? '',
            ]),
          );
        assert.ok(rows.length > 0, await said(page));
        return Object.fromEntries(rows) as Record<string, string>;
      };
      const cells = async (row: string, ...labels: readonly string[]) =>
        Promise.all(
          labels.map(async (label) =>
            (
              await page
                .locator('tr', { hasText: row })
                .locator(`[data-column-label="${label}"]`)
                .innerText()
            )
              .trim()
              .replace(/^—\s+/u, ''),
          ),
        );
      const reportAt = () => {
        const surface = (
          authored.surfaces as {
            label: string;
            surfaceId: string;
            report?: unknown;
            dataSource: { targetId: string };
          }[]
        ).find((one) => one.report && one.label === REPORT)!;
        return `${app.baseUrl}/?${new URLSearchParams({
          surface: surface.surfaceId,
          [`${surface.dataSource.targetId.replace(':query.', ':parameter.')}_legal_entity_scope`]:
            COMPANY,
        }).toString()}`;
      };

      const district = await w.made(DISTRICT, { name: 'North' });
      const quarry = await w.made(QUARRY, { name: 'Big one' }, { district });
      const small = await w.made(QUARRY, { name: 'Small one' }, { district });
      const blast = await w.made(
        BLAST,
        { name: 'Boom', weight: MOST },
        { quarry },
      );
      const cart = await w.made(
        CART,
        { line_number: '1', cart: 'Red', weight: '5' },
        { parent: quarry },
      );

      const few = await w.made(
        BLAST,
        { name: 'Pop', weight: '2' },
        { quarry: small },
      );
      await t.test('a report and its file say every digit', async () => {
        await more(BLAST, blast, 49);
        await page.goto(reportAt());
        assert.match(
          await said(page),
          /Big one 50 499,999,999,999,999,999\.50/u,
        );
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          page.getByText('Export CSV').click(),
        ]);
        const written = await (await file.createReadStream()).toArray();
        assert.match(
          Buffer.concat(written as Buffer[]).toString(),
          /Big one.*50.*499999999999999999\.50/u,
        );
      });

      await t.test('the bound of 1,000 keeps its meaning', async () => {
        await more(BLAST, few, 998);
        const add = () =>
          w.made(BLAST, { name: 'One more', weight: '2' }, { quarry: small });
        await add();
        assert.equal((await shown(QUARRY, small)).Blasted, '1000');
        await assert.rejects(add(), /holds at most 1000 lines/u);
      });

      await more(BLAST, blast, 9_951);
      await t.test('the record opens and says how many', async () => {
        const says = await shown(QUARRY, quarry);
        assert.equal(says.Blasted, '10001');
        assert.equal(says['Twice blasted'], '20002');
        // What does not fit says so, and so does what is made of it.
        assert.equal(says.Tonnage, TOO_LARGE);
        assert.equal(says['Twice the tonnage'], TOO_LARGE);
        assert.equal(says['Short one'], TOO_LARGE);
        // A count of counts, and the largest of them.
        const over = await shown(DISTRICT, district);
        assert.equal(over['Blasted in all'], '11001');
        assert.equal(over.Busiest, '10001');
      });

      await t.test('the list and its file', async () => {
        await page.goto(listAddress(app.baseUrl, QUARRY));
        const columns = [
          'Blasted',
          'Twice blasted',
          'Tonnage',
          'Twice the tonnage',
          'Short one',
        ];
        assert.deepEqual(await cells('Big one', ...columns), [
          '10001',
          '20002',
          TOO_LARGE,
          TOO_LARGE,
          TOO_LARGE,
        ]);
        assert.deepEqual(await cells('Small one', ...columns), [
          '1000',
          '2000',
          '2000.00 kg',
          '4000 kg',
          TOO_LARGE,
        ]);
        const href = await page
          .locator('[data-list-export="csv"]')
          .getAttribute('href');
        const file = await read(new URL(href!, app.baseUrl).toString());
        assert.equal(file.status, 200);
        assert.match(file.text, /Big one/u);
      });

      await t.test('a report over more than it reads says that', async () => {
        const { text } = await read(reportAt());
        assert.match(text, /Narrow the filter/u);
      });

      await t.test('the figure that is too large, opened', async () => {
        const { status, text } = await read(
          `${recordAddress(app.baseUrl, QUARRY, quarry)}&open=${TONNAGE}`,
        );
        assert.equal(status, 200);
        assert.match(text, /data-opened-figure>Too large to show here</u);
      });

      await t.test('what is stored from it is refused, not zero', async () => {
        const rename = (name: string) =>
          w.act(w.ana, QUARRY, 'update', quarry, {
            patch: { [field(`${QUARRY}_name`)]: name },
          });
        const kept = async () =>
          (await w.get(w.ana, QUARRY, quarry))!.values[
            field(`${QUARRY}_kept_load`)
          ];
        assert.equal(await kept(), '5.00');
        const table = storage.entities.find(
          ({ entityId }) => entityId === entity(CART),
        )!;
        const weight = table.columns.find(
          (one) => one.canonicalFieldId === field(`${CART}_weight`),
        )!.physicalName;
        await w.admin.query(
          `UPDATE north_star_module."${table.physicalTableName}" SET "${weight}" = ${MOST} WHERE record_id = $1`,
          [cart],
        );
        await more(CART, cart, 10_000);
        assert.equal((await shown(QUARRY, quarry)).Load, TOO_LARGE);
        const done = await rename('Big two').catch((error: unknown) => error);
        assert.match(
          JSON.stringify(done, Object.getOwnPropertyNames(done as object)),
          /MODULE_ROLLUP_VALUE_OVERFLOW/u,
        );
        assert.equal(await kept(), '5.00');
      });

      await t.test('another company opens none of it', async () => {
        const answer = await page.goto(
          recordAddress(app.baseUrl, QUARRY, quarry).replace(
            COMPANY,
            '00000000-0000-4000-8000-0000000000ff',
          ),
        );
        assert.notEqual(answer!.status(), 200);
        assert.doesNotMatch(
          await page.locator('body').innerText(),
          /Big one|Too large/u,
        );
      });
    } finally {
      await close();
      await app.close();
    }
  },
);
