import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  issueAccountGuidance,
  ledgerRefusalSentence,
} from '../../apps/web/src/ledger-refusals.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';

// REVERSE-1 fix round 3 (confirm2 ruling 8): the shipped Books journal draft
// has no review card, so it does not offer Reverse on; and the refusal a
// person could still meet is said in plain words, never by its name.

interface Editor {
  kind?: unknown;
  headerLabel?: unknown;
  headerFields?: { fieldId: string }[];
}
const editors = (value: unknown, found: Editor[] = []): Editor[] => {
  if (Array.isArray(value)) for (const v of value) editors(v, found);
  else if (value && typeof value === 'object') {
    const v = value as Editor;
    if (v.kind === 'draftDocumentEditor') found.push(v);
    for (const child of Object.values(value)) editors(child, found);
  }
  return found;
};

test('the shipped Books journal draft does not offer Reverse on', () => {
  // The definition the release is generated from, and the shipped release.
  const shipped: unknown = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  );
  const journal = [composedApplicationDefinition(), shipped].flatMap((app) =>
    editors(app).filter((e) => e.headerLabel === 'Journal draft'),
  );
  assert.ok(journal.length > 0, 'the Books journal draft editor is missing');
  for (const editor of journal)
    assert.deepEqual(
      editor.headerFields!.map((f) => f.fieldId.split('.').pop()),
      [
        'bookkeeping_draft_kind',
        'bookkeeping_draft_currency',
        'bookkeeping_draft_date',
        'bookkeeping_draft_memo',
      ],
      'the plain Books draft offers Reverse on, which its Post cannot honour',
    );
});

test('ledger reverse-on refusals read as plain words', () => {
  for (const name of [
    'ledger.reverseOnNeedsReview',
    'ledger.reverseOnNotAfter',
  ]) {
    const sentence = ledgerRefusalSentence(new Error(name));
    assert.ok(sentence, `${name} has no plain-words sentence`);
    assert.doesNotMatch(sentence, /ledger\./u);
  }
  assert.equal(ledgerRefusalSentence(new Error('ledger.notReady')), null);
  assert.equal(ledgerRefusalSentence('ledger.reverseOnNotAfter'), null);
});

test('only a posting review with an ambiguous role receives account guidance', () => {
  const refusal = (message: string, code = 'P0001') =>
    Object.assign(new Error(message), { code });
  const cash = 'ledger.ambiguousRole: northstar.ledger:role.cash';
  const message = issueAccountGuidance(refusal(cash));
  assert.ok(message?.includes('More than one active cash account'));
  assert.ok(message?.includes('Ask your bookkeeper'));
  assert.ok(message?.includes('Posting accounts'));
  const other = issueAccountGuidance(
    refusal('ledger.ambiguousRole: northstar.ledger:role.undeposited_funds'),
  );
  assert.ok(other?.includes('More than one active account'));
  assert.ok(other?.includes('Posting accounts'));
  assert.ok(!other?.includes('undeposited_funds'));
  for (const error of [
    cash,
    new Error(cash),
    refusal(cash, '42501'),
    refusal('denied: ' + cash),
    refusal('ledger.unmappedRole: northstar.ledger:role.cash'),
    refusal('ledger.ambiguousRole: '),
    refusal(cash + ' extra detail'),
    refusal(cash + '\n'),
    refusal('openItem.unavailable'),
  ]) {
    assert.equal(issueAccountGuidance(error), null);
  }
});

test('a missing unqualified posting account gives setup guidance without exposing the role', () => {
  const missing = 'ledger.unmappedRole: northstar.ledger:role.';
  const refusal = (message: string, code = 'P0001') =>
    Object.assign(new Error(message), { code });
  // 0153 formats both the role and the qualifier. An empty qualifier leaves a space.
  const cash = missing + 'cash ';
  assert.match(
    issueAccountGuidance(refusal(cash)) ?? '',
    /No cash account.*Ask your bookkeeper/u,
  );
  const other = issueAccountGuidance(refusal(missing + 'undeposited_funds '));
  assert.ok(other?.includes('No account'));
  assert.doesNotMatch(other ?? '', /ledger|undeposited_funds/u);
  for (const error of [
    new Error(cash),
    refusal(cash, '42501'),
    refusal('denied: ' + cash),
    refusal(cash + 'qualifier'),
    refusal(cash + '\n'),
    refusal(missing + ' '),
  ])
    assert.equal(issueAccountGuidance(error), null);
});

test('a posting account that is no longer active gives an actionable refusal', () => {
  const message = 'ledger.accountInactive';
  const guidance = (code: string, text = message) =>
    issueAccountGuidance(Object.assign(new Error(text), { code }));
  assert.match(guidance('P0001') ?? '', /active account.*Ask your bookkeeper/u);
  assert.equal(guidance('42501'), null);
  assert.equal(guidance('P0001', message + ' extra'), null);
});
