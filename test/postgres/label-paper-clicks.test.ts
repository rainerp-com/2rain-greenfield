// postgres-suite: postgres-842 (estimate 300 s)
/**
 * SCAN-1 slice 3 in Chromium and over HTTP, on a record type no line of the
 * program names: a tea house makes a label for its kettles in Customize and
 * prints it from a kettle's page. The label has the kettle's own name and its
 * own code. A kettle without a code gets none, another company's kettle is told
 * to nobody, who may not open papers prints none, and no label is kept.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const ENTITY = `${N}entity.${KETTLES}`;
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Kettles',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  { kind: 'declareRecordCodes', entity: ENTITY, codes: 'addAndMake' },
] as unknown as CustomizationPatch[];

test(
  'a tea house makes a label for its kettles and prints it, by clicking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'label-paper-clicks',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        await pool.query(
          `ALTER DATABASE ${String(c.database)} SET north_star.isolated_document_demo = 'on'`,
        );
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          documentDemoScanner: true,
          port: 0,
          tenantSlug: 'label-paper-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const second = randomUUID();
          const opened = await world.invoke('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
              [`${N}field.legal_entity_name`]: 'Second tea house',
              [`${N}field.legal_entity_code`]: 'SECOND',
              [`${N}field.legal_entity_is_default`]: false,
              [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
            },
          });
          assert.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
          const kettle = async (
            name: string,
            code: string | null,
            company: string = COMPANY,
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${KETTLES}_create`, {
              recordId,
              legalEntityId: company,
              values: { [`${N}field.${KETTLES}_name`]: name },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            if (code)
              await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  app.runtime.recordCodes.add(
                    view,
                    company,
                    { entityId: ENTITY, recordId },
                    code,
                  ),
              );
            return recordId;
          };
          const red = await kettle('Red kettle', 'KT-100');
          const blue = await kettle('Blue kettle', 'KT-200');
          const bare = await kettle('Bare kettle', null);
          const theirs = await kettle('Their kettle', 'KT-900', second);

          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          let path = '';

          await t.test(
            'made in Customize, and read by who approves it',
            async () => {
              await page.goto(
                `${app.baseUrl}/?customize=1&documentTemplate=${encodeURIComponent(ENTITY)}`,
              );
              await page
                .getByRole('link', { name: 'New label with its code' })
                .click();
              await loaded();
              await page.getByLabel('Name of the label').fill('Kettle tag');
              await page
                .locator('select[name="pageSize"]')
                .selectOption({ label: '57 x 32 mm' });
              await page.getByLabel('Its code as bars').check();
              await page.getByLabel('Heading').fill('Tea house');
              await page.getByLabel('Field 1').selectOption({ index: 1 });
              await page.getByRole('button', { name: 'Draft label' }).click();
              await loaded();
              const review = await said();
              assert.match(review, /labels of 57 x 32 mm/u);
              assert.match(review, /code of the record as a QR code/u);
              assert.match(review, /not kept with the record, sent or signed/u);
              for (const step of ['Approve', 'Activate now']) {
                await page
                  .getByRole('button', { name: step, exact: true })
                  .first()
                  .click({ timeout: 180_000 });
                await loaded();
              }
            },
          );

          await t.test('printed from the page of a kettle', async () => {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${red}&${N}parameter.${KETTLES}_get_legal_entity_scope=${COMPANY}`,
            );
            const link = page.locator('a', {
              hasText: 'Print label: Kettle tag',
            });
            path = (await link.getAttribute('href'))!;
            assert.ok(path.includes('mode=labels'), path);
            // A label is not made as a paper that stays.
            assert.equal(
              await page.locator('[data-document-generate]').count(),
              0,
            );
          });

          const print = async (
            change: (query: URLSearchParams) => void = () => {},
            as = 'manager',
            method = 'GET',
          ) => {
            const url = new URL(path, app.baseUrl);
            change(url.searchParams);
            const answer = await fetch(url, {
              method,
              headers: {
                cookie: `northstar-demo-actor=${as}`,
                origin: app.baseUrl,
              },
            });
            const bytes = Buffer.from(await answer.arrayBuffer());
            return {
              status: answer.status,
              text:
                answer.status === 200
                  ? documentPdfText(bytes)
                  : bytes.toString('utf8'),
              pages: bytes.toString('latin1').match(/\/Type \/Page\b/gu)
                ?.length,
            };
          };

          await t.test('it says its own name and its own code', async () => {
            const one = await print();
            assert.equal(one.status, 200, one.text);
            assert.equal(one.pages, 1);
            for (const words of ['Tea house', 'Red kettle', 'KT-100'])
              assert.ok(one.text.includes(words), one.text);
            // Two kettles, two of each: four labels, in the order asked for.
            const four = await print((query) => {
              query.append('record', blue);
              query.set('copies', '2');
            });
            assert.equal(four.status, 200, four.text);
            assert.equal(four.pages, 4);
            assert.ok(
              four.text.indexOf('KT-100') < four.text.indexOf('KT-200'),
            );
            const many = await print((query) => query.set('copies', '51'));
            assert.equal(many.status, 422);
            assert.match(many.text, /At most 50 labels/u);
          });

          await t.test(
            'a button over the ticked kettles opens their labels, and another one makes codes',
            async () => {
              const putButton = async (does: string, label: string) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form').filter({
                  has: page.getByText('Add a button', { exact: true }),
                });
                await form.locator('select[name=popup]').selectOption({
                  label: 'Kettles — one action (over the ticked rows)',
                });
                await form
                  .getByRole('button', { name: 'Choose fields' })
                  .click();
                await loaded();
                await page.getByLabel('Button label').fill(label);
                await page
                  .getByLabel('What it does on each ticked row')
                  .selectOption({ label: `${does} (each by itself)` });
                await page.getByLabel('When one row is refused').selectOption({
                  label: 'The others are done: each row by itself',
                });
                await page
                  .getByRole('button', { name: 'Draft button' })
                  .click({ timeout: 120_000 });
                await loaded();
                const review = await said();
                for (const step of ['Approve', 'Activate now']) {
                  await page
                    .getByRole('button', { name: step, exact: true })
                    .first()
                    .click({ timeout: 180_000 });
                  await loaded();
                }
                return review;
              };
              assert.match(
                await putButton('Print labels', 'Tags for these'),
                /it asks for no yes/u,
              );
              await putButton('Make a code', 'Codes for these');
              const tick = async (...names: string[]) => {
                await page.goto(
                  `${app.baseUrl}/?surface=${N}surface.${KETTLES}_list&${N}parameter.${KETTLES}_list_legal_entity_scope=${COMPANY}`,
                );
                for (const name of names)
                  await page
                    .locator('tr[data-record-id]', { hasText: name })
                    .getByRole('checkbox')
                    .check();
              };
              const press = async (name: string) => {
                await page
                  .getByRole('button', { name, exact: true })
                  .first()
                  .click();
                await loaded();
              };
              await tick('Red kettle', 'Blue kettle', 'Bare kettle');
              await press('Tags for these');
              const answer = await said();
              assert.match(answer, /Left out Bare kettle: .*no code yet/u);
              assert.match(answer, /Open Kettle tag: 2 rows/u);
              const paper = await fetch(
                new URL(
                  (await page
                    .locator('[data-tick-paper]')
                    .getAttribute('href'))!,
                  app.baseUrl,
                ),
                { headers: { cookie: 'northstar-demo-actor=manager' } },
              );
              const words = documentPdfText(
                Buffer.from(await paper.arrayBuffer()),
              );
              for (const code of ['KT-100', 'KT-200'])
                assert.ok(words.includes(code), words);
              assert.ok(!words.includes('Bare kettle'), words);
              // An act that writes keeps its yes.
              const spare = await kettle('Spare kettle', null);
              const codes = async () =>
                (await app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) =>
                    app.runtime.recordCodes.codesOf(view, COMPANY, {
                      entityId: ENTITY,
                      recordId: spare,
                    }),
                ))!.codes.length;
              await tick('Spare kettle');
              await press('Codes for these');
              assert.equal(await codes(), 0);
              await press('Confirm: Codes for these, 1 row');
              assert.match(await said(), /Done: 1 row/u);
              assert.equal(await codes(), 1);
            },
          );

          await t.test(
            'a label with our address: its QR code is larger, its words are the code',
            async () => {
              await page.goto(
                `${app.baseUrl}/?customize=1&documentTemplate=${encodeURIComponent(ENTITY)}`,
              );
              await page
                .getByRole('link', { name: 'New label with its code' })
                .click();
              await loaded();
              await page.getByLabel('Name of the label').fill('Phone tag');
              await page
                .getByLabel('Its code as a QR code', { exact: true })
                .uncheck();
              await page
                .getByLabel('Instead: a QR code with your address')
                .check();
              await page.getByLabel('Heading').fill('Tea house');
              await page.getByRole('button', { name: 'Draft label' }).click();
              await loaded();
              assert.match(await said(), /address/u);
              for (const step of ['Approve', 'Activate now']) {
                await page
                  .getByRole('button', { name: step, exact: true })
                  .first()
                  .click({ timeout: 180_000 });
                await loaded();
              }
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${red}&${N}parameter.${KETTLES}_get_legal_entity_scope=${COMPANY}`,
              );
              const href = await page
                .locator('a', { hasText: 'Print label: Phone tag' })
                .getAttribute('href');
              const paper = await fetch(new URL(href!, app.baseUrl), {
                headers: { cookie: 'northstar-demo-actor=manager' },
              });
              assert.equal(paper.status, 200);
              const words = documentPdfText(
                Buffer.from(await paper.arrayBuffer()),
              );
              assert.ok(words.includes('KT-100'), words);
            },
          );

          await t.test(
            'none without a code, none of another company, none kept, none for who may not',
            async () => {
              const none = await print((query) => query.set('record', bare));
              assert.equal(none.status, 409);
              assert.match(none.text, /has no code yet/u);
              const mixed = await print((query) =>
                query.append('record', bare),
              );
              assert.match(mixed.text, /Label 2 of 2: .*Nothing was printed/u);
              const other = await print((query) => query.set('record', theirs));
              assert.equal(other.status, 404);
              assert.doesNotMatch(other.text, /Their|KT-900/u);
              const both = await print((query) =>
                query.append('record', theirs),
              );
              assert.equal(both.status, 404);
              assert.doesNotMatch(both.text, /Their|KT-900/u);
              const kept = await print(
                (query) => {
                  query.set('mode', 'generate');
                  query.set('retryKey', randomUUID());
                },
                'manager',
                'POST',
              );
              assert.equal(kept.status, 422, kept.text);
              assert.match(kept.text, /not kept with the record/u);
              // The right to open papers taken away: no label, and no name.
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at = statement_timestamp()
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id, m.environment_id, m.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                    AND m.principal_id = $1 AND g.permission_id = 'northstar.documents:permission.download' AND g.revoked_at IS NULL`,
                [
                  await app.runtime.entry.run(
                    { headers: { cookie: 'northstar-demo-actor=manager' } },
                    (view) => Promise.resolve(view.principalId),
                  ),
                ],
              );
              assert.ok(rowCount, 'there was no such right before');
              const closed = await print();
              assert.equal(closed.status, 404, closed.text);
              assert.doesNotMatch(closed.text, /Red kettle|KT-100/u);
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
