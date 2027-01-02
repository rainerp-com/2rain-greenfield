// postgres-suite: postgres-124 (estimate 145 s)
/**
 * BOOKS-REPORT-1, clicked in a real browser (RULE ZERO 11): a haulier's own
 * type "Fuel fill", named nowhere in the code, with a link to its own trucks.
 * The owner makes "Fuel this month" in Customize from nothing: by kind of
 * truck, in named lines, with the month before beside it. Worked out by hand:
 *
 *              March                      February
 *   Vans       40.00 + 35.50 = 75.50      60.00
 *   Trailers   120.00 + 80.25 = 200.25    0.00
 *   No kind    9.00                       0.00
 *   Together   284.75                     60.00
 *
 * Whoever may not see the cost reads that, never 0.00; and a list of the same
 * rows, by place, counts them.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect, type Page } from '@playwright/test';

import { historyRelease, NS } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';

const ROLE = 'mechanic-driver';
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Truck',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      {
        label: 'Kind',
        type: 'choice',
        options: ['Van', 'Trailer'],
      },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Fuel fill',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Place', type: 'text', required: true },
      { label: 'Day', type: 'date' },
      {
        label: 'Cost',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_fuel_fill`,
    target: `${NS}:entity.custom_truck`,
    label: 'Truck',
    required: false,
  },
  // The cost is hidden from one role; the reports below are made beside that.
  {
    kind: 'declareRoleReads',
    roleKey: ROLE,
    entity: `${NS}:entity.custom_fuel_fill`,
    hiddenFields: [`${NS}:field.custom_fuel_fill_cost`],
  },
];
const LIST = `${NS}:surface.custom_fuel_fill_list`;

const publish = async (page: Page) => {
  page.setDefaultTimeout(4 * COMPILE_WAIT);
  await page.getByRole('button', { name: 'Draft report' }).click();
  const words = await page.locator('main').innerText();
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Activate now' }).click();
  await expect(page.locator('main')).toContainText('The change is live');
  page.setDefaultTimeout(20_000);
  return words;
};
/** Every row of the report's first table, cell by cell. */
const cells = (page: Page) =>
  page
    .locator('.grouped-report-table')
    .first()
    .locator('tbody tr, tfoot tr')
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('td')].map((td) => td.innerText.trim()),
      ),
    );

test(
  'a company makes a statement of its own records by clicking',
  { timeout: 1_200_000 },
  async () => {
    await withHistoryWorld(async (w) => {
      const kind = (name: string) => `${NS}:option.custom_truck_kind_${name}`;
      const truck = async (name: string, of?: string) =>
        (
          await w.add('custom_truck', {
            name,
            ...(of && { kind: kind(of) }),
          })
        ).recordId;
      const van = await truck('V-1', 'van');
      const trailer = await truck('T-1', 'trailer');
      for (const [name, place, day, cost, of] of [
        ['F-1', 'North', '2027-03-01', '40.00', van],
        ['F-2', 'South', '2027-03-31', '35.50', van],
        ['F-3', 'North', '2027-03-10', '120.00', trailer],
        ['F-4', 'North', '2027-03-11', '80.25', trailer],
        ['F-5', 'South', '2027-03-12', '9.00', undefined],
        ['F-6', 'North', '2027-02-28', '60.00', van],
        ['F-7', 'North', '2027-04-01', '500.00', van],
      ] as const)
        await w.add(
          'custom_fuel_fill',
          // An amount is stored without zeros that say nothing.
          { name, place, day, cost: String(Number(cost)) },
          of ? { truck: of } : {},
        );
      const browser = await chromium.launch(
        existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
      );
      try {
        const { baseUrl } = w.f.app;
        const as = async (actor: string, width = 1200) => {
          const context = await browser.newContext({
            viewport: { width, height: 844 },
          });
          await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          return page;
        };
        const page = await as('manager');
        const open = async (label: string) => {
          await page.goto(
            `${baseUrl}/?${new URLSearchParams({ customize: '', report: LIST }).toString()}`,
          );
          await page
            .locator('[data-report-sources]')
            .getByRole('link', { name: label, exact: true })
            .first()
            .click();
        };
        const field = (name: string) => page.locator(`[name="${name}"]`);

        await open('Fuel fill');
        await page.getByLabel('Report name').fill('Fuel by kind of truck');
        await field('rows').selectOption('lines');
        await page.getByText('A statement: its lines, in order').click();
        for (const [i, name, answer] of [
          [0, 'Vans', 'Van'],
          [1, 'Trailers', 'Trailer'],
        ] as const) {
          await field(`line${String(i)}.label`).fill(name);
          await field(`line${String(i)}.when0.column`).selectOption({
            label: 'Truck › Kind',
          });
          await field(`line${String(i)}.when0.answers`).fill(answer);
        }
        await field('rest').fill('No kind');
        await field('figure0.column').selectOption({ label: 'Cost' });
        await field('figure0.label').fill('Cost');
        await field('total').fill('Together');
        await field('day').selectOption({ label: 'Day' });
        await field('compare').selectOption({ label: 'The period before' });
        const words = await publish(page);
        assert.match(words, /Line “Vans”: Truck › Kind is Van\./u);
        assert.match(words, /A row counts in the period of its Day\./u);

        await page.goto(`${baseUrl}/?surface=${encodeURIComponent(LIST)}`);
        await page.getByRole('link', { name: 'Fuel by kind of truck' }).click();
        await page.getByLabel('From').fill('2027-03-01');
        await page.getByLabel('Through').fill('2027-03-31');
        await page.getByRole('button', { name: 'Show' }).click();
        assert.deepEqual(await cells(page), [
          ['Vans', '75.50', '60.00'],
          ['Trailers', '200.25', '0.00'],
          ['No kind', '9.00', '0.00'],
          ['Together', '284.75', '60.00'],
        ]);
        const statement = page.url();
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('link', { name: 'Export CSV' }).click(),
        ]);
        const csv = await (await file.createReadStream()).toArray();
        assert.match(
          Buffer.concat(csv as Buffer[]).toString(),
          /"Line",[^\n]*"2027-03-01","2027-03-31","Vans","75\.50","CAD","0"/u,
        );

        // The same rows as a list, counted, on a phone too.
        await open('Fuel fill');
        await page.getByLabel('Report name').fill('Fills by place');
        await field('by0.column').selectOption({ label: 'Place' });
        await field('figure0.column').selectOption({ label: 'How many' });
        await field('figure1.column').selectOption({ label: 'Cost' });
        await publish(page);
        await page.goto(`${baseUrl}/?surface=${encodeURIComponent(LIST)}`);
        await page.getByRole('link', { name: 'Fills by place' }).click();
        assert.deepEqual(await cells(page), [
          ['North', '5', '800.25 CAD'],
          ['South', '2', '44.50 CAD'],
          ['Total', '7', '844.75 CAD'],
        ]);
        const counted = page.url();
        const phone = await as('manager', 390);
        await phone.goto(counted);
        assert.ok(
          await phone.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth,
          ),
          'the page is wider than the phone',
        );

        // A person without the right to the trucks cannot be told the kinds
        // the lines are sorted by: the statement is not there at all.
        const give = await w.rolesFor('buyer');
        const other = await as('buyer');
        await give({ company: w.f.scope });
        await other.goto(statement);
        assert.equal((await cells(other)).length, 4);
        await give({ company: w.f.scope, without: ['custom_truck_read'] });
        await other.goto(statement);
        await expect(other.locator('main')).not.toContainText('75.50');
        await expect(other.locator('.grouped-report-table')).toHaveCount(0);
        // The list names no truck, so it stands.
        await other.goto(counted);
        assert.equal((await cells(other)).length, 3);

        // The same person in the role that may not see the cost.
        await give({ company: w.f.scope });
        const { rows: held } = await w.f.pool.query<{ key: string }>(
          `UPDATE platform.current_policy_roles r SET role_key=CASE WHEN r.role_key=$2 THEN 'former-'||$2 ELSE $2 END
             WHERE (r.tenant_id,r.environment_id)=($1,$4) AND (r.role_key=$2 OR r.role_id IN (
               SELECT m.role_id FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$4,$3) AND m.revoked_at IS NULL)) RETURNING r.role_key AS key`,
          [
            w.f.app.runtime.identity.tenantId,
            ROLE,
            w.principals.buyer,
            w.f.app.runtime.identity.environmentId,
          ],
        );
        assert.ok(held.some(({ key }) => key === ROLE));
        await w.f.pool.query(
          'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
          [w.f.app.runtime.identity.tenantId],
        );
        await other.goto(counted);
        assert.deepEqual(await cells(other), [
          ['North', '5', 'Not shown to you'],
          ['South', '2', 'Not shown to you'],
          ['Total', '7', 'Not shown to you'],
        ]);
        await other.goto(statement);
        await expect(other.locator('main')).not.toContainText('75.50');
        assert.equal((await cells(other))[0]?.[1], 'Not shown to you');
      } finally {
        await browser.close();
      }
    }, historyRelease(DESIGN));
  },
);
