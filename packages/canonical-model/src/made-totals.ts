import {
  documentGenerationsOf,
  type DocumentGenerationDeclaration,
} from './document-generation.js';
import { hasStageMeaning, isCalledOff } from './bill-stages.js';
import type { VersionedNormalizedApplicationPackage } from './index.js';
import {
  bindOpenItems,
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from './open-item.js';

/**
 * MADE-PLAN-1, part 3: a total over the records this record's own button made
 * (`addDerivedValue` `total` with `source: { kind: 'made' }`).
 *
 * - Billed: the lines of invoices that were drafted from the record, or from
 *   its lines, by the button's own stored link
 *   (`platform.open_item_supplied_lines`), on invoices that were issued and not
 *   voided. A draft counts nothing. An issued credit note takes off what it
 *   gives back of those lines until it is voided (`creditedOnLines`, the one
 *   reader of that); how many invoices there are stays the same.
 * - Raised: the records of a type a button of this record raised
 *   (`platform.docgen_raised_records`), not archived and not in a stage a
 *   cancelling move leads to.
 * - Read: once for each total, after the record and in its snapshot. The
 *   links are read by the application's own login; every amount as the module
 *   role, in the record's company. Who may not list the counted records (and
 *   an invoice's lines) is told so; the total is never smaller.
 * - Currency: that of the button. An invoice in another one stops the total.
 */
export const MADE_TOTAL_QUERY_READER = 228;
export const MADE_TOTAL_SOURCE = 'made' as const;
/** Records one total reads. With more it says so; none is ever left out. */
export const MADE_TOTAL_RECORDS = 50_000;

/** Why a total that may be read has no value. The record opens all the same. */
export type UnreadTotal =
  | 'tooMany'
  | 'otherCurrency'
  | 'noAmount'
  | 'tooLarge'
  // FACTS-OF-DATES-1: the time of a booking.
  | 'notOut'
  | 'stillOut'
  | 'timeWithGap';
export const UNREAD_TOTALS: Readonly<Record<UnreadTotal, string>> = {
  tooMany: 'Not worked out: more than 50,000 lines',
  otherCurrency: 'Not one amount: an invoice is in another currency',
  noAmount: 'Not known: one of these records has no amount',
  tooLarge: 'Not shown: the amount is longer than this field',
  notOut: 'Not known yet: nothing was handed over',
  stillOut: 'Not known yet: it is still out',
  timeWithGap: 'Not one time: it went out again after it was back',
};

export const MADE_TOTAL_SENTENCES = {
  shape:
    'A total of what a button made names the record type it makes, and nothing else but a number of it to add up.',
  operator: 'A total of what a button made adds up (sum) or counts (count).',
  none: (type: string) =>
    `No button of ${type} makes such a record, so there is nothing to total.`,
  billedField:
    'A total of what was billed adds the amounts of the invoice lines this record was billed on: it names no field.',
  raisedField:
    'Choose a number or a fixed-currency amount of the records the button makes, one that is always filled.',
  currency:
    'Buttons of this record bill in different currencies, so their invoices cannot be added up.',
  nested: 'A total of totals cannot read a total of what a button made yet.',
  inRule: (label: string) =>
    `A rule cannot read “${label}”: billing does not lock the record. Show it on the page instead.`,
} as const;

/** The compiled `made` of a total: which records count, and how they stand. */
export type CompiledMadeSource =
  | {
      readonly kind: 'billed';
      readonly documentEntityId: string;
      readonly documentQueryId: string;
      readonly stateFieldId: string;
      /** Every stage of an issued, not voided invoice. */
      readonly states: readonly string[];
      readonly documentCurrencyFieldId: string;
      /** The lists of the credit notes that can take a part of it back, and of
       * their lines: who may not read them is not told a lowered figure. */
      readonly creditQueryIds: readonly string[];
      readonly currency:
        { readonly code: string } | { readonly fieldId: string };
    }
  | {
      readonly kind: 'raised';
      readonly stateFieldId?: string;
      /** Stages that do not count. */
      readonly leftOut?: readonly string[];
    };

type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
const active = (row: { readonly lifecycle?: string }) =>
  row.lifecycle !== 'retired';

/** The buttons of a record type that make records of one type. */
export function madeBy(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
  madeEntityId: string,
): readonly DocumentGenerationDeclaration[] {
  return documentGenerationsOf(def).filter(
    ({ sourceEntityId, target }) =>
      sourceEntityId === entityId &&
      ((target.kind === 'bill' && target.documentEntityId === madeEntityId) ||
        (target.kind === 'create' && target.entityId === madeEntityId)),
  );
}

/** Every record type a button of this record type makes, invoices included. */
export function typesMadeBy(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
): readonly { readonly entityId: string; readonly billed: boolean }[] {
  const found = new Map<string, boolean>();
  for (const { sourceEntityId, target } of documentGenerationsOf(def)) {
    if (sourceEntityId !== entityId) continue;
    if (target.kind === 'bill') {
      if (invoiceType(def, target.documentEntityId))
        found.set(target.documentEntityId, true);
    } else if (target.kind === 'create') found.set(target.entityId, false);
  }
  return [...found].map(([id, billed]) => ({ entityId: id, billed }));
}

/** What each amount owed is bound to; none where the design does not bind. */
function issues(def: VersionedNormalizedApplicationPackage) {
  const bound = bindOpenItems(def);
  return bound.status === 'bound' ? [...bound.binding.operations.values()] : [];
}

/** A type a person issues to a customer, with lines that hold its amounts. */
export function invoiceType(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
):
  | (OpenItemTypeBinding & {
      readonly lines: NonNullable<OpenItemTypeBinding['lines']>;
    })
  | null {
  for (const openItem of issues(def)) {
    if (!isOpenItemIssue(openItem) || openItem.item.entityId !== entityId)
      continue;
    const { item } = openItem;
    if (item.direction === 'receivable' && item.side === 'debit' && item.lines)
      return { ...item, lines: item.lines };
  }
  return null;
}

/** The credit notes that give back lines of such an invoice, and their lines. */
export function creditTypes(
  def: VersionedNormalizedApplicationPackage,
  invoiceEntityId: string,
): readonly string[] {
  const found = new Set<string>();
  for (const openItem of issues(def)) {
    const { credits } =
      (openItem as { readonly item?: Partial<OpenItemTypeBinding> }).item ?? {};
    if (credits?.invoice.entityId === invoiceEntityId)
      for (const one of credits.creditors)
        for (const id of [one.entityId, one.lines.entityId]) found.add(id);
  }
  return [...found].sort();
}

/** The stages of a type, and those that are cancelled (`isCalledOff`). */
export function stagesOfType(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
): {
  readonly fieldId: string;
  readonly states: readonly string[];
  readonly cancelled: readonly string[];
} | null {
  const v6 = def as Def;
  const machine = v6.stateMachines.find(
    (m) => active(m) && m.entity.targetId === entityId,
  );
  if (!machine) return null;
  // The one rule of the bill buttons, read from the owner's marks alone.
  const moves = machine.transitions.map((t) => ({
    from: String(t.fromState.targetId),
    to: String(t.toState.targetId),
    cancels: 'meaning' in t && t.meaning === 'cancels',
  }));
  const states = machine.states.map((s) => String(s.stateId));
  return {
    fieldId: String(machine.stateField.fieldId),
    states,
    cancelled: states
      .filter((state) =>
        isCalledOff(
          state,
          moves,
          hasStageMeaning(def.surfaces, state, 'blocked'),
          String(machine.initialState.targetId),
        ),
      )
      .sort(),
  };
}
