// postgres-suite: postgres-887 (estimate 240 s)
/**
 * TOTALS-LINE-1: a figure opens exactly what it counted, on the made-up types
 * Beacon and Landing. The owner makes a total with a condition by hand and
 * presses it. Ben sees only the landings that name him: the total over
 * everybody's is not told to him, and what he opens is his own figure and his
 * own list. A total that adds up totals of such records stays closed to him,
 * and so does everything to who may not list the landings; another company's
 * landings are in no list.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { publish, said } from '../helpers/prove-1-company.js';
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
      link(BEACON, 'Port', PORT),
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
      const beacon = await w.made(BEACON, { name: 'Red light' }, { port });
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
      await land('Eel', '99', w.ben.worker, other);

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
          assert.doesNotMatch(await said(page), /Ann|Bee|28\.75/u);
        }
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
          const { status, text } = await html(
            at(BEACON, beacon, { open: field(`${BEACON}_tonnage`) }),
          );
          assert.equal(status, 403, text.slice(0, 400));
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
    } finally {
      await close();
      await app.close();
    }
  },
);
