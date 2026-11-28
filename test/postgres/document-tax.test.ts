import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import pg, { type PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// TAX-2 skeleton (docs/design-notes/TAX-2.md): a document of one declared
// type with two lines and two components (GST 5%, PST 7% as test fixtures)
// is assessed inside its issue transaction through the open-item seam,
// platform.open_item_assess_tax, as north_star_runtime. The issue grant row
// is seeded by the owner with the runtime transaction's own xid, the state
// open_item_consume_grant leaves (that path is OPEN-ITEM-1's test). Two
// companies share tenant A; tenant B proves the tenant boundary.

const RESOURCE = 'northstar.tax:capability.tax_catalog';
const permission = (name: string) => `northstar.tax:permission.${name}`;
const ISSUE = 'northstar.openitem:capability.open_item_issue';
const ENTITY = 'example.billing:entity.fee_note';
const GST = 'ca.gst';
const PST = 'ca-bc.pst';

interface Scope {
  tenant: string;
  environment: string;
}
interface Line {
  lineId: string;
  codeId: string;
  base: string;
}
interface Exemption {
  componentId: string;
  scope: 'line' | 'party';
  lineId?: string;
  reason: string;
}
interface Assessment {
  companyId: string;
  direction: string;
  taxPoint: string;
  taxPointSource: string;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  components: {
    componentId: string;
    taxableBase: string;
    exemptBase: string;
    unrounded: string;
    tax: string;
  }[];
  lines: {
    lineId: string;
    componentId: string;
    ratePercent: string;
    codeVersion: number;
    exemptionScope: string | null;
    exemptionReason: string | null;
  }[];
}
interface Issue {
  company: string;
  record?: string;
  grantRecord?: string;
  declared?: string | null;
  documentDate?: string | null;
  lines: Line[];
  exemptions?: Exemption[];
  direction?: 'output' | 'input';
  grant?: 'consumed' | 'none' | 'otherTransaction';
}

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

async function world(t: TestContext) {
  await withEphemeralPostgres('document-tax', async ({ pool, connection }) => {
    const a: Scope = { tenant: randomUUID(), environment: randomUUID() };
    const b: Scope = { tenant: randomUUID(), environment: randomUUID() };
    const companyA = randomUUID(),
      companyB = randomUUID();
    const tenantReader = randomUUID(),
      readerA = randomUUID(),
      noGrant = randomUUID(),
      otherTenant = randomUUID(),
      issuer = randomUUID();
    const runtime = new pg.Pool({
      ...connection,
      user: 'north_star_runtime',
      max: 4,
    });
    const admin = await pool.connect();
    try {
      await runMigrations(admin, await loadMigrations('db/migrations'));
      for (const scope of [a, b]) {
        await admin.query(
          'INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)',
          [scope.tenant, `dtax-${scope.tenant}`],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'dtax')",
          [scope.tenant, scope.environment],
        );
      }
      const role = async (scope: Scope, key: string, names: string[]) => {
        const id = randomUUID();
        await admin.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
          [scope.tenant, scope.environment, id, key],
        );
        for (const name of names)
          await admin.query(
            'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
            [scope.tenant, scope.environment, id, permission(name), RESOURCE],
          );
        return id;
      };
      const member = (
        scope: Scope,
        principal: string,
        roleId: string,
        company: string | null,
      ) =>
        admin.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
          [scope.tenant, scope.environment, principal, roleId, company],
        );
      const readRole = await role(a, 'document-tax-reader', [
        'document_tax_read',
      ]);
      await member(a, tenantReader, readRole, null);
      await member(a, readerA, readRole, companyA);
      await member(a, noGrant, await role(a, 'none', []), null);
      await member(
        b,
        otherTenant,
        await role(b, 'document-tax-reader', ['document_tax_read']),
        null,
      );

      // The catalog fixtures, written by the owner through s1's setter.
      const putCode = async (scope: Scope, proposal: object) => {
        const receipt = randomUUID();
        await admin.query(
          `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,'putCode',repeat('c',64),'{}')`,
          [scope.tenant, scope.environment, receipt, issuer],
        );
        return (
          await admin.query<{ r: { codeId: string } }>(
            'SELECT north_star_internal.tax_put_code($1,$2,$3,$4) AS r',
            [
              scope.tenant,
              scope.environment,
              JSON.stringify(proposal),
              receipt,
            ],
          )
        ).rows[0]!.r.codeId;
      };
      const both = [
        component(GST, 'ca', '5', '100'),
        component(PST, 'ca-bc', '7', '0'),
      ];
      const gstPst = await putCode(a, {
        code: 'TEST-GST-PST',
        label: 'GST + PST (fixture)',
        active: true,
        version: { effectiveFrom: '2026-01-01', components: both },
      });
      const gstOnly = await putCode(a, {
        code: 'TEST-GST',
        label: 'GST (fixture)',
        active: true,
        version: {
          effectiveFrom: '2026-01-01',
          components: [component(GST, 'ca', '5', '100')],
        },
      });
      const inactive = await putCode(a, {
        code: 'TEST-OFF',
        label: 'Inactive (fixture)',
        active: false,
        version: { effectiveFrom: '2026-01-01', components: both },
      });
      const otherTenantCode = await putCode(b, {
        code: 'TEST-GST-PST',
        label: 'GST + PST (tenant B)',
        active: true,
        version: { effectiveFrom: '2026-01-01', components: both },
      });

      const as = async <T>(
        principal: string,
        run: (client: PoolClient) => Promise<T>,
        scope: Scope = a,
      ): Promise<T> => {
        const client = await runtime.connect();
        try {
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
            [scope.tenant, scope.environment, principal],
          );
          return await run(client);
        } finally {
          await client.query('ROLLBACK').catch(() => undefined);
          client.release();
        }
      };
      /** An issue transaction: its grant consumed here, then the assessment, then COMMIT. */
      const issue = (spec: Issue, scope: Scope = a): Promise<Assessment> =>
        as(
          issuer,
          async (client) => {
            const record = spec.record ?? randomUUID();
            const grant = randomUUID();
            await client.query('BEGIN');
            const xact = (
              await client.query<{ x: string }>(
                'SELECT pg_current_xact_id()::text AS x',
              )
            ).rows[0]!.x;
            if (spec.grant !== 'none')
              await admin.query(
                `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,
                   principal_id,human_id,release_id,fence,operation_id,request_key,input,channel,consumed_at,
                   invocation_id,consumed_xact)
                 VALUES ($1,$2,$3,$4,$5,$5,gen_random_uuid(),1,'example.billing:operation.fee_note_issue',
                   gen_random_uuid(),$6,'staff',clock_timestamp(),gen_random_uuid(),
                   CASE WHEN $8 THEN $7::xid8 ELSE pg_current_xact_id() END)`,
                [
                  scope.tenant,
                  scope.environment,
                  grant,
                  ISSUE,
                  issuer,
                  JSON.stringify({ recordId: spec.grantRecord ?? record }),
                  xact,
                  spec.grant !== 'otherTransaction',
                ],
              );
            const result = (
              await client.query<{ r: Assessment }>(
                'SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,2,$8,$9) AS r',
                [
                  grant,
                  spec.company,
                  ENTITY,
                  record,
                  spec.direction ?? 'output',
                  spec.declared ?? null,
                  spec.documentDate === undefined
                    ? '2026-03-15'
                    : spec.documentDate,
                  JSON.stringify(spec.lines),
                  JSON.stringify(spec.exemptions ?? []),
                ],
              )
            ).rows[0]!.r;
            await client.query('COMMIT');
            return result;
          },
          scope,
        );
      const read = (principal: string, record: string, scope: Scope = a) =>
        as(
          principal,
          async (client) =>
            (
              await client.query<{ r: Assessment }>(
                'SELECT platform.document_tax_read($1,$2) AS r',
                [ENTITY, record],
              )
            ).rows[0]!.r,
          scope,
        );
      const twoLines = (code = gstPst): Line[] => [
        { lineId: randomUUID(), codeId: code, base: '10.10' },
        { lineId: randomUUID(), codeId: code, base: '10.10' },
      ];
      const taxOf = (assessment: Assessment, id: string) =>
        assessment.components.find((c) => c.componentId === id);

      await t.test(
        'totals are computed at issue, rounded once per component per document',
        async () => {
          const lines = twoLines();
          const result = await issue({ company: companyA, lines });
          assert.equal(result.subtotal, '20.20');
          // Per line, 0.505 and 0.707 would round to 0.51 and 0.71 each:
          // 1.02 + 1.42. Once per document: 1.01 + 1.41.
          assert.deepEqual(
            [taxOf(result, GST)?.tax, taxOf(result, PST)?.tax],
            ['1.01', '1.41'],
            'tax rounded per line, not once per component',
          );
          assert.equal(Number(taxOf(result, PST)?.unrounded), 1.414);
          assert.equal(result.taxTotal, '2.42');
          assert.equal(result.grandTotal, '22.62');
          assert.equal(result.taxPoint, '2026-03-15');
          assert.equal(result.taxPointSource, 'documentDate');
          assert.equal(result.companyId, companyA);
          assert.equal(result.lines.length, 4);
        },
      );

      await t.test(
        'the rate is the one in force on the tax point, declared before document date',
        async () => {
          // A later PST rate (fixture): 8% from 2026-07-01.
          await putCode(a, {
            code: 'TEST-GST-PST',
            label: 'GST + PST (fixture)',
            active: true,
            version: {
              effectiveFrom: '2026-07-01',
              components: [
                component(GST, 'ca', '5', '100'),
                component(PST, 'ca-bc', '8', '0'),
              ],
            },
          });
          const before = await issue({
            company: companyA,
            lines: twoLines(),
            declared: '2026-06-30',
            documentDate: '2026-07-05',
          });
          assert.equal(
            before.taxPointSource,
            'declared',
            'the tax point did not come from the declared field',
          );
          assert.equal(
            taxOf(before, PST)?.tax,
            '1.41',
            'not the rate in force on the declared tax point',
          );
          const on = await issue({
            company: companyA,
            lines: twoLines(),
            declared: null,
            documentDate: '2026-07-01',
          });
          assert.equal(on.taxPointSource, 'documentDate');
          assert.equal(taxOf(on, PST)?.tax, '1.62');
          assert.ok(on.lines.every((line) => line.codeVersion === 2));
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              declared: null,
              documentDate: null,
            }),
            /tax\.taxPointMissing/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              declared: '2025-12-31',
            }),
            /tax\.noVersionInForce/u,
          );
        },
      );

      await t.test(
        'an exempt line or party carries no tax for that component and keeps its reason',
        async () => {
          const lines = twoLines();
          const lineExempt = await issue({
            company: companyA,
            lines,
            exemptions: [
              {
                componentId: PST,
                scope: 'line',
                lineId: lines[1]!.lineId,
                reason: 'Resale certificate R-1',
              },
            ],
          });
          assert.deepEqual(
            taxOf(lineExempt, PST),
            {
              componentId: PST,
              taxableBase: '10.10',
              exemptBase: '10.10',
              unrounded: '0.7070000000',
              tax: '0.71',
            },
            'the exempt component total differs',
          );
          assert.equal(taxOf(lineExempt, GST)?.tax, '1.01');
          const exemptRow = lineExempt.lines.find(
            (l) => l.lineId === lines[1]!.lineId && l.componentId === PST,
          );
          assert.equal(exemptRow?.exemptionScope, 'line');
          assert.equal(exemptRow?.exemptionReason, 'Resale certificate R-1');
          assert.equal(exemptRow?.ratePercent, '7.000000');
          const party = await issue({
            company: companyA,
            lines: twoLines(),
            exemptions: [
              { componentId: PST, scope: 'party', reason: 'Exempt body E-9' },
            ],
          });
          assert.equal(taxOf(party, PST)?.tax, '0.00', 'an exempt party taxed');
          assert.equal(party.grandTotal, '21.21');
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              exemptions: [
                { componentId: 'ca-sk.pst', scope: 'party', reason: 'typo' },
              ],
            }),
            /tax\.exemptionUnmatched/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              exemptions: [
                {
                  componentId: PST,
                  scope: 'line',
                  lineId: randomUUID(),
                  reason: 'not a line here',
                },
              ],
            }),
            /tax\.exemptionUnmatched/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              exemptions: [{ componentId: PST, scope: 'party', reason: '  ' }],
            }),
            /tax\.exemptionInvalid/u,
          );
        },
      );

      await t.test(
        'only an issue confirmed in this transaction for this record is assessed, once',
        async () => {
          await assert.rejects(
            issue({ company: companyA, lines: twoLines(), grant: 'none' }),
            /openItem\.taxUnbound/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              grant: 'otherTransaction',
            }),
            /openItem\.taxUnbound/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              grantRecord: randomUUID(),
            }),
            /openItem\.taxUnbound/u,
          );
          const record = randomUUID();
          await issue({ company: companyA, record, lines: twoLines() });
          await assert.rejects(
            issue({ company: companyA, record, lines: twoLines() }),
            /document_tax_once/u,
          );
          await assert.rejects(
            issue({ company: companyA, lines: twoLines(inactive) }),
            /tax\.codeInactive/u,
          );
          // A code of another tenant is not a code here.
          await assert.rejects(
            issue({ company: companyA, lines: twoLines(otherTenantCode) }),
            /tax\.codeUnavailable/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: [{ lineId: randomUUID(), codeId: gstOnly, base: '1.005' }],
            }),
            /tax\.assessmentInvalid/u,
          );
        },
      );

      await t.test(
        'two companies: a company-scoped reader sees only its company, another tenant nothing',
        async () => {
          const recordA = randomUUID(),
            recordB = randomUUID();
          await issue({
            company: companyA,
            record: recordA,
            lines: twoLines(),
          });
          await issue({
            company: companyB,
            record: recordB,
            lines: twoLines(gstOnly),
          });
          assert.equal((await read(readerA, recordA)).companyId, companyA);
          await assert.rejects(
            read(readerA, recordB),
            /tax\.readUnavailable/u,
            'a company-A reader read company B',
          );
          const wide = await read(tenantReader, recordB);
          assert.equal(wide.companyId, companyB);
          assert.equal(
            wide.grandTotal,
            '21.21',
            'company B grand total differs',
          );
          await assert.rejects(read(noGrant, recordA), /tax\.readUnavailable/u);
          await assert.rejects(
            read(otherTenant, recordA, b),
            /tax\.readUnavailable/u,
            'another tenant read the assessment',
          );
        },
      );

      await t.test(
        'an assessment holds each code so a back-dated version waits for it',
        async () => {
          const client = await runtime.connect();
          const writer = await pool.connect();
          try {
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
              [a.tenant, a.environment, issuer],
            );
            const record = randomUUID(),
              grant = randomUUID();
            await client.query('BEGIN');
            const xact = (
              await client.query<{ x: string }>(
                'SELECT pg_current_xact_id()::text AS x',
              )
            ).rows[0]!.x;
            await admin.query(
              `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,
                 principal_id,human_id,release_id,fence,operation_id,request_key,input,channel,consumed_at,
                 invocation_id,consumed_xact)
               VALUES ($1,$2,$3,$4,$5,$5,gen_random_uuid(),1,'example.billing:operation.fee_note_issue',
                 gen_random_uuid(),$6,'staff',clock_timestamp(),gen_random_uuid(),$7::xid8)`,
              [
                a.tenant,
                a.environment,
                grant,
                ISSUE,
                issuer,
                JSON.stringify({ recordId: record }),
                xact,
              ],
            );
            await client.query(
              'SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,2,$8,$9)',
              [
                grant,
                companyA,
                ENTITY,
                record,
                'output',
                '2026-08-01',
                null,
                JSON.stringify(twoLines(gstOnly)),
                '[]',
              ],
            );
            const receipt = randomUUID();
            await writer.query('BEGIN');
            await writer.query("SET LOCAL lock_timeout = '500ms'");
            await writer.query(
              `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
               VALUES ($1,$2,$3,$4,'putCode',repeat('c',64),'{}')`,
              [a.tenant, a.environment, receipt, issuer],
            );
            await assert.rejects(
              writer.query(
                'SELECT north_star_internal.tax_put_code($1,$2,$3,$4)',
                [
                  a.tenant,
                  a.environment,
                  JSON.stringify({
                    code: 'TEST-GST',
                    label: 'GST (fixture)',
                    active: true,
                    version: {
                      effectiveFrom: '2026-07-15',
                      components: [component(GST, 'ca', '6', '100')],
                    },
                  }),
                  receipt,
                ],
              ),
              /lock timeout/u,
              'a back-dated version committed beside an assessment that read the old rate',
            );
          } finally {
            await writer.query('ROLLBACK').catch(() => undefined);
            await client.query('ROLLBACK').catch(() => undefined);
            writer.release();
            client.release();
          }
        },
      );

      await t.test(
        'the evidence is append-only and no runtime role holds a table privilege',
        async () => {
          for (const table of [
            'document_tax_assessments',
            'document_tax_line_components',
            'document_tax_component_totals',
          ]) {
            await admin.query('BEGIN');
            await assert.rejects(
              admin.query(`UPDATE platform.${table} SET tenant_id = tenant_id`),
              /tax\.appendOnly/u,
            );
            await admin.query('ROLLBACK');
            const privileges = await admin.query(
              `SELECT privilege_type FROM information_schema.role_table_grants
                WHERE table_schema = 'platform' AND table_name = $1 AND grantee LIKE 'north_star%'`,
              [table],
            );
            assert.equal(privileges.rowCount, 0, table);
            const rls = await admin.query<{ f: boolean }>(
              `SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = ('platform.' || $1)::regclass`,
              [table],
            );
            assert.equal(rls.rows[0]!.f, true, table);
          }
          const internal = await admin.query<{ x: boolean }>(
            `SELECT has_function_privilege('north_star_runtime',
               'north_star_internal.tax_assess_document(uuid,text,uuid,uuid,text,date,date,integer,jsonb,jsonb)',
               'EXECUTE') AS x`,
          );
          assert.equal(internal.rows[0]!.x, false);
        },
      );
    } finally {
      admin.release();
      await runtime.end();
    }
  });
}

test('TAX-2 document tax (skeleton)', world);
