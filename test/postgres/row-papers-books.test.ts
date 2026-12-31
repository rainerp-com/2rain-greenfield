// postgres-suite: postgres-907 (estimate 150 s)
/**
 * YEAR-SLIPS-1, done when, on PostgreSQL: a made-up company pays 40 suppliers in
 * two years. Each payment counts in the year it was made, and the papers of a
 * year, with what got none, are the lines of the bank account itself. Nothing
 * in the code names a supplier, a payment or a year.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BOOKS_COLUMNS as C } from '../../packages/canonical-model/src/books-sources.js';
import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { paperTargets } from '../helpers/linked-paper-design.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';

const SUPPLIERS = 40;
const PARTY = `${NS}:entity.party`;
const layout = draftDocumentTemplate(
  paperTargets(booksAuthored([supplierTypes()])),
  {
    kind: 'addDocumentTemplateRevision',
    entity: PARTY,
    templateEdit: {
      label: 'What we paid you',
      documentKind: 'reportRow',
      heading: 'What we paid you',
      fields: [`${NS}:field.party_name`],
    },
  },
) as unknown as Json;
const REPORT = sourceReportPatch(
  booksAuthored([supplierTypes(), layout]),
  `${NS}:surface.bookkeeping_draft_list`,
  { reads: 'northstar.ledger:source.posted_lines' },
  {
    label: 'Paid, by supplier',
    'keep0.column': C.kind,
    'keep0.answers': 'Owed to suppliers',
    'by0.column': C.partyRecord,
    'figure0.column': C.debit,
    'figure0.label': 'Paid',
    papersLayout: String(layout.templateId),
    papersLeast: '500.00',
    papersCurrency: 'CAD',
  },
);
/** Hundredths, so that nothing is rounded here. */
const cents = (value: string) =>
  BigInt(value.replace('.', '')) * (value.includes('.') ? 1n : 100n);

test(
  '40 suppliers paid in two years: the papers of a year are what left the bank in it',
  { timeout: 900_000 },
  async () => {
    await withMonthlyBooks(
      'row-papers-books',
      [supplierTypes(), layout, REPORT],
      async (w) => {
        const years = [firstOf(-13), firstOf(-1)].map((day) => ({
          day,
          from: `${day.slice(0, 4)}-01-01`,
          through: `${day.slice(0, 4)}-12-31`,
        }));
        assert.notEqual(years[0]!.from, years[1]!.from);
        await w.asOwner(
          'SELECT north_star_internal.ledger_set_books_start($1,$2)',
          [COMPANY, years[0]!.from],
        );
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const own = (local: string) =>
          `${NS}:field.custom_office_payment_${local}`;
        const pay = async (supplier: string, day: string, amount: string) => {
          const recordId = randomUUID();
          const made = await w.world.invoke('custom_office_payment_create', {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: `Paid ${amount}`,
              [own('currency')]: 'CAD',
              [own('document_date')]: day,
              [own('amount')]: amount,
            },
            relations: {
              [`${NS}:relation.custom_office_payment_supplier`]: supplier,
            },
          } as never);
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          await w.issue('custom_office_payment', recordId, bank);
        };
        const suppliers: string[] = [];
        for (let n = 0; n < SUPPLIERS; n += 1)
          suppliers.push(await w.supplier(`Supplier ${String(n)}`));
        for (const [n, supplier] of suppliers.entries()) {
          // Five of them stay under 500.00 in the first year.
          await pay(
            supplier,
            years[0]!.day,
            n < 5 ? '120.15' : `${String(600 + n)}.35`,
          );
          await pay(supplier, years[1]!.day, `${String(1000 + n)}.05`);
        }

        const papers = w.app.runtime.documents!.rowPapers!;
        const as = <T>(run: Parameters<typeof w.app.runtime.entry.run<T>>[1]) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            run,
          );
        for (const [at, { from, through }] of years.entries()) {
          const ask = {
            queryId: reportQueryId(String(REPORT.reportId)),
            company: COMPANY,
            parameters: { from, through },
          };
          const look = await as((view) => papers.look(view, ask));
          const small = at === 0 ? 5 : 0;
          assert.deepEqual(
            [look.papers, look.apart.map(({ kind, count }) => [kind, count])],
            [SUPPLIERS - small, small ? [['below', small]] : []],
          );
          const { digest, last } = look;
          assert.deepEqual(
            await as((view) => papers.make(view, ask, { digest, last })),
            { kind: 'made' },
          );
          // The bank's own lines, not a second run of the report.
          const [left] = await w.asOwner<{ cents: string }>(
            `SELECT sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS cents
               FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
              WHERE l.company_id=$1 AND l.account_id=$2 AND x.accounting_date BETWEEN $3 AND $4`,
            [COMPANY, bank, from, through],
          );
          const { rows: kept } = await w.pool.query<{ v: string; per: string }>(
            `SELECT f->>'v' AS v,f->>'per' AS per FROM platform.report_papers p
               JOIN platform.report_paper_sets s USING (tenant_id,environment_id,set_id), jsonb_array_elements(p.figures) f
              WHERE s.facts->>'from'=$1`,
            [from],
          );
          assert.equal(kept.length, SUPPLIERS - small);
          assert.ok(kept.every(({ per }) => per === 'CAD'));
          const sum = [
            ...kept.map(({ v }) => v),
            ...look.apart.flatMap(({ sums }) => sums.map(({ value }) => value)),
          ].reduce((all, one) => all + cents(one), 0n);
          assert.equal(String(sum), left!.cents);
        }
      },
    );
  },
);
