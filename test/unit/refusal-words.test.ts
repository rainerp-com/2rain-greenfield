/** CLOSED-WORDS-1: what the list of refusals says, and where it keeps quiet. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  blockedBySentence,
  blockingLinks,
  plainRefusalSentence,
  refusalSentence,
} from '../../apps/web/src/plain-refusals.js';
import { operationMessageRef } from '../../apps/web/src/gateway-error-codes.js';
import {
  messageBody,
  saidForGeneral,
} from '../../apps/web/src/message-render.js';
import { refusalWords } from '../../apps/web/src/refusal-words.js';
import { stepActionRefusal } from '../../apps/web/src/step-actions.js';
import { typedRefusal } from '../../apps/web/src/surface-composition.js';
import { renderApplicationDiagnostic } from '../../apps/web/src/surface-runtime.js';

const raised = (message: string, code = 'P0001') =>
  Object.assign(new Error(message), { code });

test('closed books name the last closed day, and nothing else a refusal carries is shown', () => {
  assert.equal(
    refusalSentence(raised('ledger.closedBooks: 2026-01-31')),
    'The books are closed through 31 January 2026. Use a later date, or ask who may reopen them.',
  );
  assert.equal(
    refusalSentence(raised('ledger.closedBooks')),
    'The books are closed for that day. Use a later date, or ask who may reopen them.',
  );
  assert.equal(
    refusalSentence(raised('ledger.closeFuture')),
    'A month can be closed from the day after its last day.',
  );
  const secret = '7c0f5f0e-0000-4000-8000-000000000001';
  for (const code of ['stockOpening.moved', 'bank.outstandingRefused'])
    assert.doesNotMatch(
      refusalSentence(raised(`${code}: ${secret}`))!,
      /7c0f5f0e/u,
      code,
    );
});

test('WORDS-PLAIN: the name of an account may hold a comma', () => {
  assert.equal(
    refusalSentence(
      raised('ledger.accountCurrency: 1010 Bank, main street, USD, CAD'),
    ),
    'Account 1010 Bank, main street is in USD and takes no CAD. Choose an account in CAD, or say the currency of a new one first.',
  );
  assert.equal(
    refusalSentence(raised('ledger.accountSaysNone: 5000 Tea, coffee')),
    'Account 5000 Tea, coffee says no currency: only a bank account, a till, money on its way to the bank or a loan does.',
  );
  assert.equal(
    refusalSentence(
      raised(
        'ledger.closeCurrencyDue: USD, 120.00, 1010 Bank, main street, 2026-01-31',
      ),
    ),
    'USD 120.00 on account 1010 Bank, main street is not at the rate of 31 January 2026 yet. Work out open amounts through 31 January 2026 first.',
  );
  assert.equal(
    refusalSentence(raised('ledger.accountCurrency')),
    'That account is in another currency. Choose one in the currency of this entry.',
  );
});

test('a code nobody listed keeps the cautious words', () => {
  for (const unknown of [
    raised('ledger.neverHeardOf'),
    raised('ledger.closeFutureButOther'),
    raised('duplicate key value violates unique constraint', '23505'),
    new TypeError('undefined is not a function'),
    'ledger.closeFuture',
  ]) {
    assert.equal(refusalWords(unknown), null);
    const { html } = renderApplicationDiagnostic(
      422,
      { code: 'OPERATION_UNAVAILABLE' },
      unknown,
    );
    assert.match(html, /could not be completed safely/u);
  }
});

test('the page keeps its code and says the sentence instead of the general words', () => {
  const { html } = renderApplicationDiagnostic(
    422,
    { code: 'OPERATION_UNAVAILABLE' },
    raised('ledger.closeNotForward'),
  );
  assert.match(html, /data-diagnostic-code="OPERATION_UNAVAILABLE"/u);
  assert.match(html, /<h1[^>]*>Not done<\/h1>/u);
  assert.match(html, /The books are closed through that day already\./u);
  assert.doesNotMatch(html, /could not be completed safely/u);
});

test('a missing right says the same whether or not the thing is there, and proves nothing about the step', () => {
  const right = refusalWords(raised('ledger.unavailable'))!;
  assert.match(right.sentence, /You may not do this here, or what it needs/u);
  assert.equal(right.certain, false);
  // The pages that have their own words for a missing right still ask first.
  assert.equal(plainRefusalSentence(raised('ledger.unavailable')), null);
});

test('only a refusal the database raised by its name undid its step for certain', () => {
  assert.equal(typedRefusal(raised('ledger.closeFuture')), true);
  assert.equal(typedRefusal(raised('ledger.unavailable')), false);
  assert.equal(typedRefusal(raised('ledger.neverHeardOf')), false);
  assert.equal(typedRefusal(new Error('ledger.closeFuture')), false);
  assert.equal(typedRefusal(raised('ledger.planBusy', '55P03')), false);
});

test('a refusal inside another one speaks when the outer one is not listed', () => {
  const outer = new Error('it failed', {
    cause: raised('bank.depositVoided'),
  });
  assert.equal(refusalWords(outer)?.code, 'bank.depositVoided');
});

test('a step of a list says the reason', () => {
  assert.equal(
    stepActionRefusal(raised('ledger.closedBooks: 2026-01-31'), {
      kind: 'issueBill',
      step: 'Issue',
      typeLabel: 'Invoice',
    }),
    'The books are closed through 31 January 2026. Use a later date, or ask who may reopen them.',
  );
});

test('an archive names the kinds and the first three, and never a kind that may not be seen', () => {
  const link = { entityId: 'e', relationId: 'r', line: false };
  assert.deepEqual(
    blockingLinks(
      Object.assign(raised('x', 'MODULE_ARCHIVE_RESTRICTED'), {
        details: { dependents: JSON.stringify([link]) },
      }),
    ),
    [link],
  );
  assert.deepEqual(blockingLinks(new Error('x')), []);
  const found = (names: string[], more = false, unnamed = false) => ({
    names,
    more,
    unnamed,
  });
  assert.equal(
    blockedBySentence([
      { label: 'Invoices', line: false, found: found(['IN-1', 'IN-2'], true) },
      { label: 'Orders', line: false, found: found([], false, true) },
      { label: 'Payslips', line: false, found: null },
    ]),
    'This record is still used by: Invoices IN-1, IN-2 and more; Orders without a number yet. Something that you may not see is in the way too. Archive those first. If one of them has to stay, because it was issued, posted or finished, this record stays too: close or void it instead. Nothing was changed.',
  );
  // Two links of one kind are one kind, at most three of it.
  assert.match(
    blockedBySentence([
      { label: 'Jobs', line: false, found: found(['J-1', 'J-2']) },
      { label: 'Jobs', line: false, found: found(['J-2', 'J-3', 'J-4']) },
    ])!,
    /used by: Jobs J-1, J-2, J-3 and more\./u,
  );
  // Lines come in no order of their own: the sentence has one.
  for (const names of [
    ['Width', 'Length', 'Bolt 10', 'Bolt 9'],
    ['Bolt 9', 'Length', 'Width', 'Bolt 10'],
  ])
    assert.match(
      blockedBySentence([
        { label: 'Results', line: true, found: found(names) },
      ])!,
      /still has lines: Results Bolt 9, Bolt 10, Length and more\./u,
    );
  assert.equal(
    blockedBySentence([{ label: 'Payslips', line: false, found: null }]),
    null,
  );
});

test('a message that says itself what happened keeps its words; only general words give way', () => {
  const body = (name: string, code: string) => {
    const refusal = Object.assign(new Error(code), { name, code });
    const ref = operationMessageRef(refusal);
    return messageBody(
      ref,
      'Operation',
      'h2',
      false,
      saidForGeneral(ref, refusalWords(refusal)?.sentence),
    );
  };
  const slip = body('LineStockDraftRefusal', 'LINE_STOCK_DRAFT_REFUSED');
  assert.match(slip, />Nothing was taken from stock</u);
  assert.match(slip, /nothing is left to take/u);
  assert.match(
    body('InventoryPostingError', 'INVENTORY_STOCK_BOOKED'),
    />Not done<.*This stock is booked/u,
  );
});

test('BATCH-282: a step of which it is not known whether it was done is never said to have done nothing', () => {
  const said = refusalWords(new Error('step.notKnown'));
  assert.equal(said?.certain, false);
  assert.match(said!.sentence, /not known yet whether this was done/u);
});
