import { z } from 'zod';

/**
 * RECORD-PARTS-1: "What the system knows", a part of a record page that an
 * engine fills and the company names, narrows, places and takes off. It is a
 * member of the page's own layout (`layout.ts`) beside the sections of fields.
 *
 * A part names entries of the shared catalogue `engine-sources.ts` by their ID
 * and nothing else: no part knows an engine and no engine knows a part. What
 * an engine answers for one record is a `RecordPartAnswer`; the page draws any
 * of them the same way.
 */
const id = z.string().min(1).max(512);
const words = z.string().trim().min(1).max(240);
export const PART_ID = /^part\/[0-9a-f-]{36}$/u;
export const MAX_PARTS = 40;
export const PartShowSchema = z.enum(['sentence', 'table', 'figures']);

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
});
export const RecordPartSchema = z.strictObject({
  id: z.string().regex(PART_ID),
  label: z.strictObject({ schemaVersion: z.literal('v6'), text: words }),
  entries: z.array(RecordPartEntrySchema).min(1).max(24),
  /** Only while the record is in one of these stages; always when absent. */
  stages: z.array(id).min(1).max(64).optional(),
});
export type RecordPartEntry = z.infer<typeof RecordPartEntrySchema>;
export type RecordPart = z.infer<typeof RecordPartSchema>;

/** The parts of one layout; absent until its company arranges one. From then
 * on the page shows these and no other: nothing comes to it by itself. */
export interface ArrangedParts {
  readonly parts?: readonly RecordPart[] | undefined;
}
/**
 * What a record page still draws by hand, as members a company places its
 * parts around. They have no other place in a layout, and only in one that
 * holds parts.
 */
export const HAND_MADE_MEMBERS = [
  { id: 'page/notices', label: 'Notices with a button of their own' },
  { id: 'page/files', label: 'Pictures, files and inquiries' },
] as const;
export const [NOTICES_MEMBER, FILES_MEMBER] = HAND_MADE_MEMBERS.map(
  ({ id: member }) => member,
) as [string, string];
export const sourcesOf = (
  parts: readonly { readonly entries: readonly RecordPartEntry[] }[],
) =>
  new Set(parts.flatMap(({ entries }) => entries.map(({ source }) => source)));

/** Whether a stored layout holds parts; only a reader that knows them serves it. */
export const holdsParts = (surfaces: readonly object[]) =>
  surfaces.some((surface) =>
    (
      surface as { layouts?: readonly { readonly body: ArrangedParts }[] }
    ).layouts?.some(({ body }) => body.parts),
  );

// ---- What an engine answers for one record ----

export interface PartCell {
  readonly text: string;
  /** The value itself where the words say it another way: a day as
   * `YYYY-MM-DD`, an exact number, a moment. */
  readonly value?: string;
  /** The record it names, where this person may open it. */
  readonly record?: { readonly entityId: string; readonly recordId: string };
}
/** A way on from a part: it opens a page and does nothing by itself. */
export interface PartWay {
  readonly label: string;
  /** Said before the first way of a group. */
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
    | 'thisPage'
    /** A page of the app that is no page of a type, by its own address. */
    | { readonly address: Readonly<Record<string, string>> };
  /** What the way is about, for who hears the page instead of seeing it. */
  readonly about?: string;
  readonly with?: Readonly<Record<string, string>>;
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
    readonly ways?: readonly PartWay[];
  }[];
  /** What the engine calls it this time ("3 lines have no item yet"): the
   * title of a default part. A part the company placed keeps its own. */
  readonly title?: string;
  /** What the rows are, for a table. */
  readonly caption?: string;
  /** Said whatever columns are shown: what is left out, what is not told. */
  readonly say: readonly string[];
  readonly ways?: readonly PartWay[];
}

export const PART_STATE_WORDS = {
  withheld: 'Not shown to you.',
  unread: 'This could not be read just now. Open the page again.',
} as const;
export const CELL_NOT_SHOWN: PartCell = { text: 'Not shown to you' };

/** Whether a part shows for a record that holds these values. A stage's ID is
 * the value of the record's own stage field, whatever that field is called. */
export const partShows = (
  { stages }: Pick<RecordPart, 'stages'>,
  values: Readonly<Record<string, unknown>>,
): boolean =>
  stages === undefined ||
  Object.values(values).some((value) => stages.some((one) => one === value));
