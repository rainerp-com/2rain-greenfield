/**
 * CUSTOMER-TERMS-1: which invoices and bills can be due after the days that
 * were agreed, where those days may stand, and what the approver reads. The
 * binder (`dueTermsProblem`) stays the authority.
 */
import {
  dueAnswerWords,
  dueOrderWords,
  type DueTerms,
} from '../../canonical-model/src/due-terms.js';
import { HELD_MONEY_ROLE } from '../../canonical-model/src/open-item.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
export interface DueTermsChoice {
  readonly value: string;
  readonly label: string;
}
export interface DueTermsOffer {
  readonly entityId: string;
  readonly label: string;
  /** What the record it is for is called: a customer, a supplier. */
  readonly party: string;
  /** The dates one of which may be its due date; none when it has one. */
  readonly dates: readonly DueTermsChoice[];
  /** Whole numbers on that record. */
  readonly partyDays: readonly DueTermsChoice[];
  /** "record type or link, field or new". */
  readonly orders: readonly DueTermsChoice[];
  /** How it is due now. */
  readonly now?: string;
}

export const DAYS_FIELD = 'Days to pay';
export const END_FIELD = 'Due at the end of the next month';
export const DUE_FIELD = 'Due date';
/** Stands for a field with the name above, made where there is none. */
export const NEW_FIELD = 'new';

const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');
const active = (row: Row) => row.lifecycle !== 'retired';
const own = (entityId: string) => entityId.includes(':entity.custom_');
export const entityLabel = (def: Row, entityId: string) =>
  String(
    rows(def, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
const NO_DAYS: ReadonlySet<unknown> = new Set([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
  HELD_MONEY_ROLE,
]);

/** An invoice or bill of the owner's own, with a date to count from. */
export function dueTermsItem(def: Row, entityId: string): Row | undefined {
  return rows(def, 'openItems').find((item) => {
    if (
      item.entityId !== entityId ||
      !own(entityId) ||
      item.side !== 'debit' ||
      item.documentDateFieldId === undefined
    )
      return false;
    const posting = rows(def, 'openItemPostings').find(
      (rule) => rule.openItemEntityId === entityId,
    );
    const roles = (posting?.counterRole as Row | undefined)?.allowedRoleIds as
      readonly unknown[] | undefined;
    // A deposit held or money paid back is not owed after some days.
    return !roles?.every((role) => NO_DAYS.has(role));
  });
}

export const partyOf = (def: Row, item: Row): string =>
  target(
    rows(def, 'relations').find(
      (r) => r.relationId === item.counterpartyRelationId,
    )?.targetEntity,
  );

/** What the bill calls it: its customer, its supplier. */
export const partyName = (def: Row, item: Row): string =>
  relationLabels(def)(String(item.counterpartyRelationId));

const fieldsOf = (def: Row, entityId: string, kind: string) =>
  rows(def, 'fields').filter(
    (f) =>
      active(f) &&
      target(f.entity) === entityId &&
      (f.fieldType as Row | undefined)?.kind === kind,
  );
export const dayFields = (def: Row, entityId: string) =>
  fieldsOf(def, entityId, 'integerFieldType').filter((f) =>
    /:field\.custom_/u.test(String(f.fieldId)),
  );
export const endFields = (def: Row, entityId: string) =>
  fieldsOf(def, entityId, 'booleanFieldType');
export const dueDates = (def: Row, item: Row) =>
  item.dueDateFieldId === undefined
    ? fieldsOf(def, String(item.entityId), 'dateFieldType').filter(
        (f) => f.fieldId !== item.documentDateFieldId,
      )
    : [];

/** The record types whose buttons or price rules put lines on this one. */
function madeFrom(def: Row, entityId: string): string[] {
  const found = new Set<string>();
  for (const button of rows(def, 'documentGenerations')) {
    const makes = button.target as Row | undefined;
    if (makes?.kind === 'bill' && makes.documentEntityId === entityId)
      found.add(String(button.sourceEntityId));
    if (makes?.kind === 'collect' && button.sourceEntityId === entityId)
      for (const source of (makes.sources ?? []) as readonly Row[])
        found.add(String(source.entityId));
  }
  for (const plan of rows(def, 'billingPlans')) {
    const bindings = plan.bindings as Row | undefined;
    if ((bindings?.drafts as Row | undefined)?.documentEntityId !== entityId)
      continue;
    const queryId = bindings?.evidenceQueryId ?? bindings?.quoteQueryId;
    const query = rows(def, 'queries').find((q) => q.queryId === queryId);
    if (query) found.add(target(query.sourceEntity));
  }
  return [...found].filter((id) => own(id) && id !== entityId);
}

export interface DueOrderWay {
  /** A record type, or the link that leads to it. */
  readonly way: string;
  readonly entityId: string;
  readonly name: string;
  readonly said: string;
  readonly above?: string;
}
/** Every way to a record that may be asked before the customer: what it is
 * made from, what that belongs to by one link, and what the bill links to. */
export function dueOrderWays(def: Row, item: Row): readonly DueOrderWay[] {
  const entityId = String(item.entityId);
  const party = partyOf(def, item);
  const lives = new Set(
    rows(def, 'entities')
      .filter(active)
      .map((e) => String(e.entityId)),
  );
  const named = relationLabels(def);
  const linksOf = (from: string) =>
    rows(def, 'relations').filter(
      (r) =>
        active(r) &&
        r.cardinality === 'manyToOne' &&
        target(r.sourceEntity) === from &&
        r.relationId !== item.counterpartyRelationId &&
        ![entityId, from, party].includes(target(r.targetEntity)) &&
        own(target(r.targetEntity)),
    );
  const made = madeFrom(def, entityId);
  return [
    ...made.map((id) => ({
      way: id,
      entityId: id,
      name: entityLabel(def, id),
      said: `${entityLabel(def, id)}, which it is made from`,
    })),
    ...made.flatMap((id) =>
      linksOf(id).map((r) => ({
        way: String(r.relationId),
        entityId: target(r.targetEntity),
        name: named(String(r.relationId)),
        said: `${named(String(r.relationId))} of the ${entityLabel(def, id)} it is made from`,
        above: id,
      })),
    ),
    ...linksOf(entityId)
      .filter((r) => r.ownership === 'reference')
      .map((r) => ({
        way: String(r.relationId),
        entityId: target(r.targetEntity),
        name: named(String(r.relationId)),
        said: `${named(String(r.relationId))}, which the ${entityLabel(def, entityId)} links to`,
      })),
  ].filter(({ entityId: id }) => lives.has(id));
}

/** The ready-made customer's own list, which says nothing here. */
export const notRead = (def: Row, party: string): boolean =>
  rows(def, 'fields').some(
    (f) =>
      active(f) &&
      target(f.entity) === party &&
      String(f.fieldId).endsWith(':field.party_payment_terms'),
  );

export function dueTermsOffers(def: Row): DueTermsOffer[] {
  return rows(def, 'openItems')
    .flatMap((candidate): DueTermsOffer[] => {
      const entityId = String(candidate.entityId);
      const item = dueTermsItem(def, entityId);
      if (!item) return [];
      const party = partyOf(def, item);
      const days = (id: string) =>
        dayFields(def, id).map((f) => ({
          value: String(f.fieldId),
          label: String(f.label),
        }));
      const terms = item.dueTerms as DueTerms | undefined;
      return [
        {
          entityId,
          label: entityLabel(def, entityId),
          party: partyName(def, item),
          dates: dueDates(def, item).map((f) => ({
            value: String(f.fieldId),
            label: String(f.label),
          })),
          partyDays: days(party),
          orders: dueOrderWays(def, item).flatMap(
            ({ way, entityId: id, said }) =>
              [
                ...days(id).filter(({ label }) => label !== DAYS_FIELD),
                { value: NEW_FIELD, label: DAYS_FIELD },
              ].map(({ value, label }) => ({
                value: `${way} ${value}`,
                label: `${said}: “${label}”`,
              })),
          ),
          ...(terms ? { now: dueOrderWords(terms) } : {}),
        },
      ];
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

const termsIn = (def: Row, entityId: unknown) =>
  rows(def, 'openItems').find((item) => item.entityId === entityId)
    ?.dueTerms as DueTerms | undefined;

/** What the approver reads where it is added, changed or taken off. */
export function dueTermsSentences(from: Row, to: Row): string[] {
  const fieldLabel = (id: string) =>
    String(rows(to, 'fields').find((f) => f.fieldId === id)?.label ?? id);
  const lines: string[] = [];
  for (const item of rows(to, 'openItems')) {
    const [old, now] = [
      termsIn(from, item.entityId),
      termsIn(to, item.entityId),
    ];
    if (JSON.stringify(old) === JSON.stringify(now)) continue;
    const label = entityLabel(to, String(item.entityId));
    if (!now) {
      lines.push(
        `“${label}” no longer gets a due date when it is issued. Those issued keep theirs; the fields stay.`,
      );
      continue;
    }
    const due = fieldLabel(String(item.dueDateFieldId));
    lines.push(
      `“${label}” ${old ? 'now gets' : 'gets'} its “${due}” when it is issued. Asked in this order: ${dueOrderWords(now)}.${old ? ` Before: ${dueOrderWords(old)}.` : ''}`,
      `  The days are counted from its document date. Nothing filled in is no answer; 0 is due the same day. ${[
        ...(now.orders ?? []),
        now.counterparty,
      ]
        .map(
          (one) =>
            `On the ${one.name}: “${fieldLabel(one.daysFieldId)}”, or “${fieldLabel(one.endOfNextMonthFieldId)}”.`,
        )
        .join(' ')} With both filled in it is not issued.`,
      `  The person who issues it reads the date and who said it. Once issued it never moves, also when the days are changed later. One made from records with different days is not issued until each has a draft of its own, or a date is typed on it.`,
      ...(old
        ? []
        : [
            `  Those issued before this keep the date they have, or none. ${notRead(to, now.counterparty.entityId) ? `“Payment terms”, which the ready-made ${now.counterparty.name} has already, is not read. ` : ''}The company's own answer (${dueAnswerWords(now.company)}) is one for every company in this application. Whoever reads “${label}” reads its date, also when they may not read the days it came from.`,
          ]),
    );
  }
  return lines;
}
