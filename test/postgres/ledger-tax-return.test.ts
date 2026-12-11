// postgres-suite: postgres-57 (estimate 95 s)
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
import {
  taxReturnAnswer,
  taxReturnFigures,
  taxReturnTies,
} from '../../packages/postgres-provider/src/ledger-tax-return-read.js';

// ACCT-TAX-RETURN-1. Tax evidence and journal entries are written by the
// platform's own definers (ledger_write_entry) or as the frozen evidence rows
// the issue path appends, so the summary is read against real stored facts.
const DOC = 'northstar.app:entity.tax_return_probe';
const role = (name: string) => 'northstar.ledger:role.' + name;
const GST = 'ca.gst',
  BC = 'ca-bc.pst',
  SK = 'ca-sk.pst',
  MB = 'ca-mb.rst';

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
        let readerRole = '';
        for (const [principal, report] of [
          [reader, true],
          [journalOnly, false],
        ] as const) {
          const r = randomUUID();
          if (report) readerRole = r;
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
          [MB, 'ca-mb', 'MB RST'],
        ])
          await admin.query(
            'INSERT INTO platform.tax_components(tenant_id,environment_id,component_id,jurisdiction_id,label) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
            [...scope, id, juris, label],
          );
        const register = async (
          company: string,
          jurisdiction: string,
          number: string,
          from = '2026-01-01',
          to: string | null = null,
        ) => {
          const receipt = randomUUID(),
            id = randomUUID();
          await admin.query(
            "INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details) VALUES ($1,$2,$3,$4,'putRegistration','test','{}')",
            [...scope, receipt, reader],
          );
          await admin.query(
            'INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,registration_number,effective_from,effective_to,receipt_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [...scope, id, company, jurisdiction, number, from, to, receipt],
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
        interface Doc {
          readonly direction?: 'output' | 'input';
          readonly effect?: 'charge' | 'credit';
          /** A declared tax point; the document date otherwise. */
          readonly taxPoint?: string;
          readonly currency?: string;
          readonly assessedAt?: string;
          readonly entity?: string;
          readonly record?: string;
        }
        const assess = async (
          company: string,
          day: string,
          subtotal: string,
          parts: readonly Part[],
          doc: Doc = {},
        ) => {
          const assessment = randomUUID(),
            record = doc.record ?? randomUUID();
          const tax = (
            parts.reduce((s, p) => s + cents(p.tax), 0) / 100
          ).toFixed(2);
          await admin.query(
            `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,
              record_id,invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total,assessed_at)
              VALUES ($1,$2,$3,$4,$5,$6,gen_random_uuid(),$7,$8,$9,$10,$11,2,$12,$13,$12::numeric+$13::numeric,
                coalesce($14::timestamptz,clock_timestamp()))`,
            [
              ...scope,
              assessment,
              company,
              doc.entity ?? DOC,
              record,
              doc.direction ?? 'output',
              doc.effect ?? 'charge',
              doc.currency ?? 'CAD',
              doc.taxPoint ?? day,
              doc.taxPoint ? 'declared' : 'documentDate',
              subtotal,
              tax,
              doc.assessedAt ?? null,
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
                p.exempt ?? '0.00',
                p.tax,
                p.recoverable ?? '0.00',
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
          currency = 'CAD',
        ) =>
          (
            await admin.query<{ id: string }>(
              "SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,$4,$5,$6,NULL) AS id",
              [
                release_id,
                company,
                JSON.stringify({ civil: day }),
                currency,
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
        // The reversing (void) entry of an issue entry, on its own day.
        const reverse = (record: string, entry: string, day: string) =>
          admin.query(
            "SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',NULL,$4,$5)",
            [
              release_id,
              COMPANY,
              JSON.stringify({ civil: day }),
              provenance(record, 'openItem.void'),
              entry,
            ],
          );
        const withdraw = (assessment: string, instant: string) =>
          admin.query(
            'INSERT INTO platform.document_tax_withdrawals(tenant_id,environment_id,assessment_id,invocation_id,withdrawn_at) VALUES ($1,$2,$3,gen_random_uuid(),$4)',
            [...scope, assessment, instant],
          );
        const payable = (id: string) =>
          id === GST ? gstPayable : id === BC ? bcPayable : skPayable;
        // A sale posted on its document date `day` (the issue entry's date).
        const sale = async (
          company: string,
          day: string,
          subtotal: string,
          parts: readonly Part[],
          doc: Doc = {},
        ) => {
          const made = await assess(company, day, subtotal, parts, doc);
          const total = (
            (cents(subtotal) + parts.reduce((s, p) => s + cents(p.tax), 0)) /
            100
          ).toFixed(2);
          const [dr, cr] =
            (doc.effect ?? 'charge') === 'charge' ? ['D', 'C'] : ['C', 'D'];
          const entry = await post(
            company,
            made.record,
            day,
            [
              [cash, dr as 'D', total, 'cash'],
              [revenue, cr as 'C', subtotal, 'revenue'],
              ...parts.map((p): Leg => [
                payable(p.id),
                cr as 'C',
                p.tax,
                'tax_payable',
                p.id,
              ]),
            ],
            doc.currency,
          );
          return { ...made, entry };
        };
        // A supplier bill posted on `day`: recoverable GST to the ITC account,
        // everything else to expense.
        const bill = async (
          day: string,
          subtotal: string,
          parts: readonly Part[],
        ) => {
          const made = await assess(COMPANY, day, subtotal, parts, {
            direction: 'input',
          });
          const recoverable = parts.reduce(
            (s, p) => s + cents(p.recoverable ?? '0'),
            0,
          );
          const tax = parts.reduce((s, p) => s + cents(p.tax), 0);
          const money = (n: number) => (n / 100).toFixed(2);
          await post(COMPANY, made.record, day, [
            [
              expense,
              'D',
              money(cents(subtotal) + tax - recoverable),
              'expense',
            ],
            ...(recoverable
              ? [[itc, 'D', money(recoverable), 'tax_recoverable', GST] as Leg]
              : []),
            [cash, 'C', money(cents(subtotal) + tax), 'cash'],
          ]);
          return made;
        };
        // October, company A: an invoice, its credit note (declaring the
        // invoice's tax point, as the issue path requires), a supplier bill, a
        // purchase with SK PST from an unregistered company (input tax: the
        // real unregistered row) and an invoice voided in December.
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
          { effect: 'credit', taxPoint: '2026-10-05' },
        );
        await bill('2026-10-12', '200.00', [
          { id: GST, tax: '10.00', recoverable: '10.00', registration: gstA },
          { id: BC, tax: '14.00', registration: bcA },
        ]);
        await bill('2026-10-20', '50.00', [
          { id: GST, tax: '2.50', recoverable: '2.50', registration: gstA },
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
        const select =
          'SELECT platform.ledger_tax_return($1,$2,$3,$4,$5,$6) AS page';
        const read = async (
          principal: string,
          company: string,
          from: string,
          to: string,
        ) => {
          await client.query(scopeSql, [...scope, principal]);
          return (
            await client.query<{ page: unknown }>(select, [
              company,
              release_id,
              fence,
              epoch,
              from,
              to,
            ])
          ).rows[0]!.page;
        };
        const period = async (from: string, to: string) =>
          taxReturnFigures(await read(reader, COMPANY, from, to))!;
        const october = () => period('2026-10-01', '2026-10-31');
        const tie = (page: Awaited<ReturnType<typeof october>>) =>
          page.tieOut.map((r) => [
            r.currency,
            r.componentId,
            r.roleId.split('.').at(-1),
            r.evidence,
            r.ledger,
            r.difference,
            r.timing,
            r.unexplained,
          ]);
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
              assert.deepEqual(
                taxReturnAnswer(
                  await read(reader, COMPANY, '2026-10-31', '2026-10-01'),
                ),
                { kind: 'refused' },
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
                  g.line104,
                  g.line106,
                  g.line109,
                  g.nonRecoverable,
                ]),
                [
                  [
                    '123456789RT0001',
                    '90.00',
                    '4.50',
                    '0.00',
                    '12.50',
                    '-8.00',
                    '0.00',
                  ],
                ],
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
                  [SK, null, '0.00', '0.00', '3.00'],
                ],
                'PST summary differs',
              );
              assert.equal(page.coverage.documentsWithoutEntry, 0);
              assert.equal(page.documents.length, 5);
              assert.ok(
                page.documents.every(
                  (d) => d.entryNumber !== null && d.entryDay === d.day,
                ),
                'a document is not dated on its journal entry',
              );
              // The credit note counts on its own issue day, not the tax point
              // it declares (the original's).
              assert.deepEqual(
                page.documents
                  .filter((d) => d.effect === 'credit')
                  .map((d) => [d.day, d.taxPoint, d.subtotal, d.tax]),
                [['2026-10-10', '2026-10-05', '-20.00', '-2.40']],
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
                tie(page),
                [
                  [
                    'CAD',
                    BC,
                    'tax_payable',
                    '5.60',
                    '5.60',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                  [
                    'CAD',
                    GST,
                    'tax_payable',
                    '4.50',
                    '4.50',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                  [
                    'CAD',
                    GST,
                    'tax_recoverable',
                    '12.50',
                    '12.50',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                ],
                'the summary does not tie to the ledger tax accounts',
              );
              assert.deepEqual(page.unattributed, []);
              assert.deepEqual(page.timing, []);
              assert.ok(taxReturnTies(page));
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
              await reverse(voided.record, voided.entry, '2026-12-02');
              await withdraw(voided.assessment, '2026-12-02T15:00:00Z');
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
              const december = await period('2026-12-01', '2026-12-31');
              assert.deepEqual(
                december.gst.map((g) => [g.line101, g.line103]),
                [['-10.00', '-0.50']],
                'the void was not reported in its own period',
              );
              assert.deepEqual(
                december.tieOut.map((r) => [r.difference, r.unexplained]),
                [['0.00', '0.00']],
                'the December reversal does not tie',
              );
              assert.deepEqual(
                december.documents.map((d) => [
                  d.event,
                  d.day,
                  d.entryDay,
                  d.tax,
                ]),
                [['withdrawal', '2026-12-02', '2026-12-02', '-0.50']],
              );
            },
          );
          await t.test(
            'an unposted document and a manual tax entry are flagged',
            async () => {
              await assess(COMPANY, '2026-10-28', '30.00', [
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
              assert.deepEqual(
                tie(page).find((r) => r[1] === GST && r[2] === 'tax_payable'),
                [
                  'CAD',
                  GST,
                  'tax_payable',
                  '6.00',
                  '4.50',
                  '1.50',
                  '0.00',
                  '1.50',
                ],
                'an unposted document hid in the tie-out',
              );
              assert.deepEqual(
                page.unattributed.map((u) => [u.code, u.debitNet]),
                [['2100', '0.25']],
              );
              assert.equal(page.gst[0]!.line103, '6.00');
              assert.equal(taxReturnTies(page), false);
            },
          );
          await t.test(
            'a credit note counts in the period it is issued, not on its declared tax point',
            async () => {
              const prior = await october();
              // Issued and posted 15 November against the 5 October invoice.
              await sale(
                COMPANY,
                '2026-11-15',
                '40.00',
                [
                  { id: GST, tax: '2.00', registration: gstA },
                  { id: BC, tax: '2.80', registration: bcA },
                ],
                { effect: 'credit', taxPoint: '2026-10-05' },
              );
              // Not posted: dated on the business day of its assessment.
              await assess(
                COMPANY,
                '2026-11-20',
                '10.00',
                [{ id: GST, tax: '0.50', registration: gstA }],
                {
                  effect: 'credit',
                  taxPoint: '2026-10-05',
                  assessedAt: '2026-11-20T12:00:00Z',
                },
              );
              const after = await october();
              assert.deepEqual(
                [after.gst, after.pst, after.tieOut, after.documents.length],
                [prior.gst, prior.pst, prior.tieOut, prior.documents.length],
                'a credit note rewrote the period of the invoice it credits',
              );
              const november = await period('2026-11-01', '2026-11-30');
              assert.deepEqual(
                november.gst.map((g) => [g.line101, g.line103]),
                [['-50.00', '-2.50']],
                'the credit notes were not reported when issued',
              );
              assert.deepEqual(
                november.documents.map((d) => [
                  d.day,
                  d.taxPoint,
                  d.entryDay,
                  d.tax,
                ]),
                [
                  ['2026-11-15', '2026-10-05', '2026-11-15', '-4.80'],
                  ['2026-11-20', '2026-10-05', null, '-0.50'],
                ],
              );
              assert.equal(november.coverage.documentsWithoutEntry, 1);
              assert.deepEqual(
                tie(november),
                [
                  [
                    'CAD',
                    BC,
                    'tax_payable',
                    '-2.80',
                    '-2.80',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                  [
                    'CAD',
                    GST,
                    'tax_payable',
                    '-2.50',
                    '-2.00',
                    '-0.50',
                    '0.00',
                    '-0.50',
                  ],
                ],
                'the November credit notes do not tie',
              );
            },
          );
          await t.test(
            'a void dated before a declared tax point is never lost',
            async () => {
              // Invoice dated 30 July declaring an August tax point, voided
              // 31 July: both entries fall in July, both events in August.
              const late = await sale(
                COMPANY,
                '2026-07-30',
                '20.00',
                [{ id: GST, tax: '1.00', registration: gstA }],
                { taxPoint: '2026-08-05' },
              );
              await reverse(late.record, late.entry, '2026-07-31');
              await withdraw(late.assessment, '2026-07-31T12:00:00Z');
              const august = await period('2026-08-01', '2026-08-31');
              assert.deepEqual(
                august.gst.map((g) => [g.line101, g.line103]),
                [['0.00', '0.00']],
                'a voided invoice stayed reported',
              );
              assert.deepEqual(
                august.documents.map((d) => [d.event, d.day, d.entryDay]),
                [
                  ['issue', '2026-08-05', '2026-07-30'],
                  ['withdrawal', '2026-08-05', '2026-07-31'],
                ],
              );
              const july = await period('2026-07-01', '2026-07-31');
              assert.deepEqual(july.gst, []);
              assert.deepEqual(
                july.tieOut,
                [],
                'July entries whose events count in August left a difference',
              );
              assert.deepEqual(
                july.timing.map((m) => [
                  m.inPeriod,
                  m.event,
                  m.day,
                  m.entryDay,
                ]),
                [
                  ['ledger', 'issue', '2026-08-05', '2026-07-30'],
                  ['ledger', 'withdrawal', '2026-08-05', '2026-07-31'],
                ],
              );
              assert.ok(taxReturnTies(july) && taxReturnTies(august));
            },
          );
          await t.test(
            'timing is listed per document and never hides a real difference',
            async () => {
              // Posted 29 May, declaring a 2 June tax point.
              await sale(
                COMPANY,
                '2026-05-29',
                '20.00',
                [{ id: GST, tax: '1.00', registration: gstA }],
                { taxPoint: '2026-06-02' },
              );
              // A May invoice never posted: the same amount, the real error.
              await assess(COMPANY, '2026-05-20', '20.00', [
                { id: GST, tax: '1.00', registration: gstA },
              ]);
              const may = await period('2026-05-01', '2026-05-31');
              assert.deepEqual(
                tie(may),
                [
                  [
                    'CAD',
                    GST,
                    'tax_payable',
                    '1.00',
                    '1.00',
                    '0.00',
                    '-1.00',
                    '1.00',
                  ],
                ],
                'a timing difference hid a real one',
              );
              assert.deepEqual(
                may.timing.map((m) => [m.inPeriod, m.day, m.entryDay, m.tax]),
                [['ledger', '2026-06-02', '2026-05-29', '1.00']],
              );
              assert.equal(taxReturnTies(may), false);
              const june = await period('2026-06-01', '2026-06-30');
              assert.deepEqual(
                tie(june),
                [
                  [
                    'CAD',
                    GST,
                    'tax_payable',
                    '1.00',
                    '0.00',
                    '1.00',
                    '1.00',
                    '0.00',
                  ],
                ],
                'explained timing showed as unexplained',
              );
              assert.deepEqual(
                june.timing.map((m) => [m.inPeriod, m.day, m.entryDay]),
                [['return', '2026-06-02', '2026-05-29']],
              );
              assert.ok(taxReturnTies(june));
            },
          );
          await t.test(
            'exempt base, non-recoverable GST, MB RST, a second currency and an unposted void',
            async () => {
              await sale(COMPANY, '2026-09-03', '100.00', [
                {
                  id: GST,
                  base: '60.00',
                  exempt: '40.00',
                  tax: '3.00',
                  registration: gstA,
                },
                {
                  id: BC,
                  base: '60.00',
                  exempt: '40.00',
                  tax: '4.20',
                  registration: bcA,
                },
              ]);
              await bill('2026-09-05', '100.00', [
                {
                  id: GST,
                  tax: '5.00',
                  recoverable: '3.00',
                  registration: gstA,
                },
              ]);
              // Zero-tax sale with no component: the federal bucket in force.
              await sale(COMPANY, '2026-09-07', '25.00', []);
              await bill('2026-09-08', '40.00', [
                { id: MB, tax: '2.80', registration: null },
              ]);
              await sale(
                COMPANY,
                '2026-09-09',
                '10.00',
                [{ id: GST, tax: '0.50', registration: gstA }],
                { currency: 'USD' },
              );
              const gone = await sale(COMPANY, '2026-09-10', '8.00', [
                { id: GST, tax: '0.40', registration: gstA },
              ]);
              await withdraw(gone.assessment, '2026-09-20T12:00:00Z');
              const page = await period('2026-09-01', '2026-09-30');
              assert.deepEqual(
                page.gst.map((g) => [
                  g.currency,
                  g.registrationNumber,
                  g.line101,
                  g.line103,
                  g.line106,
                  g.line109,
                  g.taxableBase,
                  g.exemptBase,
                  g.nonRecoverable,
                ]),
                [
                  [
                    'CAD',
                    '123456789RT0001',
                    '125.00',
                    '3.00',
                    '3.00',
                    '0.00',
                    '60.00',
                    '40.00',
                    '2.00',
                  ],
                  [
                    'USD',
                    '123456789RT0001',
                    '10.00',
                    '0.50',
                    '0.00',
                    '0.50',
                    '10.00',
                    '0.00',
                    '0.00',
                  ],
                ],
                'September GST lines differ',
              );
              assert.deepEqual(
                page.pst.map((p) => [
                  p.componentId,
                  p.registrationNumber,
                  p.taxableSales,
                  p.exemptSales,
                  p.collected,
                  p.paidOnPurchases,
                  p.selfAssessed,
                ]),
                [
                  [BC, 'PST-1234-5678', '60.00', '40.00', '4.20', '0.00', null],
                  [MB, null, '0.00', '0.00', '0.00', '2.80', null],
                ],
                'September PST differs',
              );
              assert.deepEqual(
                tie(page),
                [
                  [
                    'CAD',
                    BC,
                    'tax_payable',
                    '4.20',
                    '4.20',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                  [
                    'CAD',
                    GST,
                    'tax_payable',
                    '3.00',
                    '3.40',
                    '-0.40',
                    '0.00',
                    '-0.40',
                  ],
                  [
                    'CAD',
                    GST,
                    'tax_recoverable',
                    '3.00',
                    '3.00',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                  [
                    'USD',
                    GST,
                    'tax_payable',
                    '0.50',
                    '0.50',
                    '0.00',
                    '0.00',
                    '0.00',
                  ],
                ],
                'the September tie-out differs',
              );
              assert.deepEqual(page.coverage, {
                documentsWithoutEntry: 0,
                withdrawalsWithoutEntry: 1,
              });
              assert.deepEqual(
                page.documents
                  .filter((d) => d.event === 'withdrawal')
                  .map((d) => [d.day, d.entryDay, d.entryNumber, d.tax]),
                [['2026-09-20', null, null, '-0.40']],
                'a void with no entry was not dated on its withdrawal day',
              );
              assert.equal(page.documents.length, 7);
              assert.equal(taxReturnTies(page), false);
            },
          );
          await t.test(
            'a registration back-dated over an unregistered purchase keeps it unregistered',
            async () => {
              await assess(
                COMPANY,
                '2025-06-10',
                '100.00',
                [{ id: GST, tax: '5.00', registration: null }],
                { direction: 'input' },
              );
              // The catalog accepts any effective_from (0085 tax_put_registration).
              await register(
                COMPANY,
                'ca',
                '555555555RT0001',
                '2025-01-01',
                '2026-01-01',
              );
              const june = await period('2025-06-01', '2025-06-30');
              assert.deepEqual(
                june.gst.map((g) => [
                  g.registrationId,
                  g.line106,
                  g.nonRecoverable,
                ]),
                [[null, '0.00', '5.00']],
                'a back-dated registration lost the unregistered input tax',
              );
            },
          );
          await t.test(
            'a source identity shows through its own released read',
            async () => {
              const type = ns + 'entity.inventory_period_lock';
              await assess(COMPANY, '2026-04-10', '1.00', [], {
                entity: type,
                record: COMPANY, // The provisioned record carries its company's ID.
              });
              const april = await period('2026-04-01', '2026-04-30');
              assert.deepEqual(
                april.documents.map((d) => [d.withheld, d.recordId]),
                [[true, null]],
              );
              await admin.query('BEGIN');
              try {
                await admin.query(
                  'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                  [
                    ...scope,
                    readerRole,
                    ns + 'permission.inventory_period_lock_read',
                    type,
                  ],
                );
                const live = (
                  await admin.query<{ epoch: string }>(
                    "SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)",
                    scope,
                  )
                ).rows[0]!.epoch;
                const shown = taxReturnFigures(
                  (
                    await admin.query<{ page: unknown }>(select, [
                      COMPANY,
                      release_id,
                      fence,
                      live,
                      '2026-04-01',
                      '2026-04-30',
                    ])
                  ).rows[0]!.page,
                )!;
                assert.deepEqual(
                  shown.documents.map((d) => [
                    d.withheld,
                    d.sourceTypeId,
                    d.recordId,
                  ]),
                  [[false, type, COMPANY]],
                  'a permitted source identity stayed withheld',
                );
              } finally {
                await admin.query('ROLLBACK');
              }
            },
          );
          // Last: the history it adds would make every earlier period narrow
          // if the cap counted the company's history.
          await t.test(
            'the 20,000 cap counts the period, not the company history',
            async () => {
              await admin.query(
                `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,
                  record_id,invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
                  SELECT $1,$2,gen_random_uuid(),$3,$4,gen_random_uuid(),gen_random_uuid(),'output','charge','CAD',
                    CASE WHEN g <= 20000 THEN date '2025-03-01' ELSE date '2025-03-02' END,'documentDate',2,1.00,0,1.00
                  FROM generate_series(1,20001) g`,
                [...scope, COMPANY, DOC],
              );
              assert.equal(
                taxReturnAnswer(
                  await read(reader, COMPANY, '2026-10-01', '2026-10-31'),
                ).kind,
                'page',
                'the cap counted company history',
              );
              const edge = await period('2025-03-01', '2025-03-01');
              assert.equal(edge.documents.length, 500);
              assert.equal(edge.documentsOmitted, 19_500);
              assert.equal(edge.gst[0]!.line101, '20000.00');
              assert.deepEqual(
                taxReturnAnswer(
                  await read(reader, COMPANY, '2025-03-01', '2025-03-02'),
                ),
                { kind: 'narrow' },
                '20,001 events in the period were not refused as narrow',
              );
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
