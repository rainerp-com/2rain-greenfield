// postgres-suite: postgres-119 (estimate 6 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import { CURRENCY_MINOR_UNITS_V0 } from '../../packages/canonical-model/src/constants.js';
import {
  DOCUMENT_TOLERANCE_MAX_MINOR,
  DOCUMENT_TOLERANCE_STORED_DEFAULT,
  recommendedDocumentTolerance,
  type DocumentToleranceValue,
  type ToleranceCurrency,
} from '../../packages/canonical-model/src/document-tolerance.js';
import {
  DOCUMENT_TOLERANCE_CONFIGURE_BINDING,
  DocumentToleranceRefusal,
  documentToleranceHistory,
  putDocumentTolerance,
  readDocumentTolerance,
} from '../../packages/postgres-provider/src/document-tolerance-settings.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// P2P-0 TOLERANCE-SETTINGS (PROCURE-TO-PAY design read, amendment 5). One
// tenant with two companies, and a second tenant for the tenant wall. Policy
// rows are seeded directly: the configure permission is a fixed platform ID no
// release declares. Two unrelated setting IDs (a sales shipment and a
// fabricator's mill bill) prove the settings are keyed by setting ID and name
// no document type. Each subtest isolates one guard with its own message, so
// each expected-red control kills exactly one subtest.

const SALES = 'example.sales:setting.shipment_invoice_tolerance';
const MILL = 'example.fabrication:setting.mill_bill_tolerance';
// Refused puts aim here, so a control that admits one changes no other subtest.
const PROBE = 'example.fabrication:setting.refusal_probe';
// Refusals a control turns into a stored revision get their own probe each,
// so a control that admits one leaves the next refusal's revision at 0.
const ROUNDING = 'example.fabrication:setting.rounding_probe';
const OVERSIZE = 'example.fabrication:setting.oversize_probe';
const NEGATIVE = 'example.sales:setting.negative_total_probe';
const LABEL = 'example.fabrication:setting.preset_label';
const REVISION = 'example.fabrication:setting.revision_probe';
const TOTAL = 'example.sales:setting.document_total_tolerance';
const off: DocumentToleranceValue = {
  pricePercent: null,
  lineAbsoluteMinor: 0n,
  documentAbsoluteMinor: null,
  absoluteCurrency: 'CAD',
  overReceiptPercent: '2.5',
  holdFavourable: false,
};

interface Scope {
  tenant: string;
  environment: string;
}

const refusal = (code: string) => (error: unknown) =>
  error instanceof DocumentToleranceRefusal && error.code === code;

test('document tolerance settings', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'document-tolerances',
    async ({ pool, connection }) => {
      const a: Scope = { tenant: randomUUID(), environment: randomUUID() };
      const b: Scope = { tenant: randomUUID(), environment: randomUUID() };
      const companyA = randomUUID();
      const companyB = randomUUID();
      const owner = randomUUID();
      const scopedB = randomUUID();
      const clerk = randomUUID();
      const leaver = randomUUID();
      const withdrawn = randomUUID();
      const demoted = randomUUID();
      const otherTenant = randomUUID();
      const runtime = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 2,
      });
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
        for (const scope of [a, b]) {
          await admin.query(
            'INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)',
            [scope.tenant, `tolerance-${scope.tenant}`],
          );
          await admin.query(
            "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'tolerance')",
            [scope.tenant, scope.environment],
          );
        }
        const role = async (scope: Scope, key: string, configure: boolean) => {
          const id = randomUUID();
          await admin.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [scope.tenant, scope.environment, id, key],
          );
          if (configure)
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [
                scope.tenant,
                scope.environment,
                id,
                DOCUMENT_TOLERANCE_CONFIGURE_BINDING.permissionId,
                DOCUMENT_TOLERANCE_CONFIGURE_BINDING.resourceId,
              ],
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
        const configurer = await role(a, 'tolerance-owner', true);
        await member(a, owner, configurer, null);
        await member(a, leaver, configurer, null);
        // Each on its own granted role, so revoking it touches no one else.
        const withdrawnRole = await role(a, 'tolerance-withdrawn', true);
        await member(a, withdrawn, withdrawnRole, null);
        const demotedRole = await role(a, 'tolerance-demoted', true);
        await member(a, demoted, demotedRole, null);
        // The grant, but through a membership scoped to company B only.
        await member(a, scopedB, configurer, companyB);
        // A tenant-wide member whose role holds no configure grant.
        await member(a, clerk, await role(a, 'clerk', false), null);
        await member(
          b,
          otherTenant,
          await role(b, 'tolerance-owner', true),
          null,
        );

        const as = async <T>(
          principal: string,
          work: (client: PoolClient) => Promise<T>,
          scope: Scope = a,
        ): Promise<T> => {
          const client = await runtime.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [scope.tenant, scope.environment, principal],
            );
            const result = await work(client);
            await client.query('COMMIT');
            return result;
          } catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            client.release();
          }
        };
        const read = (
          principal: string,
          company: string,
          setting: string,
          scope?: Scope,
        ) =>
          as(
            principal,
            (c) => readDocumentTolerance(c, company, setting),
            scope,
          );
        const put = (
          principal: string,
          company: string,
          setting: string,
          expectedRevision: number,
          value: DocumentToleranceValue,
          scope?: Scope,
        ) =>
          as(
            principal,
            (c) =>
              putDocumentTolerance(c, {
                companyId: company,
                settingId: setting,
                expectedRevision,
                value,
              }),
            scope,
          );
        const valueOf = ({
          pricePercent,
          lineAbsoluteMinor,
          documentAbsoluteMinor,
          absoluteCurrency,
          overReceiptPercent,
          holdFavourable,
        }: DocumentToleranceValue): DocumentToleranceValue => ({
          pricePercent,
          lineAbsoluteMinor,
          documentAbsoluteMinor,
          absoluteCurrency,
          overReceiptPercent,
          holdFavourable,
        });
        // Raw SQL put, bypassing the TypeScript checks, so storage is what refuses.
        const rawPut = (
          principal: string,
          company: string,
          setting: string,
          expected: number,
          price: string | null,
          lineAbsolute: string | null,
          currency: string | null,
          overReceipt: string,
          documentAbsolute: string | null = null,
        ) =>
          as(principal, async (c) => {
            await c.query(
              'SELECT platform.document_tolerance_put($1::uuid,$2::text,$3::bigint,$4::numeric,$5::bigint,$6::bigint,$7::text,$8::numeric,true)',
              [
                company,
                setting,
                expected,
                price,
                lineAbsolute,
                documentAbsolute,
                currency,
                overReceipt,
              ],
            );
          });
        const sqlRefusal = (code: string) => (error: unknown) =>
          error instanceof Error && error.message === code;

        await t.test(
          'nothing changes until a business stores a revision',
          async () => {
            const stored = await admin.query(
              'SELECT count(*)::int AS n FROM platform.document_tolerances',
            );
            const granted = await admin.query(
              `SELECT count(*)::int AS n FROM platform.current_policy_permission_grants
            WHERE permission_id = $1 AND tenant_id <> ALL($2::uuid[])`,
              [
                DOCUMENT_TOLERANCE_CONFIGURE_BINDING.permissionId,
                [a.tenant, b.tenant],
              ],
            );
            const first = await read(clerk, companyA, SALES);
            assert.deepEqual(
              {
                rows: stored.rows[0].n,
                grants: granted.rows[0].n,
                revision: first.revision,
                preset: first.preset,
                value: valueOf(first),
              },
              {
                rows: 0,
                grants: 0,
                revision: 0,
                preset: 'storedDefault',
                value: DOCUMENT_TOLERANCE_STORED_DEFAULT,
              },
              'an untouched company does not read the built-in behaviour (any difference holds, nothing over the order)',
            );
          },
        );

        await t.test(
          'the runtime role has no direct access to the rows',
          async () => {
            await assert.rejects(
              as(owner, (c) =>
                c.query('SELECT * FROM platform.document_tolerances'),
              ),
              /permission denied/u,
              'the runtime role read the tolerance table directly',
            );
            // Only platform.document_tolerance_put writes: no table INSERT grant.
            // With INSERT granted, row security still refuses this row; the
            // changed refusal text is what reveals the widened grant.
            await assert.rejects(
              as(owner, (c) =>
                c.query(
                  `INSERT INTO platform.document_tolerances(tenant_id,environment_id,company_id,setting_id,revision,
                     over_receipt_percent,hold_favourable,preset,principal_id)
                   VALUES ($1,$2,$3,$4,1,0,true,'custom',$5)`,
                  [a.tenant, a.environment, companyA, PROBE, owner],
                ),
              ),
              /permission denied for table document_tolerances/u,
              'the runtime role holds a direct INSERT grant on the tolerance table',
            );
          },
        );

        await t.test('off (null) and zero are stored apart', async () => {
          assert.equal(await put(owner, companyA, SALES, 0, off), 1);
          const stored = await read(clerk, companyA, SALES);
          assert.deepEqual(
            { revision: stored.revision, value: valueOf(stored) },
            { revision: 1, value: off },
            'off and zero were conflated',
          );
        });

        await t.test(
          'the Recommended preset is one put and reads back exactly',
          async () => {
            const recommended = recommendedDocumentTolerance('CAD');
            assert.equal(await put(owner, companyA, MILL, 0, recommended), 1);
            const stored = await read(owner, companyA, MILL);
            assert.deepEqual(
              { preset: stored.preset, value: valueOf(stored) },
              { preset: 'recommended', value: recommended },
              'the Recommended preset did not read back as stored',
            );
          },
        );

        await t.test(
          'settings are keyed by setting ID and company',
          async () => {
            const untouched = await read(owner, companyB, SALES);
            const sales = await read(owner, companyA, SALES);
            assert.deepEqual(
              [
                untouched.revision,
                valueOf(untouched),
                sales.revision,
                sales.preset,
              ],
              [0, DOCUMENT_TOLERANCE_STORED_DEFAULT, 1, 'custom'],
              "one company or setting read another one's limits",
            );
          },
        );

        await t.test(
          'a member without the configure grant is refused',
          async () => {
            await assert.rejects(
              put(clerk, companyA, PROBE, 0, DOCUMENT_TOLERANCE_STORED_DEFAULT),
              refusal('DOCUMENT_TOLERANCE_DENIED'),
              'a member without the grant changed tolerances',
            );
          },
        );

        await t.test(
          'company wall: a grant scoped to company B cannot write company A',
          async () => {
            assert.equal(await put(scopedB, companyB, SALES, 0, off), 1);
            await assert.rejects(
              put(
                scopedB,
                companyA,
                PROBE,
                0,
                DOCUMENT_TOLERANCE_STORED_DEFAULT,
              ),
              refusal('DOCUMENT_TOLERANCE_DENIED'),
              "company B's member wrote company A's tolerance",
            );
          },
        );

        await t.test(
          'company wall: a member scoped to company B cannot read company A',
          async () => {
            await assert.rejects(
              read(scopedB, companyA, SALES),
              refusal('DOCUMENT_TOLERANCE_UNREADABLE'),
              "company B's member read company A's tolerance",
            );
            assert.deepEqual(
              await as(scopedB, (c) =>
                documentToleranceHistory(c, companyA, SALES),
              ),
              [],
              "company B's member read company A's tolerance history",
            );
          },
        );

        await t.test(
          'tenant wall: another tenant reads only its own settings',
          async () => {
            const elsewhere = await read(otherTenant, companyA, SALES, b);
            assert.deepEqual(
              [elsewhere.revision, valueOf(elsewhere)],
              [0, DOCUMENT_TOLERANCE_STORED_DEFAULT],
              "a tenant read another tenant's tolerance",
            );
            assert.deepEqual(
              await as(
                otherTenant,
                (c) => documentToleranceHistory(c, companyA, SALES),
                b,
              ),
              [],
              "a tenant read another tenant's tolerance history",
            );
          },
        );

        await t.test(
          'an edit of an older revision is refused, never applied',
          async () => {
            assert.equal(
              await put(
                owner,
                companyA,
                SALES,
                1,
                DOCUMENT_TOLERANCE_STORED_DEFAULT,
              ),
              2,
            );
            await assert.rejects(
              put(
                owner,
                companyA,
                SALES,
                1,
                recommendedDocumentTolerance('CAD'),
              ),
              refusal('DOCUMENT_TOLERANCE_STALE'),
              'a stale edit overwrote a newer revision',
            );
            const current = await read(owner, companyA, SALES);
            assert.deepEqual(
              [current.revision, current.preset],
              [2, 'storedDefault'],
            );
          },
        );

        await t.test('a revoked membership is refused live', async () => {
          assert.equal(await put(leaver, companyA, MILL, 1, off), 2);
          await admin.query(
            'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
            [a.tenant, a.environment, leaver],
          );
          await assert.rejects(
            put(leaver, companyA, PROBE, 0, DOCUMENT_TOLERANCE_STORED_DEFAULT),
            refusal('DOCUMENT_TOLERANCE_DENIED'),
            'a revoked member changed tolerances',
          );
        });

        await t.test('a revoked configure grant is refused live', async () => {
          await admin.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at = now() WHERE (tenant_id,environment_id,role_id)=($1,$2,$3)',
            [a.tenant, a.environment, withdrawnRole],
          );
          await assert.rejects(
            put(
              withdrawn,
              companyA,
              PROBE,
              0,
              DOCUMENT_TOLERANCE_STORED_DEFAULT,
            ),
            refusal('DOCUMENT_TOLERANCE_DENIED'),
            'a withdrawn configure grant changed tolerances',
          );
        });

        await t.test('a revoked role is refused live', async () => {
          await admin.query(
            'UPDATE platform.current_policy_roles SET revoked_at = now() WHERE (tenant_id,environment_id,role_id)=($1,$2,$3)',
            [a.tenant, a.environment, demotedRole],
          );
          await assert.rejects(
            put(demoted, companyA, PROBE, 0, DOCUMENT_TOLERANCE_STORED_DEFAULT),
            refusal('DOCUMENT_TOLERANCE_DENIED'),
            'a member of a revoked role changed tolerances',
          );
          await assert.rejects(
            read(demoted, companyA, SALES),
            refusal('DOCUMENT_TOLERANCE_UNREADABLE'),
            'a member of a revoked role read tolerances',
          );
        });

        await t.test('every revision is kept with who stored it', async () => {
          const history = await as(owner, (c) =>
            documentToleranceHistory(c, companyA, MILL),
          );
          assert.deepEqual(
            history.map((row) => [row.revision, row.preset, row.principalId]),
            [
              [1, 'recommended', owner],
              [2, 'custom', leaver],
            ],
            'the change history lost a revision or its author',
          );
          for (const statement of [
            'UPDATE platform.document_tolerances SET price_percent = 50',
            'DELETE FROM platform.document_tolerances',
            'TRUNCATE platform.document_tolerances',
          ])
            await assert.rejects(
              admin.query(statement),
              /DOCUMENT_TOLERANCE_APPEND_ONLY/u,
              `a tolerance revision was rewritten: ${statement}`,
            );
        });

        await t.test(
          'a limit finer than four decimal places is refused, never rounded',
          async () => {
            await assert.rejects(
              rawPut(owner, companyB, ROUNDING, 0, '1.00005', null, null, '0'),
              sqlRefusal('DOCUMENT_TOLERANCE_INVALID'),
              'a price limit was silently rounded',
            );
            await assert.rejects(
              rawPut(owner, companyB, ROUNDING, 0, '1', null, null, '1.00005'),
              sqlRefusal('DOCUMENT_TOLERANCE_INVALID'),
              'an over-receipt allowance was silently rounded',
            );
          },
        );

        await t.test('storage refuses limits outside their range', async () => {
          for (const [price, line, currency, over] of [
            ['-1', null, null, '0'],
            ['100.5', null, null, '0'],
            ['1', null, null, '101'],
            ['1', '-1', 'CAD', '0'],
            ['1', '500', null, '0'],
            ['1', null, 'CAD', '0'],
            ['1', '500', 'cad', '0'],
          ] as const)
            await assert.rejects(
              rawPut(owner, companyB, MILL, 0, price, line, currency, over),
              sqlRefusal('DOCUMENT_TOLERANCE_INVALID'),
              `storage admitted price ${price} line ${line} ${currency} over ${over}`,
            );
          await assert.rejects(
            rawPut(owner, companyB, 'not a setting', 0, '1', null, null, '0'),
            sqlRefusal('DOCUMENT_TOLERANCE_INVALID'),
            'storage admitted a setting ID that is not canonical',
          );
        });

        await t.test(
          'a value too large for storage is refused by name, never by a raw database error',
          async () => {
            for (const [price, over] of [
              ['100000', '0'],
              ['1', '100000'],
              ['Infinity', '0'],
              ['NaN', '0'],
            ] as const)
              await assert.rejects(
                rawPut(owner, companyB, OVERSIZE, 0, price, null, null, over),
                sqlRefusal('DOCUMENT_TOLERANCE_INVALID'),
                `an oversized percentage (price ${price} over ${over}) was refused by a raw database error`,
              );
            await assert.rejects(
              put(owner, companyB, OVERSIZE, 0, {
                ...off,
                lineAbsoluteMinor: DOCUMENT_TOLERANCE_MAX_MINOR + 1n,
              }),
              refusal('DOCUMENT_TOLERANCE_INVALID'),
              'an amount limit beyond bigint was refused by a raw database error',
            );
          },
        );

        await t.test(
          'the preset label follows the stored values, never the caller',
          async () => {
            const currencies = Object.keys(
              CURRENCY_MINOR_UNITS_V0,
            ) as ToleranceCurrency[];
            const cad = recommendedDocumentTolerance('CAD');
            const puts: DocumentToleranceValue[] = [
              ...currencies.map((c) => recommendedDocumentTolerance(c)),
              { ...cad, pricePercent: '100' },
              { ...cad, lineAbsoluteMinor: 501n },
              { ...cad, documentAbsoluteMinor: 0n },
              { ...cad, overReceiptPercent: '100', holdFavourable: false },
              { ...DOCUMENT_TOLERANCE_STORED_DEFAULT, holdFavourable: false },
              { ...DOCUMENT_TOLERANCE_STORED_DEFAULT, overReceiptPercent: '5' },
              // One condition of the label each: drop it from the SQL and its
              // row reads as a preset it is not.
              { ...DOCUMENT_TOLERANCE_STORED_DEFAULT, pricePercent: null },
              {
                ...DOCUMENT_TOLERANCE_STORED_DEFAULT,
                lineAbsoluteMinor: 0n,
                absoluteCurrency: 'CAD',
              },
              {
                ...DOCUMENT_TOLERANCE_STORED_DEFAULT,
                documentAbsoluteMinor: 0n,
                absoluteCurrency: 'CAD',
              },
              { ...cad, overReceiptPercent: '5' },
              { ...cad, holdFavourable: false },
              { ...cad, absoluteCurrency: 'EUR' },
              DOCUMENT_TOLERANCE_STORED_DEFAULT,
            ];
            for (const [index, value] of puts.entries())
              assert.equal(
                await put(owner, companyA, LABEL, index, value),
                index + 1,
              );
            const history = await as(owner, (c) =>
              documentToleranceHistory(c, companyA, LABEL),
            );
            assert.deepEqual(
              history.map((row) => row.preset),
              [
                ...currencies.map(() => 'recommended'),
                ...puts.slice(currencies.length, -1).map(() => 'custom'),
                'storedDefault',
              ],
              'the change record labels a change with a preset its values are not',
            );
          },
        );

        await t.test(
          'an edited revision that is not a whole number is refused by name, never by a raw database error',
          async () => {
            for (const revision of [1.5, 2 ** 63])
              await assert.rejects(
                put(owner, companyB, REVISION, revision, off),
                refusal('DOCUMENT_TOLERANCE_INVALID'),
                `an edited revision of ${revision} was refused by a raw database error`,
              );
            assert.equal(
              (await read(owner, companyB, REVISION)).revision,
              0,
              'a refused revision stored a tolerance',
            );
            assert.equal(
              (
                await as(owner, (c) =>
                  documentToleranceHistory(c, companyB, REVISION),
                )
              ).length,
              0,
              'a refused revision stored a tolerance',
            );
          },
        );

        await t.test(
          'a document-total limit is stored exactly, and a negative one refused',
          async () => {
            const total = (documentAbsoluteMinor: bigint) => ({
              ...off,
              pricePercent: '1',
              documentAbsoluteMinor,
            });
            for (const [revision, limit] of [
              [1, 0n],
              [2, 250_000n],
              [3, DOCUMENT_TOLERANCE_MAX_MINOR],
            ] as const) {
              assert.equal(
                await put(owner, companyA, TOTAL, revision - 1, total(limit)),
                revision,
              );
              const stored = await read(clerk, companyA, TOTAL);
              assert.deepEqual(
                valueOf(stored),
                total(limit),
                'a document-total limit did not read back as stored',
              );
            }
            await assert.rejects(
              rawPut(owner, companyB, NEGATIVE, 0, '1', null, 'CAD', '0', '-1'),
              sqlRefusal('DOCUMENT_TOLERANCE_INVALID'),
              'storage admitted a negative document-total limit',
            );
          },
        );
      } finally {
        admin.release();
        await runtime.end();
      }
    },
  );
});
