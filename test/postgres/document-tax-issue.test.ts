// postgres-suite: postgres-commercial
/**
 * TAX-2 slice 2 through the REAL open-item executor on PostgreSQL: the
 * open-item fixture's fee note and credit note declare tax with the
 * declareDocumentTax Customize member, and issue assesses each from its
 * STORED lines, company, dates and currency (docs/design-notes/TAX-2.md).
 * Two installs: receivable (a rental or distributor invoice and its credit
 * note: output tax) and payable (a purchase bill: input tax, recoverable).
 * Two companies of one tenant; company B is registered federally only.
 * Fee notes and credit notes are a test case: nothing here is code under
 * packages/.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';

import { escapeIdentifier, type Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/purchase-order-approval-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  CREDIT,
  CREDIT_ACCOUNT,
  CREDIT_LINES,
  CREDIT_LINES_PARENT,
  NOTE,
  NOTE_ACCOUNT,
  NOTE_LINES,
  NOTE_LINES_PARENT,
  credit,
  creditLine,
  line,
  note,
  openItemApplication,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const GST = 'ca.gst';
const PST = 'ca-bc.pst';
const outcome = (promise: Promise<{ outcome: string }>) =>
  promise.then(
    (result) =>
      result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );
const canonical = (value: string) =>
  value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;

interface StoragePlan {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns: readonly {
      readonly canonicalFieldId: string;
      readonly physicalName: string;
    }[];
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
}

for (const direction of ['receivable', 'payable'] as const)
  test(
    `TAX-2 s2: issue assesses document tax through the open-item core (${direction})`,
    { timeout: 1_800_000 },
    async (t) => {
      await withEphemeralPostgres(
        `document-tax-${direction}`,
        async ({ connection, pool }) => {
          const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
          const tenantSlug = `document-tax-${direction}`;
          const runtime = await createComposedApplicationRuntime({
            capabilityOperationExecutorFactories: [
              INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
              RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
              PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY,
              ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: openItemApplication({ tax: direction }),
            databaseUrl,
            inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory,
            providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
          });
          try {
            await run(
              t,
              direction,
              runtime,
              pool,
              databaseUrl,
              tenantSlug,
              String(connection.database),
            );
          } finally {
            await runtime.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    },
  );

async function run(
  t: TestContext,
  direction: 'receivable' | 'payable',
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  pool: Pool,
  databaseUrl: string,
  tenantSlug: string,
  databaseName: string,
) {
  const world = worldOver(runtime, databaseName, databaseUrl, tenantSlug);
  const { tenant, environment } = (
    await pool.query<{ tenant: string; environment: string }>(
      `SELECT p.tenant_id AS tenant, p.environment_id AS environment
         FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
        WHERE tn.slug = $1`,
      [tenantSlug],
    )
  ).rows[0]!;
  const plan = (
    await pool.query<{ plan: StoragePlan }>(
      `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
           AND blob.artifact_kind = 'projectionChunk'
        WHERE (p.tenant_id, p.environment_id) = ($1,$2)
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
      [tenant, environment],
    )
  ).rows[0]!.plan;
  const physical = (entityId: string) => {
    const entity = plan.entities.find((entry) => entry.entityId === entityId)!;
    return {
      table: `north_star_module.${escapeIdentifier(entity.physicalTableName)}`,
      column: (fieldId: string) =>
        escapeIdentifier(
          entity.columns.find((entry) => entry.canonicalFieldId === fieldId)!
            .physicalName,
        ),
      relation: (relationId: string) =>
        escapeIdentifier(
          plan.relations.find((entry) => entry.relationId === relationId)!
            .relationColumn.physicalName,
        ),
    };
  };
  type Kind = 'fee_note' | 'credit_note';
  const stored = async (kind: Kind, recordId: string) => {
    const f = kind === 'fee_note' ? note : credit;
    const p = physical(kind === 'fee_note' ? NOTE : CREDIT);
    const row = (
      await pool.query<Record<string, string | null>>(
        `SELECT revision::text AS revision, ${p.column(f('subtotal'))}::text AS subtotal,
                ${p.column(f('tax'))}::text AS tax, ${p.column(f('total'))}::text AS total,
                ${p.column(f('balance'))}::text AS balance,
                ${p.column(`${NS}derived_state_field.machine.custom_${kind}`)} AS state
           FROM ${p.table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
        [tenant, environment, recordId],
      )
    ).rows[0]!;
    return {
      revision: Number(row.revision),
      figures: [row.subtotal, row.tax, row.total, row.balance],
      state: String(row.state).replace(`${NS}state.custom_${kind}_`, ''),
    };
  };
  const liveLines = async (recordId: string, kind: Kind) => {
    const p = physical(kind === 'fee_note' ? NOTE_LINES : CREDIT_LINES);
    const parent =
      kind === 'fee_note' ? NOTE_LINES_PARENT : CREDIT_LINES_PARENT;
    return (
      await pool.query<{ recordId: string; revision: number }>(
        `SELECT record_id::text AS "recordId", revision::int AS revision FROM ${p.table}
          WHERE (tenant_id, environment_id) = ($1,$2) AND ${p.relation(parent)} = $3
            AND archived_at IS NULL`,
        [tenant, environment, recordId],
      )
    ).rows;
  };
  /** The stored assessment, read by the owner (the evidence itself). */
  const assessment = async (entityId: string, recordId: string) => {
    const head = (
      await pool.query<{
        assessment_id: string;
        company_id: string;
        direction: string;
        effect: string;
        currency_code: string;
        tax_point: string;
        tax_total: string;
        withdrawn: boolean;
      }>(
        `SELECT a.assessment_id::text, a.company_id::text, a.direction, a.effect, a.currency_code,
                a.tax_point::text, a.tax_total::text,
                EXISTS (SELECT FROM platform.document_tax_withdrawals w
                  WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)) AS withdrawn
           FROM platform.document_tax_assessments a
          WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) = ($1,$2,$3,$4)`,
        [tenant, environment, entityId, recordId],
      )
    ).rows[0];
    if (!head) return undefined;
    const components = (
      await pool.query<{
        component_id: string;
        tax: string;
        recoverable: string;
      }>(
        `SELECT component_id, tax::text, recoverable::text FROM platform.document_tax_component_totals
          WHERE (tenant_id, environment_id, assessment_id) = ($1,$2,$3) ORDER BY component_id`,
        [tenant, environment, head.assessment_id],
      )
    ).rows;
    return { ...head, components };
  };

  // The catalog and the registrations, written by the owner through s1's setter.
  const issuer = randomUUID();
  const receipt = async (action: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
      [tenant, environment, id, issuer, action],
    );
    return id;
  };
  const component = (
    componentId: string,
    jurisdictionId: string,
    ratePercent: string,
    recoverablePercent: string,
  ) => ({
    componentId,
    jurisdictionId,
    label: componentId,
    ratePercent,
    recoverablePercent,
  });
  for (const [code, components] of [
    [
      'TEST-GST-PST',
      [component(GST, 'ca', '5', '100'), component(PST, 'ca-bc', '7', '0')],
    ],
    ['TEST-GST', [component(GST, 'ca', '5', '100')]],
  ] as const)
    await pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      tenant,
      environment,
      JSON.stringify({
        code,
        label: `${code} (fixture)`,
        active: true,
        version: { effectiveFrom: '2026-01-01', components },
      }),
      await receipt('putCode'),
    ]);
  const companyB = randomUUID();
  const created = await world.invoke('legal_entity_create', {
    recordId: companyB,
    relations: {},
    values: {
      [`${NS}field.legal_entity_name`]: 'Second company',
      [`${NS}field.legal_entity_code`]: 'TAXB',
      [`${NS}field.legal_entity_is_default`]: false,
      [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
    },
  });
  assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
  for (const [company, jurisdiction] of [
    [COMPANY, 'ca'],
    [COMPANY, 'ca-bc'],
    [companyB, 'ca'],
  ] as const)
    await pool.query(
      `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
         registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,'RT-0001','2026-01-01',$5)`,
      [
        tenant,
        environment,
        company,
        jurisdiction,
        await receipt('putRegistration'),
      ],
    );
  const party = await world.invoke('custom_account_create', {
    recordId: randomUUID(),
    relations: {},
    values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
  });
  assert.equal(party.outcome, 'succeeded', JSON.stringify(party));
  const account = party.readBack!.recordId;

  let lineNumber = 0;
  interface DraftLine {
    readonly amount: string;
    readonly code: string;
    readonly reason?: string;
    readonly exempt?: string;
  }
  const draftNote = async (
    lines: readonly DraftLine[],
    company: string = COMPANY,
  ) => {
    const result = await world.invoke('custom_fee_note_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [note('name')]: 'Visit',
        [note('currency')]: 'CAD',
        [note('document_date')]: '2026-03-15',
      },
      relations: { [NOTE_ACCOUNT]: account },
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    const id = result.readBack!.recordId;
    for (const entry of lines) {
      const added = await world.invoke('custom_fee_note_lines_create', {
        recordId: randomUUID(),
        legalEntityId: company,
        values: {
          [line('line_number')]: String(++lineNumber),
          [line('item')]: 'Service',
          [line('amount')]: canonical(entry.amount),
          [line('tax_code')]: entry.code,
          ...(entry.reason ? { [line('exemption_reason')]: entry.reason } : {}),
          ...(entry.exempt
            ? { [line('exempt_components')]: entry.exempt }
            : {}),
        },
        relations: { [NOTE_LINES_PARENT]: id },
      });
      assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
    }
    return id;
  };
  const issue = async (kind: Kind, recordId: string, total: string) =>
    outcome(
      world.invoke(`custom_${kind}_action_issue`, {
        recordId,
        expectedRevision: (await stored(kind, recordId)).revision,
        arguments: {
          total,
          lineSetDigest: openItemLineSetDigest(await liveLines(recordId, kind)),
        },
      }),
    );
  const twoLines = (code = 'TEST-GST-PST'): DraftLine[] => [
    { amount: '10.10', code },
    { amount: '10.10', code },
  ];

  if (direction === 'payable') {
    await t.test(
      'a purchase bill freezes its grand total and keeps the recoverable input tax',
      async () => {
        const bill = await draftNote(twoLines());
        assert.equal(await issue('fee_note', bill, '22.62'), 'succeeded');
        assert.deepEqual(
          (await stored('fee_note', bill)).figures,
          ['20.20', '2.42', '22.62', '22.62'],
          'the bill did not freeze subtotal, tax and grand total',
        );
        const evidence = await assessment(NOTE, bill);
        assert.equal(
          evidence?.direction,
          'input',
          'a payable item assessed as output tax',
        );
        assert.deepEqual(
          evidence?.components.map((c) => [
            c.component_id,
            c.tax,
            c.recoverable,
          ]),
          [
            // Ordered by component ID: 'ca-bc.pst' sorts before 'ca.gst'.
            [PST, '1.41', '0.00'],
            [GST, '1.01', '1.01'],
          ],
          'the recoverable share of input tax differs',
        );
        // Company B is not registered in ca-bc: it bears PST and charges
        // nothing, so input tax is still assessed (and recovers only GST).
        const other = await draftNote(twoLines(), companyB);
        assert.equal(await issue('fee_note', other, '22.62'), 'succeeded');
        assert.equal(
          (await assessment(NOTE, other))?.company_id,
          companyB,
          'the assessment did not take the stored company',
        );
      },
    );
    return;
  }

  await t.test(
    'an invoice freezes subtotal, tax and grand total from its stored lines',
    async () => {
      const invoice = await draftNote(twoLines());
      // The previewed figure is the grand total: the subtotal alone refuses.
      assert.match(
        await issue('fee_note', invoice, '20.20'),
        /openItem\.totalChanged/u,
        'an issue froze a total that leaves the tax out',
      );
      assert.equal(await issue('fee_note', invoice, '22.62'), 'succeeded');
      const issued = await stored('fee_note', invoice);
      assert.deepEqual(
        issued.figures,
        ['20.20', '2.42', '22.62', '22.62'],
        'the invoice did not freeze subtotal, tax and grand total',
      );
      assert.equal(issued.state, 'open');
      const evidence = await assessment(NOTE, invoice);
      assert.deepEqual(
        [
          evidence?.direction,
          evidence?.effect,
          evidence?.currency_code,
          evidence?.tax_point,
          evidence?.company_id,
        ],
        ['output', 'charge', 'CAD', '2026-03-15', COMPANY],
      );
    },
  );

  await t.test(
    'an exempt line carries no tax for its component and keeps its reason',
    async () => {
      const invoice = await draftNote([
        { amount: '10.10', code: 'TEST-GST-PST' },
        {
          amount: '10.10',
          code: 'TEST-GST-PST',
          reason: 'Resale certificate R-1',
          exempt: PST,
        },
      ]);
      assert.equal(await issue('fee_note', invoice, '21.92'), 'succeeded');
      assert.deepEqual(
        (await assessment(NOTE, invoice))?.components.map((c) => c.tax),
        // PST then GST (component ID order).
        ['0.71', '1.01'],
        'an exempt line was taxed',
      );
      const typo = await draftNote([
        {
          amount: '10.10',
          code: 'TEST-GST-PST',
          reason: 'Resale certificate R-2',
          exempt: 'ca-sk.pst',
        },
      ]);
      assert.match(
        await issue('fee_note', typo, '11.32'),
        /tax\.exemptionUnmatched/u,
        'a mistyped exempt component fell through to taxed',
      );
      const half = await draftNote([
        { amount: '10.10', code: 'TEST-GST-PST', exempt: PST },
      ]);
      assert.match(
        await issue('fee_note', half, '10.61'),
        /openItem\.taxExemptionInvalid/u,
        'an exemption with no reason was applied',
      );
    },
  );

  await t.test(
    'a credit note is stored as a credit, at its declared tax point',
    async () => {
      const result = await world.invoke('custom_credit_note_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [credit('name')]: 'Returned service',
          [credit('currency')]: 'CAD',
          [credit('document_date')]: '2026-07-05',
          [credit('tax_point')]: '2026-03-15',
        },
        relations: { [CREDIT_ACCOUNT]: account },
      });
      assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      const creditId = result.readBack!.recordId;
      const added = await world.invoke('custom_credit_note_lines_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [creditLine('line_number')]: String(++lineNumber),
          [creditLine('item')]: 'Returned',
          [creditLine('amount')]: '10.1',
          [creditLine('tax_code')]: 'TEST-GST-PST',
        },
        relations: { [CREDIT_LINES_PARENT]: creditId },
      });
      assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
      assert.equal(await issue('credit_note', creditId, '11.32'), 'succeeded');
      const evidence = await assessment(CREDIT, creditId);
      assert.deepEqual(
        [evidence?.effect, evidence?.tax_point, evidence?.tax_total],
        ['credit', '2026-03-15', '1.22'],
        'a credit note stored as a charge or at its own date',
      );
    },
  );

  await t.test(
    'a void marks the assessment withdrawn; an untaxed company refuses output tax',
    async () => {
      const invoice = await draftNote(twoLines('TEST-GST'));
      assert.equal(await issue('fee_note', invoice, '21.21'), 'succeeded');
      const voided = await outcome(
        world.invoke('custom_fee_note_action_void', {
          recordId: invoice,
          expectedRevision: (await stored('fee_note', invoice)).revision,
          arguments: {},
        }),
      );
      assert.equal(voided, 'succeeded');
      assert.equal(
        (await assessment(NOTE, invoice))?.withdrawn,
        true,
        'a voided invoice left its output tax live',
      );
      const unregistered = await draftNote(twoLines(), companyB);
      assert.match(
        await issue('fee_note', unregistered, '22.62'),
        /tax\.companyNotRegistered/u,
        'output tax charged by a company not registered for it',
      );
      assert.equal((await stored('fee_note', unregistered)).state, 'draft');
      const federal = await draftNote(twoLines('TEST-GST'), companyB);
      assert.equal(await issue('fee_note', federal, '21.21'), 'succeeded');
      assert.equal((await assessment(NOTE, federal))?.company_id, companyB);
    },
  );
}
