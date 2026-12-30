import { z } from 'zod';

/**
 * Query-catalog reader rung for a catalog that declares any read-model
 * dependency `required: false`. A reader below it parses read models strictly,
 * so it must refuse such a catalog by name before decoding it (ADR-0085).
 * Rungs on this capability: 2 read models, 3 list sums, 4 calculated displays,
 * 5 booking owner usage, 6 optional read-model dependencies. Allocate from origin/main at integration.
 */
export const OPTIONAL_DEPENDENCY_QUERY_READER = 6;

/**
 * Whether any query in a normalized definition or a query-catalog payload
 * declares a read-model dependency `required: false`. Reads raw JSON so a
 * reader can decide the floor before it trusts the payload's shape.
 */
export function declaresOptionalReadModelDependency(queries: unknown): boolean {
  if (!Array.isArray(queries)) return false;
  return queries.some((query) => {
    const readModel =
      query && typeof query === 'object'
        ? (query as { readModel?: unknown }).readModel
        : undefined;
    const dependencies =
      readModel && typeof readModel === 'object'
        ? (readModel as { queries?: unknown }).queries
        : undefined;
    return (
      !!dependencies &&
      typeof dependencies === 'object' &&
      Object.values(dependencies).some(
        (dependency) =>
          !!dependency &&
          typeof dependency === 'object' &&
          (dependency as { required?: unknown }).required === false,
      )
    );
  });
}

/** A company Record may open a bounded tabular inquiry anchored to its exact get. */
export const RECORD_INQUIRY_QUERY_READER = 14;
export function hasRecordInquiries(source: unknown): boolean {
  if (
    !source ||
    typeof source !== 'object' ||
    !('queries' in source) ||
    !Array.isArray(source.queries)
  )
    return false;
  return source.queries.some(
    (query: { readModel?: { queries?: Record<string, unknown> } } | null) =>
      !!query?.readModel?.queries?.inquiryOwner,
  );
}

const drill = z.object({
  column: z.int().nonnegative(),
  queryId: z.string(),
  parameters: z.record(z.string(), z.string()),
});
const table = z.object({
  /** On a narrow screen each row reads as names and values, not cut off. */
  pairs: z.literal(true).exactOptional(),
  /** LEDGER-FILE-1: its rows go on where the report has a next page. */
  paged: z.literal(true).exactOptional(),
  /** BOOKS-READ-1: for a reader without the page: which columns hold amounts,
   * which one says their currency (or the one they are all in), and which one
   * names the record behind. */
  figures: z
    .object({
      columns: z.array(z.int().nonnegative()),
      currency: z.union([z.int().nonnegative(), z.string()]),
      record: z.int().nonnegative().exactOptional(),
    })
    .exactOptional(),
  label: z.string(),
  columns: z.array(z.string()),
  rows: z.array(
    z.object({
      cells: z.array(z.string()),
      drill: drill.exactOptional(),
      /** Where more than one cell of a row opens what is behind it. */
      drills: z.array(drill).exactOptional(),
    }),
  ),
});
export const RecordInquirySchema = z.object({
  title: z.string(),
  inputs: z.array(
    z.object({
      name: z.string(),
      label: z.string(),
      type: z.enum(['date', 'text', 'checkbox']),
      value: z.string(),
      /** NEW-YEAR-1: why what was typed here is not taken. */
      refused: z.string().exactOptional(),
    }),
  ),
  notes: z.array(z.string()),
  tables: z.array(table),
  next: z.string().nullable(),
  /** SHOP-RESULT-1B: other ways to look at the same inquiry. */
  links: z
    .array(
      z.object({
        label: z.string(),
        parameters: z.record(z.string(), z.string()),
      }),
    )
    .exactOptional(),
  /** BOOKS-READ-1: the lists whose records it calls by name, by their queries:
   * who may not read them is not told what it said. */
  namesOf: z.array(z.string()).exactOptional(),
  /** What the form carries along unseen when it is run again. */
  keep: z.record(z.string(), z.string()).exactOptional(),
});
export type RecordInquiry = z.infer<typeof RecordInquirySchema>;
