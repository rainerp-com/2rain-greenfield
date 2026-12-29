/**
 * SMALL-CURES-1: a company with two record types that no code names, kettle
 * rounds and the checks of them, beside the ready-made fabrication shop, and a
 * person who writes rounds and may move, archive and count nothing. Every part
 * is the draft of a form of Customize. Invented names only.
 */
import assert from 'node:assert/strict';

import {
  draftLinkedDocument,
  draftSupplierSettlement,
} from '../../packages/customization/src/linked-document-draft.js';
import { N } from './proof-names.js';
import { shopSteps } from './tasks-making-shop.js';
import { entity, link, role, set, type Step } from './three-in-one-setup.js';

export const ROUND = 'custom_kettle_rounds';
export const CHECK = 'custom_kettle_checks';
const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `${N}permission.${type}_${one}`);

const withLines = (
  label: string,
  linesLabel: string,
  valueLabel: string,
): Step => ({
  name: label,
  draft: (authored) =>
    draftLinkedDocument(authored, entity('location'), label, 'exactDecimal', {
      linesLabel,
      valueLabel,
      columns: [],
      reference: { target: entity('item'), label: 'Kettle' },
    }),
});

export const KETTLE_HAND = {
  name: 'Kettle hand',
  // The box for items, which shows their names and none of the stock.
  ticks: ['items'] as const,
  permissions: [
    ...may('legal_entity', 'read'),
    ...may('location', 'read'),
    // The whole item, and none of the orders that a list of stock adds up.
    ...may('item', 'read'),
    ...may('posted_stock_balance', 'read'),
    ...may(ROUND, 'read', 'create', 'update'),
    ...may(`${ROUND}_lines`, 'read', 'create', 'update'),
  ],
};

/** The two types and the person, on any company. */
export const KETTLES: readonly Step[] = [
  withLines('Kettle rounds', 'Kettles', 'Litres'),
  {
    name: 'The day of a round, and its stages',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(ROUND),
          field: { type: 'date', label: 'Round day' },
        },
        {
          kind: 'declareLifecycle',
          entity: entity(ROUND),
          initial: 'Planned',
          states: [
            { label: 'Planned', role: 'inProgress' },
            { label: 'Walked', role: 'success' },
          ],
          transitions: [{ label: 'Walk', from: 'Planned', to: 'Walked' }],
        },
      ]),
  },
  withLines('Kettle checks', 'Findings', 'Grade'),
  {
    name: 'A check names its round, and each finding a kettle of a round',
    draft: () =>
      set([
        link(entity(CHECK), 'Round', entity(ROUND), false),
        link(
          entity(`${CHECK}_lines`),
          'Seen on',
          entity(`${ROUND}_lines`),
          false,
        ),
      ]),
  },
  {
    // Each line says its kind, its account, or both.
    name: 'Bills for mending kettles',
    draft: (authored) => {
      const made = draftSupplierSettlement(authored, 'Kettle mending', {
        target: entity('party'),
        prefix: 'KM',
        paymentLabel: 'Mending paid',
        paymentPrefix: 'KP',
        applicationLabel: 'Mending uses',
      });
      assert.ok(made);
      const kind = (name: string) => `northstar.ledger:role.${name}`;
      return set(
        made.patches.map((one) => {
          const posting = one as Record<string, unknown>;
          return posting.kind === 'declareOpenItemPosting' &&
            posting.lineChoosesAccount !== true &&
            String(posting.entity).endsWith('custom_kettle_mending')
            ? {
                ...posting,
                allowedRoleIds: [kind('expense'), kind('fixed_asset')],
                lineChoosesAccount: true,
                lineAccounts: true,
              }
            : posting;
        }),
      );
    },
  },
  role(KETTLE_HAND),
];
export const KETTLE_STEPS = (): readonly Step[] => [...shopSteps(), ...KETTLES];
