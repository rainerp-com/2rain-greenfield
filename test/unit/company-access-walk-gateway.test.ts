/**
 * ME-2a COMPANY-ACCESS-WALK fix round (review findings 3 and 7): the query
 * gateway's two pure company guards, as a table.
 *
 * - `unscopedCompanyOperandAdmitted`: a query without a declared company scope
 *   admits no company operand, in any key form current policy reads and at any
 *   depth, except the company master's own get (`legalEntityId` = `recordId`).
 * - `withoutCompanyOperands`: what such a query is decided on instead.
 * - `reportSourceAdmitted`: the company master is never a report source.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COMPANY_LIST_QUERY,
  reportSourceAdmitted,
  unscopedCompanyOperandAdmitted,
  withoutCompanyOperands,
} from '../../packages/runtime/src/semantic-query-gateway.js';

const A = '0b6f6f7e-1f0e-4a43-9a51-6d6e6b7c0a01';
const B = '0b6f6f7e-1f0e-4a43-9a51-6d6e6b7c0b02';
const MASTER = COMPANY_LIST_QUERY.sourceEntityId;
const ORDER = 'northstar.app:entity.sales_order';
const SCOPE = {
  kind: 'queryLegalEntityScope',
} as never;

type Definition = Parameters<typeof unscopedCompanyOperandAdmitted>[0];
const master = (queryType: string): Definition =>
  ({ queryType, sourceEntityId: MASTER }) as Definition;

const CASES: readonly (readonly [
  name: string,
  definition: Definition,
  args: unknown,
  admitted: boolean,
])[] = [
  ['no operand', master('get'), { recordId: B }, true],
  ['no arguments', master('list'), null, true],
  [
    'a declared scope admits its operand',
    { ...master('list'), legalEntityScope: SCOPE } as Definition,
    { legalEntityId: B, x_legal_entity_scope: A },
    true,
  ],
  ['the anchor form', master('get'), { recordId: A, legalEntityId: A }, true],
  [
    'the anchor form, any letter case',
    master('get'),
    { recordId: A.toUpperCase(), legalEntityId: A },
    true,
  ],
  [
    'a crossed company operand',
    master('get'),
    { recordId: B, legalEntityId: A },
    false,
  ],
  [
    'the anchor form on a list',
    master('list'),
    { recordId: A, legalEntityId: A },
    false,
  ],
  [
    'the anchor form on another entity',
    { queryType: 'get', sourceEntityId: ORDER } as Definition,
    { recordId: A, legalEntityId: A },
    false,
  ],
  [
    'a nested operand',
    master('get'),
    { recordId: A, filter: { legalEntityId: A } },
    false,
  ],
  [
    'an operand inside an array',
    master('get'),
    { recordId: A, filters: [{ legalEntityId: A }] },
    false,
  ],
  [
    'the snake-case key',
    master('get'),
    { recordId: A, legal_entity_id: A },
    false,
  ],
  [
    'a suffixed id key',
    master('get'),
    { recordId: A, order_legal_entity_id: A },
    false,
  ],
  [
    'a scope key',
    master('get'),
    { recordId: A, sales_order_get_legal_entity_scope: A },
    false,
  ],
  [
    'two operands, one the anchor',
    master('get'),
    { recordId: A, legalEntityId: A, filter: { legalEntityId: A } },
    false,
  ],
  [
    'a non-string operand',
    master('get'),
    { recordId: A, legalEntityId: [A] },
    false,
  ],
];

test('an unscoped query admits a company operand only in the anchor form', () => {
  for (const [name, definition, args, admitted] of CASES)
    assert.equal(
      unscopedCompanyOperandAdmitted(definition, args),
      admitted,
      `company walk operand table: ${name}`,
    );
});

test('a refused operand is removed at any depth before the decision', () => {
  assert.deepEqual(
    withoutCompanyOperands({
      recordId: B,
      legalEntityId: A,
      legal_entity_id: A,
      filters: [{ order_legal_entity_id: A, kind: 'x' }],
      nested: { x_legal_entity_scope: [A], keep: 1 },
    }),
    { recordId: B, filters: [{ kind: 'x' }], nested: { keep: 1 } },
    'company walk operand strip: a company operand reached the decision',
  );
  assert.equal(withoutCompanyOperands(null), null);
});

test('the company master is never a grouped report source', () => {
  assert.equal(
    reportSourceAdmitted({ sourceEntityId: MASTER } as never),
    false,
    'company walk report: the company master was admitted as a report source',
  );
  assert.equal(reportSourceAdmitted({ sourceEntityId: ORDER } as never), true);
  assert.equal(
    reportSourceAdmitted({
      sourceEntityId: MASTER,
      legalEntityScope: SCOPE,
    } as never),
    true,
  );
});
