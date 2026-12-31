/**
 * BLOCKS-PROOF-1 (g), (h): a company that looks after weighbridges, set up
 * through Customize alone. A contract has a price a month, a renewal date and
 * a plan its visits are made from; a visit is written up on a field report
 * with several devices and questions for each. Drafts only, no database.
 * Every word is a test case only (rule 17).
 */
import { draftPriceRule } from '../../packages/customization/src/index.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { formula, hours, named, stages, waits } from './blocks-proof-parts.js';
import { paperTargets } from './linked-paper-design.js';
import { N, ZONE, entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const CONTRACT = 'custom_contracts';
export const PLANNED = 'custom_planned_visits';
export const RENEWAL = 'custom_renewals';
export const VISIT = 'custom_visits';
export const REPORT = 'custom_field_reports';
export const DEVICE = 'custom_checked_devices';
export const ANSWER = `${DEVICE}_lines`;
export const LIST = 'custom_question_lists';
export const ASKED = `${LIST}_lines`;
export const INVOICE = 'custom_contract_invoice';
export const MAKE_VISITS = `${CONTRACT}_visits_generate`;

const copied = (
  from: string,
  to: string,
  fields: readonly (readonly [string, string])[],
  links: readonly (readonly [string, string])[] = [],
) => [
  ...fields.map(([a, b]) => ({
    from: field(`${from}_${a}`),
    to: field(`${to}_${b}`),
  })),
  ...links.map(([a, b]) => ({
    from: relation(`${from}_${a}`),
    to: relation(`${to}_${b}`),
  })),
];
const makes = (
  label: string,
  source: string,
  target: Json,
  states: readonly string[],
): Step => ({
  name: label,
  draft: () => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: entity(source),
    gate: { states: states.map((one) => `${N}state.${source}_${one}`) },
    target: { kind: 'create', repeat: 'once', ...target },
  }),
});

export const CONTRACT_STEPS: readonly Step[] = [
  {
    name: 'Contracts with their plan, and visits',
    draft: () =>
      set([
        recordType('Contracts', [
          named,
          { label: 'Currency', type: 'currency', required: true },
          { label: 'From', type: 'date', required: true },
        ]),
        link(entity(CONTRACT), 'Customer', entity('party')),
        ...(['Starts at', 'Ends at'] as const).map((label) => ({
          kind: 'addDateTimeField',
          schemaVersion: 'northstar.date-time-field/v1',
          target: { kind: 'tenantRecordType', recordTypeId: entity(CONTRACT) },
          fieldId: field(
            `${CONTRACT}_${label.toLowerCase().replace(' ', '_')}`,
          ),
          label,
          required: label === 'Starts at',
          zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
        // One press makes a visit of each. Of lines of the contract it could not:
        // "Choose a link by which other records name a Contracts."
        recordType('Planned visits', [
          { label: 'What', type: 'text', required: true },
          { label: 'After months', type: 'decimal', scale: 0, required: true },
          { label: 'Day', type: 'date' },
        ]),
        link(entity(PLANNED), 'Contract', entity(CONTRACT)),
        stages(
          CONTRACT,
          ['Draft', 'Running', 'Ended'],
          [
            ['Start', 'Draft', 'Running'],
            ['End', 'Running', 'Ended'],
          ],
        ),
        stages(
          PLANNED,
          ['Wanted', 'Left out'],
          [
            ['Leave out', 'Wanted', 'Left out'],
            ['Want again', 'Left out', 'Wanted'],
          ],
        ),
        // What the price rule goes by. With it a contract may have a price of its
        // own; without it that press ends in "execution failed".
        recordType('Contract kinds', [named]),
        link(entity(CONTRACT), 'Kind', entity('custom_contract_kinds'), false),
        recordType('Renewals', [
          named,
          { label: 'From', type: 'date', required: true },
        ]),
        link(entity(RENEWAL), 'Contract', entity(CONTRACT)),
        stages(RENEWAL, ['Asked', 'Agreed'], [['Agree', 'Asked', 'Agreed']]),
        recordType('Visits', [named, { label: 'Day', type: 'date' }]),
        link(entity(VISIT), 'Contract', entity(CONTRACT), false),
        link(entity(VISIT), 'Planned', entity(PLANNED), false),
        stages(
          VISIT,
          ['Planned', 'Done', 'Called off'],
          [
            ['Finish', 'Planned', 'Done'],
            ['Call off', 'Planned', 'Called off', true],
          ],
        ),
      ]),
  },
  formula(
    PLANNED,
    'Day',
    '=EDATE([Contract].[From], [After months])',
    `${PLANNED}_day`,
  ),
  {
    name: 'What a month costs',
    draft: (authored) =>
      draftPriceRule(authored, {
        record: entity(CONTRACT),
        name: 'Contract price',
        unit: 'eachMonth',
        schedule: 'month',
        currency: 'CAD',
        customer: relation(`${CONTRACT}_customer`),
        currencyField: field(`${CONTRACT}_currency`),
        start: field(`${CONTRACT}_starts_at`),
        end: field(`${CONTRACT}_ends_at`),
        zone: ZONE,
        pricedBy: { group: relation(`${CONTRACT}_kind`) },
        invoice: { newLabel: 'Contract invoice', prefix: 'KI' },
      }),
  },
  {
    name: 'A contract is due for renewal',
    draft: () => ({
      kind: 'declareDue',
      entity: entity(CONTRACT),
      followUp: relation(`${RENEWAL}_contract`),
      label: 'Renewal',
      every: '12',
      unit: 'month',
      soonDays: '60',
      doneStates: [`${N}state.${RENEWAL}_agreed`],
      doneDay: field(`${RENEWAL}_from`),
      startDay: field(`${CONTRACT}_from`),
    }),
  },
  makes(
    'Make visits',
    CONTRACT,
    {
      entity: entity(VISIT),
      backLink: relation(`${VISIT}_planned`),
      header: copied(
        PLANNED,
        VISIT,
        [
          ['what', 'name'],
          ['day', 'day'],
        ],
        [['contract', 'contract']],
      ),
      perLinked: {
        link: relation(`${PLANNED}_contract`),
        states: [`${N}state.${PLANNED}_wanted`],
      },
    },
    ['running'],
  ),
];

export const REPORT_STEPS: readonly Step[] = [
  {
    name: 'Field reports, devices and their questions',
    draft: () =>
      set([
        recordType('Question lists', [named]),
        {
          kind: 'addLineTable',
          entity: entity(LIST),
          label: 'Asked',
          fields: [{ label: 'Question', type: 'text', required: true }],
        },
        recordType('Field reports', [named, { label: 'Day', type: 'date' }]),
        stages(
          REPORT,
          ['Open', 'Closed'],
          [
            ['Close', 'Open', 'Closed'],
            ['Open again', 'Closed', 'Open'],
          ],
        ),
        recordType('Checked devices', [
          named,
          hours('Of these', { required: true }),
        ]),
        link(entity(DEVICE), 'Field report', entity(REPORT)),
        link(entity(DEVICE), 'Asks', entity(LIST), false),
        {
          kind: 'addLineTable',
          entity: entity(DEVICE),
          label: 'Questions',
          fields: [
            { label: 'Question', type: 'text', required: true },
            { label: 'Answer', type: 'choice', options: ['Good', 'Bad'] },
            { label: 'Remark', type: 'text' },
          ],
        },
        stages(
          DEVICE,
          ['To check', 'Checked'],
          [
            ['Checked', 'To check', 'Checked'],
            ['Check again', 'Checked', 'To check'],
          ],
        ),
      ]),
  },
  {
    name: 'The questions of a device come from its list',
    draft: () => ({
      kind: 'declareLineFill',
      schemaVersion: 'v6',
      recordType: entity(DEVICE),
      lines: relation(`${ANSWER}_parent`),
      sourceLink: relation(`${DEVICE}_asks`),
      sourceLines: relation(`${ASKED}_parent`),
      quantity: field(`${DEVICE}_of_these`),
      map: [
        {
          from: field(`${ASKED}_line_number`),
          to: field(`${ANSWER}_line_number`),
          scaled: false,
        },
        {
          from: field(`${ASKED}_question`),
          to: field(`${ANSWER}_question`),
          scaled: false,
        },
      ],
      states: [`${N}state.${DEVICE}_to_check`],
    }),
  },
  waits(DEVICE, 'Checked', {
    kind: 'linesIn',
    lines: relation(`${ANSWER}_parent`),
    field: field(`${ANSWER}_answer`),
    answers: ['Good', 'Bad'],
  }),
  waits(REPORT, 'Close', {
    kind: 'linkedHereIn',
    link: relation(`${DEVICE}_field_report`),
    states: ['Checked'],
  }),
  {
    name: 'The report on paper',
    draft: (authored) =>
      draftDocumentTemplate(paperTargets(authored), {
        kind: 'addDocumentTemplateRevision',
        entity: entity(REPORT),
        templateEdit: {
          label: 'Field report',
          documentKind: 'quote',
          identityField: field(`${REPORT}_name`),
          fields: [field(`${REPORT}_name`), field(`${REPORT}_day`)],
          linked: {
            relation: relation(`${DEVICE}_field_report`),
            label: 'Devices',
            columns: [field(`${DEVICE}_name`)],
            lines: {
              relation: relation(`${ANSWER}_parent`),
              columns: ['question', 'answer', 'remark'].map((one) =>
                field(`${ANSWER}_${one}`),
              ),
            },
          },
          format: { currency: 'CAD' },
        },
      } as never),
  },
];
export const SERVICE: readonly Step[] = [...CONTRACT_STEPS, ...REPORT_STEPS];
/** What this company asked for first, each refused in words. */
export const NOT_THESE: readonly (Step & { readonly says: string })[] = [
  {
    name: 'Make a visit of each line of the contract',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make visits',
      source: entity(LIST),
      target: {
        kind: 'create',
        repeat: 'once',
        entity: entity(VISIT),
        backLink: relation(`${VISIT}_contract`),
        header: copied(ASKED, VISIT, [['question', 'name']]),
        perLinked: {
          link: relation(`${ASKED}_parent`),
          states: [`${N}state.${VISIT}_planned`],
        },
      },
    }),
    says: 'Choose a link by which other records name a Question lists.',
  },
  {
    name: 'A contract is renewed by the next contract',
    draft: () =>
      set([
        link(entity(CONTRACT), 'Renews', entity(CONTRACT), false),
        {
          kind: 'declareDue',
          entity: entity(CONTRACT),
          followUp: relation(`${CONTRACT}_renews`),
          label: 'Next contract',
          every: '12',
          unit: 'month',
          doneStates: [`${N}state.${CONTRACT}_running`],
          doneDay: field(`${CONTRACT}_from`),
          startDay: field(`${CONTRACT}_from`),
        },
      ]),
    says: 'Choose the record type that does it: one with its own link to Contracts.',
  },
  {
    name: 'How many months, as a whole number, in a formula',
    draft: (authored) => {
      void authored;
      return set([
        {
          kind: 'addField',
          entity: entity(CONTRACT),
          field: { label: 'Months', type: 'number' },
        },
        {
          kind: 'addField',
          entity: entity(CONTRACT),
          field: { label: 'Last day', type: 'date' },
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(CONTRACT),
          value: {
            kind: 'derived',
            fieldId: field(`${CONTRACT}_last_day`),
            expression: {
              kind: 'shift',
              unit: 'days',
              from: { kind: 'field', fieldId: field(`${CONTRACT}_from`) },
              amount: { kind: 'field', fieldId: field(`${CONTRACT}_months`) },
            },
          },
        },
      ]);
    },
    says: 'An operand is a decimal, money or quantity field of the same record with a declared currency.',
  },
];
