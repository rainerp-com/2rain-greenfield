// postgres-suite: postgres-476 (estimate 276 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  draftCustomerReceipt,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// BANK-RECONCILIATION-1 (review R2): the AI drafter's customer receipt
// selection through the real customization service, not a unit call with a
// hand-made list. A signed-in owner publishes a priced order with a customer
// bill; the provider then passes the readable list the Customize receipt
// form reads (DraftingOptions.receiptReadable), the scripted model (no key,
// no spend) is offered the bill as a receipt target, and the saved draft is
// the Customize form's receipt change: a receipt that posts to undeposited
// funds, which a bank deposit takes. Without the signed-in guided context
// the provider passes no list and the same selection is not drafted.
test('the provider offers the AI drafter the customer receipt the Customize form builds', async () => {
  await withStaffBrowser(
    async (f) => {
      const ns = 'northstar.app:';
      const bill = ns + 'entity.custom_customer_bill';
      const session = await planningSession(f);
      const { handle, visit, builder } = session;
      const order = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Dispatch orders',
          previewHeaderLink: ns + 'entity.party',
          previewHeaderLinkLabel: 'Customer',
          previewLink: ns + 'entity.item',
          previewLinkLabel: 'Product',
          previewLines: 'Entries',
          previewValue: 'Requested',
          previewType: 'exactDecimal',
          previewStock: 'demandAndTakeWithCost',
          previewStockLimit: 'Batch size',
          previewColumn1: 'Charge',
          previewFormat1: 'money',
          previewInvoice: 'Customer bill',
          previewInvoiceAmount: 'Charge',
          previewInvoicePrefix: 'CB',
        }),
        'priced order',
      );
      await planGrant(
        f,
        order.permissions,
      )(ns + 'permission.custom_customer_bill_read');
      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const intent = {
        target: bill,
        label: 'Deposit receipt',
        prefix: 'DR',
        applicationLabel: 'Deposit allocation',
      };
      const seen: Parameters<DraftingModel['next']>[0][] = [];
      let answers: { name: string; input: unknown }[] = [];
      const model: DraftingModel = {
        modelId: 'bank-receipt-provider',
        next(request) {
          seen.push(request);
          const answer = answers.shift();
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer
              ? [{ id: `r${String(seen.length)}`, ...answer }]
              : [],
          });
        },
      };
      const script = () => {
        seen.length = 0;
        answers = [
          {
            name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
          },
          {
            name: DRAFT_CUSTOMIZATION_TOOL,
            input: {
              kind: 'changeSet',
              selection: { kind: 'customerReceipt', ...intent },
            },
          },
        ];
      };
      const authoredPath = 'apps/web/release/app.authored.json';
      const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as {
        package: { packageId: string };
      };
      const port = (f.pool as unknown as { options: { port: number } }).options
        .port;
      const opened = await openCustomizationService({
        acknowledgement: readUnboundPermissionAcknowledgementFor(
          authoredPath,
          authored.package.packageId,
        ),
        firstPartyAuthored: authored,
        compiledApplication: readCompiledRelease(
          'apps/web/release/app.compiled',
        ),
        databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        draftingModel: () => Promise.resolve(model),
      });
      // Batch 245: with BUILDER-SUPPLIER-SELECTION-1's supplier choice also
      // offered, the selection is a union of variants; read the customer
      // receipt variant's targets.
      type Variant = {
        properties?: {
          kind?: { const?: string; enum?: string[] };
          target?: { enum?: string[] };
        };
      };
      const offered = () => {
        const selection = (
          seen[1]?.tools[0]?.inputSchema.properties as
            | Record<string, Variant & { anyOf?: Variant[]; oneOf?: Variant[] }>
            | undefined
        )?.selection;
        const variants =
          selection?.anyOf ??
          selection?.oneOf ??
          (selection ? [selection] : []);
        const receipt = variants.find(
          (variant) =>
            variant.properties?.kind?.const === 'customerReceipt' ||
            (variant.properties?.kind?.enum ?? []).includes('customerReceipt'),
        );
        return receipt?.properties?.target?.enum ?? [];
      };
      try {
        // Without the signed-in guided context: no list, no receipt.
        script();
        const bare = await entry.run({}, (view) =>
          opened.service.draftFromRequest(
            'Record customer payments that we deposit to the bank later',
            undefined,
            trustedContextForRequestRuntimeView(view),
          ),
        );
        assert.notEqual(
          bare.status,
          'drafted',
          'a receipt was drafted without the provider list',
        );
        assert.deepEqual(offered(), []);

        // With it: the bill is offered and the form's change is saved.
        script();
        const drafted = await entry.run({}, (view) =>
          opened.service.draftFromRequest(
            'Record customer payments that we deposit to the bank later',
            undefined,
            trustedContextForRequestRuntimeView(view),
            { view, queries: queryGateway },
          ),
        );
        assert.ok(
          offered().includes(bill),
          'the provider did not offer the readable customer bill: ' +
            JSON.stringify(offered()),
        );
        assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
        assert.ok(drafted.status === 'drafted');
        const saved = (
          await f.pool.query<{ channel: string; payload: string }>(
            `SELECT channel, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
            [f.realm.tenantId, f.realm.environmentId, drafted.patchId],
          )
        ).rows[0]!;
        assert.equal(saved.channel, 'conversationalAi');
        const parent = canonicalAuthoredProjection(
          (await session.active()).definition,
        ) as unknown as Record<string, unknown>;
        const form = draftCustomerReceipt(parent, intent.label, intent) as {
          patches: { kind: string; defaultRoleId?: string }[];
        } | null;
        assert.ok(form, 'the Customize form builds no receipt here');
        const payload = JSON.parse(saved.payload) as {
          patches: { kind: string; defaultRoleId?: string }[];
        };
        assert.deepEqual(
          payload.patches.map((p) => p.kind),
          form.patches.map((p) => p.kind),
          'the AI draft is not the Customize form receipt',
        );
        assert.equal(
          payload.patches.find((p) => p.kind === 'declareOpenItemPosting')
            ?.defaultRoleId,
          'northstar.ledger:role.undeposited_funds',
          'the drafted receipt does not wait in undeposited funds',
        );
      } finally {
        await opened.close();
      }
    },
    { drafts: true },
  );
});
