import { z } from 'zod';
import {
  columnsIn,
  editOf,
  FILE_IMPORT_WORDS,
  fileImportDeclarations,
  importIdOf,
  refusalIn,
  typeDesigns,
  type FileImportColumnChoice,
  type FileImportDeclaration,
  type FileImportDesign,
  lineKindsIn,
  pageIdle,
  startingPage,
} from '../../../canonical-model/src/file-import.js';
import {
  ASKED,
  isStep,
  rowStepOf,
  rowStepsOf,
  type RowStep,
} from '../../../canonical-model/src/row-step.js';
import { applyFileImport } from '../apply/declare-file-import.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type whose list rows can fill, once for each step the catalogue
 * offers for its new records; and each page there is, to change or take off. */
export interface FileImportOffer {
  readonly entityId: string;
  readonly label: string;
  /** Its list takes rows now. */
  readonly taken: boolean;
  /** The page this offer is about; absent, it adds one. */
  readonly page?: string;
  /** It takes that page off. */
  readonly off?: true;
  readonly step?: {
    readonly operationId: string;
    readonly label: string;
    /** Named too, where the operation has several. */
    readonly kind?: string;
  };
  readonly columns: readonly {
    readonly column: string;
    readonly label: string;
    readonly is: 'number' | 'date' | 'choice' | 'link' | 'other';
    /** On a line of this kind, where rows are the lines of one record. */
    readonly line?: string;
    /** The choices of a list. */
    readonly options?: readonly {
      readonly optionId: string;
      readonly label: string;
    }[];
  }[];
  /** The kinds of lines its rows may be. */
  readonly lineTypes?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  readonly mayReplace?: true;
  /** What it says now, for the form to show. */
  readonly now?: FileImportDeclaration;
  /** What the engine that is on would write, for a list without a page. */
  readonly starts?: FileImportDesign;
  /** Why the page does nothing now. */
  readonly idle?: string;
}

/** The persisted member. What is left out is not asked: a member from before IMPORT-BOOKS-1 has none. */
export const FileImportPatch = z.strictObject({
  kind: z.literal('declareFileImport'),
  entity: draftId,
  take: z.boolean(),
  /** Which page is changed or taken off; none: a page is added. */
  page: draftId.optional(),
  title: z.string().trim().min(1).max(FILE_IMPORT_WORDS.title).optional(),
  /** Not `button`: other kinds have an object of that name. */
  buttonText: z.string().trim().min(1).max(FILE_IMPORT_WORDS.button).optional(),
  columns: z.array(draftId).max(40).optional(),
  /** The company's own names of columns, and ours of what a step asks for, as
   * they read when this was drafted. */
  labels: z
    .array(
      z.strictObject({
        column: draftId,
        label: z.string().trim().min(1).max(80),
      }),
    )
    .max(40)
    .optional(),
  months: z.array(draftId).max(4).optional(),
  across: draftId.optional(),
  totals: z.array(draftId).max(4).optional(),
  mustTotal: z.literal('yes').optional(),
  same: z.array(draftId).max(4).optional(),
  ifSame: z.enum(['refuse', 'replace']).optional(),
  step: draftId.optional(),
  /** Which step of that operation, where the offer names a kind. */
  stepKind: z
    .string()
    .regex(/^[a-z][A-Za-z]{0,39}$/u)
    .optional(),
  /** Rows that agree in `same` are one record, and each is one line of this. */
  lineType: draftId.optional(),
  /** What every record has, without a column: a text, or a choice by its ID. */
  fixed: z
    .array(
      z.strictObject({
        column: draftId,
        value: z.string().trim().min(1).max(256),
      }),
    )
    .max(12)
    .optional(),
  /** The amount that stands in one of two columns, and the choice that says in
   * which. */
  sideAmount: draftId.optional(),
  side: draftId.optional(),
  /** Links whose missing record is made, with its name alone. */
  makeMissing: z.array(draftId).max(12).optional(),
});

/** What a form or the assistant says: names as lines, “Amount left = Balance”. */
const FileImportDraft = FileImportPatch.omit({
  labels: true,
  fixed: true,
}).extend({
  names: z.string().max(4000).optional(),
  every: z.string().max(2000).optional(),
});

/** What every record has, a line for each: “Kind = Manual”. */
function fixedOf(every: string, offered: FileImportOffer['columns']) {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return every
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const at = line.indexOf('=');
      const [name, value] = [line.slice(0, at), line.slice(at + 1)].map(
        (part) => part.trim(),
      ) as [string, string];
      const found = offered.filter((one) => same(one.label, name));
      const choice = found[0]?.options?.find((one) => same(one.label, value));
      if (
        at < 1 ||
        !value ||
        found.length !== 1 ||
        (found[0]!.options && !choice)
      )
        throw new FileImportDraftError(
          `The line “${line.trim()}” names no column, or no choice of its list. Write the column, “=” and what every record has, for example “Kind = Manual”.`,
        );
      return { column: found[0]!.column, value: choice?.optionId ?? value };
    });
}

/** The names a company gives its columns, a line for each, read against the
 * columns of today. A line that names no column, or none twice, is said back. */
function labelsOf(
  names: string,
  chosen: readonly string[],
  offered: FileImportOffer['columns'],
) {
  const said = new Map<string, string>();
  const refuse = (sentence: string): never => {
    throw new FileImportDraftError(sentence);
  };
  const labels = new Map(offered.map((c) => [c.column, c.label]));
  for (const line of names.split('\n')) {
    if (!line.trim()) continue;
    const at = line.indexOf('=');
    const [from, to] = [line.slice(0, at), line.slice(at + 1)].map((part) =>
      part.trim().replace(/\s+/gu, ' '),
    ) as [string, string];
    const same = chosen.filter(
      (column) => labels.get(column)?.toLowerCase() === from.toLowerCase(),
    );
    if (at < 1 || !to || same.length !== 1)
      refuse(
        `The line “${line.trim()}” names no column. Write the column, “=” and its new name, for example “Amount left = Balance”.`,
      );
    if (to.length > 80 || said.has(same[0]!))
      refuse(
        `The name of “${from}” stands there twice or is longer than 80 characters.`,
      );
    said.set(same[0]!, to);
  }
  return chosen.flatMap((column) => {
    const label =
      said.get(column) ??
      (column.startsWith(ASKED) ? labels.get(column) : undefined);
    return label === undefined ? [] : [{ column, label }];
  });
}
export class FileImportDraftError extends Error {
  readonly code = 'CUSTOMIZE_FILE_IMPORT_INVALID';
}

type Row = Record<string, unknown>;
const kindOf = (choice: FileImportColumnChoice) =>
  /^(?:exactDecimal|money|quantity|integer)FieldType$/u.test(choice.kind)
    ? ('number' as const)
    : choice.kind === 'dateFieldType'
      ? ('date' as const)
      : choice.kind === 'enumFieldType'
        ? ('choice' as const)
        : choice.kind === 'link'
          ? ('link' as const)
          : ('other' as const);

export function fileImportOffers(
  definition: Readonly<Record<string, unknown>>,
): FileImportOffer[] {
  const all = fileImportDeclarations(definition);
  const designs = typeDesigns(definition);
  return ((definition.entities ?? []) as readonly Row[])
    .flatMap((entity): FileImportOffer[] => {
      const entityId = String(entity.entityId);
      const label = String(entity.label);
      const pages = all.filter((one) => one.entityId === entityId);
      const design = designs(entityId);
      const steps = [undefined, ...rowStepsOf(design, entityId)].filter(
        (step) => !refusalIn(design, entityId, step),
      );
      const startsOf = (step: RowStep | undefined) => {
        const starts = startingPage(design, step);
        return starts ? { starts } : {};
      };
      const offer = (
        step: RowStep | undefined,
        now?: FileImportDeclaration,
      ): FileImportOffer => ({
        entityId,
        label,
        taken: pages.length > 0,
        ...(now && { page: importIdOf(now) }),
        ...(step && {
          step: {
            operationId: step.operationId,
            label: step.label,
            ...(step.byKind && { kind: step.kind }),
          },
        }),
        columns: [
          ...columnsIn(design, entityId, step).map((c) => ({
            column: c.column,
            label: c.label,
            is: kindOf(c),
            ...(c.options && { options: c.options }),
          })),
          ...lineKindsIn(design, step).flatMap((kind) =>
            kind.columns.map((c) => ({
              column: c.column,
              label: `${kind.label}: ${c.label}`,
              is: kindOf(c),
              ...(c.options && { options: c.options }),
              line: kind.entityId,
            })),
          ),
        ],
        ...(lineKindsIn(design, step).length && {
          lineTypes: lineKindsIn(design, step).map((kind) => ({
            entityId: kind.entityId,
            label: kind.label,
          })),
        }),
        ...(!step && editOf(design, entityId) && { mayReplace: true }),
        ...(now && { now }),
        // BOOKS-IN-1: a page beside others starts filled in as well, where its
        // step is one of several and no page has it yet.
        ...(!now &&
          (step?.byKind
            ? !pages.some((one) =>
                isStep(step, one.step?.operationId, one.step?.kind),
              )
            : !pages.length) &&
          startsOf(step)),
      });
      return [
        ...steps.map((step) => offer(step)),
        ...pages.flatMap((now): FileImportOffer[] => [
          // A page whose step is gone has nothing to be changed to.
          ...steps
            .filter((step) =>
              step
                ? isStep(step, now.step?.operationId, now.step?.kind)
                : !now.step,
            )
            .map((step) => offer(step, now)),
          {
            entityId,
            label,
            taken: true,
            page: importIdOf(now),
            off: true,
            columns: [],
            now,
            ...idleOf(design, now),
          },
        ]),
      ];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

const idleOf = (design: Row, now: FileImportDeclaration) => {
  const idle = pageIdle(design, now);
  return idle === null ? {} : { idle };
};

const labelIn = (def: Readonly<Row>, id: string) =>
  String(
    ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
      ?.label ?? id,
  );

/** What the company says of its rows, in words. */
function designSentences(
  def: Readonly<Row>,
  one: FileImportDeclaration,
): string[] {
  const type = labelIn(def, one.entityId);
  const design = typeDesigns(def)(one.entityId);
  const step =
    one.step &&
    rowStepOf(design, one.entityId, one.step.operationId, one.step.kind);
  const labels = new Map(
    [
      ...columnsIn(design, one.entityId, step),
      ...(one.lines ? lineKindsIn(design, step) : []).flatMap(
        (kind) => kind.columns,
      ),
    ].map((c) => [c.column, c.label]),
  );
  const optionsOf = (column: string) =>
    [
      ...columnsIn(design, one.entityId, step),
      ...lineKindsIn(design, step).flatMap((kind) => kind.columns),
    ].find((c) => c.column === column)?.options ?? [];
  const own = new Map(one.columns?.map((c) => [c.column, c.label]));
  const name = (column: string) =>
    `“${own.get(column) ?? labels.get(column) ?? column}”`;
  const names = (columns: readonly string[]) => columns.map(name).join(', ');
  return [
    ...(one.title || one.button
      ? [
          `${one.title ? `The page and its link are called “${one.title}”.` : ''}${one.button ? ` Its button reads “${one.button}”.` : ''}`.trim(),
        ]
      : []),
    ...(one.columns
      ? [
          `Its columns, in this order: ${one.columns.map((c) => name(c.column) + (own.get(c.column) ? ` (${labels.get(c.column)!})` : '') + (c.month ? `, which stands for its whole month${step?.turned ? '' : ' and is stored as the first day'}` : '')).join('; ')}.`,
        ]
      : []),
    ...(one.fixed
      ? [
          `Every record it makes has: ${one.fixed.map(({ column, value }) => `${name(column)} ${optionsOf(column).find(({ optionId }) => optionId === value)?.label ?? value}`).join('; ')}.`,
        ]
      : []),
    ...(one.sides
      ? [
          `${name(one.sides.amount)} may stand in one of two columns, ${optionsOf(
            one.sides.side,
          )
            .map(({ label }) => `“${label}”`)
            .join(
              ' and ',
            )}, or in one column where a minus says the second of them.`,
        ]
      : []),
    ...(one.across
      ? [`A row may also have one column for each ${name(one.across)}.`]
      : []),
    ...(one.totals
      ? [
          `${one.totals.some((t) => t.must) ? 'A person has to type' : 'A person may type'} the total of ${names(one.totals.map((t) => t.column))} from the list they copy. Unless the rows add up to it, nothing is saved, and the page says how much is missing.`,
        ]
      : []),
    ...(one.same
      ? [
          `A row with the ${names(one.same.columns)} of a “${type}” that is there ${one.same.then === 'replace' ? `replaces what stands on it: the page shows both values before the yes, and it takes the right to edit a “${type}”. Taking an import back brings the earlier value back, where nobody changed it since` : 'is refused and named'}. The same list again, from a file or pasted, is known by them and brings nothing twice.`,
        ]
      : []),
    ...(one.lines
      ? [
          `Rows that agree in ${names(one.same!.columns)} are one “${type}”, and each of them is one “${labelIn(def, one.lines.entityId)}” of it. It comes in with all its lines or not at all.`,
        ]
      : []),
    ...(one.links
      ? [
          `A name in ${names(one.links.map((l) => l.column))} that no record has becomes a new record with that name, made by the person who brings the rows in, who needs the right to add one. The page says how many before the yes.`,
        ]
      : []),
    ...(step
      ? [
          `Then each record does “${step.label}”, in the step that makes it, or it is not made. ${step.says} It takes that right too; no permission is added.`,
          step.undo
            ? 'Taking an import back undoes that step on each record, by its own button and right; one that cannot be undone any more stays and is named.'
            : 'An import cannot be taken back in one press, because that step has no undo of its own; the page says so.',
        ]
      : []),
  ];
}

/** What the approver reads for each type whose page comes, changes or goes. */
export function fileImportSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = fileImportDeclarations(from);
  const after = fileImportDeclarations(to);
  const at = (
    all: readonly FileImportDeclaration[],
    of: FileImportDeclaration,
  ) => all.find((one) => importIdOf(one) === importIdOf(of));
  return [
    ...after
      .filter((one) => !at(before, one))
      .flatMap((one) => [
        one.step
          ? `The list of “${labelIn(to, one.entityId)}” takes rows from a file or pasted from a spreadsheet: whoever may add one of them by hand, and may do the step below, can ${one.lines ? 'bring in any number of them with one yes, after reading how many there are, what they come to and a few of them as examples' : 'add up to 50 at once, after reading every row'}. Rows that are wrong are not added; they come back as a file with the reason. For amounts the person says the currency, and nothing is converted.`
          : `The list of “${labelIn(to, one.entityId)}” takes a file of records: whoever may add one of them by hand can bring in the rows of an Excel or CSV file, or pasted from a spreadsheet, up to ${one.same || one.across ? '300' : '100'} in one step and more in pieces, after reading what the file holds. Rows that are wrong are not added; they come back as a file with the reason. For amounts the person says the currency, and nothing is converted. Whoever may also archive these records can take an import back in one press: a record that something uses, or that somebody changed since, stays and is named. The page of each record names the file it came from, who brought it in and when. Nothing is posted, issued, signed or sent by it.`,
        ...designSentences(to, one),
      ]),
    ...after.flatMap((one) => {
      const old = at(before, one);
      return old && JSON.stringify(old) !== JSON.stringify(one)
        ? [
            `The list of “${labelIn(to, one.entityId)}” takes its rows in another way from now on. Records that came in before stay as they are.`,
            ...designSentences(to, one),
          ]
        : [];
    }),
    ...before
      .filter((one) => !at(after, one))
      .map(
        ({ entityId }) =>
          `The list of “${labelIn(from, entityId)}” no longer takes a file of records. The records stay; which file they came from stays stored and is no longer shown.`,
      ),
  ];
}

/** BOOKS-START-1: a page as the change that adds it says it, whole. */
export const pageChange = (entity: string, page: FileImportDesign) => ({
  kind: 'declareFileImport' as const,
  entity,
  take: true as const,
  ...(page.title && { title: page.title }),
  ...(page.button && { buttonText: page.button }),
  ...(page.columns && {
    columns: page.columns.map(({ column }) => column),
    labels: page.columns.flatMap(({ column, label }) =>
      label === undefined ? [] : [{ column, label }],
    ),
    months: page.columns.flatMap(({ column, month }) =>
      month ? [column] : [],
    ),
  }),
  ...(page.totals && { totals: page.totals.map(({ column }) => column) }),
  ...(page.same && { same: page.same.columns, ifSame: page.same.then }),
  ...(page.step && {
    step: page.step.operationId,
    ...(page.step.kind && { stepKind: page.step.kind }),
  }),
  ...(page.lines && { lineType: page.lines.entityId }),
  ...(page.fixed && { fixed: page.fixed }),
  ...(page.sides && { sideAmount: page.sides.amount, side: page.sides.side }),
});

const twoWays = ({ options }: FileImportOffer['columns'][number]) =>
  options?.length === 2;
const offerOf = (offer: unknown) => offer as FileImportOffer;
const shownOf = (offer: unknown): FileImportDesign | undefined =>
  offerOf(offer).now ?? offerOf(offer).starts;
const choices = (
  offer: unknown,
  only?: (column: FileImportOffer['columns'][number]) => boolean,
) =>
  offerOf(offer)
    .columns.filter((column) => !only || only(column))
    .map(({ column, label }) => ({ value: column, label }));

/** IMPORT-FILE-1 descriptor: one schema for the form and the drafter. */
export const fileImportKind = defineChangeKind({
  kind: 'declareFileImport',
  upgrade: true,
  takenOff: {
    // The totals of the file have to agree, or no row comes in twice.
    holds: ({ mustTotal, same }) =>
      mustTotal || same?.length ? ['check'] : 'nothing',
  },
  refusal: {
    code: 'CUSTOMIZE_FILE_IMPORT_INVALID',
    repairable: true,
    rules: [
      'declareFileImport names a listed record type; take true lets its list take a file of records or pasted rows, take false (alone) takes that off. Lines, and types whose records are issued, signed, posted or counted, are listed only with a `step`, and then need it. Columns come from the offer with the same step. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'fileImportOffers', offers: fileImportOffers },
  apply: (authored, patch) => applyFileImport(authored, patch),
  drafter: {
    input: FileImportDraft,
    toMembers: ({ req, local }) => {
      // What a form leaves empty is not said.
      const {
        names = '',
        every = '',
        ...said
      } = Object.fromEntries(
        Object.entries(req).filter(
          ([, value]) =>
            value !== undefined &&
            value !== '' &&
            !(Array.isArray(value) && !value.length),
        ),
      ) as unknown as z.infer<typeof FileImportDraft>;
      if (!said.take) return [said];
      const offer = (
        (local().fileImportOffers ?? []) as readonly FileImportOffer[]
      ).find(
        (one) =>
          one.entityId === said.entity &&
          !one.off &&
          one.page === said.page &&
          one.step?.operationId === said.step &&
          one.step?.kind === said.stepKind,
      );
      if (!offer && said.step)
        throw new FileImportDraftError(
          'Choose a step this record type offers for a new record.',
        );
      if (!offer && (names.trim() || every.trim()))
        throw new FileImportDraftError(
          'The columns can be named once the record type takes rows: add it first, or leave the names out.',
        );
      const labels = labelsOf(names, said.columns ?? [], offer?.columns ?? []);
      const fixed = fixedOf(every, offer?.columns ?? []);
      return [
        {
          ...said,
          ...(labels.length && { labels }),
          ...(fixed.length && { fixed }),
        },
      ];
    },
    guidance:
      'Use declareFileImport when many records of one type come from a spreadsheet, a CSV file or pasting. For example an old customer list, a parts list, the rows of a budget, what customers still owe. The list of the type then has “Import from a file”, or the `title` given. Whoever may add one record by hand may use it. Take false takes the page off. Optional, only when asked for: buttonText (the text of its button); columns (listed column IDs in the order people copy them) and names (one line for each other name, “Listed label = New name”); months (date columns that stand for a month); across (a months column or a choice: one column for each); totals (number columns whose sum a person types; mustTotal yes: always); same (columns that make a row the same as a record that is there) with ifSame refuse or replace; step (the operationId of a listed step, run on every record made; with stepKind where the listed step has a kind); lineType (a listed lineTypes entityId: rows that agree in `same` are one record, each row one line of it, columns with that `line`; a step then runs on the record with its lines); every (lines “Column = value” every record has); sideAmount with side (a number and a choice of two: Debit and Credit as two columns); makeMissing (link columns whose missing record may be made). A type may have several pages, each with a title of its own; `page` names a listed one to change (all of it is said anew) or, with take false, to take off. A step that posts always needs same. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareFileImport',
        entity: 'northstar.app:entity.custom_example',
        take: true,
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Records from a file: “${label}”` : 'Records from a file',
    fields: [
      {
        name: 'title',
        label: 'Name of the link and the page (empty: Import from a file)',
        control: 'text',
        maxLength: FILE_IMPORT_WORDS.title,
        shown: (offer) => !offerOf(offer).off,
        // Two pages of one list need two names.
        now: (offer) => shownOf(offer)?.title ?? '',
      },
      {
        name: 'buttonText',
        label: 'Text of the button that saves the rows',
        control: 'text',
        maxLength: FILE_IMPORT_WORDS.button,
        shown: (offer) => !offerOf(offer).off,
        now: (offer) => shownOf(offer)?.button ?? '',
      },
      {
        name: 'columns',
        label: 'Columns, in the order people copy them (empty: all fields)',
        control: 'ordered',
        places: 12,
        options: (offer) => choices(offer),
        chosen: (offer) =>
          shownOf(offer)?.columns?.map(({ column }) => column) ?? [],
      },
      {
        name: 'names',
        label:
          'Other names for columns, one on each line, for example: Amount left = Balance',
        control: 'textarea',
        maxLength: 4000,
        shown: (offer) => !offerOf(offer).off,
        now: (offer) => {
          const { columns } = offerOf(offer);
          const now = shownOf(offer);
          return (now?.columns ?? [])
            .flatMap(({ column, label }) =>
              label
                ? [
                    `${columns.find((c) => c.column === column)?.label ?? column} = ${label}`,
                  ]
                : [],
            )
            .join('\n');
        },
      },
      {
        name: 'months',
        label: 'Dates that stand for a whole month',
        control: 'checkboxes',
        options: (offer) => choices(offer, ({ is }) => is === 'date'),
        chosen: (offer) =>
          shownOf(offer)?.columns?.flatMap(({ column, month }) =>
            month ? [column] : [],
          ) ?? [],
      },
      {
        name: 'across',
        label: 'One column for each month or choice of',
        control: 'select',
        options: (offer) =>
          choices(offer, ({ is }) => is === 'date' || is === 'choice'),
        now: (offer) => shownOf(offer)?.across ?? '',
      },
      {
        name: 'totals',
        label: 'Ask for the total of',
        control: 'checkboxes',
        options: (offer) => choices(offer, ({ is }) => is === 'number'),
        chosen: (offer) =>
          shownOf(offer)?.totals?.map(({ column }) => column) ?? [],
      },
      {
        name: 'mustTotal',
        label: 'The total',
        control: 'select',
        options: (offer) =>
          choices(offer, ({ is }) => is === 'number').length
            ? [{ value: 'yes', label: 'has to be typed every time' }]
            : [],
        now: (offer) =>
          shownOf(offer)?.totals?.some(({ must }) => must) ? 'yes' : '',
      },
      {
        name: 'same',
        label: 'A row is the same as a record that is there when these agree',
        control: 'checkboxes',
        options: (offer) => choices(offer),
        chosen: (offer) => shownOf(offer)?.same?.columns ?? [],
      },
      {
        name: 'ifSame',
        label: 'Then the row',
        control: 'select',
        options: (offer) =>
          offerOf(offer).off
            ? []
            : [
                { value: 'refuse', label: 'is refused' },
                ...(offerOf(offer).mayReplace
                  ? [
                      {
                        value: 'replace',
                        label: 'replaces what stands on the record',
                      },
                    ]
                  : []),
              ],
        now: (offer) => shownOf(offer)?.same?.then ?? '',
      },
      {
        name: 'lineType',
        label: 'Rows that are the same are one record, and each of them is one',
        control: 'select',
        options: (offer) =>
          (offerOf(offer).lineTypes ?? []).map(({ entityId, label }) => ({
            value: entityId,
            label,
          })),
        now: (offer) => shownOf(offer)?.lines?.entityId ?? '',
      },
      {
        name: 'every',
        label:
          'What every record has, one on each line, for example: Kind = Manual',
        control: 'textarea',
        maxLength: 2000,
        shown: (offer) => !offerOf(offer).off,
        now: (offer) =>
          (shownOf(offer)?.fixed ?? [])
            .map(({ column, value }) => {
              const found = offerOf(offer).columns.find(
                (one) => one.column === column,
              );
              return `${found?.label ?? column} = ${found?.options?.find(({ optionId }) => optionId === value)?.label ?? value}`;
            })
            .join('\n'),
      },
      {
        name: 'sideAmount',
        label: 'An amount that stands in one of two columns',
        control: 'select',
        options: (offer) =>
          offerOf(offer).columns.some(twoWays)
            ? choices(offer, ({ is }) => is === 'number')
            : [],
        now: (offer) => shownOf(offer)?.sides?.amount ?? '',
      },
      {
        name: 'side',
        label: 'The two columns are the choices of',
        control: 'select',
        options: (offer) => choices(offer, twoWays),
        now: (offer) => shownOf(offer)?.sides?.side ?? '',
      },
      {
        name: 'makeMissing',
        label: 'Add the record when no record has the name in',
        control: 'checkboxes',
        options: (offer) =>
          offerOf(offer).step ? [] : choices(offer, ({ is }) => is === 'link'),
        chosen: (offer) =>
          shownOf(offer)?.links?.map(({ column }) => column) ?? [],
      },
    ],
    offerInput: (offer) => {
      const { entityId, off, page, step } = offerOf(offer);
      return {
        entity: entityId,
        take: !off,
        ...(page && { page }),
        ...(step && {
          step: step.operationId,
          ...(step.kind && { stepKind: step.kind }),
        }),
      };
    },
    offerLabel: (offer) => {
      const { label, off, taken, step, page, now, idle } = offerOf(offer);
      const does = step ? `, and each does “${step.label}”` : '';
      const which = now?.title ? ` (“${now.title}”)` : '';
      return off
        ? `${label}: its list no longer takes a file${which}${idle ? ' · it does nothing now' : ''}`
        : page
          ? `${label}: change how its list takes a file${which}${does}`
          : `${label}: ${taken ? 'another page for rows from a file' : 'its list takes a file of records'}${does}`;
    },
    listed: true,
  },
});
