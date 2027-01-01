import { pinnedRecordReadQuery } from './record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import type { SemanticQueryGateway } from './semantic-query-gateway.js';

/**
 * A creation receipt can name the record it made. Opening that exact record
 * tells the person the same thing. Any other message must be read first.
 */
export function creationNotes(
  recordId: string,
  name: string,
  more: readonly string[],
) {
  return {
    notes: [name, ...more],
    ...(more.length === 0 && { onlyNamesRecord: recordId }),
  };
}

/** Count no legacy, mixed, or permission-dependent note as a receipt alone. */
export function onlyNamesRecord(
  result: Readonly<Record<string, ImmutableJsonValue>>,
): string | undefined {
  const { notes, onlyNamesRecord: id } = result;
  return typeof id === 'string' &&
    id !== '' &&
    Array.isArray(notes) &&
    notes.length === 1 &&
    typeof notes[0] === 'string' &&
    result.noteReads === undefined &&
    !result.takenBack &&
    result.drafted !== 0
    ? id
    : undefined;
}

/**
 * PRICED-SUPPLY-1: what a press says about records other than the one it was
 * pressed on (a line it left out, a time entry without a price). A sentence
 * that names a record, a person or an amount is only for somebody who may
 * read the record types it is about; anybody else gets the plain one, which
 * names none. The engine asks when it writes the sentence, and every place
 * that shows a stored one asks again (`readablePressNotes`): a right can be
 * taken away in between.
 */
export interface PressSentence {
  readonly text: string;
  /** The same outcome without a name or an amount. */
  readonly plain: string;
  /**
   * The record types `text` tells about; or the ID of a read, when what it
   * tells is behind a right of its own (the time clocked on a record).
   */
  readonly about: readonly string[];
}

/** Whether the person may read each record type, in the company asked about. */
export async function readableRecordTypes(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  company: string | null,
  recordTypes: Iterable<string>,
): Promise<ReadonlySet<string>> {
  const readable = new Set<string>();
  for (const recordType of new Set(recordTypes)) {
    // Asked without reading: no record and no denial is written. An answer
    // that cannot be had is a no.
    const queryId = recordType.includes(':query.')
      ? recordType
      : pinnedRecordReadQuery(view, recordType)?.queryId;
    const answer =
      queryId &&
      (await queries
        .previewEligibility(view, queryId, company)
        .catch(() => 'ineligible' as const));
    if (answer === 'eligible') readable.add(recordType);
  }
  return readable;
}

/** The sentences as this person may read them; equal plain ones are said once. */
export function sayFor(
  sentences: readonly PressSentence[],
  readable: ReadonlySet<string>,
): readonly PressSentence[] {
  const plain = new Set<string>();
  return sentences.flatMap((sentence) => {
    if (sentence.about.every((type) => readable.has(type))) return [sentence];
    if (plain.has(sentence.plain)) return [];
    plain.add(sentence.plain);
    return [{ text: sentence.plain, plain: sentence.plain, about: [] }];
  });
}

/** The stored form: the sentences, and beside each what it takes to read it. */
export const storedPressNotes = (sentences: readonly PressSentence[]) => ({
  notes: sentences.map(({ text }) => text),
  noteReads: sentences.map(({ plain, about }) => ({ plain, about })),
});

/** What stands for a stored note that does not say what it is about. */
const UNKNOWN =
  'This press left a note about a record you may not be able to read. Ask someone who may read this record to check its draft.';

/**
 * A press's stored result with its notes as this person may read them now. A
 * result without notes is returned as it is; `aboutUnknown` are the record
 * types a note stored before `noteReads` existed may tell about.
 */
export async function readablePressNotes(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  company: string | null,
  result: ImmutableJsonValue | undefined,
  aboutUnknown: readonly string[] = [],
): Promise<ImmutableJsonValue | undefined> {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return result;
  const { notes, noteReads } = result as Readonly<
    Record<string, ImmutableJsonValue>
  >;
  if (!Array.isArray(notes) || !notes.length) return result;
  if (noteReads === undefined && !aboutUnknown.length) return result;
  const reads = (Array.isArray(noteReads) ? noteReads : []) as readonly {
    readonly plain?: string;
    readonly about?: readonly string[];
  }[];
  const sentences = notes
    .filter((note): note is string => typeof note === 'string')
    .map((text, at) => ({
      text,
      plain: reads[at]?.plain ?? UNKNOWN,
      about: reads[at]?.about ?? aboutUnknown,
    }));
  const readable = await readableRecordTypes(
    view,
    queries,
    company,
    sentences.flatMap(({ about }) => about),
  );
  return { ...result, ...storedPressNotes(sayFor(sentences, readable)) };
}
