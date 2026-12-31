// postgres-suite: postgres-347 (estimate 140 s)
/**
 * TOTALS-LINE-1: a figure opens exactly what it counted, on the made-up types
 * Beacon and Landing. The owner makes a total with a condition by hand and
 * presses it. Ben sees only the landings that name him: the total over
 * everybody's is not told to him, and what he opens is his own figure and his
 * own list. A total that adds up totals of such records stays closed to him,
 * and so does everything to who may not list the landings; another company's
 * landings are in no list. A beacon links to a port by five links, more than
 * one read states: a table of beacons has the totals of each of the five.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { ownerAt, publish, said } from '../helpers/prove-1-company.js';
import {
  entity,
  field,
  hide,
  relation,
  shopOf,
  technicianRole,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { releaseOf } from '../helpers/time-billing-fixture.js';

const PORT = 'custom_ports';
const BEACON = 'custom_beacons';
const LANDING = 'custom_landings';
const LAMP = `${BEACON}_lines`;
const MOORING = 'custom_moorings';
const MORE_PORTS = ['Second port', 'Third port', 'Fourth port', 'Fifth port'];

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
const total = (on: string, value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(on),
  value: { showOn: ['page', 'list'], ...value },
});
const landings = { relationId: relation(`${LANDING}_beacon`) };
const WEIGHT = field(`${LANDING}_weight`);

const DESIGN = [
  {
    kind: 'changeSet',
    patches: [
      type('Ports'),
      type('Beacons'),
      type('Landings', [
        { label: 'Weight', type: 'decimal', scale: 2, required: true },
      ]),
      type('Moorings'),
      link(BEACON, 'Port', PORT),
      ...MORE_PORTS.map((label) => link(BEACON, label, PORT)),
      link(MOORING, 'Beacon', BEACON),
      {
        kind: 'addLineTable',
        entity: entity(BEACON),
        label: 'Lamps',
        fields: [
          { label: 'Lamp', type: 'text', required: true },
          { label: 'Watts', type: 'decimal', scale: 2, required: true },
        ],
      },
      link(LANDING, 'Beacon', BEACON),
      link(LANDING, 'Skipper', 'party'),
    ],
  },
  {
    kind: 'changeSet',
    patches: [
      total(BEACON, {
        kind: 'total',
        label: 'Landed',
        operator: 'count',
        ...landings,
      }),
      total(BEACON, {
        kind: 'total',
        label: 'Heavy ones',
        operator: 'count',
        where: [
          { fieldId: WEIGHT, operator: 'greaterThanOrEqual', value: '10' },
        ],
        ...landings,
      }),
      total(BEACON, {
        kind: 'total',
        label: 'Tonnage',
        operator: 'sum',
        aggregandFieldId: WEIGHT,
        ...landings,
      }),
      total(BEACON, {
        kind: 'total',
        label: 'Moored',
        operator: 'count',
        relationId: relation(`${MOORING}_beacon`),
      }),
      total(BEACON, {
        kind: 'total',
        label: 'Power',
        operator: 'sum',
        relationId: relation(`${LAMP}_parent`),
        aggregandFieldId: field(`${LAMP}_watts`),
      }),
      total(BEACON, {
        kind: 'derivedTotal',
        label: 'Traffic',
        scale: 0,
        expression: {
          kind: 'arithmetic',
          operator: 'add',
          left: { kind: 'value', label: 'Landed' },
          right: { kind: 'value', label: 'Moored' },
        },
      }),
      total(BEACON, {
        kind: 'derivedTotal',
        label: 'Heavy share',
        scale: 2,
        expression: {
          kind: 'arithmetic',
          operator: 'divide',
          left: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'value', label: 'Heavy ones' },
            right: { kind: 'decimalLiteral', value: '100' },
          },
          right: { kind: 'value', label: 'Landed' },
        },
      }),
    ],
  },
  total(PORT, {
    kind: 'total',
    label: 'Port tonnage',
    operator: 'sum',
    relationId: relation(`${BEACON}_port`),
    aggregandFieldId: field(`${BEACON}_tonnage`),
  }),
];

function release() {
  const { authored, said: refused } = shopOf(DESIGN, technicianRole, {
    ...hide(LANDING),
    ownBy: relation(`${LANDING}_skipper`),
  });
  assert.equal(refused, null);
  return releaseOf({ ...authored, package: readApp().package });
}

test(
  'TOTALS-LINE-1: a figure opens what it counted, for each person their own',
  { timeout: 900_000 },
  async (t) => {
    const compiledApplication = release();
    const w = await roleReadsWorldOf('totals-line', compiledApplication);
    const app = await startComposedApplication({
      databaseUrl: w.world.databaseUrl,
      port: 0,
      tenantSlug: w.world.tenantSlug,
      compiledApplication,
    });
    await w.roleKey(w.ben, TECHNICIAN);
    const { page, close } = await clicksOn(app.baseUrl);
    const at = (local: string, record: string, more = {}) =>
      `${app.baseUrl}/?${new URLSearchParams({
        surface: `${NS}:surface.${local}_detail`,
        record,
        [`${NS}:parameter.${local}_get_legal_entity_scope`]: COMPANY,
        ...more,
      }).toString()}`;
    const as = (actor: 'manager' | 'buyer') =>
      page
        .context()
        .addCookies([
          { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
        ]);
    const named = async () =>
      (
        await page
          .locator('[data-total-records] tbody td:first-child')
          .allInnerTexts()
      ).sort();
    const figure = () => page.locator('[data-opened-figure]').innerText();
    /** The way from a figure of this page to what it counted. */
    const press = async (label: string) => {
      await page
        .locator('main dl > div')
        .filter({
          has: page.locator('dt', { hasText: new RegExp(`^${label}$`, 'u') }),
        })
        .locator('a[data-total-opens]')
        .click();
      await page.waitForLoadState('load');
    };
    const html = async (address: string) => {
      const answer = await page.context().request.get(address);
      return { status: answer.status(), text: await answer.text() };
    };
    const OTHERS = /Ann|Bee|28\.75|12\.5|50\.00/u;
    try {
      await t.test(
        'by hand: the owner makes a total with a condition',
        async () => {
          await as('manager');
          const draft = async (value: string) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('[data-customize-form="addLineTotal"]');
            await form.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
              for (const one of element.querySelectorAll('details'))
                one.open = true;
            });
            await form
              .locator('select[name="offer"]')
              .selectOption({ label: 'Beacons: how many Landings' });
            await form.locator('input[name="label"]').fill('Light ones');
            await form
              .locator('select[name="whereField.1"]')
              .selectOption(`${landings.relationId} ${WEIGHT}`);
            await form
              .locator('select[name="whereIs.1"]')
              .selectOption('lessThan');
            await form.locator('input[name="whereValue.1"]').fill(value);
            return form.getByRole('button', { name: 'Draft the total' });
          };
          await (await draft('')).click();
          await page.waitForLoadState('load');
          assert.match(
            await page.locator('body').innerText(),
            /Compare with one value or with one other field\./u,
          );
          const review = await publish(page, await draft('10'));
          assert.match(review, /Light ones/u);
        },
      );
      // Going live names the demo's own roles anew.
      await w.roleKey(w.ben, TECHNICIAN);
      const port = await w.made(PORT, { name: 'Westport' });
      const beacon = await w.made(
        BEACON,
        { name: 'Red light' },
        { port, fifth_port: port },
      );
      const other = await w.made(BEACON, { name: 'Green light' }, { port });
      const land = (
        name: string,
        weight: string,
        who: string,
        at: string = beacon,
      ) => w.made(LANDING, { name, weight }, { beacon: at, skipper: who });
      await land('Ann', '4', w.ana.worker);
      await land('Bee', '12.5', w.ana.worker);
      await land('Cod', '10', w.ben.worker);
      await land('Dab', '2.25', w.ben.worker);
      const eel = await land('Eel', '99', w.ben.worker, other);
      await w.made(MOORING, { name: 'North' }, { beacon });
      for (const [k, watts] of ['40', '60.5'].entries())
        await w.made(
          LAMP,
          { line_number: String(k + 1), lamp: `Lamp ${String(k + 1)}`, watts },
          { parent: beacon },
        );
      // An archived landing of each person counts in no figure and no list.
      for (const who of [w.ana.worker, w.ben.worker]) {
        const gone = await land('Old one', '500', who);
        const done = await w.act(w.ana, LANDING, 'archive', gone);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      }

      await t.test(
        'the owner opens each figure on its own records',
        async () => {
          await as('manager');
          for (const [label, says, records] of [
            ['Landed', '4', ['Ann', 'Bee', 'Cod', 'Dab']],
            ['Heavy ones', '2', ['Bee', 'Cod']],
            ['Light ones', '2', ['Ann', 'Dab']],
            ['Tonnage', '28.75', ['Ann', 'Bee', 'Cod', 'Dab']],
            ['Heavy share', '50.00', ['Ann', 'Bee', 'Cod', 'Dab']],
          ] as const) {
            await page.goto(at(BEACON, beacon));
            await press(label);
            assert.deepEqual(await named(), records, label);
            assert.equal(await figure(), says, label);
            assert.equal(await page.locator('[data-own-only]').count(), 0);
          }
          // What each adds stands beside it, and adds up to the figure.
          await page.goto(at(BEACON, beacon));
          await press('Tonnage');
          const adds = await page
            .locator('[data-total-records] tbody td:last-child')
            .allInnerTexts();
          assert.equal(
            adds.reduce((sum, one) => sum + Number(one), 0),
            28.75,
          );
          // A total over the record's own lines opens those lines.
          await page.goto(at(BEACON, beacon));
          await press('Power');
          assert.equal(await figure(), '100.50');
          assert.deepEqual(
            (
              await page
                .locator('[data-total-records] tbody td:last-child')
                .allInnerTexts()
            ).sort(),
            ['40.00', '60.50'],
          );
          // From the list too.
          await page.goto(
            `${app.baseUrl}/?surface=${NS}:surface.${BEACON}_list&${NS}:parameter.${BEACON}_list_legal_entity_scope=${COMPANY}`,
          );
          await page
            .locator('tr', { hasText: 'Green light' })
            .locator('[data-column-label="Tonnage"] a')
            .click();
          await page.waitForLoadState('load');
          assert.deepEqual(await named(), ['Eel']);
        },
      );

      await t.test('Ben opens his own figure and his own list', async () => {
        await as('buyer');
        await page.goto(at(BEACON, beacon));
        assert.match(await said(page), /not shown for your role/u);
        assert.doesNotMatch(await page.content(), OTHERS);
        for (const [label, says, records] of [
          ['Landed', '2', ['Cod', 'Dab']],
          ['Heavy ones', '1', ['Cod']],
          ['Tonnage', '12.25', ['Cod', 'Dab']],
          ['Heavy share', '50.00', ['Cod', 'Dab']],
        ] as const) {
          await page.goto(at(BEACON, beacon));
          await press(label);
          assert.deepEqual(await named(), records, label);
          assert.equal(await figure(), says, label);
          assert.match(
            await page.locator('[data-own-only]').innerText(),
            /only your own records/u,
          );
          assert.doesNotMatch(await said(page), /Ann|Bee|28\.75|Old one/u);
        }
        // Over two types, of which he is cut on one: it says which is his.
        await page.goto(at(BEACON, beacon));
        await press('Traffic');
        assert.equal(await figure(), '3');
        assert.equal(
          await page.locator('[data-own-only]').innerText(),
          "Worked out from your own records alone: Landed. Worked out from everybody's: Moored.",
        );
      });

      await t.test('a total of such totals stays closed to him', async () => {
        await as('buyer');
        const { status, text } = await html(
          at(PORT, port, { open: field(`${PORT}_port_tonnage`) }),
        );
        assert.equal(status, 403);
        assert.match(text, /Not shown to you\./u);
        assert.doesNotMatch(text, /Red light|Green light|127\.75|111\.25/u);
        // The owner reads it, with the two beacons it adds up.
        await as('manager');
        await page.goto(at(PORT, port));
        await press('Port tonnage');
        assert.equal(await figure(), '127.75');
        assert.deepEqual(await named(), ['Green light', 'Red light']);
      });

      await t.test(
        'no figure, no name and no count without the right',
        async () => {
          await w.holdsOnly(w.ben, {
            key: 'clerk',
            may: (id) =>
              !id.includes(`permission.${LANDING}_`) &&
              !id.includes(`permission.${LANDING}.`),
          });
          await as('buyer');
          // Nothing to open is offered to who may not list the landings.
          await page.goto(at(BEACON, beacon));
          assert.match(await said(page), /not shown for your role/u);
          assert.doesNotMatch(await said(page), /See your own/u);
          const { status, text } = await html(
            at(BEACON, beacon, { open: field(`${BEACON}_tonnage`) }),
          );
          assert.equal(status, 403);
          assert.match(text, /Not shown to you\./u);
          assert.doesNotMatch(text, /Ann|Bee|Cod|Dab|28\.75|\d+ records/u);
        },
      );

      await t.test('an address that names nothing opens nothing', async () => {
        await as('manager');
        for (const open of [
          field(`${BEACON}_name`),
          field(`${PORT}_port_tonnage`),
          'x',
        ])
          assert.equal((await html(at(BEACON, beacon, { open }))).status, 404);
        // Another company's address does not open this company's beacon.
        const south = '00000000-0000-4000-8000-0000000000ff';
        const answer = await html(
          at(BEACON, beacon, {
            open: field(`${BEACON}_tonnage`),
            [`${NS}:parameter.${BEACON}_get_legal_entity_scope`]: south,
          }),
        );
        assert.notEqual(answer.status, 200);
        assert.doesNotMatch(answer.text, /Red light|28\.75/u);
      });

      await t.test(
        'a table with the totals of five links reads every one',
        async () => {
          const owner = await ownerAt(app.baseUrl);
          try {
            await owner.page.goto(`${app.baseUrl}/?customize`);
            const choose = owner.page.locator('#customize-layout-page');
            await choose.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await choose.selectOption(`${NS}:surface.${PORT}_detail/detail`);
            await owner.page
              .getByRole('button', { name: 'Choose page' })
              .click();
            await owner.page.waitForLoadState('load');
            const offer = owner.page
              .locator('[data-part-add] > details')
              .filter({ hasText: 'names this one as its “Port”' });
            await offer.locator('> summary').click();
            await publish(
              owner.page,
              offer.getByRole('button', { name: 'Add to this page' }),
            );
          } finally {
            await owner.browser.close();
          }
          await as('manager');
          await page.goto(at(PORT, port));
          const row = page
            .locator('[data-record-part] tr[data-known-row]')
            .filter({ hasText: 'Red light' });
          const cells = async (name: string) =>
            (
              await row
                .locator(`td[data-column-label="${name}"]`)
                .allInnerTexts()
            ).map((text) => text.trim());
          // The row's own total, and one behind the first and the fifth link.
          assert.deepEqual(await cells('Tonnage'), ['28.75']);
          assert.deepEqual(await cells('Port: Port tonnage'), ['127.75']);
          assert.deepEqual(await cells('Fifth port: Port tonnage'), ['127.75']);
          // Nothing is linked there, and that is what it says.
          assert.deepEqual(await cells('Second port: Port tonnage'), ['—']);
          assert.doesNotMatch(await said(page), /Could not be read/u);
        },
      );

      await t.test('the second page, too many, and an index', async () => {
        await as('manager');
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
        const table = storage.entities.find(
          ({ entityId }) => entityId === entity(LANDING),
        )!;
        const name = `north_star_module."${table.physicalTableName}"`;
        const { physicalName: link } = storage.relations.find(
          ({ relationId }) => relationId === landings.relationId,
        )!.relationColumn;
        const index = table.indexes.find(
          (one) =>
            one.indexKind === 'relation' && one.columnNames.includes(link),
        )!.physicalName;
        const { rows: columns } = await w.admin.query<{ name: string }>(
          `SELECT quote_ident(column_name) AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
          [table.physicalTableName],
        );
        /** So many more landings of the other light, each like its first. */
        const more = async (many: number) => {
          const client = await w.admin.connect();
          try {
            await client.query("SET session_replication_role = 'replica'");
            const copied = await client.query(
              `INSERT INTO ${name} (${columns.map((one) => one.name).join(', ')})
             SELECT ${columns.map((one) => (one.name === 'record_id' ? 'gen_random_uuid()' : `one.${one.name}`)).join(', ')}
               FROM (SELECT * FROM ${name} WHERE record_id = $1) one,
                    generate_series(1, $2::int)`,
              [eel, many],
            );
            assert.equal(copied.rowCount, many);
          } finally {
            await client.query("SET session_replication_role = 'origin'");
            client.release();
          }
        };
        const landed = at(BEACON, other, { open: field(`${BEACON}_landed`) });
        await more(29);
        await page.goto(landed);
        assert.equal(await figure(), '30');
        const first = await page
          .locator('[data-total-records] tbody tr')
          .count();
        await page.locator('a[rel="next"]').click();
        await page.waitForLoadState('load');
        assert.equal(await figure(), '30');
        assert.equal(
          first + (await page.locator('[data-total-records] tbody tr').count()),
          30,
        );
        assert.equal(await page.locator('a[rel="next"]').count(), 0);

        // An index that is not ready is said to be that, not too many records.
        const ready = (is: boolean) =>
          w.admin.query(
            'UPDATE pg_catalog.pg_index SET indisvalid = $2 WHERE indexrelid = $1::regclass',
            [`north_star_module."${index}"`, is],
          );
        await ready(false);
        try {
          const { text } = await html(landed);
          assert.match(text, /the index they are found by is not ready/u);
          assert.doesNotMatch(text, /There are more records/u);
        } finally {
          await ready(true);
        }

        // At most 10,000 are listed; the figure still adds them all.
        const tonnage = at(BEACON, other, {
          open: field(`${BEACON}_tonnage`),
        });
        await more(9_970);
        await page.goto(tonnage);
        assert.equal(await figure(), '990000.00');
        assert.equal(await page.locator('[data-total-records]').count(), 1);
        await more(1);
        await page.goto(tonnage);
        assert.equal(await figure(), '990099.00');
        assert.match(await said(page), /more records behind this figure/u);
        assert.equal(await page.locator('[data-total-records]').count(), 0);
      });
    } finally {
      await close();
      await app.close();
    }
  },
);
