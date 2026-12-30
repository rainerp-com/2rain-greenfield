import { relationLinkLabel } from './link-label.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import {
  linkedChoices,
  linksFrom,
  placeToken,
  recordNumberFieldIds,
} from './linked-names.js';
import type { PaperDefinition } from './linked-paper.js';
import {
  costPartsOf,
  costsAfter,
  costsAndWhatTellsThem,
  fillsOf,
  NO_FORMER_COSTS,
  type FormerCosts,
} from './outside-costs.js';
import {
  outsideLinesPart,
  outsideRecordParts,
  placeOf,
  type OutsideAudience,
  type OutsideRecordPart,
  type OutsideView,
} from './outside-view-schema.js';
import { recordReadQuery } from './record-read-query.js';
import { fieldLabels } from './role-reads.js';

/**
 * OUTSIDE-1: what of a record type somebody outside the company may be shown:
 * everybody, or the customer it belongs to. One optional v6 key,
 * `outsideViews`. It is a CHOICE and no grant: with it nothing is open, nobody
 * is given a right and no record is read. What later opens a site reads this
 * and nothing wider (docs/design-notes/OUTSIDE-1.md).
 *
 * All of it is chosen one by one. A field or a stage that is added later is
 * not shown until somebody chooses it, and what EVERYONE sees is always
 * narrowed to chosen records: by stages, by a yes on the record, or both.
 *
 * Nothing here knows whether a field a company made is a cost or a note. Only
 * what tells an item's standard cost is never offered; the approver reads the
 * name of every other field, and once more those that are amounts
 * (`amountsShown`): a cost can come into a field in ways no list knows.
 */
export const OUTSIDE_VIEW_SURFACE_READER = 300;
export * from './outside-view-schema.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';

export const outsideViewsOf = (def: unknown) =>
  rows(def, 'outsideViews') as unknown as readonly OutsideView[];
export const declaresOutsideViews = (def: unknown): boolean =>
  outsideViewsOf(def).length > 0;

/** A text that is nothing but an ID of a record or of a design tells people
 * outside no name, so their reader leaves it out (migration `outside_visitor`
 * holds the same rule), and with it one that a person typed like that. */
export const LOOKS_LIKE_ID =
  /^(?:[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*)$/u;
const LIKE_THIS = 'looks like an internal ID, such as “shop.north:gate”';
/** Where a company chooses what is shown, and beside such a value. */
export const ID_TEXTS_LEFT_OUT = `A text that ${LIKE_THIS}, is left out for people outside.`;
export const ID_TEXT_LEFT_OUT = `Left out for people outside: it ${LIKE_THIS}`;

/** The same place, where a field of a linked record can be chosen for everyone:
 * the reader asks nothing of that record but that it is there. */
export const LINKED_SHOWN_ANYWAY =
  'A field of a linked record is shown there also when that record is not on the site itself. To stop that, take the field off this view, or empty the link on the record.';

/** Of the lines on a page for customers: said to staff and in the terms an owner
 * signs (migration `outside_customer` says the same). */
export const OTHERS_LINES_LEFT_OUT =
  'A line that names another customer is left out, and the customer reads that there are more lines.';
export const LINES_NOBODY_TELLS =
  'No list says which customer a line names, so no line is shown, and the customer reads that there are more lines.';

/** Beside a total of the record on such a page, where some of its lines may be
 * left out (migration `outside_customer` says the same). */
export const TOTAL_COUNTS_ALL =
  'The total also counts lines that this customer does not see.';

export interface OutsideChoice {
  readonly id: string;
  readonly label: string;
  /** Money or a number with decimals, so it could be a cost. */
  readonly amount?: true;
  /** An address, by the kind of the field: it can be somebody's home. */
  readonly address?: true;
}
/** A field of a linked record: `id` is its place (`placeOf`). */
export interface OutsideLinkedChoice extends OutsideChoice {
  readonly relationId: string;
  readonly fieldId: string;
  /** What the link and the field are called, apart. */
  readonly link: string;
  readonly field: string;
  /** The list the linked records are read by. */
  readonly queryId: string;
}
/** A field that is not offered, for it held what an item costs, or a value made
 * of it, in a release that was live before. */
export interface OutsideOnce extends OutsideChoice {
  readonly by: string;
}
/** One kind of lines of a record type, and what may be chosen of them. */
export interface OutsideLines {
  /** The link that makes them lines of the record. */
  readonly relationId: string;
  readonly label: string;
  readonly fields: readonly OutsideChoice[];
  readonly linked: readonly OutsideLinkedChoice[];
  readonly once: readonly OutsideOnce[];
  /** The list that gives every line of a record, by the right to the lines. */
  readonly queryId: string;
  /** The number they are ordered by, when they have one. */
  readonly numberFieldId?: string;
}
/** One record type, and all that may be chosen of it. */
export interface OutsideType {
  /** The list that says whom the links of its records name; there is one
   * whenever something is `linked`. */
  readonly linkQueryId?: string;
  /** Fields of the records that its links name, one link away. */
  readonly linked: readonly OutsideLinkedChoice[];
  readonly once: readonly OutsideOnce[];
  readonly entityId: string;
  readonly label: string;
  readonly fields: readonly OutsideChoice[];
  /** Its files fields that keep one file, and take a picture. */
  readonly pictures: readonly OutsideChoice[];
  readonly lines: readonly OutsideLines[];
  /** Links of the type to one other record: whose it is. */
  readonly owners: readonly (OutsideChoice & { readonly typeId: string })[];
  /** Its yes-or-no fields: which records are shown at all. */
  readonly yes: readonly OutsideChoice[];
  readonly stages: readonly OutsideChoice[];
}

/** Values worked out on the record itself, which its own read gives. */
const WORKED_OUT = [
  'calculatedDisplayFields',
  'derivedDecimals',
  'derivedTotals',
  'rollups',
] as const;

/** What a rule writes beside a value it found: by what, from which row, by
 * whom. It is evidence for staff and holds IDs. The amount it found first (the
 * list price) is no such thing, and is judged as every other amount. */
const evidenceOf = (def: unknown): readonly string[] =>
  rows(def, 'resolvedValues').flatMap((rule) =>
    [
      rule.basisFieldId,
      rule.actorFieldId,
      rule.sourceRowFieldId,
      rule.tableFieldId,
      (rule.selectionPolicy as Row | undefined)?.sourceRevisionFieldId,
    ].filter((id) => typeof id === 'string'),
  );

/** Where a price rule keeps what somebody last proposed: prices, and IDs of a
 * customer and a price list, as stored text and in no words. */
const priceProposalsOf = (def: unknown): readonly string[] =>
  rows(def, 'billingPlans').flatMap(({ bindings }) => {
    const { termsFieldId } = (bindings ?? {}) as Row;
    return typeof termsFieldId === 'string' ? [termsFieldId] : [];
  });

/** Whether a value is money or a number with decimals, by its type; one that is
 * worked out by what it is worked out of. A count, hours and days are none. */
function amounts(def: unknown): (fieldId: string) => boolean {
  const known = new Map<string, boolean | string>([
    ...rows(def, 'rollups').map(
      (r) =>
        [
          String(r.fieldId),
          r.operator !== 'count' && String(r.aggregandFieldId ?? ''),
        ] as const,
    ),
    ...rows(def, 'derivedTotals').map(
      (t) => [String(t.fieldId), true] as const,
    ),
    ...rows(def, 'calculatedDisplayFields').map(
      (f) => [String(f.fieldId), !(f.resultType as Row).unit] as const,
    ),
    ...rows(def, 'fields').map(
      (f) =>
        [
          String(f.fieldId),
          ['moneyFieldType', 'exactDecimalFieldType'].includes(
            String((f.fieldType as Row | undefined)?.kind),
          ),
        ] as const,
    ),
  ]);
  const is = (fieldId: string, steps = known.size): boolean => {
    const found = known.get(fieldId);
    return typeof found === 'string'
      ? steps > 0 && is(found, steps - 1)
      : !!found;
  };
  return (fieldId) => is(fieldId);
}

/** The files fields of a type for one picture. Of a field that keeps several
 * nobody has said which is meant for outsiders, so it is not offered. */
function pictureFields(def: unknown, entityId: string): OutsideChoice[] {
  const pictures = new Set(
    rows(def, 'documentCategories')
      .filter((c) =>
        ((c.contentTypes ?? []) as readonly string[]).some((type) =>
          type.startsWith('image/'),
        ),
      )
      .map((c) => String(c.categoryId)),
  );
  return rows(def, 'documentFields')
    .filter(
      (f) =>
        f.type === 'files' &&
        f.maxCount === 1 &&
        f.entityId === entityId &&
        // Without kinds of its own it takes pictures and PDF.
        ((ids) => ids.length === 0 || ids.some((id) => pictures.has(id)))(
          (f.allowedCategoryIds ?? []) as readonly string[],
        ),
    )
    .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
}

/** A normalized query without a condition of its own states one that is
 * always true. */
const unfiltered = (filter: unknown) =>
  filter === undefined ||
  inspectPredicateForExecution(filter).outcome === 'accepted';

/** The one list that gives every record of a type: it narrows nothing by
 * itself, and asks for a company at most. */
function wholeList(def: unknown, entityId: string): Row | undefined {
  const lists = rows(def, 'queries').filter(
    (q) =>
      active(q) &&
      q.queryType === 'list' &&
      q.tier === 'q0' &&
      !q.readModel &&
      unfiltered(q.filter) &&
      ref(q.sourceEntity) === entityId &&
      ((q.legalEntityScope as Row | undefined)?.cardinality ?? 'exactlyOne') ===
        'exactlyOne' &&
      rows(q, 'parameters').length === (q.legalEntityScope ? 1 : 0),
  );
  const own = entityId.replace(':entity.', ':query.') + '_list';
  return lists.find((q) => q.queryId === own) ?? lists[0];
}

/** The design as the rules of linked names read it: what a draft leaves out
 * stands there as in a release. */
function asReleased(def: unknown): PaperDefinition {
  const active = { lifecycle: 'active' };
  const whole = { kind: 'booleanPredicate', schemaVersion: 'v6', value: true };
  const with_ = (key: string, usual: Row) =>
    rows(def, key).map((row) => ({ ...usual, ...row }));
  return {
    ...(def as Row),
    fields: with_('fields', active),
    queries: with_('queries', { ...active, filter: whole, parameters: [] }),
    relations: with_('relations', active),
    surfaces: rows(def, 'surfaces'),
  } as unknown as PaperDefinition;
}

/** By which links the records of a type name one of another type, each with the
 * list that says whom; null where no list of this design can. */
export function linksNaming(
  def: unknown,
  entityId: string,
  typeId: string,
): Readonly<Record<string, string | null>> {
  const released = asReleased(def);
  const owned = rows(def, 'entities').some(
    (e) => e.entityId === entityId && e.companyOwnership === 'entityOwned',
  );
  const lists = new Map(
    linkedChoices(released, entityId, owned, (id) => id, 1).map(
      ({ via: [link] }) => [link!.relationId, link!.queryId] as const,
    ),
  );
  return Object.fromEntries(
    linksFrom(released, entityId, 0)
      .filter(({ targetEntity }) => targetEntity.targetId === typeId)
      .map(({ relationId }) => [relationId, lists.get(relationId) ?? null]),
  );
}

/** In what says whom a line names: it is a customer itself. */
export const ITSELF = 'itself';
/** The same of the lines of a record, by the link that makes them its lines:
 * that link names the record and no customer. Null for lines of a kind that can
 * name none. */
export function linesNaming(
  def: unknown,
  relationId: string,
  typeId: string,
): Readonly<Record<string, string | null>> | null {
  const line = ref(
    rows(def, 'relations').find((r) => r.relationId === relationId)
      ?.sourceEntity,
  );
  const by = {
    ...(line === typeId && {
      [ITSELF]: String(wholeList(def, line)?.queryId),
    }),
    ...linksNaming(def, line, typeId),
  };
  return Object.keys(by).length > 0 ? by : null;
}
/** What staff read of such lines, and an owner in the terms. */
export const leftOutOf = (
  by: Readonly<Record<string, string | null>>,
): string =>
  Object.values(by).includes(null) ? LINES_NOBODY_TELLS : OTHERS_LINES_LEFT_OUT;

/** The fields that total the lines of a record, by the link that makes them its
 * lines: worked out over them, worked out of such a total, or filled from one by
 * the design. What a person types there is not known. */
export function totalsOf(
  def: unknown,
  relationId: string,
): ReadonlySet<string> {
  const made = [
    ...WORKED_OUT.flatMap((section) => rows(def, section)).map(
      (row) => [String(row.fieldId), row] as const,
    ),
    ...fillsOf(def).map(({ to, by }) => [to, by] as const),
  ];
  const totals = new Set(
    rows(def, 'rollups')
      .filter((row) => row.relationId === relationId)
      .map((row) => String(row.fieldId)),
  );
  const told = (value: unknown): boolean =>
    typeof value === 'string'
      ? totals.has(value)
      : typeof value === 'object' &&
        value !== null &&
        Object.values(value).some(told);
  for (let before = -1; before !== totals.size;) {
    before = totals.size;
    for (const [to, by] of made)
      if (!totals.has(to) && told(by)) totals.add(to);
  }
  return totals;
}
/** Of a view for customers, which of these fields total lines that can be left
 * out; none for lines of a kind that names no customer. */
export const totalsCountingAll = (
  def: unknown,
  relationId: string,
  naming: Readonly<Record<string, string | null>> | null | undefined | false,
  fieldIds: readonly string[],
): readonly string[] => {
  if (!naming) return [];
  const totals = totalsOf(def, relationId);
  return fieldIds.filter((id) => totals.has(id));
};

/** Both, beside the lines or in a sentence about them. */
export const leftOutNote = (
  naming: Readonly<Record<string, string | null>>,
  totals: readonly string[] | undefined,
): string =>
  [leftOutOf(naming), ...(totals?.length ? [TOTAL_COUNTS_ALL] : [])].join(' ');

/** Every record type that can be shown outside, and what may be chosen of it.
 * `former`: what held a cost in the releases that were live before. */
export function outsideTypes(
  def: unknown,
  former: FormerCosts = NO_FORMER_COSTS,
): readonly OutsideType[] {
  const released = asReleased(def);
  const costs = costsAndWhatTellsThem(def);
  // Files are pictures or nothing, and another record's number says nothing.
  const kept = new Set([
    ...costs,
    ...evidenceOf(def),
    ...priceProposalsOf(def),
    ...recordNumberFieldIds(released),
    ...rows(def, 'documentFields').map((f) => String(f.fieldId)),
  ]);
  // What tells a former cost in this design tells a cost as well.
  const held = former.size
    ? costsAfter(costPartsOf(def), former)
    : NO_FORMER_COSTS;
  /** What is offered, and what only its past keeps back. */
  const apart = <T extends OutsideChoice>(
    all: readonly T[],
    fieldOf: (one: T) => string,
  ): readonly [T[], OutsideOnce[]] => [
    all.filter((one) => !held.has(fieldOf(one))),
    all.flatMap((one) => {
      const by = held.get(fieldOf(one));
      return by === undefined ? [] : [{ id: one.id, label: one.label, by }];
    }),
  ];
  const names = fieldLabels(def);
  const isAmount = amounts(def);
  const addresses = new Set(
    rows(def, 'fields')
      .filter(
        (f) => (f.fieldType as Row | undefined)?.kind === 'addressFieldType',
      )
      .map((f) => String(f.fieldId)),
  );
  const amount = (id: string) => ({
    ...(isAmount(id) && { amount: true as const }),
    ...(addresses.has(id) && { address: true as const }),
  });
  const relations = rows(def, 'relations').filter(active);
  const lines = new Set(
    relations
      .filter((r) => r.ownership === 'parentScopedChild')
      .map((r) => ref(r.sourceEntity)),
  );
  const types = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((e) => [String(e.entityId), String(e.label)]),
  );
  const owned = new Set(
    rows(def, 'entities')
      .filter((e) => e.companyOwnership === 'entityOwned')
      .map((e) => String(e.entityId)),
  );
  const given = (query: Row) =>
    new Set(
      rows(query, 'selections').map((s) => String(s.fieldId ?? ref(s.field))),
    );
  /** The fields of a type that its read gives, but for what is kept. */
  const fieldsOf = (
    entityId: string,
    read: ReadonlySet<string>,
  ): OutsideChoice[] =>
    [
      ...rows(def, 'fields'),
      ...WORKED_OUT.flatMap((section) => rows(def, section)),
    ]
      .filter(
        (f) =>
          active(f) &&
          (f.entity ? ref(f.entity) : String(f.entityId)) === entityId,
      )
      .map((f) => String(f.fieldId))
      .filter(
        (id, at, all) =>
          read.has(id) && !kept.has(id) && all.indexOf(id) === at,
      )
      .map((id) => ({ id, label: names.get(id) ?? id, ...amount(id) }));
  /** The same rules as for a paper: no amount, no record's number, and lists
   * that show a linked record whole. */
  const linkedOf = (entityId: string, list: Row | undefined) => {
    const company = owned.has(entityId);
    // A record of all companies is not read by the list of one.
    if (!list || (list.legalEntityScope !== undefined) !== company) return [];
    return linkedChoices(
      released,
      entityId,
      company,
      (id) => relationLinkLabel(def as Row, id),
      1,
    ).flatMap(({ via: [link], fieldId, label }): OutsideLinkedChoice[] => {
      const { relationId, queryId } = link!;
      const to = relations.find((r) => r.relationId === relationId);
      return kept.has(fieldId) || !types.has(ref(to?.targetEntity))
        ? []
        : [
            {
              id: placeToken({ via: [link!], fieldId }),
              label,
              relationId,
              fieldId,
              link: relationLinkLabel(def as Row, relationId),
              field: names.get(fieldId) ?? fieldId,
              queryId,
              ...amount(fieldId),
            },
          ];
    });
  };
  const linesOf = (entityId: string): OutsideLines[] =>
    relations
      .filter(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          ref(r.targetEntity) === entityId,
      )
      .flatMap((r) => {
        const line = ref(r.sourceEntity);
        const label = types.get(line);
        const list = wholeList(def, line);
        if (label === undefined || !list) return [];
        const read = given(list);
        const [fields, once] = apart(fieldsOf(line, read), ({ id }) => id);
        const [linked, far] = apart(linkedOf(line, list), (c) => c.fieldId);
        // As a paper and a history of changes know the number of a line.
        const number = rows(def, 'fields').find(
          (f) =>
            active(f) &&
            ref(f.entity) === line &&
            (f.fieldType as Row | undefined)?.kind === 'integerFieldType' &&
            String(f.fieldId).endsWith('_line_number') &&
            read.has(String(f.fieldId)),
        );
        return fields.length === 0
          ? []
          : [
              {
                relationId: String(r.relationId),
                label,
                fields,
                linked,
                once: [...once, ...far],
                queryId: String(list.queryId),
                ...(number && { numberFieldId: String(number.fieldId) }),
              },
            ];
      });
  return [...types].flatMap(([entityId, label]) => {
    // Lines are shown with their record, and what has no read of its own never.
    const get = recordReadQuery(def as object, entityId) as Row | undefined;
    const machines = rows(def, 'stateMachines').filter(
      (m) => active(m) && ref(m.entity) === entityId,
    );
    // With two sets of stages, one list could not say which it means.
    if (lines.has(entityId) || !get || machines.length > 1) return [];
    const read = given(get);
    const [fields, once] = apart(fieldsOf(entityId, read), ({ id }) => id);
    if (fields.length === 0) return [];
    const list = wholeList(def, entityId);
    const [linked, far] = apart(linkedOf(entityId, list), (c) => c.fieldId);
    // A photo of a price is one too, where the design says what it holds.
    const [pictures, seen] = apart(
      pictureFields(def, entityId).filter(({ id }) => !costs.has(id)),
      ({ id }) => id,
    );
    return [
      {
        entityId,
        label,
        fields,
        linked,
        once: [...once, ...far, ...seen],
        ...(linked.length > 0 && { linkQueryId: String(list!.queryId) }),
        pictures,
        lines: linesOf(entityId),
        owners: relations
          .filter(
            (r) =>
              r.ownership === 'reference' &&
              r.cardinality === 'manyToOne' &&
              ref(r.sourceEntity) === entityId &&
              types.has(ref(r.targetEntity)),
          )
          .map((r) => ({
            id: String(r.relationId),
            label: String(r.label ?? types.get(ref(r.targetEntity))),
            typeId: ref(r.targetEntity),
          })),
        yes: rows(def, 'fields')
          .filter(
            (f) =>
              active(f) &&
              ref(f.entity) === entityId &&
              (f.fieldType as Row | undefined)?.kind === 'booleanFieldType' &&
              read.has(String(f.fieldId)),
          )
          .map((f) => ({ id: String(f.fieldId), label: String(f.label) })),
        stages: machines.flatMap((machine) =>
          rows(machine, 'states')
            .filter(active)
            .map((s) => ({
              id: String(s.stateId),
              label: String(s.label ?? s.stateId),
            })),
        ),
      },
    ];
  });
}

/** What of a record, its lines and the records they name goes out by a view and
 * is one of these, in its order. */
function shownOf(
  what: 'address' | 'amount',
  type: OutsideType | undefined,
  one: Pick<OutsideView, 'parts'>,
): readonly OutsideChoice[] {
  const lines = outsideLinesPart(one);
  const table = type?.lines.find((l) => l.relationId === lines?.relationId);
  const of = (
    parts: readonly OutsideRecordPart[],
    from: Pick<OutsideType, 'fields' | 'linked'> | undefined,
    before = '',
  ) =>
    parts.flatMap((part) =>
      [...(from?.fields ?? []), ...(from?.linked ?? [])]
        .filter((c) => c[what] && c.id === placeOf(part))
        .map((c) => ({ ...c, label: `${before}${c.label}` })),
    );
  return [
    ...of(outsideRecordParts(one), type),
    ...of(lines?.parts ?? [], table, `${table?.label ?? ''}: `),
  ];
}
/** Nobody but a person can say that none of the amounts is a cost. */
export const amountsShown = (
  type: OutsideType | undefined,
  one: Pick<OutsideView, 'parts'>,
) => shownOf('amount', type, one);
/** And the addresses, by the kind of the field and never by its name. */
export const addressesShown = (
  type: OutsideType | undefined,
  one: Pick<OutsideView, 'parts'>,
) => shownOf('address', type, one);
/** Of each address that goes out who can read it. The terms an owner signs say
 * the same (migration `outside_customer`). */
export const addressSentences = (
  shown: readonly { readonly label: string }[],
  audience: OutsideAudience,
): readonly string[] =>
  shown.map(
    ({ label }) =>
      `“${label}” is an address. ${audience === 'everyone' ? 'Everybody who opens the page can read it.' : 'The customer can read it.'}`,
  );

export interface OutsideViewProblem {
  readonly subject: string;
  /** For the owner: what does not fit, and what to do. */
  readonly rule: string;
}

/** What is wrong with a view in this design, or null. The form, the assistant,
 * the compiler and a change that comes after it all ask here. */
export function outsideViewProblem(def: unknown): OutsideViewProblem | null {
  const views = outsideViewsOf(def);
  if (views.length === 0) return null;
  const types = new Map(outsideTypes(def).map((t) => [t.entityId, t]));
  const names = fieldLabels(def);
  const entities = new Map(
    rows(def, 'entities').map((e) => [String(e.entityId), String(e.label)]),
  );
  let customer: { readonly typeId: string; readonly label: string } | undefined;
  for (const one of views) {
    const label = entities.get(one.entityId) ?? one.entityId;
    const type = types.get(one.entityId);
    const said = `“${one.title}” under “Show outside”`;
    if (!type)
      return {
        subject: one.entityId,
        rule: `${said} shows “${label}”, which cannot be shown any more: it is gone, or is only a line of another record. Take that view off first.`,
      };
    /** A field of a linked record that cannot be shown, of the record or line. */
    const unlinked = (
      parts: readonly OutsideRecordPart[],
      linked: readonly OutsideLinkedChoice[],
      of: string,
    ): OutsideViewProblem | undefined =>
      parts.flatMap((part) =>
        part.kind !== 'linked' || linked.some((c) => c.id === placeOf(part))
          ? []
          : [
              {
                subject: part.fieldId,
                rule: `${said} shows “${names.get(part.fieldId) ?? part.fieldId}” of the record that the link “${relationLinkLabel(def as Row, part.relationId)}” of ${of} names. The link, that field or its record type would not be there any more, or the field is an amount, tells what an item costs, holds the number of another record or is where a price rule keeps its prices. Take it off there first.`,
              },
            ],
      )[0];
    const own = outsideRecordParts(one);
    const away = unlinked(own, type.linked, `“${label}”`);
    if (away) return away;
    const lost = own.find(
      ({ kind, fieldId }) =>
        kind !== 'linked' &&
        !type[kind === 'picture' ? 'pictures' : 'fields'].some(
          (f) => f.id === fieldId,
        ),
    )?.fieldId;
    if (lost !== undefined)
      return {
        subject: lost,
        rule: `${said} shows “${names.get(lost) ?? lost}” of “${label}”. That is a file and no field for one picture, tells what an item costs, holds the number of another record, is where a price rule keeps its prices, or is not on the record any more. Take it off there first.`,
      };
    if (!one.parts.some(({ kind }) => kind === 'field'))
      return {
        subject: one.entityId,
        rule: `${said} shows only ${one.parts.every(({ kind }) => kind === 'picture') ? 'pictures' : 'pictures, lines or linked records'}. Choose a field too, so that people read what “${label}” they look at.`,
      };
    const lines = outsideLinesPart(one);
    if (lines) {
      const table = type.lines.find((l) => l.relationId === lines.relationId);
      if (!table)
        return {
          subject: lines.relationId,
          rule: `${said} shows lines of “${label}” that would not be there any more. Take the lines off that view first.`,
        };
      const away = unlinked(
        lines.parts,
        table.linked,
        `the lines “${table.label}”`,
      );
      if (away) return away;
      const gone = lines.parts.find(
        ({ kind, fieldId }) =>
          kind === 'field' && !table.fields.some((f) => f.id === fieldId),
      )?.fieldId;
      if (gone !== undefined)
        return {
          subject: gone,
          rule: `${said} shows “${names.get(gone) ?? gone}” of the lines “${table.label}”. That is a file, tells what an item costs, holds the number of another record, is where a price rule keeps its prices, or is not on the lines any more. Take it off there first.`,
        };
    }
    const { audience } = one;
    if (audience.kind === 'customer') {
      const owner = type.owners.find((o) => o.id === audience.relationId);
      if (!owner)
        return {
          subject: audience.relationId,
          rule: `${said} is for the customer “${label}” belongs to, and the link that says whose it is would not be there. Choose another link, or take that view off first.`,
        };
      // One person signs in for one record: it cannot be a person here and a
      // machine there.
      customer ??= { typeId: owner.typeId, label: one.title };
      if (customer.typeId !== owner.typeId)
        return {
          subject: audience.relationId,
          rule: `${said} belongs to a “${entities.get(owner.typeId) ?? owner.typeId}”, and “${customer.label}” to a “${entities.get(customer.typeId) ?? customer.typeId}”. The customer who signs in is one kind of record. Choose the same for all.`,
        };
    }
    if (type.stages.length > 0 && !one.stateIds)
      return {
        subject: one.entityId,
        rule: `“${label}” has stages. Choose in which of them ${said} shows it.`,
      };
    const stage = one.stateIds?.find(
      (id) => !type.stages.some((s) => s.id === id),
    );
    if (stage !== undefined)
      return {
        subject: stage,
        rule: `${said} shows “${label}” in a stage that would not be there. Take that stage off there first.`,
      };
    const yes = one.only?.fieldId;
    if (yes !== undefined && !type.yes.some((f) => f.id === yes))
      return {
        subject: yes,
        rule: `${said} shows only records that say yes in “${names.get(yes) ?? yes}”, which would not be there. Choose another field, or take that view off first.`,
      };
    if (audience.kind === 'everyone' && !one.stateIds && !yes)
      return {
        subject: one.entityId,
        rule: `${said} would show every “${label}” there is, to everyone. Choose the yes-or-no field that says which ones; add one to “${label}” if there is none.`,
      };
  }
  return null;
}

/** A field that a view shows although it held a cost before. */
export interface FormerCostShown {
  readonly viewId: string;
  readonly title: string;
  /** Its place in the view (`placeOf`). */
  readonly place: string;
  readonly fieldId: string;
  readonly by: string;
}
const shownOnce = (
  { viewId, title, parts }: Pick<OutsideView, 'parts' | 'title' | 'viewId'>,
  held: FormerCosts,
): readonly FormerCostShown[] =>
  [
    ...outsideRecordParts({ parts }),
    ...(outsideLinesPart({ parts })?.parts ?? []),
  ].flatMap((part) => {
    const { fieldId } = part;
    const by = held.get(fieldId);
    return by === undefined
      ? []
      : [{ viewId, title, place: placeOf(part), fieldId, by }];
  });

/** Of views as a release holds them: those fields. The walk has asked what
 * that release itself makes of a cost. */
export const formerCostsShown = (
  views: readonly Pick<OutsideView, 'parts' | 'title' | 'viewId'>[],
  former: FormerCosts,
): readonly FormerCostShown[] => views.flatMap((one) => shownOnce(one, former));

/**
 * Whether a change shows outside what once held a cost. The compiler cannot
 * ask it: it sees one design, and must give the same answer for it for ever. A
 * view that stood like this before the change stops nothing else, or the
 * company could not save another one: its form and the preview say so.
 */
export function newFormerCostProblem(
  live: unknown,
  next: unknown,
  former: FormerCosts,
): OutsideViewProblem | null {
  if (!former.size) return null;
  const shown = (def: unknown) => {
    const held = costsAfter(costPartsOf(def), former);
    return outsideViewsOf(def).map((view) => ({
      said: JSON.stringify(view),
      once: shownOnce(view, held),
    }));
  };
  const before = new Map(shown(live).map(({ said, once }) => [said, once]));
  const names = fieldLabels(next);
  for (const { said, once } of shown(next))
    for (const one of once)
      if (!before.get(said)?.some(({ place }) => place === one.place))
        return {
          subject: one.fieldId,
          rule: `“${one.title}” under “Show outside” shows “${names.get(one.fieldId) ?? one.fieldId}”, which once held what an item costs, or a value made of it (by ${one.by}). Records may still hold it, also when what filled it was taken off. Take it off that view, and make a new field for what you want to show.`,
        };
  return null;
}
