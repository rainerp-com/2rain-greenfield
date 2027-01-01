// postgres-suite: postgres-475 (estimate 104 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Page } from '@playwright/test';
import { escapeIdentifier, type Pool } from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  agingReportSource,
  declaredOpenItemDetails,
  openItemDetailQueryId,
} from '../../packages/canonical-model/src/open-item-detail.js';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { reportColumnPermission } from '../../packages/canonical-model/src/declared-report.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  accountFixture,
  balanceSurface,
} from '../helpers/open-item-account-fixture.js';
import {
  installableOpenItems,
  NOTE,
  note as noteField,
  APPLICATION,
  CREDIT_APPLICATION,
  NS,
  receipt,
  type Authored,
} from '../helpers/open-item-fixture.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../helpers/postgres.js';

const table = (entity: string) =>
  'north_star_module.' + escapeIdentifier(physicalNameFor('table', entity));
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

async function withClerkPage(
  baseUrl: string,
  visit: (page: Page) => Promise<void>,
) {
  const browser = await chromium.launch(
    existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
  );
  try {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    await context.addCookies([
      { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
    ]);
    context.setDefaultTimeout(10000);
    await visit(await context.newPage());
  } finally {
    await browser.close();
  }
}

async function writableColumns(pool: Pool, rel: string) {
  return (
    await pool.query<{ attname: string }>(
      "SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum",
      [rel],
    )
  ).rows.map((c) => c.attname);
}

function issueFor(
  world: ReturnType<typeof worldOver>,
  authored: Authored,
  aspen: string,
  company: string = COMPANY,
) {
  return async (
    local: string,
    amount: string,
    date?: string,
    currency = 'CAD',
    issueNow = true,
  ) => {
    const issuedAmount = Number(amount).toFixed(2);
    const id = randomUUID(),
      entity = NS + ':entity.custom_' + local;
    const decl = authored.openItems.find(
      (i: Authored) => i.entityId === entity,
    );
    const values: Record<string, string> = {
      [NS + ':field.custom_' + local + '_name']: local,
      [decl.currencyFieldId]: currency,
    };
    if (decl.amountFieldId) values[decl.amountFieldId] = amount;
    if (date) values[decl.dueDateFieldId] = date;
    const draft = await world.invoke('custom_' + local + '_create', {
      recordId: id,
      legalEntityId: company,
      values,
      relations: { [decl.counterpartyRelationId]: aspen },
    });
    assert.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
    if (!issueNow) return id;
    const lines = [];
    if (decl.lines) {
      const added = await world.create(
        'custom_' + local + '_lines',
        { line_number: '1', item: 'Work', amount },
        { parent: id },
      );
      lines.push({
        recordId: added.recordId,
        revision: added.revision,
      });
    }
    const head = await world.read('custom_' + local, id);
    const issued = await world.invoke('custom_' + local + '_action_issue', {
      recordId: id,
      expectedRevision: head.revision,
      arguments: {
        total: issuedAmount,
        ...(decl.lines && {
          lineSetDigest: openItemLineSetDigest(lines),
        }),
      },
    });
    assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
    return id;
  };
}

test(
  'live declared accounts and their item drill-through',
  { timeout: 900000 },
  async (t) => {
    await withEphemeralPostgres(
      'open-item-accounts',
      async ({ pool, connection }) => {
        const { authored, bindings } = accountFixture();
        const release = installableOpenItems(authored, bindings);
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          port: 0,
          compiledApplication: release,
          tenantSlug: 'open-item-accounts',
        });
        try {
          const northCompany = randomUUID();
          const world = worldOver(
            app.runtime,
            String(connection.database),
            undefined,
            undefined,
            northCompany,
          );
          const { tenantId, environmentId } = app.runtime.identity;
          const queryId = openItemDetailQueryId(balanceSurface);
          const definition = normalizeApplicationPackage(
            authored as V6AuthoredApplicationPackage,
          );
          const reportQueryId = agingReportSource(
            declaredOpenItemDetails(definition)[0]!,
          ).queryId;
          const run = (company = String(northCompany)) =>
            app.runtime.entry.run(manager, (view) =>
              app.runtime.queryGateway.invokeOpenItemDetail(
                view,
                queryId,
                company,
              ),
            );
          const south = randomUUID();
          // These offsets differ by exactly 24 hours, irrespective of the runner clock.
          // There before the companies are: those are made with their stock, and from
          // then on a calendar begins on a coming day only.
          for (const [company, zone] of [
            [northCompany, 'Etc/GMT+12'],
            [south, 'Pacific/Fiji'],
          ])
            await pool.query(
              "SELECT north_star_internal.business_calendar_put($1,$2,$3,'-infinity',$4,'00:00',1::smallint,1::smallint)",
              [tenantId, environmentId, company, zone],
            );
          for (const [id, code] of [
            [northCompany, 'NORTH'],
            [south, 'SOUTH'],
          ] as const) {
            const other = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + ':field.legal_entity_code']: code,
                [NS + ':field.legal_entity_name']: code,
                [NS + ':field.legal_entity_is_default']: false,
                [NS + ':field.legal_entity_status']:
                  NS + ':option.legal_entity_status_active',
              },
            });
            assert.equal(other.outcome, 'succeeded', JSON.stringify(other));
          }
          const empty = await run();
          assert.ok(empty.kind === 'accounts', JSON.stringify(empty));
          const day = empty.horizon.businessDate;
          const due = new Date(Date.parse(day) - 31 * 86400000)
            .toISOString()
            .slice(0, 10);
          const created = await world.invoke('custom_account_create', {
            recordId: randomUUID(),
            relations: {},
            values: { [NS + ':field.custom_account_name']: 'Aspen' },
          });
          assert.equal(created.outcome, 'succeeded');
          const aspen = created.readBack!.recordId;
          const issue = issueFor(world, authored, aspen, northCompany);
          async function apply(
            local: string,
            source: string,
            target: string,
            amount: string,
          ) {
            const head = await world.read('custom_' + local, source);
            const applicationId = randomUUID();
            const result = await world.invoke(
              'custom_' +
                (local === 'receipt' ? 'receipt' : 'credit') +
                '_application_create',
              {
                recordId: source,
                expectedRevision: head.revision,
                arguments: {
                  lines: [
                    {
                      applicationId,
                      target,
                      amount: Number(amount).toFixed(2),
                    },
                  ],
                },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return applicationId;
          }
          const lift = await issue('fee_note', '1200', due),
            repair = await issue('fee_note', '240', day);
          const cash = await issue('receipt', '700'),
            credit = await issue('credit_note', '150');
          await apply('receipt', cash, lift, '600');
          const available = await run();
          assert.ok(available.kind === 'accounts', JSON.stringify(available));
          const note = available.accounts[0]?.details.find(
            (d) => d.recordId === credit,
          );
          assert.equal(note?.residual, '150.00');
          assert.equal(note?.side, 'credit');
          await apply('credit_note', credit, lift, '150');
          await issue('receipt', '12', undefined, 'USD');
          await issue('receipt', '999', undefined, 'CAD', false);
          const voided = await issue('receipt', '42');
          assert.equal(
            (
              await world.invoke('custom_receipt_action_void', {
                recordId: voided,
                expectedRevision: (await world.read('custom_receipt', voided))
                  .revision,
                arguments: {},
              })
            ).outcome,
            'succeeded',
          );
          const observe = async () => {
            const result = await run();
            assert.ok(result.kind === 'accounts', JSON.stringify(result));
            return result.accounts.find(
              (a) => a.partyId === aspen && a.currency === 'CAD',
            )!;
          };
          const counts = async () =>
            (
              await pool.query(
                `SELECT (SELECT count(*) FROM ${table(APPLICATION)}) AS applications,
          (SELECT count(*) FROM ${table(CREDIT_APPLICATION)}) AS credits,
          (SELECT count(*) FROM platform.ledger_entries) AS journal,
          (SELECT count(*) FROM ${table(NS + ':entity.inventory_movement')}) AS movements`,
              )
            ).rows;
          await t.test(
            'clerk drills from currency totals to their exact sources without writing',
            async () => {
              const before = await counts();
              const a = await observe();
              assert.deepEqual(
                [a.debit, a.credit, a.net, a.overdue],
                ['690.00', '100.00', '590.00', '450.00'],
                'Aspen includes one signed residual from each open item',
              );
              assert.equal(
                a.details.length,
                3,
                'draft, settled and void items are excluded',
              );
              const usd = await run();
              assert.ok(usd.kind === 'accounts');
              assert.equal(
                usd.accounts.find((a) => a.currency === 'USD')?.net,
                '-12.00',
              );
              assert.equal(usd.coverage.kind, 'releasedPopulation');
              assert.equal(usd.coverage.company, northCompany);
              const snapshot = usd.aging;
              assert.equal(
                snapshot.horizon.readInstant,
                usd.horizon.readInstant,
              );
              const report = await app.runtime.entry.run(manager, (view) =>
                app.runtime.queryGateway.invokeGrouped(view, {
                  queryId: reportQueryId,
                  company: northCompany,
                  parameters: {},
                  pageSize: 50,
                }),
              );
              assert.ok(report.kind === 'page', JSON.stringify(report));
              assert.deepEqual(
                'coverage' in report && report.coverage,
                usd.coverage,
                'the declared subtotal must carry its coverage into REPORTS',
              );
              assert.deepEqual(report.totals, snapshot.totals);
              assert.deepEqual(report.groups, snapshot.groups);
              assert.deepEqual(
                report.totals
                  .find(
                    (r) =>
                      r.partition.kind === 'currency' &&
                      r.partition.code === 'CAD',
                  )
                  ?.cells.slice(0, 4)
                  .map((c) => c.value),
                ['690.00', '100.00', '590.00', '450.00'],
              );
              const customerExport = await app.runtime.entry.run(
                manager,
                (view) =>
                  app.runtime.queryGateway.invokeGrouped(view, {
                    queryId: reportQueryId,
                    company: northCompany,
                    parameters: {},
                    pageSize: 50,
                    export: { resultDigest: report.resultDigest },
                  }),
              );
              assert.deepEqual(
                customerExport,
                { kind: 'unavailable' },
                'declared-only coverage cannot issue customer output',
              );
              const url = new URL('/', app.baseUrl);
              url.searchParams.set('surface', balanceSurface);
              url.searchParams.set('collectionCompany', northCompany);
              await withClerkPage(app.baseUrl, async (page) => {
                await page.goto(url.href);
                const cad = page
                  .getByRole('row')
                  .filter({ hasText: 'Aspen' })
                  .filter({ hasText: 'CAD' });
                assert.match(await cad.innerText(), /590\.00/u);
                await cad.getByRole('link', { name: 'Aspen' }).click();
                const detail = page.getByRole('table', {
                  name: 'Items explaining the balance',
                });
                assert.equal(await detail.locator('tbody tr').count(), 3);
                assert.match(await detail.innerText(), /Due today/u);
                await detail.getByRole('link', { name: /FN-000001/u }).click();
                assert.equal(
                  new URL(page.url()).searchParams.get('record'),
                  lift,
                );
              });
              assert.deepEqual(
                await counts(),
                before,
                'statement reads created a business effect',
              );
            },
          );
          await t.test(
            'receipt issue and allocation have distinct effects on aging',
            async () => {
              const allocation = await apply('receipt', cash, lift, '100');
              const a = await observe();
              assert.deepEqual([a.net, a.overdue], ['590.00', '350.00']);
              const unapply = await world.invoke(
                'custom_receipt_application_archive',
                {
                  recordId: cash,
                  expectedRevision: (await world.read('custom_receipt', cash))
                    .revision,
                  arguments: { applicationIds: [allocation] },
                },
              );
              assert.equal(
                unapply.outcome,
                'succeeded',
                JSON.stringify(unapply),
              );
              assert.equal((await observe()).overdue, '450.00');
              await apply('receipt', cash, lift, '100');
              const payment = await issue('receipt', '350');
              const b = await observe();
              assert.deepEqual(
                [b.net, b.overdue, b.credit],
                ['240.00', '350.00', '350.00'],
              );
              await apply('receipt', payment, lift, '350');
              const c = await observe();
              assert.deepEqual(
                [c.net, c.overdue, c.credit],
                ['240.00', '0.00', '0.00'],
              );
            },
          );
          await t.test(
            'payment between source reads appears only on refresh',
            async () => {
              const draft = await issue(
                'receipt',
                '35',
                undefined,
                'CAD',
                false,
              );
              const head = await world.read('custom_receipt', draft);
              const locker = await pool.connect();
              try {
                await locker.query('BEGIN');
                await locker.query(
                  `LOCK TABLE ${table(NOTE)} IN ACCESS EXCLUSIVE MODE`,
                );
                const before = run();
                const deadline = performance.now() + 5000;
                for (;;) {
                  const waiting = await pool.query(
                    "SELECT FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted",
                    [table(NOTE)],
                  );
                  if (waiting.rowCount) break;
                  assert.ok(
                    performance.now() < deadline,
                    'statement never reached the locked source',
                  );
                  await new Promise((resolve) => setTimeout(resolve, 5));
                }
                const payment = await world.invoke(
                  'custom_receipt_action_issue',
                  {
                    recordId: draft,
                    expectedRevision: head.revision,
                    arguments: { total: '35.00' },
                  },
                );
                assert.equal(
                  payment.outcome,
                  'succeeded',
                  JSON.stringify(payment),
                );
                await locker.query('COMMIT');
                const prior = await before;
                assert.ok(prior.kind === 'accounts', JSON.stringify(prior));
                assert.equal((await observe()).net, '205.00');
                const undo = await world.invoke('custom_receipt_action_void', {
                  recordId: draft,
                  expectedRevision: (await world.read('custom_receipt', draft))
                    .revision,
                  arguments: {},
                });
                assert.equal(undo.outcome, 'succeeded', JSON.stringify(undo));
                assert.equal(
                  prior.accounts.find((a) => a.currency === 'CAD')?.net,
                  '240.00',
                  'a payment committed between source reads entered the earlier account',
                );
              } finally {
                await locker.query('ROLLBACK');
                locker.release();
              }
            },
          );
          await t.test(
            'two companies share customer and item IDs but use their own residual and calendar',
            async () => {
              // Explicitly copy a valid issued record into a second company under the
              // same primary-key suffix. OPEN-ITEM's write gateway refuses ambiguous owners.
              const rel = table(NOTE);
              const columns = await writableColumns(pool, rel);
              const amountColumns = ['balance', 'total', 'subtotal'].map((f) =>
                physicalNameFor('column', noteField(f)),
              );
              const copy = columns.map((c) =>
                c === 'legal_entity_id'
                  ? '$1::uuid'
                  : amountColumns.includes(c)
                    ? '75.00'
                    : escapeIdentifier(c),
              );
              await pool.query(
                `INSERT INTO ${rel} (${columns.map(escapeIdentifier)}) SELECT ${copy} FROM ${rel} WHERE legal_entity_id=$2 AND record_id=$3`,
                [south, northCompany, repair],
              );
              const north = await run(),
                other = await run(south);
              assert.ok(north.kind === 'accounts' && other.kind === 'accounts');
              const a = north.accounts.find((a) => a.currency === 'CAD')!,
                b = other.accounts[0]!;
              assert.equal(
                a.details.length,
                1,
                'the other company contributed a colliding item',
              );
              assert.equal(b.details[0]!.recordId, repair);
              assert.equal(other.coverage.company, south);
              assert.equal(other.coverage.kind, 'releasedPopulation');
              assert.notEqual(
                north.horizon.calendarId,
                other.horizon.calendarId,
                'the owning company calendar is required',
              );
              assert.deepEqual(
                [a.details[0]!.age, b.details[0]!.age],
                [0, 1],
                'the same due date follows each owning calendar',
              );
              // Resolve both calendars at the exact same X4 instant (including DST).
              const at = north.horizon.readInstant;
              const civil = await pool.query<{ day: string }>(
                `SELECT
                north_star_internal.business_day($1,$2,c,$3)::text AS day
                FROM unnest($4::uuid[]) WITH ORDINALITY AS companies(c,ord) ORDER BY ord`,
                [tenantId, environmentId, at, [northCompany, south]],
              );
              assert.deepEqual(
                civil.rows.map((r) => r.day),
                [north.horizon.businessDate, other.horizon.businessDate],
              );
              assert.equal(b.overdue, '75.00');
              await withClerkPage(app.baseUrl, async (page) => {
                for (const [company, amount] of [
                  [northCompany, '240.00'],
                  [south, '75.00'],
                ] as const) {
                  const url = new URL('/', app.baseUrl);
                  url.search = new URLSearchParams({
                    surface: balanceSurface,
                    collectionCompany: company,
                    account: aspen,
                    currency: 'CAD',
                  }).toString();
                  await page.goto(url.href);
                  const items = page.getByRole('table', {
                    name: 'Items explaining the balance',
                  });
                  assert.match(
                    await items.innerText(),
                    new RegExp(amount.replace('.', '\\.')),
                  );
                  await items.getByRole('link').click();
                  assert.equal(
                    new URL(page.url()).searchParams.get('record'),
                    repair,
                  );
                  const balance = page
                    .locator('[data-composition-fields] div')
                    .filter({ has: page.getByText('Balance', { exact: true }) })
                    .locator('dd');
                  if (!(await balance.isVisible()))
                    await page
                      .getByText('More details', { exact: true })
                      .click();
                  assert.equal(await balance.innerText(), amount + ' CAD');
                }
              });
            },
          );
          await t.test(
            'a hidden credit withholds the account without exposing its existence',
            async () => {
              const permission = reportColumnPermission(receipt('balance'));
              // AGEING-STATEMENTS-1: the dated page adds up the same amounts.
              const dated = () =>
                app.runtime.entry.run(manager, (view) =>
                  app.runtime.openAccounts.read(view, {
                    direction: 'receivable',
                    company: northCompany,
                  }),
                );
              assert.equal((await dated()).kind, 'accounts');
              const revoked = await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
                [tenantId, environmentId, permission],
              );
              assert.ok(revoked.rowCount);
              assert.deepEqual(
                await run(),
                { kind: 'unavailable' },
                'a hidden credit must withhold the account',
              );
              assert.deepEqual(
                await dated(),
                { kind: 'unavailable' },
                'the dated page showed a total the account list refuses',
              );
              assert.equal(
                await app.runtime.entry.run(manager, (view) =>
                  app.runtime.queryGateway.previewReport(
                    view,
                    reportQueryId,
                    northCompany,
                  ),
                ),
                false,
              );
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'renamed milestone invoices and remittances use the same governed account reader',
  { timeout: 900000 },
  async (t) => {
    await withEphemeralPostgres(
      'renamed-open-item-accounts',
      async ({ connection, pool }) => {
        const fixture = accountFixture();
        const renamed = JSON.parse(
          JSON.stringify(fixture)
            .replaceAll('custom_fee_note', 'custom_milestone_invoice')
            .replaceAll('custom_receipt', 'custom_remittance'),
        ) as typeof fixture;
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          port: 0,
          compiledApplication: installableOpenItems(
            renamed.authored,
            renamed.bindings,
          ),
          tenantSlug: 'renamed-accounts',
        });
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const party = await world.invoke('custom_account_create', {
            recordId: randomUUID(),
            relations: {},
            values: {
              [NS + ':field.custom_account_name']: 'Fabrication client',
            },
          });
          assert.equal(party.outcome, 'succeeded');
          const issue = issueFor(
            world,
            renamed.authored,
            party.readBack!.recordId,
          );
          const invoice = await issue('milestone_invoice', '125');
          const remittance = await issue('remittance', '25');
          const result = await app.runtime.entry.run(manager, (view) =>
            app.runtime.queryGateway.invokeOpenItemDetail(
              view,
              openItemDetailQueryId(balanceSurface),
              COMPANY,
            ),
          );
          assert.ok(result.kind === 'accounts', JSON.stringify(result));
          assert.equal(result.accounts[0]?.net, '100.00');
          assert.deepEqual(
            new Set(result.accounts[0]?.details.map((row) => row.recordId)),
            new Set([invoice, remittance]),
          );
          const other = await world.invoke('custom_account_create', {
            recordId: randomUUID(),
            relations: {},
            values: { [NS + ':field.custom_account_name']: 'Birch' },
          });
          assert.equal(other.outcome, 'succeeded', JSON.stringify(other));
          const otherIssue = issueFor(
            world,
            renamed.authored,
            other.readBack!.recordId,
          );
          const settled = await otherIssue('milestone_invoice', '10');
          const payment = await otherIssue('remittance', '10');
          const applied = await world.invoke(
            'custom_remittance_application_create',
            {
              recordId: payment,
              expectedRevision: (await world.read('custom_remittance', payment))
                .revision,
              arguments: {
                lines: [
                  {
                    applicationId: randomUUID(),
                    target: settled,
                    amount: '10.00',
                  },
                ],
              },
            },
          );
          assert.equal(applied.outcome, 'succeeded', JSON.stringify(applied));
          await t.test(
            'a settled customer keeps their own empty balance view',
            async () => {
              const account = other.readBack!.recordId;
              const url = new URL('/', app.baseUrl);
              url.search = new URLSearchParams({
                surface: balanceSurface,
                collectionCompany: COMPANY,
                account,
              }).toString();
              await withClerkPage(app.baseUrl, async (page) => {
                assert.equal((await page.goto(url.href))?.status(), 200);
                const balances = page.locator('.data-grid-slot');
                assert.ok(
                  await balances
                    .getByRole('heading', { name: 'Birch', exact: true })
                    .isVisible(),
                  'the empty balance view must name the selected customer',
                );
                assert.match(await balances.innerText(), /nothing owed/i);
                for (const view of ['Overdue charges', 'All balances']) {
                  await balances
                    .getByRole('link', { name: view, exact: true })
                    .click();
                  assert.equal(
                    new URL(page.url()).searchParams.get('account'),
                    account,
                  );
                  assert.match(await balances.innerText(), /nothing owed/i);
                }
                await page.reload();
                assert.ok(
                  await balances
                    .getByRole('heading', { name: 'Birch', exact: true })
                    .isVisible(),
                );
                assert.doesNotMatch(
                  await balances.innerText(),
                  /Fabrication client/,
                );
              });
            },
          );
          const rel = table(NS + ':entity.custom_milestone_invoice');
          const columns = await writableColumns(pool, rel);
          const number = physicalNameFor(
            'column',
            NS + ':field.custom_milestone_invoice_number',
          );
          const copied = columns.map((c) =>
            c === 'record_id'
              ? 'gen_random_uuid()'
              : c === number
                ? "'SETTLED-' || n"
                : escapeIdentifier(c),
          );
          await pool.query(
            `INSERT INTO ${rel} (${columns.map(escapeIdentifier)}) SELECT ${copied} FROM ${rel} CROSS JOIN generate_series(1,99) n WHERE record_id=$1`,
            [settled],
          );
          await withClerkPage(app.baseUrl, async (page) => {
            const url = new URL('/', app.baseUrl);
            url.search = new URLSearchParams({
              surface: balanceSurface,
              collectionCompany: COMPANY,
            }).toString();
            assert.equal((await page.goto(url.href))?.status(), 422);
            assert.ok(
              await page
                .getByRole('link', { name: 'Fabrication client', exact: true })
                .isVisible(),
              'a bounded refusal must offer an authorized customer',
            );
            await page
              .getByRole('link', { name: 'Fabrication client', exact: true })
              .click();
            assert.ok(
              await page
                .getByRole('row')
                .filter({ hasText: 'CAD' })
                .isVisible(),
              'the selected customer must have an independent candidate budget',
            );
            await page
              .getByRole('row')
              .filter({ hasText: 'CAD' })
              .getByRole('link', { name: 'Fabrication client' })
              .click();
            assert.match(
              await page
                .locator('dl')
                .filter({ hasText: 'Net owed' })
                .innerText(),
              /100\.00/u,
              'unrelated settled invoices must not consume the selected account budget',
            );
          });
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'company directory counterparties respect the clerk company list',
  { timeout: 900000 },
  async (t) => {
    await withEphemeralPostgres(
      'directory-open-item-accounts',
      async ({ connection, pool }) => {
        const { authored, bindings } = accountFixture(true);
        const surface = NS + ':surface.legal_entity_list';
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          port: 0,
          compiledApplication: installableOpenItems(authored, bindings),
          tenantSlug: 'directory-accounts',
        });
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const south = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: south,
            relations: {},
            values: {
              [NS + ':field.legal_entity_code']: 'SOUTH',
              [NS + ':field.legal_entity_name']: 'South',
              [NS + ':field.legal_entity_is_default']: false,
              [NS + ':field.legal_entity_status']:
                NS + ':option.legal_entity_status_active',
            },
          });
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
          await issueFor(world, authored, COMPANY)('fee_note', '10');
          const run = () =>
            app.runtime.entry.run(manager, (view) =>
              app.runtime.queryGateway.invokeOpenItemDetail(
                view,
                openItemDetailQueryId(surface),
                COMPANY,
              ),
            );
          const { tenantId, environmentId } = app.runtime.identity;
          const principalId = await app.runtime.entry.run(
            manager,
            async (view) => view.principalId,
          );
          const scopeMembership = (company: string | null) =>
            pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL',
              [tenantId, environmentId, principalId, company],
            );
          assert.ok((await scopeMembership(COMPANY)).rowCount);
          const own = await run();
          assert.ok(
            own.kind === 'accounts' && own.accounts[0]?.net === '10.00',
            JSON.stringify(own),
          );
          const selected = new URL('/', app.baseUrl);
          selected.search = new URLSearchParams({
            surface,
            collectionCompany: COMPANY,
            account: south,
          }).toString();
          const withoutItem = await fetch(selected, manager);
          await scopeMembership(null);
          await issueFor(world, authored, south)('fee_note', '240');
          const global = await run();
          assert.ok(
            global.kind === 'accounts' &&
              global.accounts.some(
                (a) => a.partyTitle === 'South' && a.net === '240.00',
              ),
            JSON.stringify(global),
          );
          await scopeMembership(COMPANY);
          await t.test(
            'a restricted customer receives the same refusal with or without an open item',
            async () => {
              const withItem = await fetch(selected, manager);
              assert.deepEqual(
                [withoutItem.status, withItem.status],
                [404, 404],
                'the selected directory refusal must be independent of open items',
              );
              for (const reply of [withoutItem, withItem]) {
                assert.match(
                  await reply.text(),
                  /<p role="alert">View not available<\/p>/u,
                );
              }
            },
          );
          assert.deepEqual(
            await run(),
            { kind: 'unavailable' },
            'a clerk must not receive an account with a restricted directory counterparty',
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
