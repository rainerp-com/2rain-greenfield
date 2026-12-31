/**
 * ASKED-SHORT-1: what was asked for and was not to be had, as rows of the shared
 * catalogue. It names no type, no trade and no engine that refuses: the choice of
 * the design (`asked-short.ts`) and what the design books and takes say all.
 */
import {
  askedForLinks,
  askedShortIn,
  askedThings,
  askedWorths,
  askingTypes,
} from './asked-short.js';
import { companyListOf, titlesOf } from './company-lists.js';
import {
  listedTypes,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { recordGetOf } from './record-fact.js';

const P = 'northstar.askedshort';
export const ASKED_SHORT_PROVIDER = P;
export const ASKED_SHORT_SOURCE = `${P}:source.asked_short`;
/** With more asks than this in the days it goes back nothing is told. */
export const ASKED_SHORT_LIMIT = 100_000;
/** How far back the rows go; older ones stay stored. */
export const ASKED_SHORT_DAYS = 400;
export const ASKED_SHORT = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  what: `${P}:column.what`,
  thing: `${P}:column.thing`,
  where: `${P}:column.where`,
  place: `${P}:column.place`,
  day: `${P}:column.day`,
  from: `${P}:column.from`,
  until: `${P}:column.until`,
  asked: `${P}:column.asked`,
  short: `${P}:column.short`,
  unit: `${P}:column.unit`,
  forWhom: `${P}:column.for_whom`,
  forRecord: `${P}:column.for_record`,
  worth: `${P}:column.worth`,
  currency: `${P}:column.currency`,
  who: `${P}:column.who`,
  by: `${P}:column.asked_by`,
  at: `${P}:column.asked_at`,
  times: `${P}:column.times`,
  met: `${P}:column.met`,
  note: `${P}:column.note`,
} as const;

/** Both are said of the person looking, so a view that keeps to one of them can
 * tell whoever opens it (`notice-source.ts`): the company says so, and when. */
export const ASKED_BY = {
  others: `${P}:by.s1_somebody_else`,
  you: `${P}:by.s2_you`,
} as const;

/** What the reading half needs again: of which types a thing, a place and
 * whoever it is for can be, and the fields that name each. */
export interface AskedShortNames {
  readonly names: Readonly<
    Record<
      'thing' | 'place' | 'for',
      Readonly<Record<string, readonly string[]>>
    >
  >;
}

const named = (def: unknown, entityIds: readonly string[]) =>
  entityIds.flatMap((entityId) => {
    const get = recordGetOf(def, entityId);
    const fieldIds = titlesOf(
      def,
      entityId,
      `${entityId.replace(':entity.', ':query.')}_list`,
    );
    return get && fieldIds.length
      ? [{ entityId, queryId: String(get.queryId), fieldIds }]
      : [];
  });
/** A name and the record it is of; whoever may not read such a name is told
 * neither. */
const naming = (
  def: unknown,
  entityIds: readonly string[],
  columns: readonly [text: string, record: string],
  label: string,
): EngineColumnDeclaration[] => {
  const types = named(def, entityIds);
  if (!types.length) return [];
  const rests: EngineRests = {
    queryIds: [],
    fieldIds: [],
    names: types.map(({ queryId, fieldIds }) => ({ queryId, fieldIds })),
  };
  return [
    {
      columnId: columns[0],
      label,
      value: { kind: 'text' },
      empty: true,
      rests,
    },
    {
      columnId: columns[1],
      label: `${label} (record)`,
      value: {
        kind: 'record',
        typeIds: types.map(({ entityId }) => entityId),
        title: { columnId: columns[0] },
      },
      empty: true,
      rests,
    },
  ];
};
/** How many are short tells how many are there, and that is for whoever may open
 * the list of the things themselves and of the places: every record of them, and
 * not only their names. A type all companies share has no list in one company. */
const wholly = (def: unknown, entityIds: readonly string[]): EngineRests => {
  const lists = entityIds.map((entityId) => ({
    list: companyListOf(def, entityId, true),
    get: recordGetOf(def, entityId),
  }));
  const shared = lists.flatMap(({ list, get }) =>
    list === undefined && get ? [String(get.queryId)] : [],
  );
  return {
    ...wholeLists(lists.flatMap(({ list }) => list ?? [])),
    ...(shared.length && { readQueryIds: shared }),
  };
};
const quantity = (columnId: string, label: string, rests: EngineRests) =>
  ({
    columnId,
    label,
    value: { kind: 'quantity', unit: { columnId: ASKED_SHORT.unit } },
    empty: true,
    adds: true,
    rests,
  }) as const satisfies EngineColumnDeclaration;
const plain = (
  columnId: string,
  label: string,
  kind: 'text' | 'date' | 'instant',
  empty = true,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind },
  ...(empty && { empty: true as const }),
});

registerEngineSourceProvider({
  provider: P,
  sources: (def): readonly EngineSourceDeclaration[] => {
    const chosen = askedShortIn(def);
    if (!chosen.length) return [];
    const asking = new Set(askingTypes(def));
    const types = listedTypes(
      def,
      chosen.flatMap(({ entityId }) =>
        asking.has(entityId) ? [entityId] : [],
      ),
    );
    if (!types.length) return [];
    const { things, places, books } = askedThings(
      def,
      new Set(types.map(({ entityId }) => entityId)),
    );
    const forWhom = [
      ...new Set(
        chosen.flatMap(({ entityId, relationId }) =>
          askedForLinks(def, entityId).flatMap((link) =>
            link.id === relationId ? [link.entityId] : [],
          ),
        ),
      ),
    ].sort();
    const worths = chosen.flatMap(({ entityId, worthFieldId }) => {
      const type = types.find((one) => one.entityId === entityId);
      const worth = askedWorths(def, entityId).find(
        ({ id }) => id === worthFieldId,
      );
      return type && worth ? [{ type, worth }] : [];
    });
    const counted = wholly(def, [...new Set([...things, ...places])].sort());
    const called = (entityIds: readonly string[]) =>
      Object.fromEntries(
        named(def, entityIds).map(({ entityId, fieldIds }) => [
          entityId,
          fieldIds,
        ]),
      );
    const detail: AskedShortNames = {
      names: {
        thing: called(things),
        place: called(places),
        for: called(forWhom),
      },
    };
    const columns: readonly EngineColumnDeclaration[] = [
      ...recordColumns(types, ASKED_SHORT),
      ...naming(def, things, [ASKED_SHORT.what, ASKED_SHORT.thing], 'What'),
      ...naming(def, places, [ASKED_SHORT.where, ASKED_SHORT.place], 'Where'),
      plain(ASKED_SHORT.day, 'For the day', 'date', false),
      plain(ASKED_SHORT.from, 'From', 'instant'),
      plain(ASKED_SHORT.until, 'Until', 'instant'),
      quantity(ASKED_SHORT.asked, 'Asked for', counted),
      quantity(ASKED_SHORT.short, 'How many short', counted),
      plain(ASKED_SHORT.unit, 'Unit', 'text'),
      ...naming(
        def,
        forWhom,
        [ASKED_SHORT.forWhom, ASKED_SHORT.forRecord],
        'For whom',
      ),
      ...(worths.length
        ? ([
            {
              columnId: ASKED_SHORT.worth,
              label: 'Would have been worth',
              value: {
                kind: 'money',
                currency: { columnId: ASKED_SHORT.currency },
              },
              empty: true,
              adds: true,
              // The price of a type is told to who may read it on that type, or
              // on its lines. Beside the whole price it tells how many were short.
              rests: {
                ...counted,
                queryIds: [
                  ...new Set([
                    ...worths.flatMap(({ type, worth: { line } }) => [
                      type.queryId,
                      ...(line
                        ? [companyListOf(def, line.entityId, true) ?? []].flat()
                        : []),
                    ]),
                    ...counted.queryIds,
                  ]),
                ],
                fieldIds: worths.flatMap(({ worth: { id, currency } }) => [
                  id,
                  ...('fieldId' in currency ? [currency.fieldId] : []),
                ]),
              },
            },
            plain(ASKED_SHORT.currency, 'Currency', 'text'),
          ] satisfies EngineColumnDeclaration[])
        : []),
      plain(ASKED_SHORT.who, 'Who asked', 'text'),
      {
        columnId: ASKED_SHORT.by,
        label: 'Asked by',
        value: {
          kind: 'choice',
          options: [
            {
              optionId: ASKED_BY.others,
              label: 'Somebody else',
              ofViewer: true,
            },
            { optionId: ASKED_BY.you, label: 'You', ofViewer: true },
          ],
        },
      },
      plain(ASKED_SHORT.at, 'Asked at', 'instant', false),
      {
        columnId: ASKED_SHORT.times,
        label: 'How often within a day',
        value: { kind: 'count', unit: 'times' },
      },
      ...(books
        ? [
            {
              columnId: ASKED_SHORT.met,
              label: 'Has it by now',
              value: { kind: 'yesNo' as const },
              empty: true as const,
              rests: counted,
            },
          ]
        : []),
      plain(ASKED_SHORT.note, 'Note', 'text'),
    ];
    const has = new Set(columns.map(({ columnId }) => columnId));
    const shown = [
      ASKED_SHORT.what,
      ASKED_SHORT.where,
      ASKED_SHORT.day,
      ASKED_SHORT.asked,
      ASKED_SHORT.short,
      ASKED_SHORT.forWhom,
      ASKED_SHORT.worth,
      ASKED_SHORT.met,
      ASKED_SHORT.title,
      ASKED_SHORT.who,
      ASKED_SHORT.at,
      ASKED_SHORT.note,
    ].filter((columnId) => has.has(columnId));
    const sort = [{ column: ASKED_SHORT.at, direction: 'descending' as const }];
    return [
      {
        sourceId: ASKED_SHORT_SOURCE,
        label: 'Asked for and not to be had',
        row: 'One time somebody asked for a thing, a kind of thing or an amount, and there was not enough.',
        explains: `The same ask by the same person for the same customer within a day is one row, with the most that was asked for. What it would have been worth is the amount on the record it was asked on, for the part that was short, as it stood then. The amount of one record stands on one row only, the first; other things and hours asked for on it have none, so a sum never counts it twice. Where lines take stock it is the amount of the line, once for each thing on a record. It goes back ${String(ASKED_SHORT_DAYS)} days. An ask that was met later is still here${books ? '; “Has it by now” says whether the record has booked as many of that kind of thing for all of those hours, and is empty for goods' : ''}.`,
        columns,
        standsFor: { columnId: ASKED_SHORT.record },
        parts: typeParts(P, types),
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [
          ASKED_SHORT.record,
          ...[ASKED_SHORT.thing, ASKED_SHORT.forRecord].filter((columnId) =>
            has.has(columnId),
          ),
        ],
        order: [{ columnId: ASKED_SHORT.at, direction: 'descending' }],
        detail: { ...detail },
        limits: { rows: ASKED_SHORT_LIMIT },
        ready: [
          {
            label: 'Asked for and not to be had',
            views: [
              {
                label: 'All',
                columns: shown,
                sort,
                totals: [ASKED_SHORT.short, ASKED_SHORT.worth].filter(
                  (columnId) => has.has(columnId),
                ),
              },
            ],
          },
        ],
      },
    ];
  },
});
