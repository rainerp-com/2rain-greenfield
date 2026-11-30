// postgres-suite: postgres-3 (estimate 5 s)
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
const ISSUE_OPERATION = 'example.billing:operation.fee_note_issue';
const VOID = 'northstar.openitem:capability.open_item_void';
const ENTITY = 'example.billing:entity.fee_note';
const ISSUE_OPERATION = 'example.billing:operation.fee_note_issue';
const GST = 'ca.gst';
const PST = 'ca-bc.pst';

interface Scope {
  tenant: string;
  environment: string;
  release: string;
}
interface Line {
  lineId: string;
  code: string | null;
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
  effect: string;
  currency: string;
  withdrawn: boolean;
  documentLines: { lineId: string; codeVersion: number; base: string }[];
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
    recoverable: string;
    registrationId: string | null;
    jurisdictionId: string;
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
  effect?: 'charge' | 'credit';
  currency?: string;
  entity?: string;
  grant?: 'consumed' | 'none' | 'otherTransaction';
  grantKey?: string;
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
    const a: Scope = {
      tenant: randomUUID(),
      environment: randomUUID(),
      release: randomUUID(),
    };
    const b: Scope = {
      tenant: randomUUID(),
      environment: randomUUID(),
      release: randomUUID(),
    };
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
      // The tax seam loads the binding from the grant's release. Use the
      // tax-only issue so the cases still exercise document-scale rounding.
      const catalog = Buffer.from(
        JSON.stringify({
          operations: [
            {
              operationId: ISSUE_OPERATION,
              lifecycle: 'active',
              effect: { capability: { targetId: ISSUE } },
              confirmation: 'humanRequired',
              openItem: { bindingVersion: 'openItem.issue/v1' },
            },
          ],
        }),
      );
      await admin.query(
        `INSERT INTO platform.release_artifact_blobs VALUES
         (repeat('a',64),'releaseManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2),
         (repeat('b',64),'projectionManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2),
         (repeat('c',64),'projectionChunk','fixture','application/vnd.northstar.canonical+json',$1,octet_length($1::bytea))`,
        [catalog],
      );
      for (const scope of [a, b]) {
        await admin.query(
          'INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)',
          [scope.tenant, `dtax-${scope.tenant}`],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'dtax')",
          [scope.tenant, scope.environment],
        );
        const revision = randomUUID();
        await admin.query(
          `INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,
             normalization_profile_version,canonicalization_profile_version,hash_algorithm,content_hash,desired_state,
             provenance,created_by)
           VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`,
          [scope.tenant, revision, issuer],
        );
        const release = [scope.tenant, scope.environment, scope.release];
        await admin.query(
          `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,
             compiler_version,compiler_semantic_profile_version,output_protocol_version,content_hash,
             compiler_attestation_digest,verification_evidence_id,created_by)
           VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',repeat('a',64),repeat('e',64),gen_random_uuid(),$5)`,
          [...release, revision, issuer],
        );
        await admin.query(
          `INSERT INTO platform.tenant_release_artifact_links VALUES
             ($1,$2,$3,repeat('b',64),'projectionManifest'),($1,$2,$3,repeat('c',64),'projectionChunk')`,
          release,
        );
        await admin.query(
          `INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,
             projection_family_id,projection_manifest_hash)
           VALUES($1,$2,$3,'operation-catalog','northstar.compiler:projection-family.operation-catalog',repeat('b',64))`,
          release,
        );
        await admin.query(
          `INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
           VALUES($1,$2,$3,'operation-catalog','payload',repeat('c',64))`,
          release,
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
      await putCode(a, {
        code: 'TEST-GST-PST',
        label: 'GST + PST (fixture)',
        active: true,
        version: { effectiveFrom: '2026-01-01', components: both },
      });
      await putCode(a, {
        code: 'TEST-GST',
        label: 'GST (fixture)',
        active: true,
        version: {
          effectiveFrom: '2026-01-01',
          components: [component(GST, 'ca', '5', '100')],
        },
      });
      await putCode(a, {
        code: 'TEST-OFF',
        label: 'Inactive (fixture)',
        active: false,
        version: { effectiveFrom: '2026-01-01', components: both },
      });
      // T6: a code whose version has no components (zero-rated, fixture).
      await putCode(a, {
        code: 'TEST-ZERO',
        label: 'Zero-rated (fixture)',
        active: true,
        version: { effectiveFrom: '2026-01-01', components: [] },
      });
      // A partly recoverable input component (fixture): half of it.
      await putCode(a, {
        code: 'TEST-GST-HALF',
        label: 'GST, half recoverable (fixture)',
        active: true,
        version: {
          effectiveFrom: '2026-01-01',
          components: [component(GST, 'ca', '5', '50')],
        },
      });
      // A code only tenant B has: in tenant A it is not a code.
      await putCode(b, {
        code: 'TEST-B-ONLY',
        label: 'Tenant B (fixture)',
        active: true,
        version: { effectiveFrom: '2026-01-01', components: both },
      });
      // Registrations (E12): company A in both jurisdictions; company B in
      // the federal one only.
      const register = async (
        company: string,
        jurisdictionId: string,
        from = '2026-01-01',
      ) => {
        const receipt = randomUUID();
        await admin.query(
          `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,'putRegistration',repeat('c',64),'{}')`,
          [a.tenant, a.environment, receipt, issuer],
        );
        const id = randomUUID();
        await admin.query(
          `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
             registration_number,effective_from,receipt_id) VALUES ($1,$2,$3,$4,$5,'RT-0001',$6,$7)`,
          [a.tenant, a.environment, id, company, jurisdictionId, from, receipt],
        );
        return id;
      };
      const gstA = await register(companyA, 'ca');
      await register(companyA, 'ca-bc');
      await register(companyB, 'ca');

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
      /** Seeds a consumed grant for the runtime transaction `xact`. */
      const seedGrant = async (
        scope: Scope,
        grant: string,
        capability: string,
        record: string,
        xact: string | null,
      ) =>
        admin.query(
          `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,
             principal_id,human_id,release_id,fence,operation_id,request_key,input,channel,consumed_at,
             invocation_id,consumed_xact)
           VALUES ($1,$2,$3,$4,$5,$5,$8,1,$9,
             gen_random_uuid(),$6,'staff',clock_timestamp(),gen_random_uuid(),
             CASE WHEN $7::text IS NULL THEN pg_current_xact_id() ELSE $7::xid8 END)`,
          [
            scope.tenant,
            scope.environment,
            grant,
            capability,
            issuer,
            JSON.stringify({ recordId: record }),
            xact,
            scope.release,
            ISSUE_OPERATION,
          ],
        );
      const xactOf = async (client: PoolClient) =>
        (
          await client.query<{ x: string }>(
            'SELECT pg_current_xact_id()::text AS x',
          )
        ).rows[0]!.x;
      /** An issue transaction: its grant consumed here, then the assessment, then COMMIT. */
      const issue = (spec: Issue, scope: Scope = a): Promise<Assessment> =>
        as(
          issuer,
          async (client) => {
            const record = spec.record ?? randomUUID();
            const grant = spec.grantKey ?? randomUUID();
            await client.query('BEGIN');
            const xact = await xactOf(client);
            if (spec.grant !== 'none' && spec.grantKey === undefined)
              await seedGrant(
                scope,
                grant,
                ISSUE,
                spec.grantRecord ?? record,
                spec.grant === 'otherTransaction' ? null : xact,
              );
            const result = (
              await client.query<{ r: Assessment }>(
                'SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,2,$10,$11) AS r',
                [
                  grant,
                  spec.company,
                  spec.entity ?? ENTITY,
                  record,
                  spec.direction ?? 'output',
                  spec.effect ?? 'charge',
                  spec.currency ?? 'CAD',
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
      /** A void transaction: its grant consumed here, then the withdrawal. */
      const withdraw = (record: string, capability = VOID) =>
        as(issuer, async (client) => {
          const grant = randomUUID();
          await client.query('BEGIN');
          await seedGrant(a, grant, capability, record, await xactOf(client));
          const result = (
            await client.query<{ r: boolean }>(
              'SELECT platform.open_item_withdraw_tax($1,$2,$3) AS r',
              [grant, ENTITY, record],
            )
          ).rows[0]!.r;
          await client.query('COMMIT');
          return result;
        });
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
      const twoLines = (code = 'TEST-GST-PST'): Line[] => [
        { lineId: randomUUID(), code, base: '10.10' },
        { lineId: randomUUID(), code, base: '10.10' },
      ];
      const taxOf = (assessment: Assessment, id: string) =>
        assessment.components.find((c) => c.componentId === id);
      const putVersion = (code: string, effectiveFrom: string, rate: string) =>
        putCode(a, {
          code,
          label: `${code} (fixture)`,
          active: true,
          version: {
            effectiveFrom,
            components: [component(GST, 'ca', rate, '100')],
          },
        });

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
          // E5: the total is the sum of the component rows, the one value.
          assert.equal(
            result.components
              .reduce((sum, c) => sum + Math.round(Number(c.tax) * 100), 0)
              .toString(),
            '242',
            'the tax total is not the sum of its component rows',
          );
          assert.equal(result.grandTotal, '22.62');
          assert.equal(result.taxPoint, '2026-03-15');
          assert.equal(result.taxPointSource, 'documentDate');
          assert.equal(result.companyId, companyA);
          assert.equal(result.lines.length, 4);
          // Output tax recovers nothing; the registration is the evidence.
          assert.equal(taxOf(result, GST)?.recoverable, '0.00');
          assert.equal(taxOf(result, GST)?.registrationId, gstA);
          assert.equal(result.effect, 'charge');
          assert.equal(result.currency, 'CAD');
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
            'a document before its code has a version was assessed',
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
          const pst = taxOf(lineExempt, PST);
          assert.deepEqual(
            [pst?.taxableBase, pst?.exemptBase, pst?.unrounded, pst?.tax],
            ['10.10', '10.10', '0.7070000000', '0.71'],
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
          // An exempt component is charged by a company not registered for it.
          const unregistered = await issue({
            company: companyB,
            lines: twoLines(),
            exemptions: [
              { componentId: PST, scope: 'party', reason: 'Exempt body E-9' },
            ],
          });
          assert.equal(taxOf(unregistered, PST)?.registrationId, null);
          await assert.rejects(
            issue({
              company: companyA,
              lines: twoLines(),
              exemptions: [
                { componentId: 'ca-sk.pst', scope: 'party', reason: 'typo' },
              ],
            }),
            /tax\.exemptionUnmatched/u,
            'a mistyped exemption fell through to taxed',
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
            'a grant consumed in another transaction was assessed',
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
          // E2: one issue is assessed once, whatever entity it is named under.
          await assert.rejects(
            as(issuer, async (client) => {
              const grant = randomUUID(),
                twice = randomUUID();
              await client.query('BEGIN');
              await seedGrant(a, grant, ISSUE, twice, await xactOf(client));
              for (const entity of [ENTITY, 'example.billing:entity.other'])
                await client.query(
                  'SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,2,$10,$11)',
                  [
                    grant,
                    companyA,
                    entity,
                    twice,
                    'output',
                    'charge',
                    'CAD',
                    null,
                    '2026-03-15',
                    JSON.stringify(twoLines()),
                    '[]',
                  ],
                );
            }),
            /document_tax_once_per_issue/u,
            'one issue was assessed twice under two entity IDs',
          );
          await assert.rejects(
            issue({ company: companyA, lines: twoLines('TEST-OFF') }),
            /tax\.codeInactive/u,
          );
          // A code of another tenant is not a code here.
          await assert.rejects(
            issue({ company: companyA, lines: twoLines('TEST-B-ONLY') }),
            /tax\.codeUnavailable/u,
          );
          await assert.rejects(
            issue({ company: companyA, lines: twoLines(null as never) }),
            /tax\.lineCodeMissing/u,
            'a line with no code was assessed as untaxed',
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: [
                { lineId: randomUUID(), code: 'TEST-GST', base: '1.005' },
              ],
            }),
            /tax\.assessmentInvalid/u,
          );
          await assert.rejects(
            issue({
              company: companyA,
              lines: [
                { lineId: randomUUID(), code: 'TEST-GST', base: '-1.00' },
              ],
            }),
            /tax\.assessmentInvalid/u,
          );
          // E6: one line spelled twice is one line, refused as a duplicate.
          const line = randomUUID();
          await assert.rejects(
            issue({
              company: companyA,
              lines: [
                { lineId: line, code: 'TEST-GST', base: '1.00' },
                { lineId: line.toUpperCase(), code: 'TEST-GST', base: '1.00' },
              ],
            }),
            /tax\.assessmentInvalid/u,
            'a line spelled in two cases was assessed twice',
          );
        },
      );

      await t.test(
        'every line keeps its code, including a code with no components',
        async () => {
          const zero = {
            lineId: randomUUID(),
            code: 'TEST-ZERO',
            base: '5.00',
          };
          const result = await issue({
            company: companyA,
            lines: [zero, ...twoLines('TEST-GST')],
          });
          assert.equal(result.subtotal, '25.20');
          assert.equal(result.taxTotal, '1.01', 'the tax total differs');
          assert.equal(result.documentLines.length, 3);
          assert.ok(
            result.documentLines.some(
              (l) => l.lineId === zero.lineId && l.base === '5.00',
            ),
            'a zero-component line left no row',
          );
        },
      );

      await t.test(
        'a credit carries its own effect and the original tax point, in its currency',
        async () => {
          const credit = await issue({
            company: companyA,
            lines: twoLines(),
            effect: 'credit',
            currency: 'USD',
            declared: '2026-03-15',
          });
          assert.equal(credit.effect, 'credit', 'a credit stored as a charge');
          assert.equal(credit.currency, 'USD', 'the currency was not stored');
          assert.equal(credit.taxTotal, '2.42', 'the credit tax total differs');
          await assert.rejects(
            issue({ company: companyA, lines: twoLines(), effect: 'credit' }),
            /tax\.taxPointMissing/u,
            'a credit with no declared tax point took its own date',
          );
          await assert.rejects(
            issue({ company: companyA, lines: twoLines(), currency: 'cad' }),
            /tax\.assessmentInvalid/u,
          );
        },
      );

      await t.test(
        'input tax recovers its share once, and nothing without a registration',
        async () => {
          const bill = await issue({
            company: companyA,
            lines: twoLines('TEST-GST-HALF'),
            direction: 'input',
          });
          // 2 x 0.505 = 1.01; half of each, 0.2525, would round to 0.25 per
          // line (0.50); once per component: 0.505 -> 0.51.
          assert.equal(taxOf(bill, GST)?.tax, '1.01', 'the input tax differs');
          assert.equal(
            taxOf(bill, GST)?.recoverable,
            '0.51',
            'the recoverable share was not rounded once per component',
          );
          const full = await issue({
            company: companyA,
            lines: twoLines(),
            direction: 'input',
          });
          assert.equal(taxOf(full, GST)?.recoverable, '1.01');
          assert.equal(taxOf(full, PST)?.recoverable, '0.00');
          // Company B is not registered in ca-bc: PST is input tax it bears
          // and recovers nothing; its GST it recovers.
          const other = await issue({
            company: companyB,
            lines: twoLines(),
            direction: 'input',
          });
          assert.equal(taxOf(other, GST)?.recoverable, '1.01');
          const unregistered = await issue({
            company: randomUUID(),
            lines: twoLines('TEST-GST'),
            direction: 'input',
          });
          assert.equal(
            taxOf(unregistered, GST)?.recoverable,
            '0.00',
            'an unregistered company recovered input tax',
          );
          await assert.rejects(
            issue({ company: companyB, lines: twoLines() }),
            /tax\.companyNotRegistered/u,
            'output tax charged by a company not registered for it',
          );
        },
      );

      await t.test(
        'a void marks the assessment withdrawn, and a version may not start on or before a live tax point',
        async () => {
          await putVersion('TEST-E8', '2026-01-01', '5');
          const record = randomUUID();
          await issue({
            company: companyA,
            record,
            lines: twoLines('TEST-E8'),
            declared: '2026-08-01',
          });
          await assert.rejects(
            putVersion('TEST-E8', '2026-07-15', '6'),
            /tax\.versionBeforeAssessed/u,
            'a version started before a live assessment it would contradict',
          );
          await assert.rejects(
            withdraw(record, ISSUE),
            /openItem\.taxUnbound/u,
          );
          assert.equal(await withdraw(record), true);
          assert.equal(
            (await read(tenantReader, record)).withdrawn,
            true,
            'a voided document was not marked withdrawn',
          );
          assert.equal(await withdraw(randomUUID()), false);
          await putVersion('TEST-E8', '2026-07-15', '6');
        },
      );

      await t.test(
        'the preview computes the same figures and stores nothing',
        async () => {
          const preview = await as(
            readerA,
            async (client) =>
              (
                await client.query<{ r: Assessment }>(
                  'SELECT platform.document_tax_preview($1,$2,$3,$4,$5,$6,2,$7,$8) AS r',
                  [
                    companyA,
                    'output',
                    'charge',
                    'CAD',
                    null,
                    '2026-03-15',
                    JSON.stringify(twoLines()),
                    '[]',
                  ],
                )
              ).rows[0]!.r,
          );
          assert.equal(
            preview.grandTotal,
            '22.62',
            'the preview grand total differs',
          );
          await assert.rejects(
            as(readerA, (client) =>
              client.query(
                'SELECT platform.document_tax_preview($1,$2,$3,$4,$5,$6,2,$7,$8)',
                [
                  companyB,
                  'output',
                  'charge',
                  'CAD',
                  null,
                  '2026-03-15',
                  JSON.stringify(twoLines('TEST-GST')),
                  '[]',
                ],
              ),
            ),
            /tax\.readUnavailable/u,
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
            lines: twoLines('TEST-GST'),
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
            await seedGrant(a, grant, ISSUE, record, await xactOf(client));
            await client.query(
              'SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,2,$10,$11)',
              [
                grant,
                companyA,
                ENTITY,
                record,
                'output',
                'charge',
                'CAD',
                '2026-08-01',
                null,
                JSON.stringify(twoLines('TEST-GST')),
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
        'a starter component keeps the starter jurisdiction in every tenant',
        async () => {
          await assert.rejects(
            putCode(a, {
              code: 'TEST-WRONG-JURISDICTION',
              label: 'Wrong (fixture)',
              active: true,
              version: {
                effectiveFrom: '2026-01-01',
                components: [component('ca-sk.pst', 'ca-bc', '6', '0')],
              },
            }),
            /tax\.componentJurisdiction/u,
          );
        },
      );

      await t.test(
        'the evidence is append-only and no runtime role holds a table privilege',
        async () => {
          for (const table of [
            'document_tax_assessments',
            'document_tax_lines',
            'document_tax_line_components',
            'document_tax_component_totals',
            'document_tax_withdrawals',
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
          for (const routine of [
            'north_star_internal.tax_assess_document(uuid,text,uuid,uuid,text,text,text,date,date,integer,jsonb,jsonb)',
            'north_star_internal.tax_compute_document(uuid,text,text,text,date,date,integer,jsonb,jsonb)',
            'north_star_internal.tax_withdraw_document(text,uuid,uuid)',
          ]) {
            const internal = await admin.query<{ x: boolean }>(
              `SELECT has_function_privilege('north_star_runtime', $1, 'EXECUTE') AS x`,
              [routine],
            );
            assert.equal(internal.rows[0]!.x, false, routine);
          }
        },
      );
    } finally {
      admin.release();
      await runtime.end();
    }
  });
}

test('TAX-2 document tax (SQL seam)', world);
