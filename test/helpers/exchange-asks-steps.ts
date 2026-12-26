/**
 * EXCHANGE-ASKS-1 test design (test cases only, no business word in code): the
 * pumps and hires of `proof-hire-stock-steps.ts`, each pump of a size; an
 * exchange asks for the same size and a reason, sends the one that comes back
 * into a check, and is written down as a Swap with its day. A Swap that is
 * open has a trip out and a trip back in one list, by RECORD-FOLLOWS-2 as it
 * is: two buttons and two rules. A hire has a place for a signature.
 */
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  CHECK,
  HIRE,
  PUMP,
  SLOT,
  STOCK_STEPS,
} from './proof-hire-stock-steps.js';
import { N, ZONE, entity, field, relation, type Json } from './proof-names.js';
import {
  act,
  button,
  date,
  id,
  life,
  type as recordOf,
} from './record-follows-fixture.js';
import { opening } from './returned-unit-setup.js';
import {
  link,
  normalized,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

export { CHECK, HIRE, PUMP, SLOT };
export const SIZE = 'custom_size';
export const SWAP = 'custom_swap';
export const TRIP = 'custom_trip';
const [swap, trip] = ['swap', 'trip'];
const named = { label: 'Name', type: 'text', required: true };

const without = STOCK_STEPS.filter(
  ({ name }) =>
    ![
      'The pump of a hire can be exchanged',
      'Repairs',
      'Delivery and collection jobs',
      'The price rule',
    ].includes(name),
);
const sizes: Step = {
  name: 'Each pump is of a size',
  draft: () =>
    set([
      recordType('Size', [named]),
      link(entity(PUMP), 'Size', entity(SIZE), false),
    ]),
};
const swaps: Step = {
  name: 'A swap, and the trips',
  draft: () =>
    set([
      recordOf('Swap', [date('Day'), { label: 'Why', type: 'text' }]),
      link(entity(SWAP), 'Hire', entity(HIRE), false),
      link(entity(SWAP), 'Fetched', entity(PUMP), false),
      link(entity(SWAP), 'Brought', entity(PUMP), false),
      life(
        swap!,
        [
          { label: 'Open' },
          { label: 'Carried out', role: 'success' },
          { label: 'Taken back' },
        ],
        [
          { label: 'Finish', from: 'Open', to: 'Carried out' },
          { label: 'Take back', from: 'Open', to: 'Taken back', cancels: true },
        ],
      ),
      recordOf('Trip', [
        { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
        date('Day'),
      ]),
      link(entity(TRIP), 'Swap', entity(SWAP), false),
      life(
        trip!,
        [{ label: 'Planned' }, { label: 'Under way' }, { label: 'Not needed' }],
        [
          { label: 'Start', from: 'Planned', to: 'Under way' },
          {
            label: 'Call off',
            from: 'Planned',
            to: 'Not needed',
            cancels: true,
          },
        ],
      ),
    ]),
};
const direction = (name: string) => id('option', `trip_direction_${name}`);
const rule = (as: string): Json => ({
  kind: 'declareFollower',
  entity: entity(SWAP),
  madeBy: id('operation', `swap_trip${as}_generate`),
  dateFrom: field(`${SWAP}_day`),
  dateTo: field(`${TRIP}_day`),
  stages: [id('state', 'swap_open'), id('state', 'swap_carried_out')],
  callOff: [act('trip', 'call_off')],
});
const trips: Step = {
  name: 'A swap has a trip each way',
  draft: () =>
    set([
      button('Plan the way out', 'swap', 'trip', ['swap_day', 'trip_day']),
      button('Plan the way back', 'swap', 'trip', ['swap_day', 'trip_day'], {
        mark: {
          field: id('field', 'trip_direction'),
          option: direction('back'),
          first: direction('out'),
        },
      }),
      rule(''),
      rule('_as_custom_trip_direction_back'),
    ]),
};

export const targetsOf = (authored: Json) =>
  slotExchangeTargets(normalized(authored));
export const writeDown = {
  record: entity(SWAP),
  link: relation(`${SWAP}_hire`),
  cameBack: relation(`${SWAP}_fetched`),
  wentOut: relation(`${SWAP}_brought`),
  copies: [{ to: field(`${SWAP}_name`), from: field(`${HIRE}_name`) }],
  day: field(`${SWAP}_day`),
  reason: field(`${SWAP}_why`),
  undo: act('swap', 'take_back'),
};
/** The exchange, and what it asks. */
export const exchangeStep = (
  asks: Omit<
    Extract<
      Parameters<typeof draftSlotExchange>[1],
      { action: 'allowExchange' }
    >,
    'action' | 'slotId'
  > = {},
): Step => ({
  name: `An exchange asks ${Object.keys(asks).join(', ') || 'nothing'}`,
  draft: (authored) =>
    draftSlotExchange(targetsOf(authored), {
      action: 'allowExchange',
      slotId: SLOT,
      ...asks,
    }),
});
export const ASKS = {
  sameLink: relation(`${PUMP}_size`),
  askReason: true,
  writeDown,
} as const;
/** The one that comes back goes into a check, beside the swap. */
const checked: Step = opening({
  from: HIRE,
  action: /^Exchange/u,
  opens: CHECK,
  copies: { Name: 'Name' },
  moves: ['Start check'],
});
const signed: Step = {
  name: 'The customer signs the hire',
  draft: () =>
    set([
      {
        ...link(entity(HIRE), 'Signer', entity('party'), false),
        recipientScope: 'tenantShared',
      },
      {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: `${N}template.${HIRE}_paper`,
        revisionId: `${N}revision.${HIRE}_paper_1`,
        previousRevisionId: null,
        entityId: entity(HIRE),
        label: 'Hire contract',
        documentKind: 'quote',
        headerQueryId: `${N}query.${HIRE}_get`,
        identityFieldId: field(`${HIRE}_name`),
        currencyFieldId: null,
        format: {
          locale: 'en-CA',
          timeZone: ZONE,
          currency: 'CAD',
          dateStyle: 'medium',
          numberGrouping: true,
          pageSize: 'LETTER',
        },
        layout: [
          { kind: 'heading', text: 'Hire contract' },
          { kind: 'field', label: 'Hire', fieldId: field(`${HIRE}_name`) },
        ],
        pageNumbers: true,
      },
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'signature',
        entityId: entity(HIRE),
        fieldId: field(`${HIRE}_customer_signature`),
        label: 'Customer signature',
        source: { kind: 'template', templateId: `${N}template.${HIRE}_paper` },
        consent: {
          consentId: `${N}consent.${HIRE}`,
          revision: 1,
          locale: 'en-CA',
          title: 'Hire consent',
          text: 'By typing my name and pressing Sign I agree to the attached document.',
        },
        order: 'sequential',
        signers: [
          {
            position: 1,
            roleId: `${N}signer.${HIRE}_customer`,
            label: 'Customer',
            party: { kind: 'contact', relationId: relation(`${HIRE}_signer`) },
            capacityLabel: 'Customer',
          },
        ],
        completion: { kind: 'none' },
      },
    ]),
};
export const PLAIN_STEPS: readonly Step[] = [...without, sizes, swaps, trips];
export const ASKS_STEPS: readonly Step[] = [
  ...PLAIN_STEPS,
  signed,
  exchangeStep(ASKS),
  checked,
];

export const RECEIPT = 'custom_receipt';
/**
 * The same without stock and checks, and the pumps are a type that all
 * companies share. A Swap copies the name of the one that comes back, and so
 * does the Receipt that a Return opens.
 */
export const SHARED_STEPS: readonly Step[] = [
  ...PLAIN_STEPS.flatMap((step): Step[] => {
    if (
      [
        'Hand over, Return and Exchange move the pump in stock',
        'Stages in which a pump cannot be booked',
        'Checks',
      ].includes(step.name)
    )
      return [];
    if (step === sizes)
      return [
        {
          name: step.name,
          draft: () =>
            set([
              {
                kind: 'addRecordType',
                label: 'Size',
                companyOwnership: 'tenantShared',
                fields: [named],
              },
              link(entity(PUMP), 'Size', entity(SIZE), false),
            ]),
        },
      ];
    if (step.name !== 'Pumps, with their stages') return [step];
    return [
      {
        name: step.name,
        draft: () => ({
          kind: 'addRecordType',
          label: 'Pumps',
          companyOwnership: 'tenantShared',
          fields: [named],
        }),
      },
    ];
  }),
  {
    name: 'What came back',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(SWAP),
          field: { label: 'What', type: 'text' },
        },
        recordOf('Receipt', []),
        link(entity(RECEIPT), 'Hire', entity(HIRE), false),
        link(entity(RECEIPT), 'Pump', entity(PUMP), false),
      ]),
  },
  exchangeStep({
    ...ASKS,
    writeDown: {
      ...writeDown,
      copies: [
        ...writeDown.copies,
        { to: field(`${SWAP}_what`), from: field(`${PUMP}_name`) },
      ],
    },
  }),
  opening({
    from: HIRE,
    action: /^Return/u,
    opens: RECEIPT,
    copies: { Name: 'Name of the Pumps' },
  }),
];
