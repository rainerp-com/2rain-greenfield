/**
 * PROOF-3: what the company of `proof3-company.ts` cannot be given, in the
 * words of the form, on small designs of their own. No database.
 */
import {
  customizationTargets,
  lineBillingTargets,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { required, rule } from './proof-hire-stock-steps.js';
import { N, entity, field, relation, type Json } from './proof-names.js';
import { paper } from './proof3-paper.js';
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
const stages = (type: string, action: string, to: string) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: 'New',
  states: [{ label: 'New' }, { label: to }],
  transitions: [{ label: action, from: 'New', to }],
});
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

/** (c) An extra is sent for a yes only with a price. */
export const asksPrice = () =>
  refusal(
    [
      step('Extras', () =>
        set([
          recordType('Extras', [
            named,
            { label: 'Price', type: 'decimal', scale: 2 },
          ]),
          stages('custom_extras', 'Ask', 'Waiting'),
        ]),
      ),
    ],
    rule(
      'extra_price',
      'custom_extras',
      ['action_ask'],
      'price',
      'Give it a price first.',
      {
        schemaVersion: 'v6',
        kind: 'comparison',
        operator: 'greaterThan',
        left: {
          schemaVersion: 'v6',
          kind: 'field',
          fieldId: field('custom_extras_price'),
          select: 'value',
        },
        right: {
          schemaVersion: 'v6',
          kind: 'literal',
          scalar: {
            kind: 'decimal',
            value: '0',
            precision: 18,
            scale: 2,
            currency: null,
            unit: null,
          },
        },
      },
    ),
  );

/** (h) A check is in order only with a photo on it. */
export const asksPhoto = () => {
  const photos = `${N}field.custom_custom_checks_photos`;
  const checks = step('Checks with photos', () =>
    set([
      recordType('Checks', [named]),
      ...documentFieldMembers(entity('custom_checks'), 'Photos', {
        maxCount: 2,
        accepted: 'images',
      }),
      stages('custom_checks', 'In order', 'Done'),
    ]),
  );
  const asked = step('Photos first', () => {
    const made = rule(
      'check_photos',
      'custom_checks',
      ['action_in_order'],
      'name',
      'Take the photos first.',
      required(photos),
    ).draft({}) as { rule: Json };
    return { ...made, rule: { ...made.rule, fieldAnchors: [photos] } };
  });
  // The fields the form of a rule lists for a check.
  const listed = (
    customizationTargets(normalized(composeSteps([checks]).authored) as never)
      .validationTargets ?? []
  )
    .find(({ entityId }) => entityId === entity('custom_checks'))!
    .fields.map(({ label }) => label);
  return { taken: refusal([checks], asked), listed };
};

/** (i) The link by which somebody reads a bill. */
export function readsBill(days?: number, readable?: number) {
  const type = 'custom_bill';
  const { authored } = composeSteps([
    step('A bill on paper, and who reads it', () =>
      set([
        ...openDocument(entity(type), 'Bill', entity('party'), 'B'),
        {
          ...link(entity(type), 'Reader', entity('party'), false),
          recipientScope: 'tenantShared',
        },
        paper(type, 'Bill', [['Total', field(`${type}_total`)]]),
      ]),
    ),
  ]);
  const targets =
    customizationTargets(normalized(authored) as never).customerLinkTargets ??
    [];
  return draftCustomerLink(targets, {
    kind: 'declareCustomerLink',
    label: 'Read the bill',
    revisionId: `${N}revision.${type}_paper_1`,
    contactRelationId: relation(`${type}_reader`),
    maximumLifetimeHours: 24,
    ...(days !== undefined && { maximumLifetimeDays: days }),
    ...(readable !== undefined && { readableDays: readable }),
  });
}

/** So many record types of the owner's own beside the shipped application. */
export const ownTypes = (count: number) =>
  refusal(
    [],
    step(`${String(count)} record types`, () =>
      set(
        Array.from({ length: count }, (_, n) =>
          recordType(`Type ${String(n)}`, [named]),
        ),
      ),
    ),
  );
