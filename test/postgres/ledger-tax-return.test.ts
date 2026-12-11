// postgres-suite: postgres-57 (estimate 75 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { taxReturnFigures } from '../../packages/postgres-provider/src/ledger-tax-return-read.js';

// ACCT-TAX-RETURN-1. Tax evidence and journal entries are written by the
// platform's own definers (ledger_write_entry) or as the frozen evidence rows
// the issue path appends, so the summary is read against real stored facts.
const DOC = 'northstar.app:entity.tax_return_probe';
const role = (name: string) => 'northstar.ledger:role.' + name;
const GST = 'ca.gst',
  BC = 'ca-bc.pst',
  SK = 'ca-sk.pst';

interface Part {
  readonly id: string;
  readonly base?: string;
  readonly exempt?: string;
  readonly tax: string;
  readonly recoverable?: string;
  readonly registration: string | null;
}

test('GST and PST return summary', { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres(
    'ledger-tax-return',
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
      const slug = 'ledger-tax-return';
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        tenantSlug: slug,
      });
      const admin = await pool.connect();
      const runtime = new pg.Pool({ ...c, user: 'north_star_runtime', max: 1 });
      try {
        const b = randomUUID(),
          reader = randomUUID(),
          journalOnly = randomUUID();
        const world = worldOver(app.runtime, slug, databaseUrl, slug);
        const ns = 'northstar.app:';
        assert.equal(
          (
            await world.invoke('legal_entity_create', {
              recordId: b,
              relations: {},
              values: {
                [ns + 'field.legal_entity_code']: 'TXB',
                [ns + 'field.legal_entity_name']: 'Second company',
                [ns + 'field.legal_entity_is_default']: false,
                [ns + 'field.legal_entity_status']:
                  ns + 'option.legal_entity_status_active',
              },
            })
          ).outcome,
          'succeeded',
        );
        const { tenant_id, environment_id, release_id, fence } = (
          await admin.query<{
            tenant_id: string;
            environment_id: string;
            release_id: string;
            fence: string;
          }>(
            'SELECT p.* FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id=p.tenant_id WHERE t.slug=$1',
            [slug],
          )
        ).rows[0]!;
        const scope = [tenant_id, environment_id];
        const scopeSql =
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)";
        await admin.query(scopeSql, [...scope, reader]);
        await seedBusinessCalendar(admin, {
          tenantId: tenant_id,
          timeZone: 'UTC',
          boundary: '00:00',
        });
        // Two principals, both scoped to COMPANY: one holds the journal grant
        // and the bookkeeping report permission, one the journal grant only.
        for (const [principal, report] of [
          [reader, true],
          [journalOnly, false],
        ] as const) {
          const r = randomUUID();
          await admin.query(
            "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'tax_return_'||$4)",
            [...scope, r, report ? 'reader' : 'journal'],
          );
          await admin.query(
            "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
            [...scope, r],
          );
          if (report)
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [
                ...scope,
                r,
                ns + 'permission.bookkeeping_report_read',
                ns + 'entity.legal_entity',
              ],
            );
          await admin.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
            [...scope, principal, r, COMPANY],
          );
        }
        const epoch = (
          await admin.query<{ epoch: string }>(
            "SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)",
            scope,
          )
        ).rows[0]!.epoch;
        for (const [id, juris, label] of [
          [GST, 'ca', 'GST'],
          [BC, 'ca-bc', 'BC PST'],
          [SK, 'ca-sk', 'SK PST'],
        ])
          await admin.query(
            'INSERT INTO platform.tax_components(tenant_id,environment_id,component_id,jurisdiction_id,label) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
            [...scope, id, juris, label],
          );
        const register = async (
          company: string,
          jurisdiction: string,
          number: string,
        ) => {
          const receipt = randomUUID(),
            id = randomUUID();
          await admin.query(
            "INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details) VALUES ($1,$2,$3,$4,'putRegistration','test','{}')",
            [...scope, receipt, reader],
          );
          await admin.query(
            "INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,registration_number,effective_from,receipt_id) VALUES ($1,$2,$3,$4,$5,$6,'2026-01-01',$7)",
            [...scope, id, company, jurisdiction, number, receipt],
          );
          return id;
        };
        const gstA = await register(COMPANY, 'ca', '123456789RT0001');
        const bcA = await register(COMPANY, 'ca-bc', 'PST-1234-5678');
        const gstB = await register(b, 'ca', '987654321RT0001');
        // The same account IDs in both companies.
        const cash = randomUUID(),
          revenue = randomUUID(),
          expense = randomUUID(),
          gstPayable = randomUUID(),
          bcPayable = randomUUID(),
          skPayable = randomUUID(),
          itc = randomUUID();
        for (const company of [COMPANY, b]) {
          await admin.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [company],
          );
          await admin.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [company],
          );
          for (const [id, code, kind, label] of [
            [cash, '1000', 'cash', 'Cash'],
            [itc, '1200', 'tax_recoverable', 'GST recoverable'],
            [gstPayable, '2100', 'tax_payable', 'GST payable'],
            [bcPayable, '2110', 'tax_payable', 'BC PST payable'],
            [skPayable, '2120', 'tax_payable', 'SK PST payable'],
            [revenue, '4000', 'revenue', 'Revenue'],
            [expense, '5000', 'expense', 'Expense'],
          ])
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [company, id, code, role(kind!), label],
            );
        }
        const cents = (v: string) => Math.round(Number(v) * 100);
        const assess = async (
          company: string,
          direction: 'output' | 'input',
          effect: 'charge' | 'credit',
          taxPoint: string,
          subtotal: string,
          parts: readonly Part[],
        ) => {
          const assessment = randomUUID(),
            record = randomUUID();
          const tax = (
            parts.reduce((s, p) => s + cents(p.tax), 0) / 100
          ).toFixed(2);
          await admin.query(
            `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,
              record_id,invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
              VALUES ($1,$2,$3,$4,$5,$6,gen_random_uuid(),$7,$8,'CAD',$9,'documentDate',2,$10,$11,$10::numeric+$11::numeric)`,
            [
              ...scope,
              assessment,
              company,
              DOC,
              record,
              direction,
              effect,
              taxPoint,
              subtotal,
              tax,
            ],
          );
          for (const p of parts)
            await admin.query(
              `INSERT INTO platform.document_tax_component_totals(tenant_id,environment_id,assessment_id,component_id,jurisdiction_id,
                taxable_base,exempt_base,unrounded,tax,recoverable,registration_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10)`,
              [
                ...scope,
                assessment,
                p.id,
                p.id.split('.')[0],
                p.base ?? subtotal,
                p.exempt ?? '0',
                p.tax,
                p.recoverable ?? '0',
                p.registration,
              ],
            );
          return { assessment, record };
        };
        const provenance = (record: string, reasonCode: string) =>
          JSON.stringify({
            sourceTypeId: DOC,
            recordId: record,
            sourceHeaderRevision: 2,
            sourceLineSetVersion: 0,
            ruleId: 'test.tax_return',
            ruleVersion: 1,
            reasonCode,
          });
        type Leg = readonly [string, 'D' | 'C', string, string?, string?];
        const post = async (
          company: string,
          record: string,
          day: string,
          legs: readonly Leg[],
        ) =>
          (
            await admin.query<{ id: string }>(
              "SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL) AS id",
              [
                release_id,
                company,
                JSON.stringify({ civil: day }),
                JSON.stringify(
                  legs.map(
                    ([accountId, side, amount, roleName, qualifier]) => ({
                      accountId,
                      side,
                      amount: cents(amount),
                      roleId: role(roleName ?? ''),
                      qualifier: qualifier ?? null,
                    }),
                  ),
                ),
                provenance(record, 'openItem.issue'),
              ],
            )
          ).rows[0]!.id;
        const sale = async (
          company: string,
          day: string,
          subtotal: string,
          parts: readonly Part[],
          effect: 'charge' | 'credit' = 'charge',
        ) => {
          const doc = await assess(
            company,
            'output',
            effect,
            day,
            subtotal,
            parts,
          );
          const total = (
            (cents(subtotal) + parts.reduce((s, p) => s + cents(p.tax), 0)) /
            100
          ).toFixed(2);
          const [dr, cr] = effect === 'charge' ? ['D', 'C'] : ['C', 'D'];
          const entry = await post(company, doc.record, day, [
            [cash, dr as 'D', total, 'cash'],
            [revenue, cr as 'C', subtotal, 'revenue'],
            ...parts.map((p): Leg => [
              p.id === GST ? gstPayable : p.id === BC ? bcPayable : skPayable,
              cr as 'C',
              p.tax,
              'tax_payable',
              p.id,
            ]),
          ]);
          return { ...doc, entry };
        };
        // October, company A: an invoice, a credit note, a supplier bill, an
        // unregistered SK sale and an invoice voided in December.
        await sale(COMPANY, '2026-10-05', '100.00', [
          { id: GST, tax: '5.00', registration: gstA },
          { id: BC, tax: '7.00', registration: bcA },
        ]);
        await sale(
          COMPANY,
          '2026-10-10',
          '20.00',
          [
            { id: GST, tax: '1.00', registration: gstA },
            { id: BC, tax: '1.40', registration: bcA },
          ],
          'credit',
        );
        const bill = await assess(
          COMPANY,
          'input',
          'charge',
          '2026-10-12',
          '200.00',
          [
            { id: GST, tax: '10.00', recoverable: '10.00', registration: gstA },
            { id: BC, tax: '14.00', registration: bcA },
          ],
        );
        await post(COMPANY, bill.record, '2026-10-12', [
          [expense, 'D', '214.00', 'expense'],
          [itc, 'D', '10.00', 'tax_recoverable', GST],
          [cash, 'C', '224.00', 'cash'],
        ]);
        await sale(COMPANY, '2026-10-20', '50.00', [
          { id: GST, tax: '2.50', registration: gstA },
          { id: SK, tax: '3.00', registration: null },
        ]);
        const voided = await sale(COMPANY, '2026-10-25', '10.00', [
          { id: GST, tax: '0.50', registration: gstA },
        ]);
        // Company B: same account IDs, its own registration, same month.
        await sale(b, '2026-10-06', '1000.00', [
          { id: GST, tax: '50.00', registration: gstB },
        ]);

        const client = await runtime.connect();
        const read = async (
          principal: string,
          company: string,
          from: string,
          to: string,
        ) => {
          await client.query(scopeSql, [...scope, principal]);
          return (
            await client.query<{ page: unknown }>(
              'SELECT platform.ledger_tax_return($1,$2,$3,$4,$5,$6) AS page',
              [company, release_id, fence, epoch, from, to],
            )
          ).rows[0]!.page;
        };
        const october = async () =>
          taxReturnFigures(
            await read(reader, COMPANY, '2026-10-01', '2026-10-31'),
          )!;
        try {
          let before: unknown;
          await t.test(
            'the report permission and the company grant are both required',
            async () => {
              assert.ok(
                await read(reader, COMPANY, '2026-10-01', '2026-10-31'),
                'the permitted reader saw nothing',
              );
              assert.equal(
                await read(journalOnly, COMPANY, '2026-10-01', '2026-10-31'),
                null,
                'journal read alone opened the tax return',
              );
              assert.equal(
                await read(reader, b, '2026-10-01', '2026-10-31'),
                null,
                'a company-scoped reader opened another company',
              );
              assert.equal(
                await read(reader, COMPANY, '2026-10-31', '2026-10-01'),
                null,
              );
            },
          );
          await t.test(
            'October GST return lines and PST summary, to the cent',
            async () => {
              const page = await october();
              before = page;
              assert.deepEqual(
                page.gst.map((g) => [
                  g.registrationNumber,
                  g.line101,
                  g.line103,
                  g.line106,
                  g.line109,
                ]),
                [['123456789RT0001', '140.00', '7.00', '10.00', '-3.00']],
                'GST return lines include another company',
              );
              assert.deepEqual(
                page.pst.map((p) => [
                  p.componentId,
                  p.registrationNumber,
                  p.taxableSales,
                  p.collected,
                  p.paidOnPurchases,
                ]),
                [
                  [BC, 'PST-1234-5678', '80.00', '5.60', '14.00'],
                  [SK, null, '50.00', '3.00', '0'],
                ],
                'PST summary differs',
              );
              assert.equal(page.coverage.documentsWithoutEntry, 0);
              assert.equal(page.documents.length, 5);
              assert.ok(
                page.documents.every((d) => d.entryNumber !== null),
                'a document lost its journal entry',
              );
              // The probe type is not a released record type: the figures
              // count, its identity is withheld (fail closed).
              assert.ok(page.documents.every((d) => d.withheld && !d.recordId));
            },
          );
          await t.test(
            'taxed postings reconcile to the ledger tax accounts',
            async () => {
              const page = await october();
              assert.deepEqual(
                page.tieOut.map((r) => [
                  r.componentId,
                  r.roleId.split('.').at(-1),
                  r.evidence,
                  r.ledger,
                  r.difference,
                ]),
                [
                  [BC, 'tax_payable', '5.60', '5.60', '0.00'],
                  [SK, 'tax_payable', '3.00', '3.00', '0.00'],
                  [GST, 'tax_payable', '7.00', '7.00', '0.00'],
                  [GST, 'tax_recoverable', '10.00', '10.00', '0.00'],
                ],
                'the summary does not tie to the ledger tax accounts',
              );
              assert.deepEqual(page.unattributed, []);
            },
          );
          await t.test(
            'a December void leaves October and reverses in December',
            async () => {
              const original = (
                await admin.query<{ day: string }>(
                  'SELECT accounting_date::text AS day FROM platform.ledger_entries WHERE entry_id=$1',
                  [voided.entry],
                )
              ).rows[0]!;
              assert.equal(original.day, '2026-10-25');
              await admin.query(
                "SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',NULL,$4,$5)",
                [
                  release_id,
                  COMPANY,
                  JSON.stringify({ civil: '2026-12-02' }),
                  provenance(voided.record, 'openItem.void'),
                  voided.entry,
                ],
              );
              await admin.query(
                "INSERT INTO platform.document_tax_withdrawals(tenant_id,environment_id,assessment_id,invocation_id,withdrawn_at) VALUES ($1,$2,$3,gen_random_uuid(),'2026-12-02T15:00:00Z')",
                [...scope, voided.assessment],
              );
              const page = await october();
              assert.deepEqual(
                [page.gst, page.pst, page.tieOut],
                [
                  (before as typeof page).gst,
                  (before as typeof page).pst,
                  (before as typeof page).tieOut,
                ],
                'a later void rewrote October',
              );
              const december = taxReturnFigures(
                await read(reader, COMPANY, '2026-12-01', '2026-12-31'),
              )!;
              assert.deepEqual(
                december.gst.map((g) => [g.line101, g.line103]),
                [['-10.00', '-0.50']],
                'the void was not reported in its own period',
              );
              assert.deepEqual(
                december.tieOut.map((r) => r.difference),
                ['0.00'],
                'the December reversal does not tie',
              );
              assert.deepEqual(
                december.documents.map((d) => [d.event, d.day, d.tax]),
                [['withdrawal', '2026-12-02', '-0.50']],
              );
            },
          );
          await t.test(
            'an unposted document and a manual tax entry are flagged',
            async () => {
              await assess(COMPANY, 'output', 'charge', '2026-10-28', '30.00', [
                { id: GST, tax: '1.50', registration: gstA },
              ]);
              await admin.query(
                "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)",
                [
                  release_id,
                  COMPANY,
                  JSON.stringify({ civil: '2026-10-30' }),
                  JSON.stringify([
                    { accountId: gstPayable, side: 'D', amount: 25 },
                    { accountId: cash, side: 'C', amount: 25 },
                  ]),
                  JSON.stringify({
                    operationReceiptId: randomUUID(),
                    entryOrdinal: 1,
                  }),
                ],
              );
              const page = await october();
              assert.equal(
                page.coverage.documentsWithoutEntry,
                1,
                'coverage miscounted unposted documents',
              );
              assert.equal(
                page.tieOut.find(
                  (r) => r.componentId === GST && r.roleId.endsWith('payable'),
                )!.difference,
                '1.50',
                'an unposted document hid in the tie-out',
              );
              assert.deepEqual(
                page.unattributed.map((u) => [u.code, u.debitNet]),
                [['2100', '0.25']],
              );
              assert.equal(page.gst[0]!.line103, '8.50');
            },
          );
        } finally {
          client.release();
        }
      } finally {
        admin.release();
        await runtime.end();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
