/**
 * SMALL-GAPS-271: work ordered from somebody else, in two trades. A repair
 * shop orders grinding for a line of a job and gets an outside bill; a maker
 * orders galvanising for an assembly by a link straight to it and gets a
 * subcontract bill. The words belong to a test case only; no database here.
 */
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { firstPartyAuthored } from './customization-fixture.js';
import {
  OUTSIDE,
  OUTSIDE_CREDIT,
  withBills,
  withCreditAndInvoice,
} from './part-for-record-bills.js';
import {
  changed,
  entity,
  field,
  FOR_JOB,
  JOB,
  ns,
  ORDER,
  orderDraft,
  relation,
  withOrderingFor,
  type Json,
} from './part-for-record-designs.js';

export const ASSEMBLY = 'custom_assembly';
export const SUBCONTRACT = 'custom_subcontract_bill';
export const FOR_ASSEMBLY = `${ORDER}_lines_for_assembly`;
export const AMOUNT = field(`${ORDER}_lines_amount`);
export const stage = (local: string) => `${ns}state.${ORDER}_${local}`;

/** Assemblies that collect costs, orders for them and their bill: two changes
 * on an application that has the orders. */
function assemblyChanges(): readonly Json[] {
  const bill = openDocument(
    entity(SUBCONTRACT),
    'Subcontract bill',
    entity('party'),
    'SC',
    'debit',
    'payable',
  ) as Json[];
  const patches = [...bill];
  const posting = patches.pop()!;
  return [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Assembly',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        { kind: 'declareJournalCostObject', entityId: entity(ASSEMBLY) },
        {
          kind: 'addLink',
          entity: entity(`${ORDER}_lines`),
          label: 'For assembly',
          target: entity(ASSEMBLY),
        },
      ],
    },
    {
      kind: 'changeSet',
      patches: [
        ...patches,
        {
          kind: 'addLink',
          entity: entity(`${SUBCONTRACT}_lines`),
          label: 'Assembly',
          target: entity(ASSEMBLY),
        },
        {
          kind: 'addLink',
          entity: entity(`${SUBCONTRACT}_lines`),
          label: 'Ordered as',
          target: entity(`${ORDER}_lines`),
        },
        {
          ...posting,
          costObjectLink: relation(`${SUBCONTRACT}_lines_assembly`),
        },
      ],
    },
  ];
}
const withAssemblies = (base: Json): Json =>
  assemblyChanges().reduce<Json>(changed, base);
/** The same from the shipped application, one saved change after the other. */
export const assemblyChain = (): readonly unknown[] => [
  orderDraft(firstPartyAuthored),
  ...assemblyChanges(),
];

/** Both trades in one application, before what is ordered counts. */
export const orderedCostBase = (): Json =>
  withAssemblies(withBills(withOrderingFor(true)));

export const countsForJobs = {
  kind: 'declareOrderedCost' as const,
  entity: entity(JOB),
  link: relation(FOR_JOB),
  amountField: AMOUNT,
  stages: [stage('open')],
};
export const countsForAssemblies = {
  ...countsForJobs,
  entity: entity(ASSEMBLY),
  link: relation(FOR_ASSEMBLY),
  stages: [stage('open'), stage('closed')],
};
/**
 * ORDERED-PARTS-1: the same two trades billed in parts. The workshop's outside
 * bill and credit say how much of what, and a credit names the line of the
 * bill; the maker's subcontract bill has amounts only.
 */
export const orderedPartsBase = (): Json =>
  changed(withCreditAndInvoice(orderedCostBase()), {
    kind: 'changeSet',
    patches: [
      ...[OUTSIDE, OUTSIDE_CREDIT].flatMap((type) => [
        {
          kind: 'addField',
          entity: entity(`${type}_lines`),
          field: { label: 'Quantity', type: 'decimal', scale: 3 },
        },
        {
          kind: 'addField',
          entity: entity(`${type}_lines`),
          field: { label: 'Unit', type: 'text' },
        },
      ]),
      {
        kind: 'addLink',
        entity: entity(`${OUTSIDE_CREDIT}_lines`),
        label: 'Bill line',
        target: entity(`${OUTSIDE}_lines`),
      },
    ],
  });
export const countsByQuantity = {
  ...countsForJobs,
  quantityField: field(`${ORDER}_lines_requested`),
  unitField: field(`${ORDER}_lines_unit`),
  billedQuantities: [
    field(`${OUTSIDE}_lines_quantity`),
    field(`${OUTSIDE_CREDIT}_lines_quantity`),
  ],
  billedUnits: [
    field(`${OUTSIDE}_lines_unit`),
    field(`${OUTSIDE_CREDIT}_lines_unit`),
  ],
};
export { changed, entity, field, FOR_JOB, JOB, ORDER, relation, type Json };
