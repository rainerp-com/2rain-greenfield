/**
 * PROOF-3: what the company of `proof3-company.ts` cannot be given, in the
 * words of the form, on small designs of their own. No database.
 */
import {
  lineBillingTargets,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { N, entity, field, relation, type Json } from './proof-names.js';
import {
  composeSteps,
  link,
  normalized,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

const named = { label: 'Name', type: 'text', required: true };
const refusal = (steps: readonly Step[], one: Step) => {
  try {
    normalized(composeSteps([...steps, one]).authored);
  } catch (error) {
    const { message, diagnostics } = error as Error & {
      diagnostics?: readonly { rule?: string }[];
    };
    return [message, ...(diagnostics ?? []).map(({ rule: why }) => why)].join(
      ' ',
    );
  }
  return 'applied';
};
const step = (name: string, draft: Step['draft']): Step => ({ name, draft });

/** (g) A decision that starts as a report says, by a field of this kind. */
export const startsAs = (type: 'text' | 'yesNo') =>
  refusal(
    [
      step('Reports and decisions', () =>
        set([
          ...['Reports', 'Decisions'].map((label) =>
            recordType(label, [named, { label: 'Rent stops', type }]),
          ),
          link(entity('custom_decisions'), 'Report', entity('custom_reports')),
        ]),
      ),
    ],
    step('A decision starts as the report', () => ({
      kind: 'declareStartingValue',
      entity: entity('custom_decisions'),
      fieldId: field('custom_decisions_rent_stops'),
      from: `${relation('custom_decisions_report')} ${field('custom_reports_rent_stops')}`,
    })),
  );

const inCurrency = (label: string): Json => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const section = (type: string, label: string) => [
  recordType(label, [
    named,
    { label: 'Currency', type: 'currency', required: true },
    { label: 'How many', type: 'decimal', scale: 0 },
  ]),
  {
    kind: 'addLineTable',
    entity: entity(type),
    label: 'Kit',
    fields: [{ label: 'What', type: 'text' }, inCurrency('Price')],
  },
];
/** (c) The price of a ready-made kit copied with its lines. */
export const copiesPrice = () =>
  refusal(
    [
      step('Sections', () =>
        set([
          ...section('custom_ready', 'Ready'),
          ...section('custom_sections', 'Sections'),
          link(entity('custom_sections'), 'Made from', entity('custom_ready')),
          {
            kind: 'declareLifecycle',
            entity: entity('custom_sections'),
            initial: 'New',
            states: [{ label: 'New' }, { label: 'Done' }],
            transitions: [{ label: 'Finish', from: 'New', to: 'Done' }],
          },
        ]),
      ),
    ],
    step('Its kit with its price', () => ({
      kind: 'declareLineFill',
      schemaVersion: 'v6',
      recordType: entity('custom_sections'),
      lines: relation('custom_sections_lines_parent'),
      sourceLink: relation('custom_sections_made_from'),
      sourceLines: relation('custom_ready_lines_parent'),
      quantity: field('custom_sections_how_many'),
      map: ['what', 'price'].map((one) => ({
        from: field(`custom_ready_lines_${one}`),
        to: field(`custom_sections_lines_${one}`),
        scaled: false,
      })),
      states: [`${N}state.custom_sections_new`],
    })),
  );

const REVENUE = 'northstar.ledger:role.revenue';
const OTHER_INCOME = 'northstar.ledger:role.other_income';
/** (i) The ways a section is billed onto a bill with these accounts: with its
 * whole amount, and in shares. */
export function billed(accounts: readonly string[]) {
  const { authored } = composeSteps([
    step('Sections and a bill', () => {
      const patches = openDocument(
        entity('custom_bill'),
        'Bill',
        entity('party'),
        'B',
      ) as unknown as Json[];
      return set([
        ...section('custom_sections', 'Sections'),
        link(entity('custom_sections'), 'Customer', entity('party')),
        ...patches.slice(0, -1),
        {
          ...patches.at(-1),
          defaultRoleId: accounts[0],
          allowedRoleIds: accounts,
          ...(accounts.length > 1 && { lineChoosesAccount: true }),
        },
      ]);
    }),
  ]);
  const ours = (one: { source: string; document: string }) =>
    one.source === entity('custom_sections') &&
    one.document === entity('custom_bill');
  return [
    lineBillingTargets(authored)
      .filter(ours)
      .filter((o) => !o.share).length,
    shareBillingTargets(authored).filter(ours).length,
  ];
}
export const oneAccount = () => billed([OTHER_INCOME]);
export const twoAccounts = () => billed([OTHER_INCOME, REVENUE]);
