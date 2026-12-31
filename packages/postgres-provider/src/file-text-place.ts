/**
 * FILE-SEARCH-1: the files of records, as one place of the search over
 * everything (`search-places.ts`). It answers with the record a file is on, and
 * "Found in" says the file, the page and the words around the hit.
 *
 * Which files this person may open the database asks (`platform.file_text_find`,
 * 0485), before it counts; whether they may see the record itself, the search
 * asks of the list of its type. No type is named here.
 */
import { ruleByActor } from '@north-star/runtime';

import { FIND_PROVIDER, FITS } from '../../canonical-model/src/find-source.js';
import {
  askedWords,
  codesOnly,
  findInPiece,
  type FileTextHit,
} from '../../runtime/src/file-text-find.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { EnginePrepareAsk } from './engine-source-reads.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  registerFindPlace,
  type FindPlace,
  type FoundAt,
  type FoundByPlace,
} from './search-places.js';

/** Files told of one search. */
const TOLD = 100;
/** Files asked for where a person sees only their own records of a type: the
 * list takes away the rest, and nothing is said of more. */
const ASKED_OF_OWN = 1_000;

interface Row {
  readonly entity_id: string;
  readonly record_id: string;
  readonly file_name: string;
  readonly page: number | null;
  readonly sheet: string | null;
  readonly heading: string | null;
  readonly line: number | null;
  readonly sure: boolean;
  readonly said: string;
}

/** "manual.pdf, page 3: … error E47: pump blocked …" */
export function whereInFile(fileName: string, hit: FileTextHit): string {
  const { page, sheet, heading, line } = hit.place;
  const at = [
    page === null ? '' : `page ${String(page)}`,
    sheet === null ? '' : `sheet ${sheet.slice(0, 31)}`,
    line === null ? '' : `${sheet === null ? 'line' : 'row'} ${String(line)}`,
    // Where there is a page, it is enough.
    page === null && heading !== null ? `under “${heading.slice(0, 40)}”` : '',
  ].filter(Boolean);
  const name =
    fileName.length > 60
      ? `${fileName.slice(0, 48)}…${fileName.slice(-11)}`
      : fileName;
  return `${[name, ...at].join(', ')}${hit.sure ? '' : ' (read from a picture, less sure)'}: ${hit.around}`;
}

/** Of these types, those of which this person sees only their own records. */
async function ownOnly(
  { view, company, queryGateway }: EnginePrepareAsk,
  entityIds: ReadonlySet<string>,
): Promise<readonly string[]> {
  const source = (view.engines?.sources ?? []).find(
    ({ provider }) => provider === FIND_PROVIDER,
  );
  const types = (source?.detail?.types ?? {}) as Record<
    string,
    { readonly entityId: string }
  >;
  const own: string[] = [];
  for (const { partId, rests } of source?.parts ?? []) {
    const entityId = types[partId]?.entityId;
    if (
      entityId &&
      entityIds.has(entityId) &&
      (await queryGateway.previewOwnRecordsOnly(
        view as never,
        rests.queryIds[0]!,
        [company],
      ))
    )
      own.push(entityId);
  }
  return own;
}

function foundIn(row: Row, asked: string): FoundAt[] {
  const { page, sheet, heading, line } = row;
  const hit = findInPiece(
    { place: { page, sheet, heading, line }, text: row.said, sure: row.sure },
    asked,
  );
  return hit
    ? [
        {
          entityId: row.entity_id,
          recordId: row.record_id,
          where: whereInFile(row.file_name, hit),
          fit: FITS.holds,
        },
      ]
    : [];
}

/** One question to the database for nearly every search; more only where one
 * answer does not hold all. */
async function filesWith(
  at: EnginePrepareAsk,
  entityIds: readonly string[],
  asked: string,
): Promise<FoundByPlace> {
  const words = askedWords(asked);
  if (!words) return { found: [] };
  const ask = async (types: readonly string[], most: number) =>
    types.length
      ? (
          await withTrustedRequestRead(
            at.pool,
            trustedContextForRequestRuntimeView(at.view),
            (client) =>
              client.query<Row>(
                'SELECT * FROM platform.file_text_find($1,$2,$3,$4,$5)',
                [at.company, types, words.phrase, words.every, most],
              ),
          )
        ).rows
      : [];
  // Of a type of which they see only their own records it is never said that
  // there is more, and what others' files take of the room is asked again.
  const own = new Set<string>();
  const known = new Set<string>();
  let rows = await ask(entityIds, TOLD + 1);
  while (rows.length > TOLD) {
    const unasked = new Set(
      rows.map((row) => row.entity_id).filter((type) => !known.has(type)),
    );
    for (const type of unasked) known.add(type);
    const more = await ownOnly(at, unasked);
    if (!more.length) break;
    for (const type of more) own.add(type);
    rows = await ask(
      entityIds.filter((type) => !own.has(type)),
      TOLD + 1,
    );
  }
  return {
    found: [
      ...rows.slice(0, TOLD),
      ...(await ask([...own], ASKED_OF_OWN)),
    ].flatMap((row) => foundIn(row, asked)),
    more: rows.slice(TOLD).map((row) => row.entity_id),
  };
}

export const filesPlace: FindPlace = {
  placeId: 'northstar.documents:files',
  async find(at, entityIds, text) {
    // Work with nobody present, and an app, look in no file: only the policy
    // gateway knows what such work may read.
    const looks = ruleByActor(trustedContextForRequestRuntimeView(at.view), {
      person: () => true,
      aiEmployee: () => true,
      scheduledRun: () => false,
      program: () => false,
    });
    if (!looks) return { found: [] };
    const all = await filesWith(at, entityIds, text);
    const codes = all.found.length ? null : codesOnly(text);
    return codes ? filesWith(at, entityIds, codes) : all;
  },
};
registerFindPlace(filesPlace);
