// JOB-PROFITABILITY-1: the record page renders margin, revenue and cost by
// account group, and the postings behind them, escaping every value.
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderRecordProfitability } from '../../apps/web/src/component-registry.js';

const report = {
  status: 'available' as const,
  cutover: '2026-01-01T00:00:00Z',
  months: [],
  totals: [
    { currency: 'CAD', revenue: '1000.00', cost: '750.00', margin: '250.00' },
  ],
  accounts: [
    {
      currency: 'CAD',
      class: 'income' as const,
      group: 'northstar.ledger:role.revenue',
      accountCode: '4000',
      accountLabel: 'Sales <b>',
      amount: '1000.00',
    },
    {
      currency: 'CAD',
      class: 'expense' as const,
      group: 'northstar.ledger:role.cost_of_sales',
      accountCode: '5000',
      accountLabel: 'Materials',
      amount: '750.00',
    },
  ],
  postings: [
    {
      entryId: '00000000-0000-4000-8000-000000000001',
      entryNumber: '7',
      line: 2,
      day: '2026-03-01',
      kind: 'manual',
      accountCode: '4000',
      currency: 'CAD',
      side: 'credit' as const,
      amount: '1000.00',
    },
  ],
  postingsTruncated: true,
};

test('the record page shows margin, groups and postings', () => {
  const html = renderRecordProfitability(report);
  assert.match(
    html,
    /<td>CAD<\/td><td>1000\.00<\/td><td>750\.00<\/td><td>250\.00<\/td>/u,
  );
  assert.match(
    html,
    /<td>Cost<\/td><td>Cost of sales<\/td><td>5000 Materials/u,
  );
  assert.match(html, /Sales &lt;b&gt;/u);
  assert.doesNotMatch(html, /Sales <b>/u);
  assert.match(
    html,
    /<td>7 line 2<\/td><td>2026-03-01<\/td><td>4000<\/td><td>CAD<\/td><td><\/td><td>1000\.00<\/td>/u,
  );
  assert.match(html, /Showing the first 1 postings/u);
});

test('a report from before the profitability read renders only the months', () => {
  const older: Parameters<typeof renderRecordProfitability>[0] = {
    status: 'available',
    cutover: report.cutover,
    months: [],
  };
  assert.equal(renderRecordProfitability(older), '');
});

test('a month of an invoice or bill line counts as that line, not as a journal', () => {
  const posted = (kind: string) =>
    renderRecordProfitability({
      ...report,
      sources: ['journal'],
      partsNotIncluded: 0,
      postings: [{ ...report.postings[0]!, kind }],
    });
  assert.match(
    posted('recognition'),
    /Margin counts journals and the invoice or bill lines that name this record\. Not in it: time recorded/u,
  );
  assert.match(posted('manual'), /Not in it: invoices, bills and time/u);
});
