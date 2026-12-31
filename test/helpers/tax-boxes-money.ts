/**
 * TAX-BOXES-1: the papers a supplier's money goes by, none of which is a
 * purchase, and two that are: a bill of one amount and a credit. Bills, payments,
 * money ahead and money back are drafted by the Builder's own forms on names the
 * program does not know. Payments by an account that is no bank stand in the
 * design with that account's kind.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { draftSupplierSettlement } from '../../packages/customization/src/linked-document-draft.js';
import { formWith } from './bill-control-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { engineHttp } from './engine-press.js';
import { ACCOUNT, NS, type Authored } from './open-item-fixture.js';
import type { TaxBoxesWorld } from './tax-boxes-world.js';
import { supplierPaper } from './tax-report-world.js';

type Json = Record<string, unknown>;
const role = (name: string) => `northstar.ledger:role.${name}`;
const PAYMENT = `${NS}:entity.custom_quay_payment`;

/** The kinds of account money goes out by, beside a bank, each on a payment. */
export const OTHER_WAYS = {
  card_payment: ['other_current_liability', '2400'],
  passing_payment: ['currency_clearing', '1090'],
  till_payment: ['undeposited_funds', '1050'],
  float_payment: ['other_current_asset', '1410'],
} as const;

/** A supplier's paper of one typed amount. */
const oneAmount = (
  local: string,
  side: 'debit' | 'credit',
  counter: string,
  prefix: string,
): readonly unknown[] => {
  const type = `custom_${local}`;
  const label = local.charAt(0).toUpperCase() + local.slice(1);
  return supplierPaper(type, label.replaceAll('_', ' '), false).flatMap(
    (patch) => {
      const one = patch as Json;
      if (one.kind === 'addLineTable') return [];
      if (one.kind === 'addRecordType')
        return [
          {
            ...one,
            fields: [
              ...(one.fields as Json[]),
              {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
              },
            ],
          },
        ];
      if (one.kind === 'declareOpenItem') {
        const { lines, ...rest } = one;
        assert.ok(lines);
        return [
          {
            ...rest,
            side,
            amountField: `${NS}:field.${type}_amount`,
            numbering: { prefix },
          },
        ];
      }
      if (one.kind === 'declareOpenItemPosting')
        return [
          {
            ...one,
            defaultRoleId: role(counter),
            allowedRoleIds: [role(counter)],
          },
        ];
      return [one];
    },
  );
};
const refund = (
  design: Authored,
  label: string,
  use: string,
  prefix: string,
  ahead: boolean,
) => {
  const made = draftCustomerCreditRefund(design as never, label, {
    credit: PAYMENT,
    applicationLabel: use,
    prefix,
    ...(ahead
      ? { standsOn: 'northstar.ledger:role.other_current_asset' as const }
      : { supplierPaysBack: true as const }),
  });
  assert.ok(made.status === 'drafted', JSON.stringify(made));
  return [made.change];
};

export const moneyParts = [
  (design: Authored) => {
    const made = draftSupplierSettlement(design, 'Quay bill', {
      target: ACCOUNT,
      prefix: 'QB',
      paymentLabel: 'Quay payment',
      paymentPrefix: 'QP',
      applicationLabel: 'Quay use',
    });
    assert.ok(made, 'the Builder drafts no bill and payment');
    return made.patches;
  },
  (design: Authored) => refund(design, 'Early money', 'Early use', 'EM', true),
  (design: Authored) =>
    refund(design, 'Returned money', 'Returned use', 'RM', false),
  () => oneAmount('toll_slip', 'debit', 'expense', 'TS'),
  () =>
    supplierPaper('custom_quay_credit', 'Quay credit', false).map((patch) =>
      (patch as Json).kind === 'declareOpenItem'
        ? { ...(patch as Json), side: 'credit', numbering: { prefix: 'QC' } }
        : patch,
    ),
  ...Object.keys(OTHER_WAYS).map(
    (local, at) => () =>
      oneAmount(local, 'credit', 'cash', `W${String(at + 1)}`),
  ),
  // The Builder offers a bank alone; a design may name another kind.
  (design: Authored) => ({
    ...design,
    openItemPostings: (
      (design as unknown as Json).openItemPostings as Json[]
    ).map((rule) => {
      const way = Object.entries(OTHER_WAYS).find(
        ([local]) => rule.openItemEntityId === `${NS}:entity.custom_${local}`,
      );
      const counter = way && role(way[1][0]);
      return counter
        ? {
            ...rule,
            counterRole: {
              ...(rule.counterRole as Json),
              defaultRoleId: counter,
              allowedRoleIds: [counter],
            },
          }
        : rule;
    }),
  }),
];

/** Issues a paper of one amount; `from`: the payment it is issued with. */
export const moneyIssued =
  /** `bank`: the account money that comes back goes to. */
  (w: TaxBoxesWorld, bank: string) =>
    async (
      local: string,
      date: string,
      amount: string,
      {
        company,
        currency = 'CAD',
        from,
      }: { company: string; currency?: string; from?: string },
    ) => {
      const type = `custom_${local}`;
      const field = (name: string) => `${NS}:field.${type}_${name}`;
      const recordId = randomUUID();
      const party =
        local === 'toll_slip' || local in OTHER_WAYS ? 'account' : 'supplier';
      await w.ok(`${type}_create`, {
        recordId,
        legalEntityId: company,
        values: {
          [field('name')]: local,
          [field('currency')]: currency,
          [field('document_date')]: date,
          [field('amount')]: amount,
        },
        relations: { [`${NS}:relation.${type}_${party}`]: w.party },
      });
      const action = `${type}_action_issue`;
      if (from) {
        // Issued with a payment: on its own page, chosen, read, and one yes.
        const at = `/?${new URLSearchParams({
          surface: `${NS}:surface.${type}_detail`,
          record: recordId,
          [`${NS}:parameter.${type}_get_legal_entity_scope`]: company,
        }).toString()}`;
        const { post } = engineHttp(w.base, w.headers('manager'));
        const page = await w.get(w.base + at);
        const chosen = await post(at, formWith(page.html, action));
        const read = await post(at, {
          ...formWith(chosen.html, 'targetIssueSource'),
          targetIssueSource: from,
          ...(local === 'returned_money' && { cashAccount: bank }),
        });
        const done = await post(at, formWith(read.html, 'confirmationGrant'));
        assert.ok(done.status < 400, done.html.slice(0, 900));
        return recordId;
      }
      const plan = await previewPosting(
        w.pool,
        w.world,
        action,
        recordId,
        company,
      );
      await w.ok(action, {
        recordId,
        expectedRevision: 1,
        arguments: { total: amount, postingDigest: plan.postingDigest },
      });
      return recordId;
    };
