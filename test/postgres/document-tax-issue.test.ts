// postgres-suite: postgres-286 (estimate 166 s)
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

import { escapeIdentifier, type Pool, type PoolClient } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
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
    ['TEST-HALF', [component(GST, 'ca', '5', '50')]],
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
    readonly lineId?: string;
    readonly amount: string;
    readonly code: string;
    readonly reason?: string;
    readonly exempt?: string;
  }
  const draftNote = async (
    lines: readonly DraftLine[],
    company: string = COMPANY,
    documentDate = '2026-03-15',
  ) => {
    const result = await world.invoke('custom_fee_note_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [note('name')]: 'Visit',
        [note('currency')]: 'CAD',
        [note('document_date')]: documentDate,
      },
      relations: { [NOTE_ACCOUNT]: account },
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    const id = result.readBack!.recordId;
    for (const entry of lines) {
      const added = await world.invoke('custom_fee_note_lines_create', {
        recordId: entry.lineId ?? randomUUID(),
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
    const waitForWaiter = async (blocker: number) => {
      const deadline = performance.now() + 15_000;
      while (performance.now() < deadline) {
        const { rows } = await pool.query<{ pid: number }>(
          'SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
          [blocker],
        );
        if (rows[0]) return rows[0].pid;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.fail('PostgreSQL did not observe the expected lock wait');
    };
    const backendPid = async (client: PoolClient) =>
      (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'))
        .rows[0]!.pid;

    await t.test(
      'a close waiting on issue sees the committed recovery at the exclusive end',
      async () => {
        const bill = await draftNote(
          [{ amount: '100.00', code: 'TEST-GST' }],
          companyB,
          '2026-09-01',
        );
        const registration = (
          await pool.query<{ id: string }>(
            `SELECT registration_id AS id FROM platform.tax_registrations
         WHERE (tenant_id, environment_id, company_id, jurisdiction_id) = ($1,$2,$3,'ca')`,
            [tenant, environment, companyB],
          )
        ).rows[0]!.id;
        const close = async (effectiveTo: string, commit = false) => {
          const writer = await pool.connect();
          try {
            await writer.query('BEGIN');
            await writer.query(
              'SELECT north_star_internal.tax_put_registration($1,$2,$3,$4)',
              [
                tenant,
                environment,
                { registrationId: registration, effectiveTo },
                await receipt('putRegistration'),
              ],
            );
            if (commit) await writer.query('COMMIT');
          } finally {
            await writer.query('ROLLBACK');
            writer.release();
          }
        };
        const counter = await pool.connect();
        try {
          // Issue reaches numbering after it has assessed the bill and locked R.
          await counter.query('BEGIN');
          await counter.query(
            'LOCK TABLE platform.open_item_number_counters IN SHARE MODE',
          );
          const issuing = issue('fee_note', bill, '105.00');
          const issuePid = await waitForWaiter(await backendPid(counter));
          const closing = close('2026-06-30').then(
            () => 'closed',
            (error: Error) => error.message,
          );
          await waitForWaiter(issuePid);
          await counter.query('COMMIT');
          assert.equal(await issuing, 'succeeded');
          assert.equal(
            (await assessment(NOTE, bill))?.components[0]?.recoverable,
            '5.00',
          );
          assert.equal(
            await closing,
            'tax.registrationEndBeforeAssessed',
            'ending a cited registration must refuse after the issue commits',
          );
          await assert.rejects(
            close('2026-09-01'),
            /tax\.registrationEndBeforeAssessed/u,
          );
          await close('2026-09-02', true);
        } finally {
          await counter.query('ROLLBACK');
          counter.release();
        }
      },
    );

    await t.test(
      'an issue refuses a code that first appears during its lock scan',
      async () => {
        const bill = await draftNote([
          { amount: '1.00', code: 'TEST-GST' },
          { amount: '1.00', code: 'TEST-LATE' },
        ]);
        const catalog = await pool.connect();
        try {
          await catalog.query('BEGIN');
          await catalog.query(
            `SELECT FROM platform.tax_catalog_codes
          WHERE (tenant_id, environment_id, code) = ($1,$2,'TEST-GST') FOR UPDATE`,
            [tenant, environment],
          );
          const issuing = issue('fee_note', bill, '2.10');
          await waitForWaiter(await backendPid(catalog));
          await catalog.query(
            'SELECT north_star_internal.tax_put_code($1,$2,$3,$4)',
            [
              tenant,
              environment,
              {
                code: 'TEST-LATE',
                label: 'Late GST',
                active: true,
                version: {
                  effectiveFrom: '2026-01-01',
                  components: [component(GST, 'ca', '5', '100')],
                },
              },
              await receipt('putCode'),
            ],
          );
          await catalog.query('COMMIT');
          assert.match(await issuing, /tax\.codeUnavailable/u);
          assert.equal(await assessment(NOTE, bill), undefined);
          assert.equal(await issue('fee_note', bill, '2.10'), 'succeeded');
        } finally {
          await catalog.query('ROLLBACK');
          catalog.release();
        }
      },
    );

    await t.test(
      'a registration added during the lock scan must be locked on retry',
      async () => {
        const bill = await draftNote(
          [{ amount: '1.00', code: 'TEST-GST-PST' }],
          companyB,
        );
        const catalog = await pool.connect();
        try {
          await catalog.query('BEGIN');
          await catalog.query(
            `SELECT FROM platform.tax_registrations
          WHERE (tenant_id, environment_id, company_id, jurisdiction_id) = ($1,$2,$3,'ca') FOR UPDATE`,
            [tenant, environment, companyB],
          );
          const issuing = issue('fee_note', bill, '1.12');
          await waitForWaiter(await backendPid(catalog));
          await catalog.query(
            `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
          registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca-bc','BC-1','2026-01-01',$4)`,
            [tenant, environment, companyB, await receipt('putRegistration')],
          );
          await catalog.query('COMMIT');
          assert.match(await issuing, /tax\.registrationChanged/u);
          assert.equal(await assessment(NOTE, bill), undefined);
          assert.equal(await issue('fee_note', bill, '1.12'), 'succeeded');
        } finally {
          await catalog.query('ROLLBACK');
          catalog.release();
        }
      },
    );

    await t.test('the two PST cents go to the first two line IDs', async () => {
      const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
      const bill = await draftNote(
        ids.toReversed().map((lineId) => ({
          lineId,
          code: 'TEST-GST-PST',
          amount: '0.10',
        })),
      );
      assert.equal(await issue('fee_note', bill, '0.34'), 'succeeded');
      const { rows } = await pool.query<{
        id: string;
        pst: string;
        gst: string;
        total: string;
      }>(
        `SELECT line_id AS id, pst::text, gst::text, sum(pst) OVER ()::text AS total
           FROM (SELECT p.line_id,
                 max(p.non_recoverable) FILTER (WHERE component_id = $4) AS pst,
                 max(p.non_recoverable) FILTER (WHERE component_id = $5) AS gst
               FROM platform.document_tax_line_components p
               JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
               WHERE (a.tenant_id, a.environment_id, a.record_id) = ($1,$2,$3)
               GROUP BY p.line_id) costs ORDER BY id`,
        [tenant, environment, bill, PST, GST],
      );
      assert.deepEqual(
        rows,
        ids.map((id, i) => ({
          id,
          pst: i < 2 ? '0.01' : '0.00',
          gst: '0.00',
          total: '0.02',
        })),
        'the two PST cents must follow ascending line ID',
      );
    });

    await t.test(
      'partial recovery and exemptions preserve each line share',
      async () => {
        const ids = [randomUUID(), randomUUID(), randomUUID()] as const;
        const bill = await draftNote([
          { lineId: ids[0], code: 'TEST-HALF', amount: '100.00' },
          { lineId: ids[1], code: 'TEST-GST', amount: '100.00' },
          {
            lineId: ids[2],
            code: 'TEST-HALF',
            amount: '100.00',
            exempt: GST,
            reason: 'Exempt purchase',
          },
        ]);
        assert.equal(await issue('fee_note', bill, '310.00'), 'succeeded');
        const head = await assessment(NOTE, bill);
        assert.equal(head?.components[0]?.recoverable, '7.50');
        const { rows } = await pool.query<{ id: string; cost: string }>(
          `SELECT line_id AS id, non_recoverable::text AS cost FROM platform.document_tax_line_components
         WHERE (tenant_id, environment_id, assessment_id, component_id) = ($1,$2,$3,$4)`,
          [tenant, environment, head!.assessment_id, GST],
        );
        assert.deepEqual(
          ids.map((id) => rows.find((row) => row.id === id)?.cost),
          ['2.50', '0.00', '0.00'],
        );
      },
    );

    await t.test(
      'scale four preview and stored costs sum to the rounded component',
      async () => {
        // The fixture open-item type uses cents. Exercise the general assessor
        // and the public preview at scale four under the same company context.
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const role = randomUUID();
          await client.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [tenant, environment, role, 'tax-evidence-reader'],
          );
          await client.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES ($1,$2,$3,'northstar.tax:permission.document_tax_read','northstar.tax:capability.tax_catalog')`,
            [tenant, environment, role],
          );
          await client.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
          VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
            [tenant, environment, issuer, role, COMPANY],
          );
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
          set_config('north_star.principal_id',$3,true)`,
            [tenant, environment, issuer],
          );
          const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
          const lines = ['0.1001', '0.1035', '0.1021'].map((base, i) => ({
            lineId: ids[i],
            code: 'TEST-GST-PST',
            base,
          }));
          type Part = { componentId: string; nonRecoverable: string };
          const preview = (
            await client.query<{ parts: Part[] }>(
              `SELECT platform.document_tax_preview($1,'input','charge','CAD',NULL,'2026-03-15',4,$2,'[]')->'parts' AS parts`,
              [COMPANY, JSON.stringify(lines)],
            )
          ).rows[0]!;
          const stored = (
            await client.query<{
              parts: Part[];
              components: {
                componentId: string;
                tax: string;
                recoverable: string;
              }[];
            }>(
              `SELECT figures->'lines' AS parts, figures->'components' AS components FROM
           north_star_internal.tax_assess_document($1,$2,$3,$4,'input','charge','CAD',NULL,'2026-03-15',4,$5,'[]') AS figures`,
              [
                COMPANY,
                NOTE,
                randomUUID(),
                randomUUID(),
                JSON.stringify(lines),
              ],
            )
          ).rows[0]!;
          const costs = (parts: Part[]) =>
            parts
              .filter((p) => p.componentId === PST)
              .map((p) => p.nonRecoverable);
          assert.deepEqual(
            costs(preview.parts),
            ['0.0070', '0.0072', '0.0072'],
            'the largest fractional remainder must receive the scale-four unit',
          );
          assert.deepEqual(costs(stored.parts), costs(preview.parts));
          const pst = stored.components.find((c) => c.componentId === PST)!;
          assert.deepEqual([pst.tax, pst.recoverable], ['0.0214', '0.0000']);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      },
    );
    await t.test(
      'a withdrawn claim and another company leave the registration free to close',
      async () => {
        const billLines = [{ amount: '100.00', code: 'TEST-GST' }];
        const live = await draftNote(billLines, companyB, '2026-09-01');
        const withdrawn = await draftNote(billLines, COMPANY, '2026-09-01');
        for (const bill of [live, withdrawn]) {
          assert.equal(await issue('fee_note', bill, '105.00'), 'succeeded');
          assert.equal(
            (await assessment(NOTE, bill))?.components[0]?.recoverable,
            '5.00',
          );
        }
        assert.equal(
          await outcome(
            world.invoke('custom_fee_note_action_void', {
              recordId: withdrawn,
              expectedRevision: (await stored('fee_note', withdrawn)).revision,
              arguments: {},
            }),
          ),
          'succeeded',
        );
        assert.equal(
          (await assessment(NOTE, withdrawn))?.withdrawn,
          true,
          'the void must withdraw the company A claim',
        );
        const { rows } = await pool.query<{ registration_id: string }>(
          `SELECT registration_id FROM platform.tax_registrations
         WHERE (tenant_id, environment_id, company_id, jurisdiction_id) = ($1,$2,$3,'ca')`,
          [tenant, environment, COMPANY],
        );
        await assert.doesNotReject(
          pool.query(
            'SELECT north_star_internal.tax_put_registration($1,$2,$3,$4)',
            [
              tenant,
              environment,
              {
                registrationId: rows[0]!.registration_id,
                effectiveTo: '2026-06-30',
              },
              await receipt('putRegistration'),
            ],
          ),
          'company B must not block ending company A registration',
        );
        const after = await draftNote(billLines, COMPANY, '2026-09-01');
        assert.equal(await issue('fee_note', after, '105.00'), 'succeeded');
        assert.equal(
          (await assessment(NOTE, after))?.components[0]?.recoverable,
          '0.00',
        );
        assert.equal((await assessment(NOTE, live))?.withdrawn, false);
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
    'SALES-TAX-T5: a proof of the customer on a type without posting, beside a line exemption, and not on a typed credit',
    async () => {
      const proof = randomUUID();
      await pool.query(
        `INSERT INTO platform.tax_customer_proofs(tenant_id,environment_id,proof_id,company_id,customer_entity_id,
           customer_id,component_id,proof,effective_from,effective_to,receipt_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Paper 31','2026-03-01','2026-04-01',$8)`,
        [
          tenant,
          environment,
          proof,
          COMPANY,
          `${NS}entity.custom_account`,
          account,
          PST,
          await receipt('putProof'),
        ],
      );
      const why = async (entityId: string, recordId: string) =>
        (
          await pool.query<{ shown: string }>(
            `SELECT DISTINCT coalesce(p.exemption_scope || ': ' || p.exemption_reason, 'charged') || ' ' || p.component_id AS shown
               FROM platform.document_tax_assessments a JOIN platform.document_tax_line_components p USING (tenant_id,environment_id,assessment_id)
              WHERE (a.document_entity_id,a.record_id)=($1,$2) ORDER BY 1`,
            [entityId, recordId],
          )
        ).rows.map((row) => row.shown);
      const reviewed = (id: string, kind = 'fee_note') =>
        runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) =>
            (
              await runtime.operationGateway.prepareIssueConfirmation(
                view,
                `${NS}operation.custom_${kind}_action_issue`,
                id,
                COMPANY,
              )
            ).review.summary,
        );
      // 20.20 and GST 1.01; without the proof 1.41 of PST more.
      const plain = await draftNote(twoLines());
      assert.match(
        await reviewed(plain),
        /^Total CAD 21\.21\. .*ca-bc\.pst is not charged: “Paper 31”\./u,
        'the review of a type without posting leaves out the proof',
      );
      assert.match(
        await issue('fee_note', plain, '22.62'),
        /totalChanged/u,
        'a bill was issued with a tax the customer is not charged',
      );
      assert.equal(await issue('fee_note', plain, '21.21'), 'succeeded');
      assert.deepEqual(await why(NOTE, plain), [
        'charged ca.gst',
        'party: Paper 31 ca-bc.pst',
      ]);
      // The reason typed on a line is kept for that line.
      const both = await draftNote([
        { ...twoLines()[0]!, reason: 'Kept whole', exempt: PST },
        twoLines()[1]!,
      ]);
      assert.equal(await issue('fee_note', both, '21.21'), 'succeeded');
      assert.deepEqual(await why(NOTE, both), [
        'charged ca.gst',
        'line: Kept whole ca-bc.pst',
        'party: Paper 31 ca-bc.pst',
      ]);
      // A credit without an invoice keeps the tax of its codes; the person is
      // told of the proof and decides.
      const typedCredit = async (taxPoint: string) => {
        const made = await world.invoke('custom_credit_note_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [credit('name')]: 'Returned service',
            [credit('currency')]: 'CAD',
            [credit('document_date')]: '2026-07-05',
            [credit('tax_point')]: taxPoint,
          },
          relations: { [CREDIT_ACCOUNT]: account },
        });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const creditId = made.readBack!.recordId;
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
        return creditId;
      };
      const creditId = await typedCredit('2026-03-15');
      assert.match(
        await reviewed(creditId, 'credit_note'),
        /^Total CAD 11\.32\. .*This customer has a proof for ca-bc\.pst from 2026-03-01 until 2026-03-31: “Paper 31”\..*type a code without it\./u,
        'the review of a typed credit does not say that there is a proof',
      );
      // Typed after the proof has ended, for an invoice it may have counted for.
      assert.match(
        await reviewed(await typedCredit('2026-05-15'), 'credit_note'),
        /^Total CAD 11\.32\. .*a proof for ca-bc\.pst from 2026-03-01 until 2026-03-31: “Paper 31”\./u,
        'the review of a typed credit does not say that a proof has ended',
      );
      assert.equal(
        await issue('credit_note', creditId, '11.32'),
        'succeeded',
        'a typed credit followed the proof of today',
      );
      assert.deepEqual(await why(CREDIT, creditId), [
        'charged ca-bc.pst',
        'charged ca.gst',
      ]);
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
