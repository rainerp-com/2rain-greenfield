// postgres-suite: postgres-223 (estimate 70 s)
/**
 * SALES-TAX-T8, who may read the tax report: exactly a person who may open the
 * ledger reports of that company. "Close the books" and entries between
 * companies bring the same engine right and open nothing here. Rates, names
 * and numbers are invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { TaxReportRequest } from '../../packages/postgres-provider/src/tax-report.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  READS_LEDGER,
  READS_REPORTS,
  TAX_A,
  taxReportWorld,
} from '../helpers/tax-report-world.js';

const COLLECTED = {
  from: '2026-01-01',
  through: '2026-03-31',
  behind: { figure: 'collected', currency: 'CAD', tax: TAX_A, account: null },
} as const;

test(
  'SALES-TAX-T8: who may read the tax report',
  { timeout: 900_000 },
  async (t) => {
    const slug = 'tax-report-rights';
    await withEphemeralPostgres(
      slug,
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const w = await taxReportWorld(pool, databaseUrl, slug);
        const { app, scope } = w;
        try {
          const made = async (name: string) => {
            const { id } = await w.company(name);
            await w.issue('fee_note', '2026-01-15', [{ amount: '100' }], {
              company: id,
            });
            return id;
          };
          const [first, other] = [await made('First'), await made('Other')];
          const as = <T>(
            work: (
              view: Parameters<typeof app.runtime.taxReport.read>[0],
            ) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              work,
            );
          const offered = () =>
            as((view) => app.runtime.taxReport.offered(view));
          const read = (
            company: string,
            more: Partial<TaxReportRequest> = {},
          ) =>
            as((view) =>
              app.runtime.taxReport.read(view, {
                company,
                ...COLLECTED,
                ...more,
              }),
            );
          const kind = async (company: string) => (await read(company)).kind;
          /** The database asked by itself, without the reader over it. */
          const asked = (company: string) =>
            as(async (view) => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN READ ONLY');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [...scope, view.principalId],
                );
                return (
                  await client.query<{
                    answer: {
                      behind: { rows: { amount: string; record: string }[] };
                    } | null;
                  }>(
                    'SELECT platform.tax_report_page($1,$2,$3,$4,$5,$6,$7,0,50) AS answer',
                    [
                      company,
                      view.release.releaseId,
                      view.pointer.fence,
                      view.entryPolicyVersion,
                      COLLECTED.from,
                      COLLECTED.through,
                      JSON.stringify(COLLECTED.behind),
                    ],
                  )
                ).rows[0]!.answer;
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            });
          const { holds, everything, role } = await w.secondPerson();
          await holds(first, everything);

          await t.test('without the engine right nothing opens', async () => {
            await holds(first, [READS_REPORTS]);
            assert.deepEqual(
              [await kind(first), await asked(first), await offered()],
              ['unavailable', null, false],
              'a person without the ledger right read the tax report',
            );
          });
          for (const name of [
            'bookkeeping_books_close',
            'bookkeeping_intercompany_post',
            'bookkeeping_intercompany_designate',
          ])
            await t.test(`${name} alone opens nothing here`, async () => {
              const grants = await role(name);
              assert.ok(
                grants.some(([permission]) => permission === READS_LEDGER[0]),
                'the role no longer brings the engine right: ' + name,
              );
              await holds(other, grants);
              assert.equal(
                await asked(other),
                null,
                'the database gave the report to who may not read the ledger reports',
              );
              assert.equal(await kind(other), 'unavailable');
              assert.equal(
                await offered(),
                false,
                'the menu names the report to who may not read the ledger reports',
              );
            });
          await t.test(
            '"Read posted books" opens the report of its company, and no other',
            async () => {
              const grants = await role('bookkeeping_report_read');
              await holds(other, grants);
              assert.equal(await offered(), true);
              const seen = await read(other);
              assert.ok(seen.kind === 'report', JSON.stringify(seen));
              assert.deepEqual(
                seen.behind!.rows.map((r) => [r.amount, r.source, r.document]),
                [['10.00', true, null]],
                'a document the reader may not open was named',
              );
              assert.deepEqual(
                (await asked(other))!.behind.rows.map((r) => [
                  r.amount,
                  r.record,
                ]),
                [['1000', null]],
                'the database named a document the reader may not open',
              );
              // In the first company this person holds the report permission,
              // and the engine right only in the other one.
              assert.deepEqual(
                [await kind(first), await asked(first)],
                ['unavailable', null],
                'the right in one company opened the report of another',
              );
            },
          );
          await t.test(
            'who may open the document reads its number',
            async () => {
              await holds(first, [READS_LEDGER]);
              const named = await read(first);
              assert.ok(named.kind === 'report');
              assert.equal(
                named.behind!.rows[0]!.document?.number,
                'FN-000001',
              );
            },
          );
          await t.test(
            'a right that ends while the report is read shows nothing',
            async (t) => {
              const { queryGateway } = app.runtime;
              const invoke = queryGateway.invoke.bind(queryGateway);
              t.mock.method(
                queryGateway,
                'invoke',
                async (...input: Parameters<typeof invoke>) => {
                  await pool.query(
                    `UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                      WHERE permission_id = $1 AND revoked_at IS NULL`,
                    [READS_REPORTS[0]],
                  );
                  return invoke(...input);
                },
              );
              assert.equal(
                await kind(first),
                'unavailable',
                'the report was shown to who had lost the right meanwhile',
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
