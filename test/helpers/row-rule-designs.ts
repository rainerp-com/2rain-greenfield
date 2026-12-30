/**
 * BANK-RULES-1: the designs of its tests: a company's own rules for lines of a
 * statement, and for the records of a harbour log that no code names. Every
 * name, number and amount is invented.
 */
import {
  allPopupOptions,
  stepAskId,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import { recordSourceId } from '../../packages/canonical-model/src/record-sources.js';
import {
  ROW_FITS_SOURCE,
  ROW_MAKES_SOURCE,
} from '../../packages/canonical-model/src/row-make-source.js';
import { BANK_LINES_SOURCE } from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  booksAuthored,
  DRAFT,
  NS,
  type Json,
} from './monthly-books-designs.js';
import { readyList } from './source-lists.js';

export const LINES = `${NS}:surface.custom_bank_lines_list`;
export const MADE = `${NS}:surface.custom_what_was_made_from_rows_list`;
export const FITS = `${NS}:surface.custom_rows_and_their_rules_list`;
export const LOG = 'custom_harbour_log';
export const CHECK = 'custom_berth_check';
export const typeOf = (type: string) => `${NS}:entity.${type}`;

const ofLines = (rule: Json): Json => ({
  kind: 'declareRowRule',
  source: BANK_LINES_SOURCE,
  make: DRAFT,
  ...rule,
});
export const RENT = ofLines({
  label: 'Rent',
  direction: 'out',
  words: 'RENT',
  exactly: '850.00',
  currency: 'CAD',
  fromDay: '1',
  toDay: '7',
  once: 'month',
  parts: '6000',
});
export const FUEL = ofLines({
  label: 'Fuel',
  direction: 'out',
  words: 'FUEL',
  most: '200.00',
  currency: 'CAD',
  parts: '6000 80%\n6100',
});
export const LOAN = ofLines({
  label: 'Loan',
  direction: 'out',
  words: 'LOAN',
  exactly: '1000',
  currency: 'CAD',
  parts: '6100 6% a year of 2500\n2500',
});
/** A record of the company that books nothing: it asks for the paper of a line. */
export const PAPER = 'custom_paper_wanted';
export const papers: Json = {
  kind: 'addRecordType',
  label: 'Paper wanted',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'For what', type: 'text', required: true },
    { label: 'Of the day', type: 'date' },
  ],
};
export const ASK_PAPER = ofLines({
  label: 'Paper is missing',
  make: `${NS}:entity.${PAPER}`,
  fields: 'For what = Words\nOf the day = Day',
});
/** It fits no line by itself: a person says what the line is. */
export const BY_HAND = ofLines({ label: 'Something else' });

export const harbour: readonly Json[] = [
  {
    kind: 'addRecordType',
    label: 'Harbour log',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Place', type: 'text', required: true },
      { label: 'Seen on', type: 'date' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Berth check',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Berth', type: 'text', required: true },
      { label: 'Reason', type: 'text' },
    ],
  },
];
export const CHECKS: Json = {
  kind: 'declareRowRule',
  label: 'Loose moorings',
  source: recordSourceId(`${NS}:surface.${LOG}_list`),
  make: typeOf(CHECK),
  when: {
    kind: 'hasWords',
    schemaVersion: 'v6',
    operand: {
      kind: 'engine',
      schemaVersion: 'v6',
      valueId: `${NS}:field.${LOG}_place`,
    },
    words: 'pier',
  },
  fields: 'Berth = Place\nReason = "The log says so"',
};

/** It fits no log by itself: a person at the log has it looked at. */
export const CHECK_BY_HAND: Json = {
  kind: 'declareRowRule',
  label: 'Have it looked at',
  source: CHECKS.source,
  make: CHECKS.make,
  fields: 'Berth = Place\nReason = "Somebody asked"',
};
/** The account of a line of an entry starts from what was chosen for these words. */
export const REMEMBERS: Json = {
  kind: 'declareStartingValue',
  entity: `${NS}:entity.bookkeeping_draft_line`,
  fieldId: `${NS}:field.bookkeeping_draft_line_account`,
  from: 'chosenBefore',
  same: [
    `${NS}:relation.bookkeeping_draft_line_draft ${NS}:field.bookkeeping_draft_memo`,
  ],
  suggest: 'yes',
};
/** The list of all rows a rule is for, as Customize offers it. */
export const fitsList = (chain: readonly Json[]): Json =>
  readyList(ROW_FITS_SOURCE)(booksAuthored(chain) as never);

/** A button of an act, as Customize saves it on a page of this design. */
export function engineButton(
  chain: readonly Json[],
  surface: string,
  kind: string,
  /** What the company fixed, so that nobody is asked. */
  fixed: Readonly<Record<string, string>> = {},
  label = 'Press',
): PopupRevision {
  const option = allPopupOptions(booksAuthored(chain) as never).find(
    (one) => one.surface === surface && one.engine?.kind === kind,
  );
  if (!option) throw new Error(`${kind} is not offered on ${surface}`);
  return popupCommand([option], {
    option: popupOptionId(option),
    inputs: option.fields.map(({ id }) => {
      const value = Object.entries(fixed).find(
        ([ask]) => id === stepAskId(surface, ask),
      )?.[1];
      return value === undefined
        ? { binding: id, source: 'entry' as const }
        : { binding: id, source: 'constant' as const, value };
    }),
    label,
    yes: 'Yes',
  });
}
/** A line of an entry can be for one log: what it cost there. */
export const LOG_COSTS: Json = {
  kind: 'declareJournalCostObject',
  entityId: typeOf(LOG),
  operationId: `${NS}:operation.bookkeeping_draft_post`,
  relationId: `${NS}:relation.custom_bookkeeping_draft_line_log`,
  scope: 'line',
};
export const rowRuleChain = (
  rules: readonly Json[],
  costs: readonly Json[] = [],
): readonly Json[] => {
  const types = [...harbour, papers, ...costs, ...rules];
  const authored = booksAuthored(types);
  const lists = [BANK_LINES_SOURCE, ROW_MAKES_SOURCE].map((source) =>
    readyList(source)(authored as never),
  );
  return [...types, ...lists];
};
/** The supplier every bill of these tests is from. */
export const SUPPLIER = '5b0c1d6e-1f0a-4c55-9d3a-2f6a7f1f9a01';
/** A draft bill of a line: the paper that is still missing. */
export const billOf = (type: string, label: string): Json =>
  ofLines({
    label,
    make: type,
    fields: `Name = Words\nCurrency = "CAD"\nDocument date = Day\n${type.replace(':entity.', ':relation.')}_supplier = "${SUPPLIER}"`,
  });
/** An amount for one part, in its own currency. */
export const FEE = ofLines({
  label: 'Fee and goods',
  direction: 'out',
  words: 'GOODS',
  currency: 'CAD',
  parts: '6100 30.00\n6000',
});
/** Its entry is in a currency the line may not have. */
export const ALWAYS_CAD = ofLines({
  label: 'Always in dollars',
  fields: 'Currency = "CAD"',
});
