// postgres-suite: postgres-355 (estimate 330 s)
/**
 * SALES-TAX-T5 clicked in a real browser: a proof that a customer is not
 * charged a tax, found by the customer's name, looked at and confirmed on the
 * page "Sales tax"; an invoice issued with it by clicking; its last day; two
 * people at once. Then who may enter and read one, what the storage itself
 * refuses, and a customer with a proof that is merged. Every number and name
 * is invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import { withHires } from '../helpers/rate-hires.js';
import {
  INVOICE,
  salesTax,
  TAX_A,
  TAX_ON,
} from '../helpers/sales-tax-world.js';
import { CUSTOMER_TYPE, taxProofs } from '../helpers/tax-proofs-world.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Time rates',
  units: ['day'],
  prices: ['100'],
} as const;
const NS = 'northstar.app:';
const TAX_RIGHTS = [
  'tax_catalog_read',
  'tax_catalog_write',
  'registration_read',
  'registration_write',
].map((name) => `northstar.tax:permission.${name}`);
const outcome = (work: Promise<unknown>) =>
  work.then(
    () => 'done',
    (error: unknown) => (error as Error).message,
  );

test('SALES-TAX-T5 clicks', { timeout: 900_000 }, async (t) => {
  await withHires(
    'sales-tax-proofs-clicks',
    [HIRES],
    false,
    async (hires) => {
      const { app, pool, world, customer } = hires;
      const books = await hireInvoices({ app, pool, world });
      const tax = await salesTax(hires, books);
      const proofs = taxProofs(hires);
      const [tenant, environment] = books.scope as [string, string, string];
      const harbour = await customer('Harbour Works');
      const quay = await customer('Quay Works');
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const person = async () => {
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
          return page;
        };
        const page = await person();
        const said = async (on: Page = page) =>
          (await on.locator('main').innerText()).replace(/\s+/gu, ' ');
        const section = async (on: Page = page) =>
          (await on.locator('[data-tax-proofs]').innerText()).replace(
            /\s+/gu,
            ' ',
          );
        const open = async (on: Page = page) => {
          await on.goto(app.baseUrl);
          await on.locator('.shell-account > summary').click();
          await on
            .getByRole('link', { name: 'Sales tax', exact: true })
            .click();
          await on
            .getByRole('heading', { name: /^Customers without a tax/u })
            .waitFor();
        };
        const press = async (name: string | RegExp, on: Page = page) => {
          await on.getByRole('button', { name }).click();
          await on.waitForLoadState('load');
          return said(on);
        };
        const count = async () =>
          Number(
            (
              await pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.tax_customer_proofs',
              )
            ).rows[0]!.n,
          );
        /** The form filled as a person does: find, choose, type, look. */
        const add = async (
          name: string,
          typed: { proof: string; from: string; last?: string },
          on: Page = page,
        ) => {
          await open(on);
          await on.getByRole('link', { name: 'Add a proof' }).click();
          await on
            .getByLabel('Part of the customer’s name')
            .fill(name.slice(0, 4));
          await press('Find', on);
          const choice = on.locator('select[name=customer]');
          assert.deepEqual(
            (await choice.locator('option').allInnerTexts())
              .slice(1)
              .map((one) => one.split(' · ')[0]),
            [name],
          );
          await choice.selectOption({ index: 1 });
          await on
            .locator('select[name=tax]')
            .selectOption({ label: 'Tax B (Place 1)' });
          await on.getByLabel('Number or paper').fill(typed.proof);
          await on.getByLabel('First day it counts').fill(typed.from);
          await on
            .getByLabel('Last day it counts, empty if there is none')
            .fill(typed.last ?? '');
          return press('Look at it', on);
        };

        await t.test(
          'the list starts empty; a proof is looked at, confirmed and listed',
          async () => {
            await open();
            assert.match(
              await section(),
              /No proof yet: every customer is charged every tax\./u,
            );
            const looked = await add('Harbour Works', {
              proof: 'Paper <4471>',
              from: '2026-01-01',
            });
            assert.match(
              looked,
              /Customer — Harbour Works Not charged — Tax B \(Place 1\) Number or paper — Paper <4471> Counts — from 2026-01-01/u,
            );
            assert.match(looked, /Bills that are already issued stay/u);
            assert.equal(
              await count(),
              0,
              'a proof was entered before the yes',
            );
            await press(/^Yes, enter this proof/u);
            assert.equal(await count(), 1);
            assert.match(
              await section(),
              /Harbour Works Tax B \(Place 1\) Paper <4471> from 2026-01-01/u,
            );
          },
        );
        await t.test(
          'a second proof on the same days is refused before the yes, and what was typed stays',
          async () => {
            const refused = await add('Harbour Works', {
              proof: 'Paper 2',
              from: '2026-06-01',
            });
            assert.match(
              refused,
              /Harbour Works already has the proof “Paper <4471>” for Tax B/u,
            );
            assert.equal(
              await page.getByLabel('Number or paper').inputValue(),
              'Paper 2',
            );
          },
        );
        await t.test(
          'an invoice issued by clicking says why tax B is not charged',
          async () => {
            const { invoice } = await tax.byHand(harbour, '2026-01-15', [
              { amount: '100', code: 'BOTH', item: 'Work' },
            ]);
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${NS}surface.${INVOICE}_detail`);
            url.searchParams.set('record', invoice);
            url.searchParams.set(
              `${NS}parameter.${INVOICE}_get_legal_entity_scope`,
              COMPANY,
            );
            await page.goto(url.href);
            const told = page.locator('[data-record-part]', {
              has: page.locator(
                '[data-known="northstar.tax:source.not_charged"]',
              ),
            });
            assert.match(
              (await told.innerText()).replace(/\s+/gu, ' '),
              /not charged Tax B: “Paper <4471>” Keep the ordinary tax code/u,
              'the draft does not say that its customer has a proof',
            );
            await page.getByLabel('More record actions').click();
            await page
              .getByRole('button', { name: /^Issue\b/u })
              .first()
              .click();
            await page.waitForLoadState('load');
            assert.match(
              await said(),
              /Total CAD 110\.00.*Tax B is not charged: “Paper <4471>”\. The lines keep their tax code BOTH: a proof takes its tax away by itself\./u,
            );
            await page
              .getByRole('button', { name: /^(?:Confirm|Issue|Yes)/u })
              .first()
              .click();
            await page.waitForLoadState('load');
            await page.goto(url.href);
            assert.equal(await told.count(), 0);
            assert.deepEqual((await tax.figure(INVOICE, invoice)).slice(0, 3), [
              '100.00',
              '10.00',
              '110.00',
            ]);
          },
        );
        await t.test(
          'a last day by clicking; the proof is found by the name of its customer',
          async () => {
            await proofs.enter(quay, { proof: 'Paper Q' });
            await open();
            await page.getByLabel('Proofs of customer').fill('Harb');
            await press('Find');
            assert.match(await section(), /Harbour Works/u);
            assert.doesNotMatch(await section(), /Quay Works/u);
            await page
              .getByRole('link', { name: /^Enter its last day: Paper/u })
              .click();
            await page.getByLabel('has a last day').check();
            await page.getByLabel('Last day it counts').fill('2026-03-31');
            assert.match(
              await press('Look at it'),
              /from 2026-01-01 from 2026-01-01 up to and including 2026-03-31/u,
            );
            await press(/^Yes, enter the last day/u);
            await open();
            assert.match(
              await section(),
              /Harbour Works .*up to and including 2026-03-31/u,
            );
            // The next one starts the day after.
            await add('Harbour Works', {
              proof: 'Paper 5',
              from: '2026-04-01',
            });
            await press(/^Yes, enter this proof/u);
            assert.match(await section(), /Paper 5 from 2026-04-01/u);
            assert.match(
              await page
                .locator('[data-tax-history]')
                .textContent()
                .then(String),
              /Proof ended.*Paper <4471>/su,
            );
          },
        );
        await t.test(
          'a proof taken back reads so in the history; one of an archived customer is found',
          async () => {
            const gone = await customer('Gone Works');
            await proofs.end(
              await proofs.enter(gone, { proof: 'Paper G' }),
              '2020-01-01',
            );
            await proofs.enter(gone, { proof: 'Paper H' });
            await books.invoke('party_archive', {
              recordId: gone,
              expectedRevision: await books.revision('party', gone),
            });
            await open();
            assert.match(
              await page
                .locator('[data-tax-history]')
                .textContent()
                .then(String),
              /Paper G, taken back from its first day/u,
            );
            await page.getByLabel('Proofs of customer').fill('Gone');
            await press('Find');
            assert.match(await section(), /Gone Works .*Paper H/u);
          },
        );
        await t.test('two people at once: the second yes is told', async () => {
          const third = await customer('Third Works');
          const second = await person();
          await add('Third Works', { proof: 'First', from: '2026-01-01' });
          await add(
            'Third Works',
            { proof: 'Second', from: '2026-01-01' },
            second,
          );
          await press(/^Yes, enter this proof/u);
          assert.match(
            await press(/^Yes, enter this proof/u, second),
            /Somebody else changed this after you looked at it/u,
          );
          const { proofs: held } = await proofs.read([third]);
          assert.deepEqual(
            held.map((one) => one.proof),
            ['First'],
          );
        });

        // ------------------------------------------------- what cannot be typed
        await t.test(
          'the database refuses in words what no form would send',
          async () => {
            const refused = (over: Parameters<typeof proofs.enter>[1]) =>
              outcome(proofs.enter(harbour, over));
            assert.equal(
              await refused({ from: '2026-05-01' }),
              'tax.proofOverlap',
              'two proofs of one customer share a day',
            );
            assert.equal(await refused({ tax: 'tax-z' }), 'tax.taxUnknown');
            assert.equal(
              await refused({ type: `${NS}entity.item`, tax: TAX_A }),
              'tax.customerUnavailable',
            );
            assert.equal(
              await outcome(proofs.enter(randomUUID())),
              'tax.customerUnavailable',
            );
            for (const over of [
              { proof: ' ' },
              { proof: 'two\nlines' },
              { proof: 'x'.repeat(201) },
              { from: 'infinity' },
              { from: '2026-02-01', until: '2026-02-01' },
            ])
              assert.equal(
                await refused({ tax: TAX_A, ...over }),
                'tax.invalidProof',
                JSON.stringify(over),
              );
            assert.equal(
              await outcome(proofs.enter(harbour, { company: randomUUID() })),
              'tax.companyUnavailable',
            );
            const ended = (await proofs.read([harbour])).proofs.find(
              (one) => one.effectiveTo !== null,
            )!;
            assert.equal(
              await outcome(proofs.end(ended.proofId, '2026-08-01')),
              'tax.proofNotOpen',
              'the days of a proof were made longer',
            );
            assert.equal(
              await outcome(proofs.end(ended.proofId, '2025-01-01')),
              'tax.invalidProof',
            );
          },
        );
        await t.test('the table itself keeps what was entered', async () => {
          const change = (what: string) =>
            outcome(pool.query(`${what} WHERE customer_id='${harbour}'`));
          for (const what of [
            "UPDATE platform.tax_customer_proofs SET proof='Other'",
            "UPDATE platform.tax_customer_proofs SET effective_to='2030-01-01', ended_receipt_id=receipt_id",
            'UPDATE platform.tax_customer_proofs SET effective_from=effective_from-1',
            'DELETE FROM platform.tax_customer_proofs',
          ])
            assert.equal(await change(what), 'tax.appendOnly', what);
        });

        // ------------------------------------------------------- who may do it
        await t.test(
          'whoever may keep one company’s tax numbers enters and reads its proofs, and no other company’s',
          async () => {
            const second = randomUUID();
            await books.invoke('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [NS + 'field.legal_entity_name']: 'Company Two',
                [NS + 'field.legal_entity_code']: 'TWO',
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']:
                  NS + 'option.legal_entity_status_active',
              },
            });
            const as = { headers: { cookie: 'northstar-demo-actor=buyer' } };
            const buyer = await app.runtime.entry.run(
              as,
              async (view) =>
                trustedContextForRequestRuntimeView(view).principalId,
            );
            // Every tax right the second person had, for every company, ends.
            await pool.query(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
                 FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                  AND m.principal_id=$1 AND g.permission_id=ANY($2) AND g.revoked_at IS NULL
                  AND NOT EXISTS (SELECT FROM platform.current_policy_memberships o
                    WHERE o.role_id=m.role_id AND o.principal_id<>m.principal_id AND o.revoked_at IS NULL)`,
              [buyer, TAX_RIGHTS],
            );
            const { taxSettings } = app.runtime;
            const enter = (company: string) =>
              outcome(
                app.runtime.entry.run(as, async (view) =>
                  taxSettings.confirm(
                    view,
                    await taxSettings.review(
                      view,
                      'putProof',
                      {
                        companyId: company,
                        customerEntityId: CUSTOMER_TYPE,
                        customerId: quay,
                        componentId: TAX_A,
                        proof: 'Paper of two',
                        effectiveFrom: '2026-01-01',
                      },
                      company,
                    ),
                    company,
                  ),
                ),
              );
            const read = (company: string) =>
              app.runtime.entry
                .run(as, (view) => taxSettings.readProofs(view, company, null))
                .then(
                  (held) => held.proofs.map((one) => one.proof),
                  (error: unknown) => (error as Error).message,
                );
            assert.equal(await enter(second), 'tax.writeDenied');
            assert.equal(await read(second), 'tax.readUnavailable');
            const role = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [tenant, environment, role, `proofs-${role.slice(0, 8)}`],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT $1,$2,$3,p,'northstar.tax:capability.tax_catalog' FROM unnest($4::text[]) p`,
              [tenant, environment, role, TAX_RIGHTS],
            );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [tenant, environment, buyer, role, second],
            );
            assert.equal(await enter(second), 'done');
            assert.deepEqual(
              await read(second),
              ['Paper of two'],
              "a company reads another company's proof",
            );
            // A bill this person may not read tells nothing of its customer.
            const { invoice } = await tax.byHand(harbour, '2026-01-15', [
              { amount: '100', code: 'BOTH', item: 'Work' },
            ]);
            const told = (headers: typeof as) =>
              app.runtime.entry.run(headers, async (view) =>
                (
                  await app.runtime.draftProofs(
                    view,
                    { entityId: `${NS}entity.${INVOICE}`, recordId: invoice },
                    `${NS}query.${INVOICE}_get`,
                  )
                ).map((one) => one.proof),
              );
            await pool.query(
              `UPDATE platform.current_policy_memberships SET revoked_at=now()
                WHERE principal_id=$1 AND role_id<>$2 AND revoked_at IS NULL`,
              [buyer, role],
            );
            assert.deepEqual(
              await told({
                headers: { cookie: 'northstar-demo-actor=manager' },
              }),
              ['Paper <4471>'],
            );
            assert.deepEqual(
              await told(as),
              [],
              'the proof of a customer was told on a bill this person may not read',
            );
            assert.equal(
              await enter(COMPANY),
              'tax.writeDenied',
              'a proof was entered for a company without the right',
            );
            assert.equal(
              await read(COMPANY),
              'tax.readUnavailable',
              'the proofs of a company were read without the right',
            );
            // A proof of company two is not ended in the name of company one.
            const other = (
              await pool.query<{ id: string }>(
                "SELECT proof_id::text AS id FROM platform.tax_customer_proofs WHERE proof='Paper of two'",
              )
            ).rows[0]!.id;
            assert.equal(
              await outcome(proofs.end(other, '2026-02-01')),
              'tax.proofNotOpen',
              "a company ended another company's proof",
            );
            assert.ok(
              !(await proofs.read()).proofs.some(
                (one) => one.proof === 'Paper of two',
              ),
              "a company reads another company's proof",
            );
          },
        );
        await t.test(
          'a customer with a proof that counts is not merged away; after its end it is',
          async () => {
            const [old, kept] = [
              await customer('Elm Works'),
              await customer('Elm Works Ltd'),
            ];
            const id = await proofs.enter(old, { proof: 'Paper E' });
            const guards = () =>
              app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  const answer = await app.runtime.recordMerges.preview(view, {
                    entityId: CUSTOMER_TYPE,
                    duplicateId: old,
                    keepId: kept,
                  } as never);
                  assert.ok(answer.kind === 'preview', JSON.stringify(answer));
                  return answer.guards;
                },
              );
            assert.deepEqual(
              await guards(),
              ['taxProof'],
              'a customer was merged away with the proof it has',
            );
            const day = (offset: number) =>
              new Date(Date.now() + offset * 86_400_000)
                .toISOString()
                .slice(0, 10);
            await proofs.end(id, day(3));
            assert.deepEqual(await guards(), ['taxProof']);
            // The first day that no longer counts is today or yesterday.
            await proofs.end(id, day(-1));
            assert.deepEqual(
              await guards(),
              [],
              'a proof that has ended still stops the merge',
            );
          },
        );
        await t.test(
          'the application’s own database role reads no proof but through the page’s function',
          async () => {
            const { rows } = await pool.query<{ may: boolean }>(
              `SELECT has_table_privilege(r,'platform.tax_customer_proofs','SELECT') OR has_table_privilege(r,'platform.tax_customer_proofs','INSERT') AS may
                 FROM unnest(ARRAY['north_star_runtime','north_star_module_runtime']) r`,
            );
            assert.deepEqual(
              rows.map((row) => row.may),
              [false, false],
            );
            assert.ok((await proofs.read([harbour])).count > 0);
          },
        );
      } finally {
        await browser.close();
      }
    },
    { credits: true, more: TAX_ON },
  );
});
