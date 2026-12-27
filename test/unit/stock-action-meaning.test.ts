/**
 * STOCK-BOOKS-CARRY-2: the reviewer reads, before approval, that an enabled
 * stock action stops, exactly for the changes the go-live switch stops it for
 * (the same cases run in `test/postgres/stock-routes-carry.test.ts`).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  stockActionMeaning,
  stockActionStopSentences,
} from '../../packages/customization/src/stock-action-meaning.js';
import { needingSetupFirst } from '../../packages/postgres-provider/src/stock-setup-review.js';
import {
  STOCK_ACTION_CASES,
  stockActionDefinitions,
} from '../helpers/stock-action-cases.js';

test('the review says a stock action stops exactly when its meaning changes', () => {
  const definitions = stockActionDefinitions();
  for (const { name, app, operation, stays, change } of STOCK_ACTION_CASES) {
    const from = definitions[app];
    const to = structuredClone(from);
    change(to);
    const was = stockActionMeaning(from, operation);
    assert.ok(was, name + ': the action is not a stock action');
    const next = stockActionMeaning(to, operation);
    assert.equal(next === was, stays, name);
    const action = to.operations.find((o) => o.operationId === operation)!;
    const said = stockActionStopSentences(from, to).filter((s) =>
      s.startsWith(
        `Where a company has stock accounting switched on for “${String(action.label)}” on `,
      ),
    );
    // Nobody can press a removed action, so nothing is said about it.
    if (stays || action.lifecycle === 'retired')
      assert.deepEqual(said, [], name);
    else {
      assert.equal(said.length >= 1, true, name);
      assert.match(
        said[0]!,
        /, it stops when this goes live, until the accounts are confirmed again\.$/u,
      );
    }
  }
});

test('the company task offers the actions that still need confirming first', () => {
  const actions = ['Issue', 'Receive', 'Return'].map((label) => ({
    operationId: label.toLowerCase(),
    label,
  }));
  const names = (enabledOperationIds: string[]) =>
    needingSetupFirst(actions, {
      kind: 'facts',
      facts: {
        companyId: 'c',
        releaseId: 'r',
        enrolment: null,
        costOfSalesAccountId: null,
        enabledOperationIds,
        accounts: [],
        currencies: [],
      },
    }).map((a) => a.label);
  assert.deepEqual(names([]), ['Issue', 'Receive', 'Return']);
  assert.deepEqual(names(['issue', 'return']), ['Receive', 'Issue', 'Return']);
  assert.deepEqual(
    needingSetupFirst(actions, {
      kind: 'unavailable',
      reason: 'restricted',
      nextConnection: '',
    }),
    actions,
  );
});
