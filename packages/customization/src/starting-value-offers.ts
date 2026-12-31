/**
 * LOOKUP-KEEP-1: which fields may start from a linked record, from which of
 * its fields, and the sentences the author and the approver read. The binder
 * in the canonical model (`bindLineTotals`) stays the authority; an offer only
 * leaves out what it would certainly refuse.
 */
import {
  itemAmountCurrency,
  standardCostFieldIds,
} from '../../canonical-model/src/item-costs.js';
import {
  startingValueFields,
  startingValueReads,
  startingValues,
  type StartingValueDeclaration,
} from '../../canonical-model/src/starting-value-schema.js';
import {
  fieldIsWorkedWith,
  saysLineAccount,
  textOfPayment,
  holdsAnId,
  linkIsMoreThanAName,
  linkUses,
} from '../../canonical-model/src/link-start.js';
import { startsByPlaces } from '../../canonical-model/src/starting-value-schema.js';
import {
  restrictableRoles,
  roleSees,
} from '../../canonical-model/src/role-reads.js';
import { relationLabels } from './relation-labels.js';
import {
  parentOf,
  PRICE_LISTS,
  priceQuestions,
  SUPPLIER_PRICE_TYPE,
  SUPPLIER_PRICES,
  type PriceQuestions,
} from './price-list-source.js';

type Row = Readonly<Record<string, unknown>>;
export interface StartingValueChoice {
  readonly value: string;
  readonly label: string;
}
/** One field the owner added, and what it may start as. */
export interface StartingValueOffer {
  readonly entityId: string;
  readonly fieldId: string;
  readonly label: string;
  /** "link field": a field of the record that link points to; `this` in place
   * of a link: an amount on the record itself, which owes a mark-up. */
  readonly sources: readonly StartingValueChoice[];
  /** "record type, its up to, its percentage", separated by spaces. */
  readonly markUps: readonly StartingValueChoice[];
  /** Why nothing is offered: it is given by a person. */
  readonly closed?: string;
  /** Why the link is only suggested on the form, never filled in by itself. */
  readonly onlySuggested?: string;
  /** Whether it holds an amount, so a set amount or a lowest value fits. */
  readonly amount: boolean;
  /** Its record names the currency, so no set amount fits. */
  readonly currencyNamed?: true;
  /** PRICE-LIST-ANY-1: which of the sources are prices, and what each asks. */
  readonly prices?: Pick<
    PriceQuestions,
    'quantities' | 'parties' | 'days' | 'lastPaid'
  > & {
    readonly sources: readonly StartingValueChoice[];
    /** How many decimal places the field keeps, where a price may have more. */
    readonly keepsPlaces?: number;
  };
  /** CHOICE-MEMORY-1: by what a choice in it can be remembered. */
  readonly memory?: {
    readonly same: readonly StartingValueChoice[];
    readonly stages: readonly StartingValueChoice[];
    /** FIRST-GUESS-1: the dates that can say when a record was. */
    readonly days: readonly StartingValueChoice[];
    /** Whether there is a list to guess from. */
    readonly guess?: true;
    /** Why it is only suggested on the form then. */
    readonly onlySuggest?: string;
  };
  /** What it starts as now. */
  readonly now?: string;
}

const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';
const own = (id: string) => /:(?:entity|field)\.custom_/u.test(id);

/**
 * What each link is called. A record type shows its first links only, and the
 * words of a further one stand on no page: then they are read from its ID, so
 * that two links to one record type are told apart.
 */
export function linkNames(def: Row): (relationId: string) => string {
  const shown = relationLabels(def);
  const relations = new Map(
    rows(def, 'relations').map((r) => [String(r.relationId), r] as const),
  );
  return (relationId) => {
    const label = shown(relationId);
    const row = relations.get(relationId);
    const target = rows(def, 'entities').find(
      (e) => e.entityId === ref(row?.targetEntity),
    )?.label;
    if (!row || label !== target) return label;
    const local = ref(row.sourceEntity).split(':entity.')[1] ?? '';
    const own = (relationId.split(':relation.')[1] ?? '')
      .replace(/^custom_/u, '')
      .replace(`${local.replace(/^custom_/u, '')}_`, '');
    const words = own.replaceAll('_', ' ');
    return own && words !== label.toLowerCase()
      ? `${words.charAt(0).toUpperCase()}${words.slice(1)}`
      : label;
  };
}

/** In place of a link: the record itself. */
export const THIS_RECORD = 'this';
/** CHOICE-MEMORY-1, in place of a source: what was chosen in it before. */
export const CHOSEN_BEFORE = 'chosenBefore';

export interface StartingKind {
  /** Two fields with one of these texts hold the same kind of value. */
  readonly text: string;
  /** How the same kind is added again, for what was looked up; null: where it
   * came from is told in words alone (LINK-START-1). */
  readonly added: Row | null;
  /** The words a person may choose from, or the only values it takes. */
  readonly choices?: readonly string[];
}

const words = (text: unknown) =>
  String(text).normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();

/** What a field holds, where that can be copied from record to record. */
export function startingKindOf(def: Row, field: Row): StartingKind | null {
  const fieldId = String(field.fieldId);
  const entityId = ref(field.entity);
  if (field.numbering) return null;
  const type = field.fieldType as Row;
  const logical = rows(def, 'logicalFields').find((f) => f.fieldId === fieldId);
  const code = itemAmountCurrency(entityId, fieldId);
  const money = (currency: unknown): StartingKind => ({
    text: `money ${String(currency)}`,
    added: { type: 'money', currency: { kind: 'fixed', code: currency } },
  });
  if (code) return money(code);
  if (logical?.logicalType === 'money') {
    const source = rows(def, 'entities').find((e) => e.entityId === entityId)
      ?.reportSource as Row | undefined;
    const amount = rows(source ?? {}, 'amounts').find(
      (one) => one.fieldId === fieldId,
    )?.currency as Row | undefined;
    if (amount?.kind !== 'stored')
      return amount?.kind === 'fixed' ? money(amount.currencyCode) : null;
    // MARKUP-1: the currency is the one its record names.
    return {
      text: `money of ${String(amount.fieldId)}`,
      added: {
        type: 'money',
        currency: { kind: 'stored', fieldId: amount.fieldId },
      },
    };
  }
  if (logical?.logicalType === 'quantity')
    return {
      text: `quantity ${String(logical.unitLabel)}`,
      added: { type: 'quantity', unit: logical.unitLabel, scale: type.scale },
    };
  if (logical?.logicalType === 'decimal')
    return { text: 'decimal', added: { type: 'decimal', scale: type.scale } };
  if (logical?.logicalType === 'longText')
    return { text: 'long text', added: { type: 'longText' } };
  if (logical?.logicalType === 'currencyCode')
    return {
      text: 'currency',
      added: null,
      choices: (logical.allowedValues as readonly string[]).map(words),
    };
  if (logical) return null;
  switch (type.kind) {
    // A decimal that only a line table has.
    case 'exactDecimalFieldType':
      return own(fieldId) ? { text: 'decimal', added: null } : null;
    case 'integerFieldType':
      return { text: 'number', added: { type: 'number' } };
    case 'textFieldType':
      return { text: 'text', added: null };
    case 'enumFieldType':
      return {
        text: 'choice',
        added: null,
        choices: rows(type, 'options').map(({ label }) => words(label)),
      };
    case 'addressFieldType':
      return { text: 'address', added: null };
    case 'dateTimeFieldType': {
      const zone = rows(def, 'dateTimeFields').find(
        (one) => one.fieldId === fieldId,
      )?.zoneSource as Row | undefined;
      return zone
        ? { text: `date and time ${String(zone.kind)}`, added: null }
        : null;
    }
    case 'dateFieldType':
      return { text: 'date', added: { type: 'date' } };
    case 'booleanFieldType':
      return { text: 'yes/no', added: { type: 'yesNo' } };
    default:
      return null;
  }
}

/** PRICE-LIST-ANY-1: how what a price was looked up as is kept beside it, also
 * where it is written as a plain number. */
export function pricedKindOf(def: Row, field: Row): Row | null {
  const kind = startingKindOf(def, field);
  const type = field.fieldType as Row;
  return kind?.added || type.kind !== 'exactDecimalFieldType'
    ? (kind?.added ?? null)
    : {
        type: 'exactDecimal',
        precision: type.precision,
        scale: type.scale,
      };
}

const isMoney = (text: string) => text.startsWith('money ');
const named = (text: string) => text.startsWith('money of ');
/** One kind of value, or money whose currencies are compared at each save. */
const fits = (target: string, source: string | undefined): boolean =>
  source === target ||
  (source !== undefined &&
    isMoney(target) &&
    isMoney(source) &&
    (named(target) || named(source)));
/** The same, and every choice of the source is one of the target's. */
const starts = (target: StartingKind, source: StartingKind | null): boolean =>
  fits(target.text, source?.text) &&
  (source?.choices ?? []).every((one) => target.choices?.includes(one));

/** Invoices and their lines are written from what is billed. */
function invoicedTypes(def: Row): ReadonlySet<string> {
  const lines = new Map(
    rows(def, 'relations').map((r) => [
      String(r.relationId),
      ref(r.sourceEntity),
    ]),
  );
  return new Set(
    ['openItems', 'openItemApplications']
      .flatMap((key) => rows(def, key))
      .flatMap((item) => [
        String(item.entityId),
        lines.get(String((item.lines as Row | undefined)?.relationId)) ?? '',
      ]),
  );
}

/** CHOICE-MEMORY-1: the kinds of field that can be compared. */
const COMPARED = new Set([
  'textFieldType',
  'enumFieldType',
  'booleanFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
  'dateFieldType',
]);
/** The fields and links of a record, and of the one a line stands on, by which
 * a choice can be remembered; and the stages it has. */
function memoryOf(def: Row, nameOfLink: (id: string) => string) {
  const evidence = new Set(
    startingValues(
      rows(def, 'resolvedValues') as unknown as StartingValueDeclaration[],
    ).flatMap((rule) => startingValueFields(rule).slice(1)),
  );
  const workedOut = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups', 'calculatedDisplayFields']
      .flatMap((key) => rows(def, key))
      .map(({ fieldId }) => String(fieldId)),
  );
  const long = new Set(
    rows(def, 'logicalFields')
      .filter(({ logicalType }) => logicalType === 'longText')
      .map(({ fieldId }) => String(fieldId)),
  );
  const stage = new Set(
    rows(def, 'stateMachines').map((machine) =>
      String((machine.stateField as Row | undefined)?.fieldId),
    ),
  );
  const dates = new Set(
    rows(def, 'fields')
      .filter((f) => (f.fieldType as Row | undefined)?.kind === 'dateFieldType')
      .map(({ fieldId }) => String(fieldId)),
  );
  const on = (entityId: string, via: string | null, of: string) =>
    [
      ...rows(def, 'relations')
        .filter(
          (r) =>
            active(r) &&
            r.ownership === 'reference' &&
            r.cardinality === 'manyToOne' &&
            ref(r.sourceEntity) === entityId,
        )
        .map((r) => String(r.relationId))
        .map((id) => ({ id, label: `${nameOfLink(id)}${of}` })),
      ...rows(def, 'fields')
        .filter(
          (f) =>
            active(f) &&
            ref(f.entity) === entityId &&
            COMPARED.has(String((f.fieldType as Row | undefined)?.kind)) &&
            f.classification !== 'restricted' &&
            f.classification !== 'confidential' &&
            !f.numbering &&
            !evidence.has(String(f.fieldId)) &&
            !workedOut.has(String(f.fieldId)) &&
            !long.has(String(f.fieldId)) &&
            !stage.has(String(f.fieldId)),
        )
        .map((f) => ({
          id: String(f.fieldId),
          label: `${String(f.label)}${of}`,
        })),
    ].map(({ id, label }) => ({ id, value: via ? `${via} ${id}` : id, label }));
  return (entityId: string, fieldId: string) => {
    const parent = rows(def, 'relations').find(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        ref(r.sourceEntity) === entityId,
    );
    const above = parent && ref(parent.targetEntity);
    const all = [
      ...on(entityId, null, ''),
      ...(parent && above
        ? on(
            above,
            String(parent.relationId),
            ` of the ${String(rows(def, 'entities').find((e) => e.entityId === above)?.label)}`,
          )
        : []),
    ].filter(({ id }) => id !== fieldId);
    const told = ({ value, label }: (typeof all)[number]) => ({ value, label });
    return {
      same: all.map(told),
      days: all.filter(({ id }) => dates.has(id)).map(told),
      stages: rows(def, 'stateMachines')
        .filter(
          (machine) => active(machine) && ref(machine.entity) === entityId,
        )
        .flatMap((machine) => rows(machine, 'states'))
        .map((state) => ({
          value: String(state.stateId),
          label: String(state.label),
        })),
    };
  };
}
/** Of these no choice is remembered: nothing says when two are the same one. */
const NOT_REMEMBERED = new Set(['addressFieldType', 'dateTimeFieldType']);

/** Every field something other than a person writes. */
function writtenFields(def: Row): ReadonlySet<string> {
  return new Set([
    ...[
      'derivedDecimals',
      'derivedTotals',
      'rollups',
      'calculatedDisplayFields',
    ].flatMap((key) => rows(def, key).map((d) => String(d.fieldId))),
    // LINK-START-1: a currency is looked up when the record is made.
    ...rows(def, 'createOnlyFields')
      .map((d) => String(d.fieldId))
      .filter(
        (id) =>
          !rows(def, 'logicalFields').some(
            (one) => one.fieldId === id && one.logicalType === 'currencyCode',
          ),
      ),
    ...rows(def, 'resolvedValues').flatMap((rule) =>
      Object.entries(rule)
        .filter(([key]) => /FieldId$/u.test(key) && key !== 'sourceFieldId')
        .map(([, id]) => String(id)),
    ),
    ...rows(def, 'stateMachines').map((m) =>
      String((m.stateField as Row | undefined)?.fieldId),
    ),
    ...rows(def, 'connectorBindings')
      .filter((b) => b.contractVersion !== 'northstar.address/v1')
      .map((b) => String(b.fieldId)),
  ]);
}

/** The record types of the owner that can be a mark-up table: a plain list
 * that names no other record. */
function markUpTables(def: Row, amount: string): StartingValueChoice[] {
  const naming = new Set(
    rows(def, 'relations')
      .filter(active)
      .map((r) => ref(r.sourceEntity)),
  );
  return rows(def, 'entities')
    .filter(
      (e) =>
        active(e) && own(String(e.entityId)) && !naming.has(String(e.entityId)),
    )
    .flatMap((e) => {
      const fields = rows(def, 'fields').filter(
        (f) =>
          active(f) &&
          ref(f.entity) === e.entityId &&
          own(String(f.fieldId)) &&
          f.presence !== 'required',
      );
      const upTo = fields.filter((f) => {
        const text = startingKindOf(def, f)?.text;
        return !!text && !named(text) && fits(amount, text);
      });
      const rate = rows(def, 'fields').filter(
        (f) =>
          active(f) &&
          ref(f.entity) === e.entityId &&
          startingKindOf(def, f)?.text === 'decimal',
      );
      return upTo.flatMap((u) =>
        rate
          .filter((p) => p.fieldId !== u.fieldId)
          .map((p) => ({
            value: `${String(e.entityId)} ${String(u.fieldId)} ${String(p.fieldId)}`,
            label: `${String(e.label)}: “${String(u.label)}” and “${String(p.label)}”`,
          })),
      );
    });
}

export function startingValueOffers(def: Row): StartingValueOffer[] {
  const entities = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((e) => [String(e.entityId), e] as const),
  );
  const links = rows(def, 'relations').filter(
    (r) =>
      active(r) &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne' &&
      entities.has(ref(r.sourceEntity)) &&
      entities.has(ref(r.targetEntity)),
  );
  const linksOf = Map.groupBy(links, (r) => ref(r.sourceEntity));
  /** LINK-START-1: the record a line stands on is a place to read from. */
  const parents = rows(def, 'relations').filter(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      entities.has(ref(r.sourceEntity)) &&
      entities.has(ref(r.targetEntity)),
  );
  const parentsOf = Map.groupBy(parents, (r) => ref(r.sourceEntity));
  const uses = linkUses(def);
  const written = writtenFields(def);
  const nameOfLink = linkNames(def);
  const invoiced = invoicedTypes(def);
  const memory = memoryOf(def, nameOfLink);
  const byType = Map.groupBy(rows(def, 'fields').filter(active), (f) =>
    ref(f.entity),
  );
  const now = new Map(
    startingValues(
      rows(def, 'resolvedValues') as unknown as StartingValueDeclaration[],
    ).map((rule) => [rule.fieldId, rule] as const),
  );
  const evidence = new Set(
    [...now.values()].flatMap((rule) =>
      startingValueFields(rule).filter((id) => id !== rule.fieldId),
    ),
  );
  /** Added up by the system or looked up in a price list: no start. */
  const noStart = new Set([
    ...['derivedTotals', 'rollups', 'calculatedDisplayFields'].flatMap((key) =>
      rows(def, key).map((d) => String(d.fieldId)),
    ),
    ...rows(def, 'resolvedValues')
      .filter((rule) => rule.relationId === undefined)
      .map((rule) => String(rule.fieldId)),
  ]);
  const questions = new Map<string, PriceQuestions | undefined>();
  const questionsOf = (entityId: string) => {
    if (!questions.has(entityId))
      questions.set(
        entityId,
        priceQuestions(def, entityId, nameOfLink) ?? undefined,
      );
    return questions.get(entityId);
  };
  /** The linked records of a type, and those one link further on. */
  const linkedPlaces = (entityId: string) =>
    [
      ...(linksOf.get(entityId) ?? []),
      ...(parentsOf.get(entityId) ?? []),
    ].flatMap((r) => {
      const link = String(r.relationId);
      const to = ref(r.targetEntity);
      return [
        { link, value: link, type: to, words: nameOfLink(link) },
        ...(linksOf.get(to) ?? []).map((further) => ({
          link,
          value: `${link} ${String(further.relationId)}`,
          type: ref(further.targetEntity),
          words: `${nameOfLink(String(further.relationId))} of the ${nameOfLink(link)}`,
        })),
      ];
    });
  /** Own fields and links of a built-in type start as those of a type the
   * company built, where the type is made and changed the ordinary way. */
  const ordinary = (entityId: string) =>
    own(entityId) ||
    ['createRecordEffect', 'updateRecordEffect'].every((kind) =>
      rows(def, 'operations').some(
        (o) =>
          active(o) &&
          (o.effect as Row).kind === kind &&
          ref((o.effect as Row).entity) === entityId,
      ),
    );
  const types = [...entities.keys()].filter(
    (id) => !invoiced.has(id) && ordinary(id),
  );
  // BILL-ACCOUNT-1: of a bill's lines the account they say, and nothing else.
  // BILL-CONTROL-1: and of a payment a line of text.
  const mayStart = (entityId: string, fieldId: string) =>
    saysLineAccount(def, fieldId) || textOfPayment(def, entityId, fieldId);
  const accounted = [...entities.keys()].filter(
    (id) =>
      invoiced.has(id) &&
      (byType.get(id) ?? []).some((f) => mayStart(id, String(f.fieldId))),
  );
  const shared = (id: string) =>
    entities.get(id)?.companyOwnership !== 'entityOwned';
  const linkOffers = types.flatMap((entityId) =>
    (linksOf.get(entityId) ?? []).flatMap((r): StartingValueOffer[] => {
      const fieldId = String(r.relationId);
      if (!/:relation\.custom_/u.test(fieldId)) return [];
      const sources = linkedPlaces(entityId)
        .filter(
          ({ link, type }) =>
            link !== fieldId && (!shared(entityId) || shared(type)),
        )
        .flatMap(({ value, type, words: of }) =>
          (linksOf.get(type) ?? [])
            .filter((one) => ref(one.targetEntity) === ref(r.targetEntity))
            .map((one) => ({
              value: `${value} ${String(one.relationId)}`,
              label: `${nameOfLink(String(one.relationId))} of the ${of}`,
            })),
        );
      const remembered = memory(entityId, fieldId);
      if (!sources.length && !remembered.same.length) return [];
      const closed = linkIsMoreThanAName(def, fieldId, uses);
      const rule = now.get(fieldId);
      return [
        {
          entityId,
          fieldId,
          label: `${nameOfLink(fieldId)} of ${String(entities.get(entityId)!.label)}`,
          sources,
          markUps: [],
          amount: false,
          ...(closed ? { onlySuggested: closed } : {}),
          ...(remembered.same.length
            ? { memory: { ...remembered, guess: true as const } }
            : {}),
          ...(rule ? { now: startsAs(rule) } : {}),
        },
      ];
    }),
  );
  const offers = [...types, ...accounted]
    .flatMap((entityId) =>
      (byType.get(entityId) ?? []).flatMap((field): StartingValueOffer[] => {
        const fieldId = String(field.fieldId);
        if (
          (invoiced.has(entityId) && !mayStart(entityId, fieldId)) ||
          !own(fieldId) ||
          evidence.has(fieldId) ||
          (written.has(fieldId) && !now.has(fieldId))
        )
          return [];
        const kind = startingKindOf(def, field);
        if (!kind) return [];
        const amount = isMoney(kind.text);
        const linked = linkedPlaces(entityId)
          .filter(
            ({ link, value, type }) =>
              value === link ||
              // Where the record names its currency one linked record is asked.
              (!named(kind.text) && (!shared(entityId) || shared(type))),
          )
          .flatMap(({ link, value, type, words: of }) =>
            (byType.get(type) ?? [])
              .filter((f) => {
                const source = startingKindOf(def, f);
                return (
                  !evidence.has(String(f.fieldId)) &&
                  f.classification !== 'restricted' &&
                  starts(kind, source) &&
                  !(
                    kind.text === 'text' && holdsAnId(def, String(f.fieldId))
                  ) &&
                  (value === link || !named(source?.text ?? ''))
                );
              })
              .map((f) => ({
                value: `${value} ${String(f.fieldId)}`,
                label: `${String(f.label)} of the ${of}`,
              })),
          );
        // MARKUP-1: an amount beside it, for a price made of a cost.
        const beside = !amount
          ? []
          : (byType.get(entityId) ?? [])
              .filter(
                (f) =>
                  f.fieldId !== fieldId &&
                  !evidence.has(String(f.fieldId)) &&
                  !noStart.has(String(f.fieldId)) &&
                  f.classification !== 'restricted' &&
                  fits(kind.text, startingKindOf(def, f)?.text),
              )
              .map((f) => ({
                value: `${THIS_RECORD} ${String(f.fieldId)}`,
                label: `${String(f.label)} of the same record, with a mark-up`,
              }));
        const asked =
          own(entityId) && (amount || kind.text === 'decimal')
            ? questionsOf(entityId)
            : undefined;
        const prices = (asked?.items ?? []).flatMap(({ value, label }) => [
          ...(asked!.lists
            ? [
                {
                  value: `${PRICE_LISTS} ${value}`,
                  label: `the price in the price lists, for its ${label}`,
                },
              ]
            : []),
          {
            value: `${SUPPLIER_PRICES} ${value}`,
            label: `what a supplier asks (“${SUPPLIER_PRICE_TYPE.label}”), for its ${label}`,
          },
        ]);
        const sources = [...linked, ...beside, ...prices];
        const remembered = memory(entityId, fieldId);
        const remembers =
          remembered.same.length > 0 &&
          field.businessKey === undefined &&
          !named(kind.text) &&
          !NOT_REMEMBERED.has(String((field.fieldType as Row).kind)) &&
          !holdsAnId(def, fieldId);
        if (!sources.length && !remembers) return [];
        const rule = now.get(fieldId);
        const closed = kind.added ? null : whyClosed(def, field);
        const onlySuggest =
          fieldIsWorkedWith(def, fieldId) ??
          (saysLineAccount(def, fieldId) ? 'the books go by it' : null);
        return [
          {
            entityId,
            fieldId,
            label: `${String(field.label)} of ${String(entities.get(entityId)!.label)}`,
            // A field another part works by still takes a price.
            sources: closed ? prices : sources,
            ...(closed && !prices.length && !remembers ? { closed } : {}),
            ...(remembers
              ? {
                  memory: {
                    ...remembered,
                    ...(kind.choices || kind.text === 'text'
                      ? { guess: true as const }
                      : {}),
                    ...(onlySuggest ? { onlySuggest } : {}),
                  },
                }
              : {}),
            markUps: amount ? markUpTables(def, kind.text) : [],
            amount: /^(?:money|quantity|decimal)/u.test(kind.text),
            ...(named(kind.text) ? { currencyNamed: true as const } : {}),
            ...(asked
              ? {
                  prices: {
                    sources: prices,
                    quantities: asked.quantities.filter(
                      (one) => one.value !== fieldId,
                    ),
                    parties: asked.parties,
                    days: asked.days,
                    lastPaid: asked.lastPaid,
                    ...(placesOf(field) < PRICE_PLACES
                      ? { keepsPlaces: placesOf(field) }
                      : {}),
                  },
                }
              : {}),
            ...(rule ? { now: startsAs(rule) } : {}),
          },
        ];
      }),
    )
    .concat(linkOffers)
    .sort((a, b) => a.label.localeCompare(b.label));
  // PRICE-LIST-ANY-1: "Price of Lines" of two record types is told apart by
  // the record the lines belong to; a label that stands alone stays as it was.
  const times = Map.groupBy(offers, ({ label }) => label);
  return offers.map((offer) =>
    times.get(offer.label)!.length > 1
      ? { ...offer, label: `${offer.label}${linesOf(def, offer.entityId)}` }
      : offer,
  );
}

/** " of Orders" for lines that belong to orders. */
function linesOf(def: Row, entityId: string): string {
  const parent = parentOf(def, entityId);
  const label = rows(def, 'entities').find(
    (e) => e.entityId === parent?.entityId,
  )?.label;
  return label === undefined ? '' : ` of ${String(label)}`;
}

/** Why a field that is no amount does not start by itself. */
const whyClosed = (def: Row, field: Row): string | null =>
  field.businessKey === undefined
    ? fieldIsWorkedWith(def, String(field.fieldId))
    : 'it must be different on every record';

/** "plus 25 %", "less 10 %". */
const percentWords = (percent: string) =>
  `${percent.startsWith('-') ? 'less' : 'plus'} ${percent.replace('-', '')} %`;

/** "“Hourly price of Customer”, otherwise 95". */
export function startsAs(rule: StartingValueDeclaration): string {
  const { names, prices } = rule;
  if (rule.remembers) {
    const same = (names.same ?? []).map((name) => `“${name}”`);
    return `what a person chose last when ${same.join(', ').replace(/, (?=[^,]*$)/u, ' and ')} ${same.length > 1 ? 'were' : 'was'} the same${[
      ...(names.next ?? []),
      ...(names.otherwise === undefined ? [] : [names.otherwise]),
    ]
      .map((name) => `; where there is none, “${name}”`)
      .join('')}`;
  }
  if (prices)
    return prices.source.kind === 'lists'
      ? 'the closest price in the price lists: of the lists for that customer the one with the highest priority, in it the one for the largest quantity reached; where no list has one, the item’s own price'
      : `what the supplier asks in “${names.source}”, for the largest quantity reached${prices.source.lastPaid ? '; where there is none, the last price paid to that supplier' : ''}`;
  return [
    `“${names.source}”`,
    ...(rule.bands
      ? [
          ` with the mark-up of “${names.bands ?? ''}” (the record with the lowest “${names.upTo ?? ''}” that covers it; one without an “${names.upTo ?? ''}” covers everything above)`,
        ]
      : []),
    ...(rule.percent === undefined ? [] : [` ${percentWords(rule.percent)}`]),
    ...(rule.atLeastFieldId ? [`, or “${names.atLeast ?? ''}” if higher`] : []),
    ...(rule.names.next ?? []).map(
      (name) => `; where there is none, “${name}”`,
    ),
    ...(rule.otherwise
      ? [
          `; where there is none, ${rule.otherwise.kind === 'fixed' ? rule.otherwise.value : `“${names.otherwise ?? ''}”`}`,
        ]
      : []),
  ].join('');
}

/**
 * Read by the approver where a rule is taken off or changed. The amount itself
 * stays guarded where it was made from an item's cost or from money kept on a
 * built-in record (a price agreed with a customer); what says where it came
 * from, always.
 */
function staysHidden(def: Row, rule: StartingValueDeclaration): string {
  const from = new Set(startingValueReads(rule));
  const guarded = rows(def, 'fields').some((row) => {
    const id = String(row.fieldId);
    const owner = String((row.entity as Row | undefined)?.targetId);
    return (
      from.has(id) &&
      (standardCostFieldIds(owner).includes(id) ||
        (!owner.includes(':entity.custom_') &&
          id.includes(':field.custom_') &&
          rows(def, 'logicalFields').some(
            (one) => one.fieldId === id && one.logicalType === 'money',
          )))
    );
  });
  return guarded
    ? 'What it started as until now stays hidden: a person who may not see that sees neither this field nor what shows where it came from, on new records too.'
    : 'What shows where a saved value came from stays hidden from a person who may not read the records it was looked up in. The value itself is shown to whoever reads this field.';
}

/** The roles that read a field of its own record type, by name. */
function seenBy(def: Row, fieldId: string): readonly string[] {
  const reads = rows(def, 'queries')
    .filter(
      (query) =>
        active(query) &&
        rows(query, 'selections').some((one) => ref(one.field) === fieldId),
    )
    .map((query) => ref(query.permission));
  return rows(def, 'staffRoles')
    .filter(({ applicationPermissions: granted, roleKey }) =>
      granted === 'all'
        ? true
        : Array.isArray(granted) &&
          reads.some((id) => granted.includes(id)) &&
          !roleSees(def, String(roleKey)).hidden.has(fieldId),
    )
    .map(({ label, roleKey }) => `“${String(label ?? roleKey)}”`);
}

/** Whether a currency is compared at each save. */
const currencyNamed = (def: Row, rule: StartingValueDeclaration): boolean =>
  [rule.fieldId, rule.sourceFieldId].some((id) => {
    const field = rows(def, 'fields').find((row) => row.fieldId === id);
    return !!field && named(startingKindOf(def, field)?.text ?? '');
  });

/** A supplier price keeps six decimal places, a price list more. */
const PRICE_PLACES = 6;
const placesOf = (field: Row | undefined) =>
  Number((field?.fieldType as Row | undefined)?.scale ?? 0);

/** Whether an action of the design sets this link on a saved record. */
const canBeSet = (def: Row, relationId: string) =>
  rows(def, 'operations').some(
    ({ lifecycle, effect }) =>
      lifecycle === 'active' &&
      (effect as Row | undefined)?.kind === 'setRelationEffect' &&
      (effect as Row).relationId === relationId,
  );

/** PRICE-LIST-ANY-1: a line that starts from a price, in plain words. */
function priceSentences(
  from: Row,
  to: Row,
  rule: StartingValueDeclaration,
  old: StartingValueDeclaration | undefined,
  {
    field,
    type,
    readers,
  }: {
    readonly field: string;
    readonly type: string;
    readonly readers: readonly string[];
  },
): string[] {
  const prices = rule.prices!;
  const nameOf = (id: string) =>
    String(rows(to, 'fields').find((row) => row.fieldId === id)?.label ?? id);
  const link = relationLabels(to);
  const relaxed =
    rows(from, 'fields').find((row) => row.fieldId === rule.fieldId)
      ?.presence === 'required';
  const lists = prices.source.kind === 'lists';
  const places = placesOf(
    rows(to, 'fields').find((row) => row.fieldId === rule.fieldId),
  );
  // PRICE-LIST-ANY-1: a field that keeps every place of another price.
  const tells = rows(to, 'fields').find(
    (row) => row.fieldId === rule.fieldId,
  )?.tellsFieldId;
  const keeps =
    old || tells === undefined
      ? undefined
      : (rows(from, 'fields').find((row) => row.fieldId === tells) ??
        rows(to, 'fields').find((row) => row.fieldId === tells));
  const hiddenFrom = keeps
    ? restrictableRoles(to).flatMap(({ roleKey, label }) =>
        roleSees(to, roleKey).hidden.has(rule.fieldId) ? [`“${label}”`] : [],
      )
    : [];
  // An amount made of the other price does not follow by itself.
  const stillMade = keeps
    ? rows(to, 'derivedDecimals').flatMap((one) =>
        JSON.stringify(one.expression).includes(`"${String(tells)}"`)
          ? [`“${nameOf(String(one.fieldId))}”`]
          : [],
      )
    : [];
  // Only what somebody can really change on a saved record is promised.
  const again = [
    'the quantity',
    ...(canBeSet(to, rule.relationId!) ? ['the item'] : []),
    ...(canBeSet(to, prices.party.relationId)
      ? [lists ? 'the customer' : 'the supplier']
      : []),
  ];
  return [
    `“${field}” on ${type} ${old ? 'now starts' : 'starts'} as ${startsAs(rule)}${old ? ` (before: ${startsAs(old)})` : ''}. It is asked for “${nameOf(prices.quantityFieldId)}” of its “${link(rule.relationId!)}”, for “${link(prices.party.relationId)}”, ${prices.day ? `as of “${nameOf(prices.day.fieldId)}”` : 'as of the day the line is saved'}.`,
    `  Saved records keep the price they have, and one without a price stays without it. It is filled in on a new record that is saved with the field empty, and asked again when ${again.length > 1 ? `${again.slice(0, -1).join(', ')} or ${again.at(-1)!}` : again[0]!} is changed, unless a person typed over it: that price stays until they empty the field. A later change of the prices${prices.day ? ' or of that date' : ''} changes no saved record.`,
    `  A price is never rounded: “${field}” keeps ${String(places)} decimal places${places < PRICE_PLACES ? ', and where a price has more (0.125) it stays empty and says so' : ''}. Goods that come back, a quantity below zero, are priced as the same number sold. Nothing is converted: where there is no price in the currency of the record it stays empty and says so${prices.unitFieldId ? `, and so does a record counted in another unit than the item’s own` : ''}.${relaxed ? ` “${field}” had to be filled in until now; it may be empty from now on.` : ''}`,
    `  “${nameOf(rule.basisFieldId)}” shows which price it is. A person who may not see ${lists ? 'the price lists' : `“${rule.names.source}”`} sees neither “${field}” nor what is made of it.${readers.length ? ` They are read by ${readers.join(', ')}.` : ''}${old ? ` ${staysHidden(from, old)}` : ''}`,
    ...(keeps
      ? [
          `  “${field}” keeps every decimal place of “${String(keeps.label)}”. It is shown only where “${String(keeps.label)}” is shown. “${field}” is hidden from every role from which “${String(keeps.label)}” is hidden, now or later${hiddenFrom.length ? ` (${hiddenFrom.join(', ')})` : ''}.${keeps.presence === 'required' ? ` “${String(keeps.label)}” had to be filled in until now; it may be empty from now on.` : ''}`,
        ]
      : []),
    ...(stillMade.length
      ? [
          `  ${stillMade.join(', ')} is still made of “${String(keeps!.label)}”: where a price has more decimal places than that field keeps, it stays empty until its formula uses “${field}”.`,
        ]
      : []),
  ];
}

/** Every starting value added, changed or taken off, in plain words. */
export function startingValueChangeSentences(from: Row, to: Row): string[] {
  const rulesOf = (def: Row) =>
    new Map(
      startingValues(
        rows(def, 'resolvedValues') as unknown as StartingValueDeclaration[],
      ).map((rule) => [rule.fieldId as string, rule] as const),
    );
  const [before, after] = [rulesOf(from), rulesOf(to)];
  const label = (def: Row, key: 'fields' | 'entities', id: string) =>
    String(
      rows(def, key).find(
        (row) => row[key === 'fields' ? 'fieldId' : 'entityId'] === id,
      )?.label ?? id,
    );
  const lines: string[] = [];
  const isLink = (def: Row, id: string) =>
    rows(def, 'relations').some(({ relationId }) => relationId === id);
  const nameOf = (def: Row, id: string) =>
    isLink(def, id) ? linkNames(def)(id) : label(def, 'fields', id);
  for (const [fieldId, rule] of after) {
    const old = before.get(fieldId);
    if (old && JSON.stringify(old) === JSON.stringify(rule)) continue;
    const field = nameOf(to, fieldId);
    const type = label(to, 'entities', rule.entityId);
    if (rule.remembers) {
      const stages = rule.remembers.notIn?.map(
        (id) =>
          `“${String(
            rows(to, 'stateMachines')
              .flatMap((machine) => rows(machine, 'states'))
              .find((state) => state.stateId === id)?.label ?? id,
          )}”`,
      );
      lines.push(
        `“${field}” on ${type} ${old ? 'now starts' : 'starts'} as ${startsAs(rule)}${old ? ` (before: ${startsAs(old)})` : ''}. The newest choice counts, however often another one was made, so one correction is enough. Records saved before this change count at once; archived ones do not${stages ? `, nor those in ${stages.join(', ')}` : ''}.`,
        `  On the form it is shown as a proposal, with how often and when it was chosen, and nothing is saved before the person has seen it. ${
          rule.suggest
            ? 'A button, a step, an import and the assistant leave it empty.'
            : `A button, a step, an import and the assistant fill it in, and “${label(to, 'fields', rule.basisFieldId)}” says that nobody checked it yet; it does not count as a choice until a person says yes to it.`
        }`,
        `  It goes only by records that the person who asks may open, in the same company. Whoever may not read them gets no proposal and is not told that there would be one. It gives nobody a right and changes no saved record.${old ? ` ${staysHidden(from, old)}` : ''}`,
      );
      const { day, guess } = rule.remembers;
      if (day)
        lines.push(
          `  A record that was brought in from a file counts with its “${label(to, 'fields', day.fieldId)}”, not with the day it came: an old one never beats what was chosen here since. A proposal or a guess that people here only confirmed does not count as chosen, so an old record can come before it. A date in the future counts as the day it came.`,
        );
      if (guess)
        lines.push(
          `  Where nothing was chosen before, the form of a new record proposes a guess, says that it is one and why, and saves nothing by itself. A button, a step, an import and the assistant never fill in a guess. What a person saves is remembered as their choice; a field they empty, or tick “leave empty”, stays empty and is not guessed again for the same case. With more than 300 values to choose from there is no guess.`,
          `  For a guess the words of that record, the names of the records it links to that this person may open, and the list of possible values, as far as that person may read them, are sent to the AI provider of this company. It is counted against the company’s monthly limit for the assistant. Without a provider, an agreement or a limit there are no guesses, and nothing else changes.`,
        );
      continue;
    }
    if (rule.suggest) {
      lines.push(
        `“${field}” on ${type}: the form of a new record suggests ${startsAs(rule)}${old ? ` (before: ${startsAs(old)})` : ''}. It is already chosen there and marked as a suggestion, and the person who saves the record saves it as their own choice, or chooses another one or none.`,
        `  Nothing is filled in without a person: a button, a step, an import and the assistant leave it empty and say so. The form reads only what that person may read. It gives nobody a right.`,
        `  “${label(to, 'fields', rule.basisFieldId)}” shows that a person chose it; only the system writes it.${old ? ` ${staysHidden(from, old)}` : ''}`,
      );
      continue;
    }
    if (startsByPlaces(rule)) {
      const several =
        rule.next !== undefined || rule.otherwise?.kind === 'linked';
      lines.push(
        `“${field}” on ${type} ${old ? 'now starts' : 'starts'} as ${startsAs(rule)}${old ? ` (before: ${startsAs(old)})` : ''}. ${
          rows(to, 'logicalFields').some(
            (one) =>
              one.fieldId === fieldId && one.logicalType === 'currencyCode',
          )
            ? 'It is filled in when a record is made with it empty, and never afterwards.'
            : rule.referenceValueFieldId !== undefined
              ? 'It is filled in when a record is saved with it empty, also a record saved before this change.'
              : 'It is filled in when a record is made with it empty. A record saved before this change gets nothing.'
        } A person may choose something else, and what they chose stays.`,
        `  A later change of the linked record changes no saved record. When a record gets another link, what nobody chose follows it.`,
        `  Whoever saves the record must be able to read ${several ? 'each place it is asked in' : 'that'}; otherwise nothing is filled in, and the page says so without naming the record.${isLink(to, fieldId) ? ' An archived record, or one of another company, is never filled in. While this stands, the link stays no more than a name: it cannot be made to decide what somebody sees, who approves, or what is billed, booked or counted as stock.' : ''}`,
        `  “${label(to, 'fields', rule.basisFieldId)}” shows where it came from; only the system writes it.${old ? ` ${staysHidden(from, old)}` : ''}`,
      );
      continue;
    }
    const readers = seenBy(to, rule.sourceFieldId);
    if (rule.prices) {
      lines.push(
        ...priceSentences(from, to, rule, old, {
          field,
          type: `${type}${linesOf(to, rule.entityId)}`,
          readers,
        }),
      );
      continue;
    }
    lines.push(
      `“${field}” on ${type} ${old ? 'now starts' : 'starts'} as ${startsAs(rule)}${old ? ` (before: ${startsAs(old)})` : ''}. It is filled in when a record is saved with the field empty, also a record saved before this change. A person may type over it, and what they typed stays.`,
      rule.relationId === undefined
        ? [
            `  ${rule.percent === undefined ? '' : `The ${rule.percent} % counts for every record of ${type}. `}A later change of “${rule.names.source}”${rule.bands ? ` or of “${rule.names.bands ?? ''}”` : ''} does not change it on a saved record. When “${rule.names.source}” is changed there, the page says beside “${field}” what it would be now, and a person who empties “${field}” and saves takes that, as long as it is on no issued bill and not agreed.`,
            ...(readers.length
              ? [
                  `“${rule.names.source}” is read by ${readers.join(', ')}. Hidden from a role (“What a role does not see”), it takes “${field}”, the note and every total made of them with it.`,
                ]
              : []),
          ].join(' ')
        : `  A later change of the linked record${rule.bands ? ` or of “${rule.names.bands ?? ''}”` : ''} changes no saved record. When a record gets another link, a value nobody typed over follows it.`,
      ...(currencyNamed(to, rule)
        ? [
            `  Nothing is converted: where the two amounts${rule.bands ? ` or “${rule.names.bands ?? ''}”` : ''} are not in one currency it stays empty and says so.`,
          ]
        : []),
      `  “${label(to, 'fields', rule.referenceValueFieldId!)}” and “${label(to, 'fields', rule.basisFieldId)}” show what was looked up and where; only the system writes them. A person who may not see ${rule.bands || rule.atLeastFieldId || rule.otherwise?.kind === 'linked' ? 'one of the values it is made from' : `“${rule.names.source}”`} sees none of the three, nor a total or a calculation made of them.${old ? ` ${staysHidden(from, old)}` : ''}`,
    );
  }
  for (const [fieldId, rule] of before)
    if (!after.has(fieldId))
      lines.push(
        `“${nameOf(from, fieldId)}” on ${label(from, 'entities', rule.entityId)} no longer starts as ${startsAs(rule)}. Saved records keep their values. ${staysHidden(from, rule)}`,
      );
  return lines;
}
