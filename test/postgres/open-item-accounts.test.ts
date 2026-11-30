// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { escapeIdentifier } from 'pg';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { openItemDetailQueryId } from '../../packages/canonical-model/src/open-item-detail.js';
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

test(
  'live declared accounts and their item drill-through',
  { timeout: 900000 },
  async (t) => {
    const load = PostgresRequestRuntimeViewService.prototype.load;
    t.mock.method(
      PostgresRequestRuntimeViewService.prototype,
      'load',
      async function (
        this: PostgresRequestRuntimeViewService,
        context: Parameters<typeof load>[0],
      ) {
        try {
          return await load.call(this, context);
        } catch (error) {
          t.diagnostic(error instanceof Error ? error.message : String(error));
          throw error;
        }
      },
    );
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
          const world = worldOver(app.runtime, String(connection.database));
          const { tenantId, environmentId } = app.runtime.identity;
          const queryId = openItemDetailQueryId(balanceSurface);
          const run = (company = String(COMPANY)) =>
            app.runtime.entry.run(manager, (view) =>
              app.runtime.queryGateway.invokeOpenItemDetail(
                view,
                queryId,
                company,
              ),
            );
          const south = randomUUID();
          const other = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
              [NS + ':field.legal_entity_code']: 'SOUTH',
              [NS + ':field.legal_entity_name']: 'South',
              [NS + ':field.legal_entity_is_default']: false,
              [NS + ':field.legal_entity_status']:
                NS + ':option.legal_entity_status_active',
            },
          });
          assert.equal(other.outcome, 'succeeded');
          // These offsets differ by exactly 24 hours, irrespective of the runner clock.
          for (const [company, zone] of [
            [COMPANY, 'Etc/GMT+12'],
            [south, 'Pacific/Fiji'],
          ])
            await pool.query(
              "SELECT north_star_internal.business_calendar_put($1,$2,$3,'-infinity',$4,'00:00',1::smallint,1::smallint)",
              [tenantId, environmentId, company, zone],
            );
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
          const issue = async (
            local: string,
            amount: string,
            date?: string,
            currency = 'CAD',
            issueNow = true,
          ) => {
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
              legalEntityId: COMPANY,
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
            const issued = await world.invoke(
              'custom_' + local + '_action_issue',
              {
                recordId: id,
                expectedRevision: head.revision,
                arguments: {
                  total: amount,
                  ...(decl.lines && {
                    lineSetDigest: openItemLineSetDigest(lines),
                  }),
                },
              },
            );
            assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
            return id;
          };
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
                arguments: { lines: [{ applicationId, target, amount }] },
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
              const url = new URL('/', app.baseUrl);
              url.searchParams.set('surface', balanceSurface);
              url.searchParams.set('collectionCompany', COMPANY);
              const browser = await chromium.launch(
                existsSync('/usr/bin/google-chrome')
                  ? { channel: 'chrome' }
                  : {},
              );
              try {
                const context = await browser.newContext({
                  javaScriptEnabled: false,
                  viewport: { width: 390, height: 844 },
                });
                await context.addCookies([
                  {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                  },
                ]);
                const page = await context.newPage();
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
              } finally {
                await browser.close();
              }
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
            'two companies share customer and item IDs but use their own residual and calendar',
            async () => {
              // Explicitly copy a valid issued record into a second company under the
              // same primary-key suffix. OPEN-ITEM's write gateway refuses ambiguous owners.
              const rel = table(NOTE);
              const columns = (
                await pool.query<{ attname: string }>(
                  `SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum`,
                  [rel],
                )
              ).rows.map((c) => c.attname);
              const copy = columns.map((c) =>
                c === 'legal_entity_id' ? '$1::uuid' : escapeIdentifier(c),
              );
              await pool.query(
                `INSERT INTO ${rel} (${columns.map(escapeIdentifier)}) SELECT ${copy} FROM ${rel} WHERE legal_entity_id=$2 AND record_id=$3`,
                [south, COMPANY, repair],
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
              assert.equal(b.overdue, '240.00');
            },
          );
          await t.test(
            'a hidden credit withholds the account without exposing its existence',
            async () => {
              const permission = reportColumnPermission(receipt('balance'));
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
