/**
 * BILL-ACCOUNT-1: the taxed bills of `line-account-design.ts`, whose lines say
 * their account as well, as Customize adds it to a type that posts already; and
 * a supplier with a usual account that fills the line in.
 */
import {
  bought,
  EXPENSE,
  FIXED_ASSET,
  OTHER_EXPENSE,
  OTHER_INCOME,
  REVENUE,
  sold,
  SUPPLIER_BILL,
  supplierCredit,
  withTax,
} from './line-account-design.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { billInitialWith } from './staff-credit-lines.js';
import { BILL, TYPED } from './staff-held-money.js';
import { entity, field, relation, type Step } from './three-in-one-setup.js';

const saying = (type: string, roles: readonly string[]): Step => ({
  name: `The lines of ${type} say their account`,
  draft: () => ({
    kind: 'declareOpenItemPosting',
    entity: entity(type),
    defaultRoleId: roles[0]!,
    allowedRoleIds: roles,
    ...(roles.length > 1 && { lineChoosesAccount: true }),
    lineAccounts: true,
  }),
});
const usual: Step = {
  name: 'The usual account of a supplier starts the line',
  draft: () => ({
    kind: 'addField',
    entity: entity('party'),
    field: { label: 'Usual account', type: 'text' },
  }),
};
const starts: Step = {
  name: 'The account of a line starts as the usual one of its supplier',
  draft: () => ({
    kind: 'declareStartingValue',
    entity: entity(`${SUPPLIER_BILL}_lines`),
    fieldId: field(`${SUPPLIER_BILL}_lines_account_number`),
    from: `${relation(`${SUPPLIER_BILL}_lines_parent`)} ${relation(`${SUPPLIER_BILL}_supplier`)} ${field('custom_party_usual_account')}`,
  }),
};
export const USUAL = {
  table: physicalNameFor('table', entity('party')),
  column: physicalNameFor('column', field('custom_party_usual_account')),
};

export const saidInitial = (): ReturnType<typeof billInitialWith> =>
  billInitialWith(
    {
      bill: [
        sold,
        withTax(BILL),
        bought,
        withTax(SUPPLIER_BILL),
        saying(BILL, [REVENUE, OTHER_INCOME]),
        saying(SUPPLIER_BILL, [EXPENSE, FIXED_ASSET, OTHER_EXPENSE]),
        usual,
        starts,
      ],
      after: [supplierCredit, saying(TYPED, [REVENUE])],
    },
    'lineCredit',
    'typedCredit',
  );
