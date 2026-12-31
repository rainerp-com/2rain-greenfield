import { z } from 'zod';

import { SOURCE_FORMS } from './source-forms.js';

/**
 * PAGES-1: the one list of what can stand on a page a company makes, for its
 * own people and for people outside. Each kind says for whom it may be used;
 * a page takes the kinds of its readers and refuses every other one. A part is
 * no right: what it shows is asked when somebody looks. This file reads only the
 * forms rows can have, which read nothing: `schemas.ts` reads it.
 *
 * The outside door signs a digest of the stored `words`, `page` and `records`:
 * nothing here may add to them, fill something in or trim more than it does.
 */
export const PAGE_READERS = ['staff', 'everyone', 'customer'] as const;
export type PageReader = (typeof PAGE_READERS)[number];
export const MAX_PAGE_WORDS = 4_000;
export const RECORD_LAYOUTS = ['cards', 'table'] as const;
export type RecordLayout = (typeof RECORD_LAYOUTS)[number];

/** One answer of a question, and the highest number a company may let be asked. */
export const MAX_ANSWER_WORDS = 120;
export const MOST_TO_ASK = 999;

const OUTSIDE = ['everyone', 'customer'] as const;
export const PAGE_PART_READERS = Object.freeze({
  words: PAGE_READERS,
  page: PAGE_READERS,
  card: ['staff'],
  list: ['staff'],
  report: ['staff'],
  create: ['staff'],
  known: ['staff'],
  /** OUTSIDE-1-B1: for people outside only through a door of its own. */
  try: ['staff'],
  /** Stored only: see its schema. */
  late: ['staff'],
  records: OUTSIDE,
  // OUTSIDE-1-C6: of a form of “Ask outside”. Who is signed in as a customer
  // asks by pages of their own one day, so these stand before everyone alone.
  form: ['everyone'],
  dates: ['everyone'],
  basket: ['everyone'],
} as const satisfies Record<string, readonly PageReader[]>);
export type PagePartKind = keyof typeof PAGE_PART_READERS;

export const pagePartIsFor = (kind: PagePartKind, reader: PageReader) =>
  (PAGE_PART_READERS[kind] as readonly PageReader[]).includes(reader);

/** Every kind once, by its fields. */
export const pagePartSchemas = (id: z.ZodType<string>) => ({
  /** Plain words: "# " begins a heading, "- " a line of a list. */
  words: z.strictObject({
    kind: z.literal('words'),
    text: z.string().trim().min(1).max(MAX_PAGE_WORDS),
  }),
  /** A button to another page for the same readers. */
  page: z.strictObject({ kind: z.literal('page'), pageId: id }),
  /** How many records a list, or one saved view of it, holds, or their sum. */
  card: z.strictObject({
    kind: z.literal('card'),
    surface: id,
    view: id.optional(),
    sumField: id.optional(),
  }),
  /** A list, or one saved view of it. */
  list: z.strictObject({
    kind: z.literal('list'),
    surface: id,
    view: id.optional(),
  }),
  report: z.strictObject({ kind: z.literal('report'), surface: id }),
  /** The empty form of a record type. */
  create: z.strictObject({ kind: z.literal('create'), surface: id }),
  /** CHAT-BLOCK-1: the rows of a source by their form: a talk, what runs and
   * where it stands, or tasks to tick off. The same entry as in a part of a
   * record page; only of a source that needs no record. */
  known: z.strictObject({
    kind: z.literal('known'),
    source: id,
    show: z.enum(SOURCE_FORMS),
  }),
  /**
   * OUTSIDE-1-B1, “Try it”: a question of the catalogue (`engineQuestions`)
   * about what nobody saved, answered in three sentences of the company. `most`
   * is the highest number that may be asked of one thing: above it nobody is
   * told more than `unsure`.
   */
  try: z.strictObject({
    kind: z.literal('try'),
    question: id,
    title: z.string().trim().min(1).max(80).optional(),
    says: z.strictObject({
      yes: z.string().trim().min(1).max(MAX_ANSWER_WORDS),
      no: z.string().trim().min(1).max(MAX_ANSWER_WORDS),
      unsure: z.string().trim().min(1).max(MAX_ANSWER_WORDS),
    }),
    most: z.int().min(1).max(MOST_TO_ASK),
  }),
  /** The older spelling of a card of the list “Late”, kept on first pages as
   * companies stored it. It is offered to nobody and stands on no other page. */
  late: z.strictObject({ kind: z.literal('late') }),
  /** The records of one view of “Show outside”. */
  records: z.strictObject({
    kind: z.literal('records'),
    viewId: id,
    as: z.enum(RECORD_LAYOUTS),
  }),
  /** A form of “Ask outside”, whole. */
  form: z.strictObject({ kind: z.literal('form'), formId: id }),
  /** Its two dates alone, so that they are chosen where things are looked at. */
  dates: z.strictObject({ kind: z.literal('dates'), formId: id }),
  /** Its lines that were kept and not sent yet. */
  basket: z.strictObject({ kind: z.literal('basket'), formId: id }),
});

/** What may stand on a page of our own people. */
export const staffPartSchema = (id: z.ZodType<string>) => {
  const {
    words,
    page,
    card,
    list,
    report,
    create,
    known,
    try: asks,
  } = pagePartSchemas(id);
  return z.discriminatedUnion('kind', [
    words,
    page,
    card,
    list,
    report,
    create,
    known,
    asks,
  ]);
};
/** What may stand on a page for people outside the company. */
export const outsidePartSchema = (id: z.ZodType<string>) => {
  const { words, page, records, form, dates, basket } = pagePartSchemas(id);
  return z.discriminatedUnion('kind', [
    words,
    records,
    page,
    form,
    dates,
    basket,
  ]);
};
export type StaffPagePart = z.infer<ReturnType<typeof staffPartSchema>>;
/** The part “Try it”. */
export type TryPart = Extract<StaffPagePart, { kind: 'try' }>;
export type OutsidePagePart = z.infer<ReturnType<typeof outsidePartSchema>>;
export type PagePart =
  StaffPagePart | OutsidePagePart | { readonly kind: 'late' };
/** A part that is chosen from a list; words are written, and so is what a
 * question is answered with. */
export type ListedPagePart = Exclude<PagePart, { kind: 'words' | 'try' }>;

/** One spelling of a part: what a form and the assistant choose it by, and
 * what the outside door signs. It never changes. */
export function pagePartKey(one: ListedPagePart | TryPart): string {
  if (one.kind === 'try') return `try ${one.question}`;
  if (one.kind === 'late') return one.kind;
  if (one.kind === 'page') return `page ${one.pageId}`;
  if (one.kind === 'known') return `known ${one.source} as ${one.show}`;
  if (one.kind === 'records') return `${one.as} ${one.viewId}`;
  if (one.kind === 'form' || one.kind === 'dates' || one.kind === 'basket')
    return `${one.kind} ${one.formId}`;
  return [
    one.kind,
    one.surface,
    ...('view' in one && one.view ? [`view=${one.view}`] : []),
    ...('sumField' in one && one.sumField ? [`sum=${one.sumField}`] : []),
  ].join(' ');
}

/** A listed part stands on a page once; words may be said again. */
export const partsStandOnce = (parts: readonly PagePart[]): boolean => {
  const keys = parts.flatMap((one) =>
    one.kind === 'words' ? [] : [pagePartKey(one)],
  );
  return new Set(keys).size === keys.length;
};
