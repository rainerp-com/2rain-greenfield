import { dateTimeComponentId } from './date-time-field.js';
import { choiceWordsOf, dayOnlyFieldsOf } from './form-words.js';
import type { OutsideViewProblem } from './outside-view.js';
import type { OutsideView } from './outside-view-schema.js';

/**
 * OUTSIDE-1, looking further in a view: by which of its shown fields its
 * records are ordered, by which people outside may narrow it, and whether they
 * may search its shown texts. None of it shows anything more: only a value that
 * goes out orders, narrows or is found, so neither which records come nor their
 * order tells of one that is left out (migration `outside_more` holds the same
 * rules for the reader).
 */
type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

/** How a value goes out, as far as the reader must know it to compare it. */
export type OutsideCompared =
  /** `words`: by what it is kept, what people read; any other is left out. */
  | { readonly as: 'text'; readonly words?: Readonly<Record<string, string>> }
  /** `currencyIn`: the field of the record without which it is left out. */
  | { readonly as: 'plain'; readonly currencyIn?: string }
  /** `local`: the part that holds the hour of its place. */
  | { readonly as: 'moment'; readonly local?: string; readonly day?: true }
  | { readonly as: 'choice'; readonly words: Readonly<Record<string, string>> }
  | { readonly as: 'yesNo' };

/** Of a field how its value is compared, or null where nothing can be said by
 * it: an amount without a currency that is known, a quantity whose unit has no
 * name, an address, a file, and what is worked out when it is read. */
export function outsideComparing(
  def: unknown,
): (fieldId: string) => OutsideCompared | null {
  const fields = new Map(
    rows(def, 'fields').map((one) => [String(one.fieldId), one]),
  );
  const surfaces = rows(def, 'surfaces') as Parameters<typeof choiceWordsOf>[0];
  const offered = choiceWordsOf(surfaces);
  const days = dayOnlyFieldsOf(surfaces);
  const moments = new Set(
    rows(def, 'dateTimeFields').map((one) => String(one.fieldId)),
  );
  const currencies = new Map(
    rows(def, 'entities')
      .flatMap((one) => rows(one.reportSource, 'amounts'))
      .map((one) => [String(one.fieldId), one.currency as Row]),
  );
  const unitNames = new Map(
    rows(def, 'logicalFields').map((one) => [one.fieldId, one.unitLabel]),
  );
  return (fieldId) => {
    const type = fields.get(fieldId)?.fieldType as Row | undefined;
    const currency = currencies.get(fieldId);
    const amount: OutsideCompared =
      currency?.kind === 'stored'
        ? { as: 'plain', currencyIn: String(currency.fieldId) }
        : { as: 'plain' };
    switch (type?.kind) {
      case 'textFieldType': {
        const words = offered.get(fieldId);
        return words
          ? { as: 'text', words: Object.fromEntries(words) }
          : { as: 'text' };
      }
      case 'enumFieldType':
        return {
          as: 'choice',
          words: Object.fromEntries(
            rows(type, 'options').map((one) => [
              String(one.optionId),
              String(one.label),
            ]),
          ),
        };
      case 'booleanFieldType':
        return { as: 'yesNo' };
      case 'moneyFieldType':
        return currency || type.currencyCode ? amount : null;
      case 'quantityFieldType':
        return type.baseUnit && !unitNames.get(fieldId) ? null : amount;
      case 'exactDecimalFieldType':
        return amount;
      case 'integerFieldType':
      case 'dateFieldType':
      case 'timeFieldType':
        return { as: 'plain' };
      case 'dateTimeFieldType':
        return moments.has(fieldId)
          ? { as: 'moment', local: dateTimeComponentId(fieldId, 'civil') }
          : days.has(fieldId)
            ? { as: 'moment', day: true }
            : { as: 'moment' };
      default:
        return null;
    }
  };
}
export const ordersBy = (one: OutsideCompared | null): boolean =>
  one !== null && one.as !== 'choice' && one.as !== 'yesNo';
export const narrowsBy = (one: OutsideCompared | null): boolean =>
  one?.as === 'choice' ||
  one?.as === 'yesNo' ||
  (one?.as === 'text' && one.words !== undefined);

/** The fields of the record itself that a view shows: only by them. */
const shownOf = (view: Pick<OutsideView, 'parts'>): readonly string[] =>
  view.parts.flatMap((part) => (part.kind === 'field' ? [part.fieldId] : []));

/** What is wrong with how people look further in a view, or null. */
export function outsideSeekProblem(
  comparing: ReturnType<typeof outsideComparing>,
  view: OutsideView,
  nameOf: (fieldId: string) => string,
): OutsideViewProblem | null {
  const { order, narrowBy = [], search, audience, basket } = view;
  const shown = shownOf(view);
  const said = `“${view.title}” under “Show outside”`;
  const asks = [
    ...(order
      ? [
          {
            fieldId: order.fieldId,
            fits: ordersBy,
            does: 'is ordered by',
            kinds:
              'a text, a number, an amount in a known currency, a day or a time',
          },
        ]
      : []),
    ...narrowBy.map((fieldId) => ({
      fieldId,
      fits: narrowsBy,
      does: 'lets people narrow it by',
      kinds: 'a choice or a yes-or-no field',
    })),
  ];
  for (const { fieldId, fits, does, kinds } of asks) {
    const name = nameOf(fieldId);
    if (!shown.includes(fieldId))
      return {
        subject: fieldId,
        rule: `${said} ${does} “${name}”, which it does not show. That would tell people what it holds. Show the field too, or choose one that is shown.`,
      };
    if (!fits(comparing(fieldId)))
      return {
        subject: fieldId,
        rule: `${said} ${does} “${name}”. Choose ${kinds}.`,
      };
  }
  if (search && !shown.some((id) => comparing(id)?.as === 'text'))
    return {
      subject: view.entityId,
      rule: `${said} lets people search it and shows no text of its own that could be found. Show one, or leave the search out.`,
    };
  if (audience.kind !== 'everyone' && (search || narrowBy.length))
    return {
      subject: view.entityId,
      rule: `${said} is for the customer it belongs to. Search and choices to narrow it are for what everyone sees; choose only the order there.`,
    };
  if (audience.kind !== 'everyone' && basket)
    return {
      subject: view.entityId,
      rule: `${said} is for the customer it belongs to. A basket is for what everyone sees.`,
    };
  return null;
}

/** By name, what people choose from: the label of the field, and of a second
 * one that is called the same its number too, for it stands in an address. */
export const seekNames = (labels: readonly string[]): readonly string[] =>
  labels.map((label, at) => {
    const before = labels.slice(0, at).filter((one) => one === label).length;
    return before ? `${label} (${String(before + 1)})` : label;
  });

/** The words to choose from, each once, the same order in the database and
 * here: by their letters' numbers. */
export const seekWords = (
  words: Readonly<Record<string, string>>,
): readonly string[] =>
  [...new Set(Object.values(words))].sort((a, b) =>
    Buffer.compare(Buffer.from(a), Buffer.from(b)),
  );

/** How the preview for staff compares what a view shows, worked out once. */
export interface BoundOutsideSeek {
  readonly order?: {
    readonly fieldId: string;
    readonly down: boolean;
    readonly by: OutsideCompared;
  };
  readonly narrow: readonly {
    readonly fieldId: string;
    readonly name: string;
    readonly label: string;
    readonly by: OutsideCompared;
  }[];
  readonly search: readonly {
    readonly fieldId: string;
    readonly by: OutsideCompared;
  }[];
}
export function bindOutsideSeek(
  comparing: ReturnType<typeof outsideComparing>,
  view: OutsideView,
  labelOf: (fieldId: string) => string,
): { readonly seek?: BoundOutsideSeek } {
  const { order, narrowBy = [], search } = view;
  if (!order && !narrowBy.length && !search) return {};
  const narrowed = shownOf(view).filter((id) => narrowBy.includes(id));
  const names = seekNames(narrowed.map(labelOf));
  return {
    seek: {
      ...(order && {
        order: {
          fieldId: order.fieldId,
          down: order.direction === 'descending',
          by: comparing(order.fieldId)!,
        },
      }),
      narrow: narrowed.map((fieldId, at) => ({
        fieldId,
        name: names[at]!,
        label: labelOf(fieldId),
        by: comparing(fieldId)!,
      })),
      search: search
        ? shownOf(view).flatMap((fieldId) => {
            const by = comparing(fieldId);
            return by?.as === 'text' ? [{ fieldId, by }] : [];
          })
        : [],
    },
  };
}

/** What of it people outside can choose and search, for a person who does not
 * see these fields. */
export const lookingOf = (
  seek: BoundOutsideSeek | undefined,
  hidden: ReadonlySet<string> = new Set(),
) => {
  const narrow = (seek?.narrow ?? [])
    .filter(({ fieldId, by }) => narrowsBy(by) && !hidden.has(fieldId))
    .map(({ name, label, by }) => ({
      name,
      label,
      ...('words' in by && by.words && { words: seekWords(by.words) }),
    }))
    .filter(({ words }) => words === undefined || words.length > 0);
  return {
    narrow,
    search: (seek?.search ?? []).some(({ fieldId }) => !hidden.has(fieldId)),
  };
};
