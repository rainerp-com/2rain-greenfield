// postgres-suite: postgres-765 (estimate 280 s)
/**
 * RECORD-PARTS-1 in Chromium, on record types and an engine that no line of the
 * program names. A harbour keeps its moorings and their repairs; "Tides" is an
 * engine of this file. A pottery clocks the time of its firings. By clicking in
 * Customize alone the owner puts Tides on a mooring's page under her own title,
 * narrowed to one column and shown only while the boat leaves within ten days,
 * adds the repairs of a mooring and two of its facts, and puts "Remove time"
 * into the part that shows the time of a firing. By hand: repairs of 40.00 and
 * 12.50; 08:00 to 12:00 is 4.00 h and stands until it is removed. Ben may not
 * read repairs: he is told that, and not how many there are.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { sourceOfOneRecord } from '../../packages/canonical-model/src/engine-source-shape.js';
import { registerEngineSourceProvider } from '../../packages/canonical-model/src/engine-sources.js';
import {
  applyCustomizationPatches,
  draftTimeEntries,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { nameFor } from '../helpers/time-correctors.js';
import {
  timeWorld,
  type TimeWorld,
  type World,
} from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const FIRINGS = 'custom_kiln_firings';
const MOORINGS = 'custom_moorings';
const REPAIRS = 'custom_mooring_repairs';
const entity = (local: string) => `${N}entity.${local}`;
const HIGH = 'test.tides:column.high';
const LOW = 'test.tides:column.low';
const TIDES = 'test.tides:source.tides';

let asked = 0;
registerEngineSourceProvider({
  provider: 'test.tides',
  sources: (revision) =>
    sourceOfOneRecord(revision, {
      sourceId: TIDES,
      label: 'Tides',
      row: 'One tide at the mooring.',
      columns: [
        { columnId: HIGH, label: 'High water' },
        { columnId: LOW, label: 'Low water' },
      ],
      typeIds: [entity(MOORINGS)],
    }),
});
registerEngineSourceReader({
  provider: 'test.tides',
  recordSources: [TIDES],
  record: () => {
    asked += 1;
    return Promise.resolve([
      {
        source: TIDES,
        columns: [
          { columnId: HIGH, label: 'High water' },
          { columnId: LOW, label: 'Low water' },
        ],
        rows: [
          {
            rowId: 'morning',
            cells: { [HIGH]: { text: '06:10' }, [LOW]: { text: '12:25' } },
          },
        ],
        say: ['Times are for the harbour gate.'],
      },
    ]);
  },
});

function harbourAndPottery(): CustomizationPatch[] {
  const base = readApp();
  const chain = [
    {
      kind: 'addRecordType',
      label: 'Moorings',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Leaves on', type: 'date' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Mooring repairs',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Price', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(REPAIRS),
      target: entity(MOORINGS),
      label: 'Mooring',
    },
    {
      kind: 'addRecordType',
      label: 'Kiln firings',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ] as unknown as CustomizationPatch[];
  const applied = applyCustomizationPatches(base, chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const clocks = draftTimeEntries(
    (applied as { authored: Record<string, unknown> }).authored as never,
    { entityId: entity(FIRINGS) },
    chain,
  );
  return [
    ...chain,
    {
      kind: 'changeSet',
      patches: [...clocks],
    } as unknown as CustomizationPatch,
  ];
}

test(
  'a harbour and a pottery arrange pages nobody named, by clicking',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'record-parts-made-up',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(harbourAndPottery()),
          databaseUrl,
          port: 0,
          tenantSlug: 'record-parts-made-up',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        let opened: TimeWorld | undefined;
        const browser = await chromium.launch({
          ...(existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : existsSync('/usr/bin/google-chrome')
              ? { channel: 'chrome' }
              : {}),
        });
        try {
          const made = async (
            type: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([local, value]) => [
                  `${N}field.${type}_${local}`,
                  value,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(relations).map(([local, value]) => [
                  `${N}relation.${type}_${local}`,
                  value,
                ]),
              ),
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const inDays = (days: number) =>
            new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
          const soon = await made(MOORINGS, {
            name: 'North 4',
            leaves_on: inDays(3),
          });
          const later = await made(MOORINGS, {
            name: 'South 1',
            leaves_on: inDays(60),
          });
          await made(
            REPAIRS,
            { name: 'New rope', price: '40' },
            { mooring: soon },
          );
          await made(
            REPAIRS,
            { name: 'Ring', price: '12.5' },
            { mooring: soon },
          );
          await made(
            REPAIRS,
            { name: 'Buoy of the other', price: '99' },
            { mooring: later },
          );
          const firing = await made(FIRINGS, { name: 'Bowls' });
          const as = async (actor: 'manager' | 'buyer') => {
            const context = await browser.newContext();
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            return page;
          };
          const page = await as('manager');
          const said = async (of = page) =>
            (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
          const open = (type: string, id: string, of = page) =>
            of.goto(
              `${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${id}&${N}parameter.${type}_get_legal_entity_scope=${COMPANY}`,
            );
          const arrange = async (type: string) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const choose = page.locator('#customize-layout-page');
            await choose.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await choose.selectOption(`${N}surface.${type}_detail/detail`);
            await page.getByRole('button', { name: 'Choose page' }).click();
            await page.waitForLoadState('load');
          };
          const publish = async (press: Locator) => {
            await press.click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
            const review = await said();
            for (const step of ['Approve', 'Activate now'] as const) {
              const button = page
                .getByRole('button', { name: step, exact: true })
                .first();
              await button.waitFor().catch(async () => {
                assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
              });
              await button.click({ timeout: 180_000 });
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
            return review;
          };
          const adding = async (label: string) => {
            const offer = page.locator('[data-part-add] > details').filter({
              has: page.locator('> summary', {
                hasText: new RegExp(`^${label}$`, 'u'),
              }),
            });
            await offer.locator('> summary').click();
            return offer;
          };
          /** Leaves these columns alone, in this order. */
          const only = async (form: Locator, ...labels: string[]) => {
            for (const box of await form.locator('ol > li').all()) {
              const name = (
                await box.locator('label').first().innerText()
              ).trim();
              const at = labels.indexOf(name);
              await box.locator('input[type="checkbox"]').setChecked(at >= 0);
              if (at >= 0)
                await box.locator('input[type="number"]').fill(String(at + 1));
            }
          };
          const part = (title: string, of = page) =>
            of.getByRole('region', { name: title, exact: true });

          await t.test(
            'Tides of a made-up engine: her title, one column, shown while the boat leaves within ten days',
            async () => {
              await open(MOORINGS, soon);
              assert.doesNotMatch(await said(), /Tides|harbour gate/u);
              assert.equal(asked, 0, 'an engine nobody placed is asked');
              await arrange(MOORINGS);
              const offer = await adding('Tides');
              await offer
                .locator('input[name="label"]')
                .fill('Water at the gate');
              await only(offer, 'Low water');
              await offer
                .locator('summary', { hasText: 'Show it only when' })
                .click();
              await offer
                .locator('select[name="view_test_1_of"]')
                .selectOption({ label: 'Leaves on' });
              await offer
                .locator('select[name="view_test_1_is"]')
                .selectOption('nextDays');
              await offer.locator('input[name="view_test_1_a"]').fill('10');
              const review = await publish(
                offer.getByRole('button', { name: 'Add to this page' }),
              );
              assert.match(
                review,
                // (The words of the review are made in a process of their own,
                // which has not loaded the engine of this file.)
                /Water at the gate \(what the system knows: .+ as a table: .+; only while Leaves on is today or within the next 10 days\)/u,
              );
              await open(MOORINGS, soon);
              assert.match(
                (await part('Water at the gate').innerText()).replace(
                  /\s+/gu,
                  ' ',
                ),
                /Low water 12:25 Times are for the harbour gate\./u,
              );
              assert.doesNotMatch(await said(), /06:10/u);
              const before = asked;
              await open(MOORINGS, later);
              assert.equal(await part('Water at the gate').count(), 0);
              assert.equal(asked, before, 'a part that is not shown is read');
            },
          );

          await t.test(
            'the repairs of a mooring and a fact of it: 40.00 and 12.50, and never the other mooring’s 99.00',
            async () => {
              await arrange(MOORINGS);
              const offer = await adding('Mooring repairs');
              await offer.locator('input[name="label"]').fill('Work on it');
              await only(offer, 'Name', 'Price');
              await publish(
                offer.getByRole('button', { name: 'Add to this page' }),
              );
              await arrange(MOORINGS);
              const standing = page.locator('[data-layout-part]', {
                has: page.locator('h2', { hasText: 'Work on it' }),
              });
              await standing.locator('summary').first().click();
              await standing
                .locator('select[name="addSource"]')
                .selectOption({ label: 'Facts of this record' });
              await publish(
                standing.getByRole('button', { name: 'Save this part' }),
              );
              await open(MOORINGS, soon);
              const work = part('Work on it');
              const rows = await work.locator('tbody tr').allInnerTexts();
              assert.deepEqual(
                rows
                  .map((row) => row.replace(/\s+/gu, ' ').trim())
                  .slice(0, 2)
                  .sort(),
                ['New rope 40', 'Ring 12.5'],
              );
              assert.match(await work.innerText(), /North 4/u);
              assert.doesNotMatch(await said(), /Buoy|99/u);
              await work.getByRole('link', { name: 'Ring' }).click();
              await page.waitForLoadState('load');
              assert.match(await said(), /Ring/u);
            },
          );

          await t.test('it goes up, and off again', async () => {
            const order = async () =>
              (
                await page.locator('[data-record-part] h2').allInnerTexts()
              ).filter((one) => /Water|Work/u.test(one));
            await open(MOORINGS, soon);
            assert.deepEqual(await order(), [
              'Water at the gate',
              'Work on it',
            ]);
            await arrange(MOORINGS);
            const work = page.locator('[data-layout-part]', {
              has: page.locator('h2', { hasText: 'Work on it' }),
            });
            await publish(work.getByRole('button', { name: 'Move up' }));
            await open(MOORINGS, soon);
            assert.deepEqual(await order(), [
              'Work on it',
              'Water at the gate',
            ]);
            await arrange(MOORINGS);
            await publish(
              page
                .locator('[data-layout-part]', {
                  has: page.locator('h2', { hasText: 'Water at the gate' }),
                })
                .getByRole('button', { name: 'Take off this page' }),
            );
            await open(MOORINGS, soon);
            assert.deepEqual(await order(), ['Work on it']);
          });

          await t.test(
            '“Remove time” stands in the part that shows the time of a firing',
            async () => {
              await page.goto(`${app.baseUrl}/?customize`);
              const form = page.locator('form', {
                has: page.locator('input[name="changeKind"]'),
                hasText: 'Correct time',
              });
              await form
                .locator('select[name="offer"]')
                .selectOption({ label: 'Kiln firings' });
              await form.getByRole('button', { name: 'Continue' }).click();
              await page.waitForLoadState('load');
              await publish(page.getByRole('button', { name: 'Draft change' }));
              await arrange(FIRINGS);
              const time = page.locator('[data-layout-part]', {
                has: page.locator('h2', { hasText: /^Time$/u }),
              });
              await time.locator('summary').first().click();
              await time
                .locator('input[name="label"]')
                .first()
                .fill('Hours at the kiln');
              await publish(
                time.getByRole('button', { name: 'Save this part' }),
              );
              await page.goto(`${app.baseUrl}/?customize`);
              await page
                .getByRole('link', { name: 'Edit Remove time on Kiln firings' })
                .first()
                .click();
              await page.waitForLoadState('load');
              await page.getByLabel('Button label').fill('Take it out');
              await page
                .getByLabel('Where it stands')
                .selectOption({ label: 'In the part “Hours at the kiln”' });
              await publish(page.getByRole('button', { name: 'Draft button' }));
            },
          );

          // Only now: a table of the test in the database stops a change of storage.
          const w = await timeWorld('record-parts-made-up', undefined, {
            ...world,
            close: () => Promise.resolve(),
          } as World);
          opened = w;
          const calendar = randomUUID();
          await pool.query(
            'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
            [calendar, w.tenant, w.environment, COMPANY],
          );
          await pool.query(
            "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','UTC','00:00')",
            [w.tenant, calendar],
          );
          await w.link(w.ben);
          await w.clock('2031-05-06T08:00:00Z');
          const { entryId } = await w.clockIn(w.ben, FIRINGS, firing);
          await w.clock('2031-05-06T12:00:00Z');
          await w.clockOut(w.ben, FIRINGS, firing, String(entryId), 1);
          await w.clock('2031-05-06T15:00:00Z');

          await t.test(
            'who holds the right presses it beside the row: 4.00 h is there, and then no more',
            async () => {
              await open(FIRINGS, firing);
              const hours = part('Hours at the kiln');
              assert.match(
                (await hours.innerText()).replace(/\s+/gu, ' '),
                /Ben Okafor 2031-05-06 08:00 12:00 4\.00 h/u,
              );
              assert.equal(await hours.getByRole('button').count(), 0);
              await nameFor(w, w.ana, [FIRINGS]);
              await open(FIRINGS, firing);
              // Beside "Correct time" it no longer fits: it is in the row's "…".
              await hours.locator('summary[aria-label^="More for"]').click();
              await hours
                .getByRole('button', { name: /^Take it out/u })
                .click();
              await page.waitForLoadState('load');
              await page.getByLabel('Reason').fill('The kiln was cold');
              await page.getByRole('button', { name: 'Review' }).click();
              await page.waitForLoadState('load');
              await page.getByRole('button', { name: 'Take it out' }).click();
              await page.waitForLoadState('load');
              await open(FIRINGS, firing);
              assert.doesNotMatch(await hours.innerText(), /4\.00 h/u);
            },
          );

          await t.test(
            'who may not read repairs is told that, the same with two of them and with none',
            async () => {
              const none = await made(MOORINGS, {
                name: 'East 2',
                leaves_on: inDays(1),
              });
              const { rowCount } = await w.admin.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=statement_timestamp()
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                    AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                    AND g.resource_id=$4 AND g.revoked_at IS NULL`,
                [w.tenant, w.environment, w.ben.principal, entity(REPAIRS)],
              );
              assert.ok(rowCount, 'Ben held no right to repairs before');
              const his = await as('buyer');
              const told = [];
              for (const id of [soon, none]) {
                await open(MOORINGS, id, his);
                const work = part('Work on it', his);
                assert.match(await work.innerText(), /Not shown to you\./u);
                assert.doesNotMatch(
                  await said(his),
                  /New rope|Ring|rope 40|12\.5/u,
                );
                told.push(await work.locator('tbody tr').count());
              }
              assert.deepEqual(told, [0, 0]);
            },
          );
        } finally {
          await browser.close();
          await opened?.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
