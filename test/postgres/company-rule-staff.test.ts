// postgres-suite: postgres-1 (estimate 170 s)
/**
 * COMPANY-RULES-1 slice 2 on the staff server: a customer whose rule our setup
 * put in before their sign-in was opened. The signed-in owner presses Returned
 * on the pages of the real server, reads what the rule asks for, and says yes:
 * at 250 hours nothing is added, at 251 the loader is in service and one charge
 * of 150.00 is made, which their own button bills.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { cleaningRule, RETURNED_OP } from '../helpers/company-rule-fixture.js';
import { COLLECT_OP, customerAChanges } from '../helpers/company-rule-world.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';

/** Every change by our own setup: the installer's service and its login. */
async function setUp(
  installed: {
    readonly compiled: unknown;
    readonly databaseUrl: (user: string) => string;
  },
  changes: readonly unknown[],
) {
  const authoredPath = 'apps/web/release/app.authored.json';
  const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
    string,
    unknown
  > & { package: { packageId: string } };
  const customize = await openCustomizationService({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      authored.package.packageId,
    ),
    firstPartyAuthored: authored,
    compiledApplication: installed.compiled,
    databaseUrl: installed.databaseUrl('postgres'),
    tenantSlug: 'staff-browser',
    migrationsDirectory: 'db/migrations',
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
  try {
    for (const change of changes) {
      const draft = await customize.service.draft(change, 'visualBuilder');
      assert.ok(draft.status === 'drafted', JSON.stringify(draft));
      await customize.service.approve(draft.patchId);
      await customize.service.activate(draft.patchId);
    }
  } finally {
    await customize.close();
  }
}

test(
  'on the staff server a signed-in owner presses an action with a rule: nothing at 250 hours, the loader in service and one billed charge of 150.00 at 251',
  { timeout: 1_200_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const handle = await ownerSession(f);
        const visit = transport(f, handle);
        const { create, invoke } = await staffStockCommands(f, handle);
        const { entry, queryGateway } = await staffDocumentGateway(f, handle);
        const read = async (local: string, recordId: string) => {
          const { records } = await entry.run({}, (view) =>
            queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `northstar.app:query.${local}_get`,
              arguments: {
                recordId,
                [`northstar.app:parameter.${local}_get_legal_entity_scope`]:
                  f.company,
              },
            }),
          );
          assert.ok(records[0], `no ${local}`);
          return records[0];
        };
        const stage = async (local: string, recordId: string) =>
          String(
            (await read(local, recordId)).values[
              `northstar.app:derived_state_field.machine.${local}`
            ],
          ).slice(`northstar.app:state.${local}_`.length);
        const client = randomUUID();
        await invoke('custom_client_create', {
          recordId: client,
          relations: {},
          values: { 'northstar.app:field.custom_client_name': 'Acme' },
        });
        const press = async (hours: string) => {
          const loader = await create('custom_loader', {
            name: `Loader ${hours}`,
          });
          const hire = await create(
            'custom_hire',
            {
              name: `Hire ${hours}`,
              hours_used: hours,
              charge_quantity: '1',
              cleaning_price: '150',
              returned_on: '2026-12-23',
              currency: 'CAD',
            },
            { loader, client },
          );
          const path = `/?${new URLSearchParams({
            surface: 'northstar.app:surface.custom_hire_detail',
            record: hire,
            'northstar.app:parameter.custom_hire_get_legal_entity_scope':
              f.company,
          }).toString()}`;
          const shown = await visit(
            path,
            new URLSearchParams({
              _csrf: csrf(handle),
              operationId: RETURNED_OP,
              recordId: hire,
              expectedRevision: '1',
              idempotencyKey: randomUUID(),
            }),
          );
          assert.equal(shown.status, 200, shown.html);
          const yes = new URLSearchParams(
            Array.from(
              shown.html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
              (m): [string, string] => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
            ),
          );
          yes.set('_csrf', csrf(handle));
          assert.ok(yes.get('confirmationGrant'), 'no yes is offered');
          assert.equal(await stage('custom_hire', hire), 'out');
          const done = await visit(path, yes);
          assert.ok(done.status < 400, done.html);
          assert.equal(await stage('custom_hire', hire), 'returned');
          const charges = (
            await f.pool.query<{ id: string }>(
              `SELECT target_record_id::text AS id FROM platform.docgen_raised_records
                WHERE source_record_id=$1 AND released_at IS NULL`,
              [hire],
            )
          ).rows.map(({ id }) => id);
          return {
            loader,
            charges,
            text: shown.html.replaceAll(/<[^>]+>/gu, ' '),
          };
        };

        const at250 = await press('250');
        assert.match(
          at250.text,
          /Cleaning rule \(Hours used 250\): nothing to add\./u,
        );
        assert.deepEqual(at250.charges, []);
        assert.equal(await stage('custom_loader', at250.loader), 'ready');

        const at251 = await press('251');
        assert.match(
          at251.text,
          /Cleaning rule \(Hours used 251\): asks for “Needs service” and “Raise cleaning charge”\./u,
        );
        assert.match(at251.text, /150\.00/u);
        assert.equal(at251.charges.length, 1);
        assert.equal(await stage('custom_loader', at251.loader), 'in_service');
        const charge = await read('custom_extra_charge', at251.charges[0]!);
        assert.equal(
          charge.values['northstar.app:field.custom_extra_charge_price'],
          '150.00',
        );
        const invoice = await create(
          'custom_invoice',
          {
            name: 'December',
            currency: 'CAD',
            period_from: '2026-12-01',
            period_to: '2026-12-31',
          },
          { client },
        );
        await invoke(COLLECT_OP.split('operation.')[1]!, {
          recordId: invoice,
          expectedRevision: 1,
        });
        const total = await f.pool.query<{ records: string }>(
          `SELECT count(*)::text AS records FROM platform.trust_business_change_documents
            WHERE record_id=$1 AND changes::text LIKE '%docgen_collected_lines%'`,
          [invoice],
        );
        assert.equal(total.rows[0]!.records, '1', 'the charge was not billed');
      },
      {
        drafts: true,
        afterInstall: (at) =>
          setUp(at, [...customerAChanges(), cleaningRule()]),
      },
    );
  },
);
