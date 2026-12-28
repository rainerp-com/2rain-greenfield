import { z } from 'zod';
import { standardCostFieldIds } from './item-costs.js';
import { relationLinkLabel } from './link-label.js';
import {
  linkedChoices,
  placeToken,
  recordNumberFieldIds,
} from './linked-names.js';
import type { PaperDefinition } from './linked-paper.js';
import { opensOf } from './opened-record.js';
import { recordReadQuery } from './record-read-query.js';
import {
  fieldLabels,
  hiddenWith,
  markUpFields,
  startsOf,
} from './role-reads.js';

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
export const OUTSIDE_VIEW_SURFACE_READER = 273;
export const MAX_OUTSIDE_PARTS = 16;
export const MAX_OUTSIDE_LINE_FIELDS = 8;
export const MAX_OUTSIDE_STAGES = 64;
export const MAX_OUTSIDE_VIEWS = 64;

/** What a view can show of a record by one of its own fields; a field of a
 * record it names by a link (`linked`) and its `lines` stand beside them. */
export const OUTSIDE_PARTS = ['field', 'picture'] as const;
export type OutsidePart = (typeof OUTSIDE_PARTS)[number];
export const OUTSIDE_AUDIENCES = ['everyone', 'customer'] as const;
export type OutsideAudience = (typeof OUTSIDE_AUDIENCES)[number];

const once = (all: readonly string[]) => new Set(all).size === all.length;
const placesOnce = (all: readonly OutsideRecordPart[]) =>
  once(all.map(placeOf));

/** A field of the record a link names, one link away. */
const linkedPart = (id: z.ZodType<string>) =>
  z.strictObject({
    kind: z.literal('linked'),
    relationId: id,
    fieldId: id,
  });
export const outsideViewSchemas = (id: z.ZodType<string>) => ({
  outsideViews: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        /** Its own, so a type may be shown in several ways: sold, and rented. */
        viewId: id,
        entityId: id,
        /** `customer`: only records whose link names who is signed in. */
        audience: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('everyone') }),
          z.strictObject({ kind: z.literal('customer'), relationId: id }),
        ]),
        /** What an outsider reads over it. */
        title: z.string().trim().min(1).max(80),
        /** In the order they are shown. Tagged, so that a figure of an engine
         * can stand beside them when it is built. `picture`: what a files
         * field for one file keeps, so that a company says which. `lines`:
         * the lines of the record by the link that makes them its own, last
         * and of one kind; they are shown where one record is. */
        parts: z
          .array(
            z.discriminatedUnion('kind', [
              z.strictObject({ kind: z.enum(OUTSIDE_PARTS), fieldId: id }),
              linkedPart(id),
              z.strictObject({
                kind: z.literal('lines'),
                relationId: id,
                parts: z
                  .array(
                    z.discriminatedUnion('kind', [
                      z.strictObject({ kind: z.literal('field'), fieldId: id }),
                      linkedPart(id),
                    ]),
                  )
                  .min(1)
                  .max(MAX_OUTSIDE_LINE_FIELDS)
                  .refine(placesOnce, 'A field is shown once'),
              }),
            ]),
          )
          .min(1)
          .refine(
            (all) =>
              outsideRecordParts({ parts: all }).length <= MAX_OUTSIDE_PARTS,
            `At most ${String(MAX_OUTSIDE_PARTS)} fields are shown`,
          )
          .refine(
            (all) => placesOnce(outsideRecordParts({ parts: all })),
            'A field is shown once',
          )
          .refine(
            (all) => all.slice(0, -1).every(({ kind }) => kind !== 'lines'),
            'The lines stand once, after everything else',
          ),
        /** Only records in one of these. Said for every type with stages. */
        stateIds: z
          .array(id)
          .min(1)
          .max(MAX_OUTSIDE_STAGES)
          .refine(once, 'A stage is named once')
          .optional(),
        /** Only records that say yes here; empty counts as no. */
        only: z
          .strictObject({ kind: z.literal('yes'), fieldId: id })
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_OUTSIDE_VIEWS)
    .refine(
      (all) => once(all.map(({ viewId }) => viewId)),
      'A view stands once',
    )
    .optional(),
});

/** A part that is one field of the record itself. */
export interface OutsideFieldPart {
  readonly kind: OutsidePart;
  readonly fieldId: string;
}
/** A field of the record that a link names, read by the list of its type. */
export interface OutsideLinkedPart {
  readonly kind: 'linked';
  readonly relationId: string;
  readonly fieldId: string;
}
export type OutsideRecordPart = OutsideFieldPart | OutsideLinkedPart;
export interface OutsideLinesPart {
  readonly kind: 'lines';
  /** The link that makes them lines of the record. */
  readonly relationId: string;
  readonly parts: readonly (
    { readonly kind: 'field'; readonly fieldId: string } | OutsideLinkedPart
  )[];
}
export type OutsideViewPart = OutsideRecordPart | OutsideLinesPart;

/** One part in one word: the field, or `link>field`, as papers say it. */
export const placeOf = (part: OutsideRecordPart): string =>
  placeToken({
    fieldId: part.fieldId,
    via: part.kind === 'linked' ? [{ relationId: part.relationId }] : undefined,
  });

export interface OutsideView {
  readonly schemaVersion: 'v6';
  readonly viewId: string;
  readonly entityId: string;
  readonly audience:
    | { readonly kind: 'everyone' }
    | { readonly kind: 'customer'; readonly relationId: string };
  readonly title: string;
  readonly parts: readonly OutsideViewPart[];
  readonly stateIds?: readonly string[] | undefined;
  readonly only?:
    { readonly kind: 'yes'; readonly fieldId: string } | undefined;
}

type Parts = { readonly parts: readonly OutsideViewPart[] };
export const outsideRecordParts = ({
  parts,
}: Parts): readonly OutsideRecordPart[] =>
  parts.flatMap((part) => (part.kind === 'lines' ? [] : [part]));
export const outsideLinesPart = ({
  parts,
}: Parts): OutsideLinesPart | undefined =>
  parts.flatMap((part) => (part.kind === 'lines' ? [part] : []))[0];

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

export interface OutsideChoice {
  readonly id: string;
  readonly label: string;
  /** Money or a number with decimals, so it could be a cost. */
  readonly amount?: true;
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
/** One kind of lines of a record type, and what may be chosen of them. */
export interface OutsideLines {
  /** The link that makes them lines of the record. */
  readonly relationId: string;
  readonly label: string;
  readonly fields: readonly OutsideChoice[];
  readonly linked: readonly OutsideLinkedChoice[];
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

/**
 * What a button that makes a record, a step that opens one, an exchange that is
 * written down, a fill of lines or a bill to an own company writes from one
 * field into another: every pair of `from` and `to` in them, of the record, its
 * lines and its own line. The runtime leaves out copies on
 * invoices and on built-in records, for whoever reads those reads their
 * prices. That holds for staff and not for people outside, so none is left out
 * here. What a bill button charges is no copy: it is what the customer pays.
 */
function copiesOf(
  def: unknown,
): readonly { readonly from: string; readonly to: string }[] {
  const found: { from: string; to: string }[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (typeof value !== 'object' || value === null) return;
    const { from, to } = value as Row;
    if (typeof from === 'string' && typeof to === 'string')
      found.push({ from, to });
    Object.values(value).forEach(walk);
  };
  walk([
    rows(def, 'documentGenerations')
      .filter(active)
      .map((g) => g.target),
    rows(def, 'operations')
      .filter(active)
      .map((operation) => [
        opensOf(operation),
        ((operation.booking as Row | undefined)?.asks as Row | undefined)
          ?.record,
      ]),
    rows(def, 'lineFills')
      .filter(active)
      .map((fill) => [fill.map, fill.amounts]),
    rows(def, 'ownCompanyBills').map((bill) => bill.copies),
  ]);
  return found;
}

/**
 * What an item costs to buy, and every value that tells it: worked out from it,
 * started from it or copied from it, as often as it is passed on. A price made
 * of a cost and a mark-up, from a table or one percentage for all, is what a
 * customer pays, so it may be shown; the mark-up beside it may not, for the two
 * together tell the cost, and neither may what says where the price came from.
 */
function costsAndWhatTellsThem(def: unknown): ReadonlySet<string> {
  const types = rows(def, 'entities').map(({ entityId }) => String(entityId));
  const made = startsOf(def).filter(
    ({ bands, percent }) => bands !== undefined || percent !== undefined,
  );
  const prices = made.map(({ fieldId }) => String(fieldId));
  const copies = copiesOf(def);
  let told: ReadonlySet<string> = new Set([
    ...types.flatMap(standardCostFieldIds),
    ...made.flatMap(markUpFields),
  ]);
  for (let before = -1; before !== told.size;) {
    before = told.size;
    const known = hiddenWith(def, [...told], prices);
    told = new Set([
      ...known,
      ...copies.filter(({ from }) => known.has(from)).map(({ to }) => to),
    ]);
  }
  return told;
}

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
  ((filter as Row | null)?.kind === 'booleanPredicate' &&
    (filter as Row).value === true);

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

/** Every record type that can be shown outside, and what may be chosen of it. */
export function outsideTypes(def: unknown): readonly OutsideType[] {
  const released = asReleased(def);
  // Files are pictures or nothing, and another record's number says nothing.
  const kept = new Set([
    ...costsAndWhatTellsThem(def),
    ...evidenceOf(def),
    ...recordNumberFieldIds(released),
    ...rows(def, 'documentFields').map((f) => String(f.fieldId)),
  ]);
  const names = fieldLabels(def);
  const isAmount = amounts(def);
  const amount = (id: string) => isAmount(id) && { amount: true as const };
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
        const fields = fieldsOf(line, read);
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
                linked: linkedOf(line, list),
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
    const fields = fieldsOf(entityId, read);
    if (fields.length === 0) return [];
    const list = wholeList(def, entityId);
    const linked = linkedOf(entityId, list);
    return [
      {
        entityId,
        label,
        fields,
        linked,
        ...(linked.length > 0 && { linkQueryId: String(list!.queryId) }),
        pictures: pictureFields(def, entityId),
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

/** The amounts of a record, its lines and the records they name that go out by
 * a view, in its order. Nobody but a person can say that none is a cost. */
export function amountsShown(
  type: OutsideType | undefined,
  one: Parts,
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
        .filter((c) => c.amount && c.id === placeOf(part))
        .map((c) => ({ ...c, label: `${before}${c.label}` })),
    );
  return [
    ...of(outsideRecordParts(one), type),
    ...of(lines?.parts ?? [], table, `${table?.label ?? ''}: `),
  ];
}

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
                rule: `${said} shows “${names.get(part.fieldId) ?? part.fieldId}” of the record that the link “${relationLinkLabel(def as Row, part.relationId)}” of ${of} names. The link, that field or its record type would not be there any more, or the field is an amount, tells what an item costs or holds the number of another record. Take it off there first.`,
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
        rule: `${said} shows “${names.get(lost) ?? lost}” of “${label}”. That is a file and no field for one picture, tells what an item costs, holds the number of another record, or is not on the record any more. Take it off there first.`,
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
          rule: `${said} shows “${names.get(gone) ?? gone}” of the lines “${table.label}”. That is a file, tells what an item costs, holds the number of another record, or is not on the lines any more. Take it off there first.`,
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
