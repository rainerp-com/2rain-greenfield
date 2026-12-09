import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import type { WorkLogReadRow } from '../../packages/canonical-model/src/work-log.js';
import { renderWorkLog } from '../../apps/web/src/surface-composition.js';
import {
  cardHeaderText,
  emptyStateSentence,
  foldedBody,
  returnsToEntry,
  workLogBlockSentences,
  workLogCode,
  workLogSentence,
} from '../../apps/web/src/work-log.js';

const row = (
  n: number,
  over: Partial<WorkLogReadRow> = {},
): WorkLogReadRow => ({
  entryId: `76000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  entryNo: n,
  kind: 'entry',
  categoryId: 'northstar.app:category.found',
  categoryLabel: 'Found',
  body: 'Main boom cylinder seal leaking.',
  authorName: 'Ana Ruiz',
  workerName: null,
  workerLinked: true,
  channel: 'person',
  whenText: 'Tue 8 Dec, 09:14',
  recordedAt: '2026-12-08T09:14:00Z',
  zone: 'Pacific/Auckland',
  ...over,
});

test('a card names the version author, the stored-zone time and the number', () => {
  assert.equal(
    cardHeaderText(row(7)),
    'Found · Ana Ruiz · Tue 8 Dec, 09:14 · #7',
  );
  assert.equal(
    cardHeaderText(
      row(8, {
        workerName: 'Ben W',
        channel: 'assistant',
        categoryLabel: null,
      }),
    ),
    'Ana Ruiz · Ben W · via assistant · Tue 8 Dec, 09:14 · #8',
  );
});

test('W11: entry text is shown as text, never as markup', () => {
  const html = renderWorkLog({
    label: 'Work log',
    rows: [
      row(1, { body: '<img src=x onerror=alert(1)>\n<script>x</script>' }),
    ],
  });
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('\n'));
});

test('newest first by entry number, never by time (W14)', () => {
  const html = renderWorkLog({
    label: 'Work log',
    rows: [
      row(7, { whenText: 'Tue 8 Dec, 09:20' }),
      row(8, { whenText: 'Tue 8 Dec, 09:18' }),
    ],
  });
  assert.ok(html.indexOf('#8') < html.indexOf('#7'));
});

test('long text folds after 8 lines with Show all', () => {
  const body = Array.from({ length: 10 }, (_, i) => `line ${String(i)}`).join(
    '\n',
  );
  const parts = foldedBody(body);
  assert.equal(parts.shown.split('\n').length, 8);
  assert.equal(parts.rest.split('\n').length, 2);
  assert.ok(
    renderWorkLog({ label: 'Work log', rows: [row(1, { body })] }).includes(
      'Show all',
    ),
  );
  assert.ok(
    !renderWorkLog({ label: 'Work log', rows: [row(1)] }).includes('Show all'),
  );
});

test('empty state, unlinked mark, unreadable log and older entries', () => {
  assert.ok(
    renderWorkLog({ label: 'Work log', rows: [] }).includes(
      'No entries yet. Add the first one: what you found, what you did, what&#39;s next.',
    ),
  );
  assert.equal(
    emptyStateSentence(['Found', 'Did', 'Next']),
    'No entries yet. Add the first one: found, did, next.',
  );
  assert.ok(
    renderWorkLog({
      label: 'Work log',
      rows: [row(1, { workerLinked: false })],
    }).includes('not linked to a worker'),
  );
  assert.ok(
    renderWorkLog({ label: 'Work log', rows: null }).includes(
      'could not be read',
    ),
  );
  const many = Array.from({ length: 21 }, (_, i) => row(i + 1));
  assert.ok(
    renderWorkLog({ label: 'Work log', rows: many }).includes('Show older'),
  );
  assert.ok(
    !renderWorkLog({ label: 'Work log', rows: many.slice(0, 20) }).includes(
      'Show older',
    ),
  );
});

test('the discussion hint shows only when the page has a discussion', () => {
  const hint = 'To ask a colleague something, use Discussion.';
  assert.ok(
    renderWorkLog({
      label: 'Work log',
      rows: [],
      hasDiscussion: true,
    }).includes(hint),
  );
  assert.ok(!renderWorkLog({ label: 'Work log', rows: [] }).includes(hint));
});

test('refusal sentences are plain, name the person, and entry-step codes return to entry', () => {
  assert.equal(
    workLogSentence('worker.notLinked', { name: 'Carla Diaz' }),
    "Carla Diaz's sign-in is not linked to a worker. Ask an owner to link it on the Staff page.",
  );
  assert.equal(
    workLogSentence('workLog.textTooLong'),
    'Keep an entry under 4,000 characters, or add a second entry.',
  );
  assert.equal(
    workLogSentence('workLog.recordArchived', { typeLabel: 'Repair order' }),
    'This Repair order is archived. Its work log can be read, not added to.',
  );
  for (const code of [
    'workLog.humanOnly',
    'workLog.inputRefused',
    'workLog.requestKeyConflict',
    'workLog.rulesUndeclared',
    'workLog.categoryRequired',
    'workLog.categoryUnknown',
    'workLog.textInvalid',
    'workLog.calendarMissing',
    'workLog.notPermitted',
    'something.else',
  ])
    assert.ok(workLogSentence(code).length > 10);
  assert.ok(returnsToEntry('workLog.textInvalid'));
  assert.ok(returnsToEntry('workLog.categoryRequired'));
  assert.ok(!returnsToEntry('workLog.notPermitted'));
  assert.equal(
    workLogCode(new Error('workLog.textInvalid')),
    'workLog.textInvalid',
  );
  assert.equal(workLogCode(new Error('booking.closed')), null);
});

test('slice-1 block sentences promise no corrections and no photos', () => {
  const words = workLogBlockSentences('Repair order', {
    categories: { required: true, labels: ['Found', 'Did', 'Next'] },
    writers: 'permitted',
  });
  const text = words.join('\n');
  assert.ok(text.includes("Mistakes can't be fixed yet."));
  assert.ok(text.includes('Customers never see the work log.'));
  assert.ok(text.includes('Every entry is one of: Found, Did, Next.'));
  assert.ok(
    !/photo|correct or withdraw/iu.test(
      text.replace(
        "Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong.",
        '',
      ),
    ),
  );
});

test('D2: a three-line entry keeps its line breaks and nests no block in a paragraph', () => {
  const html = renderWorkLog({
    label: 'Shop notes',
    rows: [
      row(1, { body: 'Found the leak\nChanged the seal\nTest on Friday' }),
    ],
  });
  assert.ok(html.includes('Found the leak\nChanged the seal\nTest on Friday'));
  assert.ok(html.includes('<h2>Shop notes</h2>'));
  assert.ok(!/<p[^>]*>(?:(?!<\/p>).)*<details/su.test(html));
  const styles = readFileSync(resolve('apps/web/src/ledger-styles.ts'), 'utf8');
  assert.match(styles, /\.work-log-body\{[^}]*white-space:pre-wrap/u);
  const long = renderWorkLog({
    label: 'Work log',
    rows: [
      row(2, {
        body: Array.from({ length: 12 }, (_, i) => `line ${String(i)}`).join(
          '\n',
        ),
      }),
    ],
  });
  assert.ok(!/<p[^>]*>(?:(?!<\/p>).)*<details/su.test(long));
});
