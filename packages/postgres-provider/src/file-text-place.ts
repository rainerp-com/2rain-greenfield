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
import type { PoolClient } from 'pg';

import { FIND_PROVIDER, FITS } from '../../canonical-model/src/find-source.js';
import {
  askedWords,
  codesOnly,
  findInPiece,
  type FileTextHit,
} from '../../runtime/src/file-text-find.js';
import {
  filesMissedWords,
  MISSED_UNKNOWN,
  NO_FILE_READ,
  type FileMissedKind,
} from '../../runtime/src/file-text-missed.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { EnginePrepareAsk } from './engine-source-reads.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  registerFindPlace,
  type FindPlace,
  type FoundAt,
  type FoundByPlace,
  type RecordsSeen,
} from './search-places.js';

/** Files told of one search. */
const TOLD = 100;
/** Files asked for where a person sees only their own records of a type: the
 * list takes away the rest, and nothing is said of more. */
const ASKED_OF_OWN = 1_000;
/** Of such a type, the newest records with unread files that its list is asked
 * for. */
const MISSED_OF_OWN = 200;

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

/** The types of which this person sees only their own records, as the rights to
 * this search were answered: nothing is asked again. */
function ownOnly({ view, own }: EnginePrepareAsk): ReadonlySet<string> {
  const source = (view.engines?.sources ?? []).find(
    ({ provider }) => provider === FIND_PROVIDER,
  );
  const types = (source?.detail?.types ?? {}) as Record<
    string,
    { readonly entityId: string }
  >;
  return new Set(
    (source?.parts ?? []).flatMap(({ partId, rests }) => {
      const entityId = types[partId]?.entityId;
      return entityId && own.get(rests.queryIds[0]!)?.length ? [entityId] : [];
    }),
  );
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

interface Missed {
  readonly entity_id: string;
  readonly record_id: string;
  readonly missed: FileMissedKind;
  readonly files: number;
  readonly nothing_read: boolean;
}

/** Asked in the transaction that found the words, with a second of its own: where
 * it fails or takes longer (null), what was found stands all the same. */
async function notRead(
  client: PoolClient,
  company: string,
  entityIds: readonly string[],
  own: ReadonlySet<string>,
): Promise<readonly Missed[] | null> {
  await client.query('SAVEPOINT files_not_read');
  try {
    await client.query("SELECT set_config('statement_timeout','1000',true)");
    return (
      await client.query<Missed>(
        'SELECT * FROM platform.file_missed($1,$2,$3)',
        [company, entityIds, [...own]],
      )
    ).rows;
  } catch {
    return null;
  } finally {
    // It wrote nothing, and the time of the others is theirs again.
    await client.query('ROLLBACK TO SAVEPOINT files_not_read');
  }
}

/** FILE-SEARCH-3: which files were not looked into, in words. Of a type of which
 * this person sees only their own records, its list says which are theirs. */
async function missedWords(
  at: EnginePrepareAsk,
  rows: readonly Missed[] | null,
  seen: RecordsSeen,
): Promise<readonly string[]> {
  if (!rows) return [MISSED_UNKNOWN];
  if (!rows.length) return [];
  const own = ownOnly(at);
  const theirs = new Map<string, ReadonlySet<string>>();
  for (const type of new Set(rows.map((row) => row.entity_id)))
    if (own.has(type))
      theirs.set(
        type,
        await seen(type, [
          ...new Set(
            rows
              .filter((row) => row.entity_id === type)
              .slice(0, MISSED_OF_OWN)
              .map((row) => row.record_id),
          ),
        ]).catch(
          // Its list could not be read, which the search says itself. That there
          // was something to ask of it is not said: it may be of others.
          () => new Set<string>(),
        ),
      );
  const files = { waiting: 0, noProgram: 0, unread: 0 };
  let told = false;
  for (const row of rows)
    if (theirs.get(row.entity_id)?.has(row.record_id) ?? true) {
      if (row.nothing_read) return [NO_FILE_READ];
      files[row.missed] += row.files;
      told = true;
    }
  return told ? filesMissedWords(files) : [];
}

/** One question to the database for nearly every search; more only where one
 * answer does not hold all. */
async function filesWith(
  at: EnginePrepareAsk,
  entityIds: readonly string[],
  asked: string,
  /** Is given what was not read, asked beside the words. */
  missed?: (rows: readonly Missed[] | null) => void,
): Promise<FoundByPlace> {
  const words = askedWords(asked);
  if (!words) return { found: [] };
  const find = (client: PoolClient, types: readonly string[], most: number) =>
    client.query<Row>('SELECT * FROM platform.file_text_find($1,$2,$3,$4,$5)', [
      at.company,
      types,
      words.phrase,
      words.every,
      most,
    ]);
  const ask = async (types: readonly string[], most: number) =>
    types.length
      ? (
          await withTrustedRequestRead(
            at.pool,
            trustedContextForRequestRuntimeView(at.view),
            (client) => find(client, types, most),
          )
        ).rows
      : [];
  // Of a type of which they see only their own records it is never said that
  // there is more, and what others' files take of the room is asked again.
  const own = new Set<string>();
  const kept = ownOnly(at);
  let rows = await withTrustedRequestRead(
    at.pool,
    trustedContextForRequestRuntimeView(at.view),
    async (client) => {
      const { rows: first } = await find(client, entityIds, TOLD + 1);
      if (missed) missed(await notRead(client, at.company, entityIds, kept));
      return first;
    },
  );
  while (rows.length > TOLD) {
    const more = [...new Set(rows.map((row) => row.entity_id))].filter((type) =>
      kept.has(type),
    );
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
  async find(at, entityIds, text, seen) {
    // Work with nobody present, and an app, look in no file: only the policy
    // gateway knows what such work may read.
    const looks = ruleByActor(trustedContextForRequestRuntimeView(at.view), {
      person: () => true,
      aiEmployee: () => true,
      scheduledRun: () => false,
      program: () => false,
    });
    if (!looks) return { found: [] };
    let missed: readonly Missed[] | null = [];
    const all = await filesWith(at, entityIds, text, (rows) => (missed = rows));
    const codes = all.found.length ? null : codesOnly(text);
    return {
      ...(codes ? await filesWith(at, entityIds, codes) : all),
      said: await missedWords(at, missed, seen),
    };
  },
};
registerFindPlace(filesPlace);
