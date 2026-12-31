import { z } from 'zod';

import {
  filePlaces,
  fileRoutes,
  fitsInto,
  type FilePlace,
} from '../../canonical-model/src/created-files.js';
import {
  DOCGEN_FILE_PLACES,
  type DocumentGenerationDeclaration,
  type DocumentGenerationFilePlace,
} from '../../canonical-model/src/document-generation-schema.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';

/**
 * OUTSIDE-1-A6: which files a button that is there already takes along to what
 * it makes. The button, what it makes and who may press it stay as they are.
 */
const id = z.string().min(1).max(180);
const place = z.strictObject({ field: id, kind: id.optional() });
type Place = z.infer<typeof place>;
export const ButtonFiles = z.strictObject({
  button: id,
  /** Each listed place whose files go, and where to; none takes it off. */
  files: z
    .array(z.strictObject({ from: place, to: place }))
    .max(DOCGEN_FILE_PLACES),
  /** What a press does when a file does not go. */
  whenLeft: z.enum(['stop', 'goOn']).optional(),
});

/** A place in one word, for a form and for finding it again. */
export const placeKey = (one: Place) =>
  one.kind ? `${one.field} ${one.kind}` : one.field;
interface OfferedPlace extends Place {
  readonly label: string;
  /** The record type it is on: a file goes into one place of each. */
  readonly on: string;
}
export interface FileButton {
  readonly button: string;
  readonly source: string;
  readonly label: string;
  readonly description: string;
  /** Places files may go from, each with those that take all of them. */
  readonly places: readonly (OfferedPlace & {
    readonly into: readonly OfferedPlace[];
    /** Where they go now, as `placeKey` says it. */
    readonly now?: readonly string[];
  })[];
  readonly whenLeft: 'stop' | 'goOn';
}

const placeOf = ({
  fieldId,
  categoryId,
}: DocumentGenerationFilePlace): Place => ({
  field: fieldId,
  ...(categoryId && { kind: categoryId }),
});
const keyOf = (one: DocumentGenerationFilePlace) => placeKey(placeOf(one));

type Row = Readonly<Record<string, unknown>>;
type Design = {
  readonly entities?: readonly Row[];
  readonly documentGenerations?: readonly DocumentGenerationDeclaration[];
} | null;
const typeLabel = (design: Design, entityId: string) =>
  String(
    design?.entities?.find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const named = (design: Design, one: FilePlace): OfferedPlace => ({
  ...placeOf(one),
  label: `${one.label} of ${typeLabel(design, one.entityId)}`,
  on: one.entityId,
});

export function fileButtons(source: unknown): FileButton[] {
  const design = source as Design;
  return (design?.documentGenerations ?? []).flatMap((one) => {
    const { target } = one;
    if (target.kind !== 'create') return [];
    const places = fileRoutes(design, one).flatMap(({ from, to }) => {
      const into = filePlaces(design, to);
      return filePlaces(design, [from]).flatMap((place) => {
        const takes = into.filter((there) => fitsInto(place, there));
        const now = (target.files?.places ?? []).flatMap((pair) =>
          keyOf(pair.from) === keyOf(place) ? [keyOf(pair.to)] : [],
        );
        return takes.length
          ? [
              {
                ...named(design, place),
                into: takes.map((there) => named(design, there)),
                ...(now.length && { now }),
              },
            ]
          : [];
      });
    });
    return places.length
      ? [
          {
            button: one.operationId,
            source: one.sourceEntityId,
            label: one.label,
            description: `${typeLabel(design, one.sourceEntityId)} · ${one.label}`,
            places,
            whenLeft: target.files?.whenLeft ?? 'stop',
          },
        ]
      : [];
  });
}

export function draftButtonFiles(
  buttons: readonly FileButton[],
  { button, files, whenLeft }: z.infer<typeof ButtonFiles>,
): DeclareDocumentGeneration {
  const found = buttons.find((one) => one.button === button);
  if (!found) throw new Error('Choose a listed button.');
  for (const { from, to } of files) {
    const offered = found.places.find(
      (one) => placeKey(one) === placeKey(from),
    );
    if (!offered)
      throw new Error(
        `Choose a listed place for files of “${found.label}”: ${found.places.map((one) => one.label).join(', ')}.`,
      );
    if (!offered.into.some((one) => placeKey(one) === placeKey(to)))
      throw new Error(
        `Choose where the files of ${offered.label} go: ${offered.into.map((one) => one.label).join(', ')}.`,
      );
  }
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: found.label,
    source: found.source,
    target: { kind: 'files', button, files, whenLeft: whenLeft ?? 'stop' },
  });
}

/** What the approver reads of the files a button takes along. */
export function buttonFilesSentence(
  design: unknown,
  { label, target }: DocumentGenerationDeclaration,
): string {
  const files = target.kind === 'create' ? target.files : undefined;
  if (!files)
    return `“${label}” takes no files along any more. Files it linked before stay where they are.`;
  const rows = design as Design & { readonly documentFields?: readonly Row[] };
  const known = filePlaces(
    design,
    (rows.documentFields ?? []).map((one) => String(one.entityId)),
  );
  const said = (one: DocumentGenerationFilePlace) => {
    const place = known.find((there) => keyOf(there) === keyOf(one));
    return place
      ? `“${place.label}” of “${typeLabel(rows, place.entityId)}”`
      : `“${one.fieldId}”`;
  };
  return (
    `“${label}” takes files along: ${files.places.map(({ from, to }) => `${said(from)} into ${said(to)}`).join(', ')}. ` +
    'Each becomes a file of the new record too, by a link of its own to the same checked file: taken off one of the two, it stays on the other. Who may open files there can then open it, and a page for people outside that shows that place shows it too. ' +
    'Only a file goes that the person who presses may open and may add there. One they may not, one that the new place does not take, one that was taken off, and one that is not checked yet or did not pass the check stay behind, and the press says how many, without a name. ' +
    (files.whenLeft === 'stop'
      ? 'When one stays behind, nothing is made; but one that was taken off or did not pass the check never stops the press.'
      : 'When one stays behind, the record is made without it.')
  );
}
/** Nothing, where a change leaves the files of a button as they were. */
export const changedFilesSentences = (
  design: unknown,
  before: DocumentGenerationDeclaration | undefined,
  after: DocumentGenerationDeclaration,
): string[] => {
  const files = (one?: DocumentGenerationDeclaration) =>
    JSON.stringify((one?.target as { files?: unknown } | undefined)?.files);
  return files(before) === files(after)
    ? []
    : [buttonFilesSentence(design, after)];
};
