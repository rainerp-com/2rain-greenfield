// postgres-suite: postgres-194 (estimate 431 s)
/**
 * Use the signed-in Builder's document constructor and the Customize billing
 * chooser. Install their output as a test release with explicit permissions
 * and empty books. This exercises the operation gateway, not staff publishing.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  normalizeApplicationPackage,
  openItemLineSetDigest,
} from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  deriveLineStockIds,
  draftLinkedDocument,
  matchesLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/document-generation-draft.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { planPostingSetup } from '../../packages/customization/src/published-posting-requirements.js';
import { readPublishedStockBooksFacts } from '../../packages/postgres-provider/src/published-stock-books-facts.js';
import { previewStockBooksChoices } from '../../packages/postgres-provider/src/published-stock-books-choices.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { fulfillRequest } from '../helpers/builder-fulfillment.js';
import {
  enrolBuilderBooks,
  withReceiptBooks,
} from '../helpers/builder-stock-books.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { DOCGEN_BILL, docgenBillTypes } from '../helpers/docgen-fixture.js';
import {
  APPLICATION,
  APPLICATION_SOURCE,
  NOTE,
  RECEIPT,
  RECEIPT_ACCOUNT,
  declareApplication,
  declareItem,
  patches as receiptDefinitions,
  receipt,
} from '../helpers/open-item-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const funds = 'northstar.ledger:role.undeposited_funds';
const applicationInvoice = ns + 'relation.custom_receipt_application_invoice';
const revenue = 'northstar.ledger:role.revenue';
const receivable = 'northstar.ledger:role.receivable';
const party = ns + 'entity.party';
const source = 'custom_outgoing_requests';
const b = DOCGEN_BILL;

function application(valued: boolean, enrolled: boolean) {
  const request = preparePatchForRecording(
    CustomizationPatchSchema.parse(
      draftLinkedDocument(
        firstPartyAuthored,
        ns + 'entity.location',
        'Outgoing requests',
        'number',
        {
          linesLabel: 'Entries',
          valueLabel: 'Requested',
          columns: [
            { label: 'Unit rate', format: 'exactDecimal' },
            { label: 'Discount', format: 'money' },
            { label: 'Charge', format: 'money' },
          ],
          headerReference: { label: 'Customer', target: party },
          reference: { label: 'Product', target: ns + 'entity.item' },
          stock: valued ? 'demandAndTakeWithCost' : 'demandAndTake',
        },
      ),
    ),
  );
  // Only the invoice definition from the fixture. Link it to the same
  // counterparty type as the request, with a single revenue account.
  const invoice = preparePatchForRecording(
    CustomizationPatchSchema.parse({
      kind: 'changeSet',
      patches: [
        ...docgenBillTypes()
          .patches.slice(1, 6)
          .map((member) =>
            member.kind === 'addLink' ? { ...member, target: party } : member,
          ),
        {
          kind: 'declareOpenItemPosting',
          entity: b.invoice,
          defaultRoleId: revenue,
          allowedRoleIds: [revenue],
        },
      ],
    }),
  );
  const prepared = applyCustomizationPatches(
    firstPartyAuthored,
    [request, invoice],
    undefined,
    true,
  );
  assert.ok(
    prepared.status === 'applied',
    JSON.stringify(prepared.status === 'applied' ? null : prepared),
  );
  assert.ok(
    matchesLinkedDocument(firstPartyAuthored, request),
    'the reviewed combined choice must replay',
  );
  const targets = lineBillingTargets(
    normalizeApplicationPackage(prepared.authored),
  ).filter(
    (t) => t.source === ns + 'entity.' + source && t.document === b.invoice,
  );
  assert.deepEqual(
    targets.map((t) => t.amount),
    [
      ns + 'field.' + source + '_lines_discount',
      ns + 'field.' + source + '_lines_charge',
    ],
    'the chooser must offer both monetary fields',
  );
  // Both choices must bind their own field. Execute the second one.
  const choices = targets.map((choice) => {
    const { member } = draftLineBilling(
      targets,
      lineBillingKey(choice),
      'Bill charges',
    );
    assert.equal(member.source, choice.source);
    assert.ok(member.target.kind === 'bill');
    assert.equal(member.target.document, choice.document);
    assert.equal(member.target.counterparty, choice.customer);
    assert.deepEqual(member.target.currency, choice.currency);
    assert.deepEqual(
      member.target.lines,
      {
        kind: 'relation',
        relation: choice.lines,
        amount: choice.amount,
        // INVOICE-WORDS-1: and each line says its own text or its product.
        words: choice.words!.suggested,
      },
      'billing key selected the wrong amount',
    );
    return member;
  });
  const member = choices[1]!;
  // A second owner-defined credit-side item and an application linking
  // that receipt to the invoice. Do not introduce a combined Issue + Apply.
  const receiptConfig = preparePatchForRecording(
    CustomizationPatchSchema.parse({
      kind: 'changeSet',
      patches: [
        ...receiptDefinitions.slice(5, 11).map((member) => {
          if (member.kind !== 'addLink') return member;
          if (member.entity === RECEIPT) return { ...member, target: party };
          if ('target' in member && member.target === NOTE)
            return { ...member, target: b.invoice, label: 'Invoice' };
          return member;
        }),
        {
          ...declareItem('receipt', 'credit', {
            amountField: receipt('amount'),
          }),
          documentDateField: receipt('document_date'),
        },
        {
          kind: 'declareOpenItemPosting',
          entity: RECEIPT,
          defaultRoleId: funds,
          allowedRoleIds: [funds],
        },
        {
          ...declareApplication('receipt_application', 'receipt'),
          target: applicationInvoice,
        },
      ],
    }),
  );
  const configured = applyCustomizationPatches(
    firstPartyAuthored,
    [
      request,
      invoice,
      receiptConfig,
      preparePatchForRecording(CustomizationPatchSchema.parse(member)),
    ],
    undefined,
    true,
  );
  assert.ok(
    configured.status === 'applied',
    JSON.stringify(configured.status === 'applied' ? null : configured),
  );
  return rentalApplication(
    enrolled ? withReceiptBooks(configured.authored) : configured.authored,
    customPermissionBindings(configured.authored),
  );
}

test(
  'a Builder demand document issues stock, bills its chosen charge once and settles the invoice against a posted receipt',
  { timeout: 900_000 },
  billingTest(false),
);
test(
  'a Builder demand document freezes priced receipt cost independently of settlement and restores it on return',
  { timeout: 900_000 },
  billingTest(true),
);

test(
  'an enrolled Builder demand document reconciles stock cost with a settled invoice and full return',
  { timeout: 900_000 },
  billingTest(true, true),
);

test(
  'an account retirement during a confirmed stock return holds the journal',
  { timeout: 900_000 },
  billingTest(true, true, true),
);

type RouteStage = 'unset' | 'mapped' | 'issued' | 'returned';

/**
 * BUILDER-BOOKS-ROUTES-LIVE-1: the owner-built valued issue and return, as
 * the active release publishes them, planned against the company's stored
 * mapping. Run in the trusted company scope, in a transaction that always
 * rolls back. Routes belong to one release; another release never sees them.
 */
async function checkStockRoutes(
  pool: Pool,
  scope: string[],
  stage: RouteStage,
) {
  const stock = deriveLineStockIds(ns + 'entity.' + source + '_lines');
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      scope.slice(0, 2),
    );
    const { release, operations } = (
      await db.query<{ release: string; operations: unknown[] }>(
        `SELECT p.release_id AS release,
           north_star_internal.ledger_release_projection(p.release_id,
             'northstar.compiler:projection-family.operation-catalog')->'operations' AS operations
           FROM platform.active_release_pointers p
          WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
        scope.slice(0, 2),
      )
    ).rows[0]!;
    const read = await readPublishedStockBooksFacts(db, {
      companyId: COMPANY,
      releaseId: release,
    });
    assert.ok(read.kind === 'facts', JSON.stringify(read));
    // The stored accounts, found by their own codes, not through the read.
    const stored = new Map(
      (
        await db.query<{ role: string; id: string }>(
          `SELECT kind_role_id AS role,account_id AS id FROM platform.ledger_accounts
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND active
              AND kind_role_id IN ('northstar.ledger:role.inventory_asset',
                'northstar.ledger:role.accrued_liability','northstar.ledger:role.cost_of_sales')`,
          scope,
        )
      ).rows.map((row) => [row.role, row.id]),
    );
    const routeRows = (
      await db.query<{ op: string; release: string }>(
        `SELECT operation_id AS op,release_id AS release FROM platform.stock_document_routes
          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY operation_id`,
        scope,
      )
    ).rows;
    const enabled = {
      unset: [],
      mapped: [],
      issued: [stock.issueOperationId],
      returned: [stock.issueOperationId, stock.returnOperationId].sort(),
    }[stage];
    assert.deepEqual(
      routeRows,
      enabled.map((op) => ({ op, release })),
      stage + ': routes were not designated for this release only',
    );
    const plan = (
      operationId: string,
      catalogRelease = release,
      facts = read.facts,
    ) =>
      planPostingSetup({ releaseId: catalogRelease, operations }, facts, {
        companyId: COMPANY,
        operationId,
        currency: 'CAD',
      });
    for (const operationId of [
      stock.issueOperationId,
      stock.returnOperationId,
    ]) {
      const setup = plan(operationId);
      assert.ok(setup.kind === 'setup', JSON.stringify(setup));
      assert.equal(setup.binding, 'documentStock/v3');
      const routed = (enabled as string[]).includes(operationId);
      const want = stage === 'unset' ? 'missing' : 'ready';
      assert.deepEqual(
        setup.requirements.map((x) => [x.roleId, x.status, x.accountId]),
        setup.requirements.map((x) => [
          x.roleId,
          want,
          stage === 'unset' ? null : (stored.get(x.roleId) ?? 'absent'),
        ]),
        stage + ': ' + operationId + ' mapping differed from the stored roles',
      );
      assert.deepEqual(
        [setup.ready, setup.findings],
        [
          stage !== 'unset' && routed,
          routed
            ? []
            : [
                {
                  kind: 'routeNotEnabled',
                  establishedBy: 'stock_enable_document_books',
                },
              ],
        ],
        stage + ': ' + operationId + ' route readiness was wrong',
      );
    }
    assert.deepEqual(
      [...stored.keys()].sort(),
      stage === 'unset'
        ? []
        : [
            'northstar.ledger:role.accrued_liability',
            'northstar.ledger:role.cost_of_sales',
            'northstar.ledger:role.inventory_asset',
          ],
      stage + ': unexpected stored stock accounts',
    );
    // BUILDER-BOOKS-CHOICES-1: the owner's account choices for each slot the
    // published operation needs, against this company's own active accounts.
    const activeByRole = async (roleId: string) =>
      (
        await db.query<{ id: string; company: string; role: string }>(
          `SELECT account_id AS id,company_id AS company,kind_role_id AS role
             FROM platform.ledger_accounts
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND active AND kind_role_id=$4
            ORDER BY account_id`,
          [...scope, roleId],
        )
      ).rows;
    for (const operationId of [
      stock.issueOperationId,
      stock.returnOperationId,
    ]) {
      const choices = await previewStockBooksChoices(db, {
        companyId: COMPANY,
        releaseId: release,
        operationId,
      });
      assert.ok(choices.kind === 'preview', JSON.stringify(choices));
      assert.deepEqual(
        choices.slots.map((x) => x.slot),
        ['inventoryAsset', 'receiptClearing', 'costOfSales'],
        stage + ': choices did not follow the planned slots',
      );
      for (const slot of choices.slots) {
        const active = await activeByRole(slot.roleId);
        const offered = [
          ...slot.eligible,
          ...slot.blocked.map((b) => b.candidate),
        ];
        assert.ok(
          offered.every(
            (c) => c.companyId === COMPANY && c.roleId === slot.roleId,
          ),
          stage + ': a choice crossed company or role',
        );
        if (stage === 'unset') {
          // Nothing is mapped: every active account of the slot's role is
          // offered, and this company has none, so the slot is truthfully empty.
          assert.deepEqual(
            [
              slot.state,
              slot.accountId,
              offered.map((c) => c.accountId).sort(),
            ],
            [
              active.length ? 'choose' : 'noEligibleAccount',
              null,
              active.map((a) => a.id),
            ],
            stage +
              ': ' +
              slot.slot +
              ' choices differed from the active accounts',
          );
          assert.equal(
            slot.waitsFor,
            slot.slot === 'costOfSales' ? 'stock_enrol_company' : null,
            'cost of sales did not wait for enrolment',
          );
        } else {
          // The mapping fills the slot: it stays fixed and offers nothing.
          const mapped = stored.get(slot.roleId);
          assert.deepEqual(
            [
              slot.state,
              slot.accountId,
              offered,
              active.find((a) => a.id === mapped),
            ],
            [
              'fixed',
              mapped,
              [],
              { id: mapped, company: COMPANY, role: slot.roleId },
            ],
            stage +
              ': ' +
              slot.slot +
              ' did not stay fixed on its stored account',
          );
        }
      }
    }
    if (stage === 'unset') {
      // The enclosing transaction rolls back these candidates before the real
      // enrolment. Prove that the preview offers a choice and sets no default.
      const role = 'northstar.ledger:role.inventory_asset';
      const ids = [randomUUID(), randomUUID()];
      for (const [i, id] of [...ids, randomUUID()].entries()) {
        await db.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,$7,$5)',
          [...scope, id, 'Candidate ' + i, role, i < ids.length],
        );
      }
      const available = await previewStockBooksChoices(db, {
        companyId: COMPANY,
        releaseId: release,
        operationId: stock.issueOperationId,
      });
      assert.ok(available.kind === 'preview', JSON.stringify(available));
      const asset = available.slots.find((x) => x.slot === 'inventoryAsset');
      assert.ok(asset);
      assert.deepEqual(
        [
          asset.state,
          asset.accountId,
          asset.eligible.map((x) => x.accountId).sort(),
          asset.blocked,
        ],
        ['choose', null, [...ids].sort(), []],
        'the preview must offer both active assets and exclude the inactive one',
      );
      const stillUnmapped = await readPublishedStockBooksFacts(db, {
        companyId: COMPANY,
        releaseId: release,
      });
      assert.ok(stillUnmapped.kind === 'facts');
      assert.equal(stillUnmapped.facts.enrolment, null);
    }
    const notPosting = await previewStockBooksChoices(db, {
      companyId: COMPANY,
      releaseId: release,
      operationId: ns + 'operation.' + source + '_action_open',
    });
    assert.deepEqual(
      [notPosting.kind, notPosting.kind === 'unsupported' && notPosting.reason],
      ['unsupported', 'noStockOrDocumentBinding'],
      'an operation that posts no stock offered account choices',
    );
    if (stage !== 'returned') return;
    // Another release cannot borrow these routes: its own read finds none,
    // and this release's facts are stale for it.
    const elsewhere = randomUUID();
    const borrowed = await readPublishedStockBooksFacts(db, {
      companyId: COMPANY,
      releaseId: elsewhere,
    });
    assert.ok(borrowed.kind === 'facts');
    assert.deepEqual(
      borrowed.facts.enabledOperationIds,
      [],
      "another release read this release's routes",
    );
    for (const operationId of [
      stock.issueOperationId,
      stock.returnOperationId,
    ]) {
      const other = plan(operationId, elsewhere, borrowed.facts);
      const stale = plan(operationId, elsewhere);
      assert.deepEqual(
        [
          other.kind === 'setup' && other.ready,
          other.kind === 'setup' && other.findings.map((f) => f.kind),
          stale.kind === 'setup' && stale.ready,
          stale.kind === 'setup' && stale.findings.map((f) => f.kind),
        ],
        [false, ['routeNotEnabled'], false, ['staleMap', 'currencyUnverified']],
        'another release borrowed ' + operationId,
      );
    }
  } finally {
    await db.query('ROLLBACK').catch(() => undefined);
    db.release();
  }
}

function billingTest(valued: boolean, enrolled = false, race = false) {
  return async () => {
    const compiledApplication = application(valued, enrolled);
    await withEphemeralPostgres(
      'builder-line-billing',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'builder-line-billing',
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const scope = await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (v) => [v.tenantId, v.environmentId, COMPANY],
          );
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, role] of [
            ['1100', receivable],
            ['1050', funds],
            ['4000', revenue],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, role],
            );
          const invoke = async (...args: Parameters<typeof world.invoke>) => {
            const r = await world.invoke(...args);
            assert.equal(
              r.outcome,
              'succeeded',
              args[0] + ' ' + JSON.stringify(r),
            );
            return r;
          };
          const location = randomUUID();
          await invoke('location_create', {
            recordId: location,
            relations: {},
            values: {
              [ns + 'field.location_code']: 'MAIN',
              [ns + 'field.location_name']: 'Main',
              [ns + 'field.location_type']: ns + 'option.warehouse',
            },
          });
          const customer = randomUUID();
          await invoke('party_create', {
            recordId: customer,
            values: {
              [ns + 'field.party_number']: 'C-01',
              [ns + 'field.party_name']: 'Account A',
              [ns + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          const product = randomUUID();
          await invoke('item_create', {
            recordId: product,
            relations: {},
            values: {
              [ns + 'field.item_sku']: 'UNIT-1',
              [ns + 'field.item_name']: 'Sample',
              [ns + 'field.item_base_unit']: 'EA',
            },
          });
          const { recordId } = await world.create(
            source,
            { name: 'Order 1', currency: 'CAD' },
            { customer, location },
          );
          // The agreed charge differs both from units times rate and from the
          // second monetary column. Only the selected amount may reach the books.
          const { recordId: requestLine } = await world.create(
            source + '_lines',
            {
              line_number: '1',
              description: 'Batch A',
              requested: '6',
              unit_rate: '5.5',
              charge: '33.06',
              discount: '2.41',
            },
            { parent: recordId, product },
          );
          await invoke(source + '_action_open', {
            recordId,
            expectedRevision: 1,
          });
          // Only the plain enrolled run checks routes; the race case is unchanged.
          const routes = enrolled && !race;
          if (routes) await checkStockRoutes(pool, scope, 'unset');
          const books = enrolled
            ? await enrolBuilderBooks(pool, scope, race)
            : undefined;
          if (routes) await checkStockRoutes(pool, scope, 'mapped');
          const { assertFulfilled, returnStock } = await fulfillRequest(
            world,
            pool,
            scope,
            source,
            recordId,
            requestLine,
            product,
            location,
            valued,
            books,
          );
          if (race) {
            assert.equal(await returnStock(), undefined);
            return;
          }
          if (routes) await checkStockRoutes(pool, scope, 'issued');
          // Include every company entry, even one without lines. Offsetting
          // entries could leave the role totals unchanged.
          const entries = async () =>
            (
              await pool.query(
                `SELECT x.entry_id, x.record_id, x.reason_code, to_jsonb(l)::text AS line
               FROM platform.ledger_entries x
               LEFT JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
              WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
              ORDER BY x.entry_id,l.line_number`,
                scope,
              )
            ).rows;
          const initialEntries = await entries();
          assert.equal(
            initialEntries.length,
            enrolled ? 4 : 0,
            'unexpected entries before customer billing',
          );
          const generate = source + '_invoice_generate';
          const request = { recordId, expectedRevision: 2 };
          const key = { idempotencyKey: randomUUID() };
          const drafted = await invoke(generate, request, key);
          const result = drafted.capabilityResult as {
            documentId: string;
            drafted: number;
          };
          assert.equal(result.drafted, 1);
          const invoice = result.documentId;
          assert.ok(invoice);
          const table = (entity: string) =>
            'north_star_module.' + physicalNameFor('table', entity);
          const field = (name: string) =>
            physicalNameFor('column', b.field(name));
          const link = (id: string) =>
            physicalNameFor('column', id + '/target-record-id');
          const billLines = async () =>
            (
              await pool.query<{
                recordId: string;
                revision: number;
                parent: string;
                amount: string;
              }>(
                `SELECT record_id AS "recordId",revision::int, ${link(b.invoiceLinesParent)} AS parent,
           trim_scale(${field('invoice_lines_amount')})::text AS amount
        FROM ${table(b.invoiceLines)}
        WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
                scope,
              )
            ).rows;
          const rows = await billLines();
          assert.equal(rows.length, 1, 'expected one generated line');
          const line = rows[0]!;
          assert.equal(line.parent, invoice);
          assert.equal(
            line.amount,
            '33.06',
            'billing lost the selected charge',
          );
          const journals = async (document = invoice) =>
            (
              await pool.query(
                `SELECT x.currency_code AS currency, l.role_id AS role, l.side, l.amount::text AS amount
          FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3 AND x.record_id=$4
            AND x.reason_code='openItem.issue' AND x.entry_kind='posting' ORDER BY l.role_id`,
                [...scope, document],
              )
            ).rows;
          assert.deepEqual(await journals(), [], 'draft posted a journal');
          const headers = async () =>
            (
              await pool.query(
                `SELECT record_id AS id, revision::int, ${link(b.invoiceClient)} AS customer,
          ${field('invoice_currency')} AS currency, trim_scale(${field('invoice_total')})::text AS total,
          trim_scale(${field('invoice_applied')})::text AS applied, trim_scale(${field('invoice_balance')})::text AS balance
         FROM ${table(b.invoice)}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
                scope,
              )
            ).rows;
          const before = await headers();
          assert.equal(before.length, 1, 'expected one generated invoice');
          assert.equal(before[0].id, invoice);
          assert.equal(before[0].customer, customer);
          assert.equal(before[0].currency, 'CAD');
          const checkDraft = async () => {
            assert.deepEqual(await billLines(), rows);
            assert.deepEqual(await headers(), before);
            assert.deepEqual(
              await entries(),
              initialEntries,
              'draft changed the books',
            );
          };
          await checkDraft();
          await invoke(generate, request, key);
          await checkDraft();
          await assert.rejects(
            () => invoke(generate, request),
            /Nothing new to bill/u,
          );
          await checkDraft();
          const {
            rows: [today],
          } = await pool.query(
            'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
            [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
          );
          const update = await invoke('custom_invoice_update', {
            recordId: invoice,
            expectedRevision: before[0].revision,
            patch: { [b.field('invoice_document_date')]: today.day },
          });
          const issue = 'custom_invoice_action_issue';
          const preview = await previewPosting(pool, world, issue, invoice);
          const confirmation = {
            recordId: invoice,
            expectedRevision: update.readBack!.revision,
            arguments: {
              total: '33.06',
              postingDigest: preview.postingDigest,
              lineSetDigest: openItemLineSetDigest([
                { recordId: line.recordId, revision: line.revision },
              ]),
            },
          };
          const issueKey = { idempotencyKey: randomUUID() };
          await invoke(issue, confirmation, issueKey);
          assert.deepEqual(
            await journals(),
            [
              { currency: 'CAD', role: receivable, side: 'D', amount: '3306' },
              { currency: 'CAD', role: revenue, side: 'C', amount: '3306' },
            ],
            'invoice and journal disagree or were repeated',
          );
          const issued = await headers();
          assert.equal(issued.length, 1);
          assert.equal(issued[0].total, '33.06');
          assert.equal(issued[0].balance, '33.06');
          assert.deepEqual(await billLines(), rows);
          const issuedLedger = await entries();
          await invoke(issue, confirmation, issueKey);
          assert.deepEqual(
            await entries(),
            issuedLedger,
            'invoice retry changed the books',
          );
          assert.deepEqual(await headers(), issued);
          assert.deepEqual(await billLines(), rows);
          const checkPayment = async (
            id: string,
            account: string,
            settled: boolean,
          ) => {
            const credits = (
              await pool.query(
                `SELECT record_id AS id, ${link(RECEIPT_ACCOUNT)} AS customer, ${field('receipt_currency')} AS currency,
               trim_scale(${field('receipt_amount')})::text AS amount,
               trim_scale(${field('receipt_total')})::text AS total,
               trim_scale(${field('receipt_applied')})::text AS applied,
               trim_scale(${field('receipt_balance')})::text AS balance
               FROM ${table(RECEIPT)}
               WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4 AND archived_at IS NULL`,
                [...scope, id],
              )
            ).rows;
            assert.deepEqual(credits, [
              {
                id,
                customer: account,
                currency: 'CAD',
                amount: '33.06',
                total: '33.06',
                applied: settled ? '33.06' : '0',
                balance: settled ? '0' : '33.06',
              },
            ]);
            return credits;
          };
          const collect = async (account: string) => {
            const payment = await world.create(
              'custom_receipt',
              {
                name: 'Transfer',
                currency: 'CAD',
                amount: '33.06',
                document_date: today.day,
              },
              { account },
            );
            const operation = 'custom_receipt_action_issue';
            const posting = await previewPosting(
              pool,
              world,
              operation,
              payment.recordId,
            );
            const input = {
              recordId: payment.recordId,
              expectedRevision: payment.revision,
              arguments: {
                total: '33.06',
                postingDigest: posting.postingDigest,
              },
            };
            const key = { idempotencyKey: randomUUID() };
            await invoke(operation, input, key);
            assert.deepEqual(await journals(payment.recordId), [
              { role: receivable, side: 'C', amount: '3306', currency: 'CAD' },
              { role: funds, side: 'D', amount: '3306', currency: 'CAD' },
            ]);
            const received = await checkPayment(
              payment.recordId,
              account,
              false,
            );
            const receivedLedger = await entries();
            await invoke(operation, input, key);
            assert.deepEqual(
              await entries(),
              receivedLedger,
              'receipt retry changed the books',
            );
            assert.deepEqual(
              await checkPayment(payment.recordId, account, false),
              received,
            );
            return payment.recordId;
          };
          const apply = 'custom_receipt_application_create';
          const allocation = (from: string, amount: string) => ({
            recordId: from,
            expectedRevision: 2,
            arguments: {
              lines: [{ applicationId: randomUUID(), target: invoice, amount }],
            },
          });
          const allocations = async () =>
            (
              await pool.query(
                `SELECT record_id AS id, ${link(APPLICATION_SOURCE)} AS source, ${link(applicationInvoice)} AS target,
              trim_scale(${field('receipt_application_amount')})::text AS amount
            FROM ${table(APPLICATION)}
            WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL`,
                scope,
              )
            ).rows;
          const wrongParty = randomUUID();
          await invoke('party_create', {
            recordId: wrongParty,
            values: {
              [ns + 'field.party_number']: 'C-02',
              [ns + 'field.party_name']: 'Account B',
              [ns + 'field.party_contact_summary']: 'Different customer',
            },
          });
          const other = await collect(wrongParty);
          const receiptLegs = async (reason: string) =>
            (
              await pool.query<{
                account: string;
                role: string;
                side: string;
                amount: string;
                currency: string;
              }>(
                `SELECT l.account_id AS account,l.role_id AS role,l.side,l.amount::text AS amount,l.currency_code AS currency
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3 AND x.record_id=$4
                AND x.reason_code=$5 AND x.entry_kind='posting' ORDER BY l.role_id`,
                [...scope, other, reason],
              )
            ).rows;
          const original = await receiptLegs('openItem.issue');
          assert.equal(original.length, 2);
          const beforeMismatch = await entries();
          await assert.rejects(
            () => invoke(apply, allocation(other, '33.06')),
            /openItem\.counterpartyMismatch/u,
          );
          assert.deepEqual(
            await entries(),
            beforeMismatch,
            'wrong customer changed the books',
          );
          await invoke('custom_receipt_action_void', {
            recordId: other,
            expectedRevision: 2,
            arguments: {},
          });
          assert.deepEqual(
            await receiptLegs('openItem.void'),
            original.map((leg) => ({
              ...leg,
              side: leg.side === 'C' ? 'D' : 'C',
            })),
            'void did not mirror the wrong-party receipt',
          );
          const payment = await collect(customer);
          const posted = await entries();
          assert.equal(
            new Set(posted.map((row) => row.entry_id)).size,
            enrolled ? 6 : 4,
            'expected invoice, two receipts and one void in addition to the stock journals',
          );
          await assert.rejects(
            () => invoke(apply, allocation(payment, '33.07')),
            /openItem\.exceedsBalance/u,
          );
          assert.deepEqual(
            await allocations(),
            [],
            'refused applications were stored',
          );
          assert.deepEqual(
            await headers(),
            issued,
            'refused application changed the invoice',
          );
          assert.deepEqual(
            await entries(),
            posted,
            'overpayment changed the books',
          );
          const pay = allocation(payment, '33.06');
          const applyKey = { idempotencyKey: randomUUID() };
          await invoke(apply, pay, applyKey);
          const checkSettlement = async (stockMirror?: string) => {
            const current = await entries();
            // Only the verified stock return can add lines after settlement.
            if (stockMirror)
              assert.equal(
                current.filter((row) => row.entry_id === stockMirror).length,
                2,
              );
            assert.deepEqual(
              current.filter((row) => row.entry_id !== stockMirror),
              posted,
              'application or replay changed the books',
            );
            const applied = await allocations();
            assert.deepEqual(
              applied,
              [
                {
                  id: pay.arguments.lines[0]!.applicationId,
                  source: payment,
                  target: invoice,
                  amount: '33.06',
                },
              ],
              'expected one live application against the selected invoice',
            );
            const settled = await headers();
            assert.equal(settled.length, 1);
            assert.equal(settled[0].balance, '0');
            assert.equal(settled[0].applied, '33.06');
            assert.equal(settled[0].id, invoice);
            assert.equal(settled[0].customer, customer);
            assert.equal(settled[0].currency, 'CAD');
            assert.equal(settled[0].total, '33.06');
            assert.deepEqual(await billLines(), rows);
            const credits = await checkPayment(payment, customer, true);
            return { applied, settled, credits };
          };
          const first = await checkSettlement();
          await invoke(apply, pay, applyKey);
          assert.deepEqual(
            await checkSettlement(),
            first,
            'replay changed settlement',
          );
          // Reconcile the entire company in minor units, including the
          // mistaken receipt and its void. Applying a receipt posts no money.
          const balances = (
            await pool.query(
              `SELECT role_id AS role,currency_code AS currency,
             sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS net
             FROM platform.ledger_lines
             WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3
             GROUP BY role_id,currency_code ORDER BY role_id`,
              scope,
            )
          ).rows;
          assert.deepEqual(
            balances,
            [
              ...(books?.expected ?? []),
              { role: receivable, currency: 'CAD', net: '0' },
              { role: revenue, currency: 'CAD', net: '-3306' },
              { role: funds, currency: 'CAD', net: '3306' },
            ],
            'customer balance and company books did not reconcile',
          );
          await assertFulfilled();
          // Issue settles the demand while the request is open. Closing the
          // request later must neither take more stock nor change payment.
          await invoke(source + '_action_close', {
            recordId,
            expectedRevision: 2,
          });
          await assertFulfilled();
          await checkSettlement();
          if (valued) {
            const stockMirror = await returnStock();
            assert.equal(Boolean(stockMirror), enrolled);
            if (routes) await checkStockRoutes(pool, scope, 'returned');
            assert.deepEqual(
              await checkSettlement(stockMirror),
              first,
              'return changed customer settlement',
            );
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  };
}
