import { z } from 'zod';

import {
  asksToday,
  PlainBoundConditionSchema,
  conditionReads,
  conditionTruth,
  operandKey,
  type BoundCondition,
  type Condition,
  type ConditionValue,
} from './condition.js';
import type { ValidationScalar } from './formula-validation.js';
import { isSourceForm, SOURCE_FORMS, type SourceForm } from './source-forms.js';

/**
 * RECORD-PARTS-1: "What the system knows", a part of a record page that an
 * engine fills and the company names, narrows, places and takes off. It is a
 * member of the page's own layout (`layout.ts`) beside the sections of fields.
 *
 * A part names entries of the shared catalogue `engine-sources.ts`, or of what
 * the page itself offers (`page-entries.ts`), by their ID and nothing else: no
 * part knows an engine and no engine knows a part. What
 * an engine answers for one record is a `RecordPartAnswer`; the page draws any
 * of them the same way.
 */
const id = z.string().min(1).max(512);
const words = z.string().trim().min(1).max(240);
export const PART_ID = /^part\/[0-9a-f-]{36}$/u;
export const MAX_PARTS = 40;
/** The last three only for a source whose rows have that form. */
export const PartShowSchema = z.enum([
  'sentence',
  'table',
  'figures',
  ...SOURCE_FORMS,
]);
/** CHAT-BLOCK-1: an older reader refuses a part that shows a form. */
export const FORM_PART_SURFACE_READER = 310;
/** RECORD-TREE-3: and an older one than this refuses one that shows a tree. */
export const TREE_PART_SURFACE_READER = 424;

export const RecordPartEntrySchema = z.strictObject({
  /** A source of `engine-sources.ts`. One that is gone is idle, never an error. */
  source: id,
  show: PartShowSchema,
  /** A heading of its own inside the part. */
  heading: words.optional(),
  /** In this order; with the company's own word where it wants one. */
  columns: z
    .array(z.strictObject({ columnId: id, label: words.optional() }))
    .min(1)
    .max(16)
    .refine(
      (all) => new Set(all.map(({ columnId }) => columnId)).size === all.length,
      'A column stands once in an entry.',
    ),
  /** The ways on from it, in this order and with the company's own word; all
   * of them, as its engine words them, when absent. */
  ways: z
    .array(z.strictObject({ wayId: id, label: words.optional() }))
    .max(16)
    .refine(
      (all) => new Set(all.map(({ wayId }) => wayId)).size === all.length,
      'A way stands once in an entry.',
    )
    .optional(),
});
export const RecordPartSchema = z.strictObject({
  id: z.string().regex(PART_ID),
  label: z.strictObject({ schemaVersion: z.literal('v6'), text: words }),
  entries: z.array(RecordPartEntrySchema).min(1).max(24),
  /** Only while this holds of the record; always when absent. The one language
   * of conditions (`condition.ts`), over the record's own values. */
  when: PlainBoundConditionSchema.optional(),
});
export type RecordPartEntry = z.infer<typeof RecordPartEntrySchema>;
export type RecordPart = z.infer<typeof RecordPartSchema>;

/** The parts of one layout; absent until its company arranges one. From then
 * on the page shows these and no other: nothing comes to it by itself. */
export interface ArrangedParts {
  readonly parts?: readonly RecordPart[] | undefined;
}
/**
 * What a record page draws by hand, or drew when it was arranged, as members a company places its
 * parts around. They have no other place in a layout, and only in one that
 * holds parts.
 */
export const HAND_MADE_MEMBERS = [
  { id: 'page/files', label: 'Pictures, files and inquiries' },
] as const;
/** The notices are parts now. A page arranged before that still holds this
 * member; it shows those of them that do not stand on the page by themselves. */
export const NOTICES_MEMBER = 'page/notices';
/** Such a member as a layout holds it. A change says itself which ones the page
 * had when it was drafted: one that a later release draws no more stands there
 * idle, and no stored change is read another way. */
export const PAGE_MEMBER = /^page\/[a-z]{1,40}$/u;
export const MAX_PAGE_MEMBERS = 8;
export const pageMemberLabel = (member: string): string =>
  HAND_MADE_MEMBERS.find(({ id: one }) => one === member)?.label ??
  (member === NOTICES_MEMBER
    ? 'Notices that have no place of their own here'
    : 'Something this page has no more');
export const [FILES_MEMBER] = HAND_MADE_MEMBERS.map(
  ({ id: member }) => member,
) as [string];
export const sourcesOf = (
  parts: readonly { readonly entries: readonly RecordPartEntry[] }[],
) =>
  new Set(parts.flatMap(({ entries }) => entries.map(({ source }) => source)));

/** Whether this column of a source stands, always, on every record page of a type:
 * a page that nobody arranged shows only the defaults. */
export function standsOnPageOf(
  definition: unknown,
  typeId: string,
  sourceId: string,
  columnId: string,
): boolean {
  const { surfaces, queries } = definition as {
    readonly surfaces: readonly {
      readonly lifecycle?: string;
      readonly surfaceRole?: string;
      readonly dataSource?: { readonly targetId?: string };
      readonly layouts?: readonly {
        readonly body: ArrangedParts & { readonly mode: string };
      }[];
    }[];
    readonly queries: readonly {
      readonly queryId: string;
      readonly sourceEntity?: { readonly targetId?: string };
    }[];
  };
  const pages = surfaces.filter(
    ({ lifecycle, surfaceRole, dataSource }) =>
      lifecycle !== 'retired' &&
      surfaceRole === 'record' &&
      queries.find(({ queryId }) => queryId === dataSource?.targetId)
        ?.sourceEntity?.targetId === typeId,
  );
  return (
    pages.length > 0 &&
    pages.every(({ layouts }) =>
      layouts
        ?.find(({ body }) => body.mode === 'detail')
        ?.body.parts?.some(
          ({ entries, when }) =>
            !when &&
            entries.some(
              ({ source, columns }) =>
                source === sourceId &&
                columns.some((one) => one.columnId === columnId),
            ),
        ),
    )
  );
}

/** Whether a stored layout holds parts; only a reader that knows them serves it. */
export const holdsParts = (surfaces: readonly object[]) =>
  surfaces.some((surface) =>
    (
      surface as { layouts?: readonly { readonly body: ArrangedParts }[] }
    ).layouts?.some(({ body }) => body.parts),
  );

/** TOTALS-LINE-1: whether a stored layout shows a total of the rows of a part,
 * of these totals; a linked record's stands under the link's own column. */
export const holdsPartTotals = (
  surfaces: readonly object[],
  totalIds: ReadonlySet<string>,
) =>
  surfaces.some((surface) =>
    (
      surface as { layouts?: readonly { readonly body: ArrangedParts }[] }
    ).layouts?.some(({ body }) =>
      body.parts?.some(({ entries }) =>
        entries.some(
          ({ source, columns }) =>
            source.startsWith('page:') &&
            columns.some(
              ({ columnId }) =>
                totalIds.has(columnId) || columnId.includes(':linked.'),
            ),
        ),
      ),
    ),
  );

/** Whether one of its parts shows rows by their form, or by this one. */
export const holdsFormParts = (
  surfaces: readonly object[],
  form?: SourceForm['kind'],
) =>
  surfaces.some((surface) =>
    (
      surface as { layouts?: readonly { readonly body: ArrangedParts }[] }
    ).layouts?.some(({ body }) =>
      body.parts?.some(({ entries }) =>
        entries.some(({ show }) => (form ? show === form : isSourceForm(show))),
      ),
    ),
  );

// ---- What an engine answers for one record ----

export interface PartCell {
  readonly text: string;
  /** The value itself where the words say it another way: a day as
   * `YYYY-MM-DD`, an exact number, a moment. */
  readonly value?: string;
  /** The record it names, where this person may open it. */
  readonly record?: {
    readonly entityId: string;
    readonly recordId: string;
    /** Its company, where that may be another one than the page is open for. */
    readonly company?: string;
  };
  /** TOTALS-LINE-1: the page with the records a total counted. */
  readonly open?: string;
  /** An address of this application itself that it opens. */
  readonly page?: string;
}
/** A way on from a part: it opens a page and does nothing by itself. */
export interface PartWay {
  /** Which of the ways its source declares; several may be the same one. */
  readonly wayId: string;
  readonly label: string;
  /** What it leads to, told after the label whatever that is ("line 2"). */
  readonly to?: string;
  /** Said before the first way of a group; it has the company's word then. */
  readonly before?: string;
  readonly opens:
    | {
        readonly record: {
          readonly entityId: string;
          readonly recordId: string;
        };
      }
    /** The form of a type, new or of a saved record. */
    | { readonly form: string; readonly recordId?: string }
    /** The list of a type; `shows`: only where it has a column for this link. */
    | { readonly list: string; readonly shows?: string }
    /** The company's own button of this act of the catalogue, on a record's
     * page; nothing where the company has none there. */
    | {
        readonly act: string;
        readonly on: { readonly entityId: string; readonly recordId: string };
      }
    | 'thisPage';
  readonly with?: Readonly<Record<string, string>>;
  /** Sent to that page, which shows what would happen and asks for a yes: a
   * way itself still does nothing. */
  readonly sends?: Readonly<Record<string, string>>;
  /** The company it opens in, where that may be another one than the page's. */
  readonly company?: string;
}
export interface RecordPartAnswer {
  readonly source: string;
  /**
   * `withheld`: a right is missing. `unread`: it could not be read now. Said
   * in the same words whether there is something or not, and never as nothing.
   */
  readonly state?: 'withheld' | 'unread';
  /** Every column this answer speaks of, in the engine's own order. */
  readonly columns: readonly {
    readonly columnId: string;
    readonly label: string;
    /** Of an amount: the column of its currency. Where that one is not shown,
     * the amount says its currency itself. */
    readonly currency?: string;
  }[];
  readonly rows: readonly {
    readonly rowId: string;
    /** A column without a cell in any row is not drawn. */
    readonly cells: Readonly<Record<string, PartCell>>;
    /** Said with the row whatever columns are shown. */
    readonly say?: readonly string[];
    /** RECORD-TREE-5: whose the row is ("In Company A"): said with its cells, and
     * not where none of them is shown. */
    readonly whose?: string;
    /** What the row is called, for who hears a button beside it. */
    readonly called?: string;
    /** RECORD-TREE-3: the ways on from this row alone. */
    readonly ways?: readonly PartWay[];
    /** Where it stands in a tree: how deep, from 1, and what turns it. */
    readonly stands?: {
      readonly level: number;
      /** This page with the row opened, or closed; none: nothing opens it. */
      readonly turn?: {
        readonly open: boolean;
        readonly with: Readonly<Record<string, string>>;
      };
      /** Where a level has more than is shown: the ones before and after. */
      readonly pages?: readonly PartWay[];
    };
  }[];
  /** What the engine calls it this time ("3 lines have no item yet"): the
   * title of a default part. A part the company placed keeps its own. */
  readonly title?: string;
  /** What the rows are, for a table. */
  readonly caption?: string;
  /** The rows stay closed behind these words until this person opens them: not
   * everybody who looks at the screen should read them. */
  readonly folded?: string;
  /** Said whatever columns are shown: what is left out, what is not told. */
  readonly say: readonly string[];
  /** Optional non-actionable background; refusals and warnings stay in say. */
  readonly explain?: readonly string[];
  /** A navigation-only relationship answer; safe to stand in the ordinary Related rail. */
  readonly related?: true;
  readonly ways?: readonly PartWay[];
  /** There is more than is shown, and it can be looked for: a box that opens
   * this page again with `name` in its address, beside what stands there. */
  readonly look?: {
    readonly name: string;
    readonly label: string;
    readonly value: string;
    readonly beside: readonly (readonly [name: string, value: string])[];
  };
  /** CHAT-BLOCK-1: the rows are asked for by the page's script, at the door
   * that serves them to this person, and shown by the form they have. */
  readonly live?: {
    readonly form: SourceForm;
    readonly door: string;
    readonly many: boolean;
    /** One talk, that of the page: of its record, or of the person. */
    readonly fixed?: true;
    readonly called?: readonly [string, string];
    readonly notice?: string | undefined;
    /** Of a door with many talks: the list whose rows open them. A talk that
     * stands without it offers it itself, so that each can be reached. */
    readonly others?: { readonly source: string; readonly form: SourceForm };
  };
}
/** The name of that box for one source: each part looks for itself. */
export const partLook = (source: string) => `look:${source}`;

export const PART_STATE_WORDS = {
  withheld: 'Not shown to you.',
  unread: 'This could not be read just now. Open the page again.',
} as const;
export const CELL_NOT_SHOWN: PartCell = { text: 'Not shown to you' };

/** One record, as the condition of a part is asked of it. */
export interface PartRecord {
  readonly values: Readonly<Record<string, unknown>>;
  readonly withheld: ReadonlySet<string>;
  readonly kindOf: (fieldId: string) => ConditionValue['kind'] | undefined;
  /** The company's day, and the day a moment falls on for it. */
  readonly today: string | null;
  readonly dayOf: (moment: string) => string | null;
}
/** Whether a condition cannot be answered without the company's day. */
export const needsDay = (
  { where }: BoundCondition,
  kindOf: PartRecord['kindOf'],
): boolean =>
  asksToday(where) ||
  conditionReads(where).some(
    (one) => one.kind === 'field' && kindOf(one.fieldId) === 'moment',
  );

/** An amount whose record names no currency is of the one it is compared in:
 * a design compares it in no other. */
function fixedCurrency(where: Condition, key: string): string | null {
  switch (where.kind) {
    case 'required':
    case 'hasWords':
    case 'dayOfMonth':
      return null;
    case 'not':
      return fixedCurrency(where.term, key);
    case 'someLine':
    case 'linkedHas':
      return null;
    case 'comparison':
      return where.right.kind === 'literal' &&
        where.right.scalar.kind === 'decimal' &&
        operandKey(where.left) === key
        ? where.right.scalar.currency
        : null;
    default:
      return where.terms.reduce<string | null>(
        (found, term) => found ?? fixedCurrency(term, key),
        null,
      );
  }
}

/**
 * Whether a part shows for this record. `withheld`: it goes by a value this
 * person may not see, which is said and never told by the part being there.
 */
export function partShows(
  { when }: Pick<RecordPart, 'when'>,
  record: PartRecord,
): 'yes' | 'no' | 'withheld' {
  if (!when) return 'yes';
  const { where, currencies = [] } = when;
  const currencyBy = new Map(currencies.map(({ of, by }) => [of, by]));
  const read = conditionReads(where).flatMap((one) =>
    one.kind === 'field' ? [one.fieldId] : [],
  );
  if ([...read, ...currencyBy.values()].some((one) => record.withheld.has(one)))
    return 'withheld';
  const text = (fieldId: string) => {
    const value = record.values[fieldId];
    return value === null || value === undefined || value === ''
      ? null
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value as string | number | boolean);
  };
  const scalar = (
    operand: ConditionValue['operand'],
  ): ValidationScalar | null => {
    if (operand.kind !== 'field') return null;
    const value = text(operand.fieldId);
    if (value === null) return null;
    switch (record.kindOf(operand.fieldId)) {
      case 'day':
        return { kind: 'date', value };
      case 'moment': {
        const day = record.dayOf(value);
        return day === null ? null : { kind: 'date', value: day };
      }
      case 'yesNo':
        return { kind: 'boolean', value: value === 'true' };
      case 'number':
      case 'money': {
        const by = currencyBy.get(operand.fieldId);
        return {
          kind: 'decimal',
          value,
          precision: 38,
          scale: 18,
          currency: by ? text(by) : fixedCurrency(where, operand.fieldId),
          unit: null,
        };
      }
      default:
        return { kind: 'text', value };
    }
  };
  return conditionTruth(where, scalar, record.today) === 'true' ? 'yes' : 'no';
}
