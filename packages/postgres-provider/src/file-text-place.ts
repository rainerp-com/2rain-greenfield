/**
 * FILE-SEARCH-1: the files of records, as one place of the search over
 * everything (`search-places.ts`). It answers with the record a file is on, and
 * "Found in" says the file, the page and the words around the hit.
 *
 * Which files this person may open the database asks (`platform.file_text_find`,
 * 0447), before it counts; whether they may see the record itself, the search
 * asks of the list of its type. No type is named here.
 */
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
import { registerFindPlace, type FoundAt } from './search-places.js';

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

/** The types of which this person sees only their own records. */
async function ownOnly(
  { view, company, queryGateway }: EnginePrepareAsk,
  entityIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const source = (view.engines?.sources ?? []).find(
    ({ provider }) => provider === FIND_PROVIDER,
  );
  const types = (source?.detail?.types ?? {}) as Record<
    string,
    { readonly entityId: string }
  >;
  const own = await Promise.all(
    (source?.parts ?? []).map(async ({ partId, rests }) => {
      const entityId = types[partId]?.entityId;
      return entityId &&
        entityIds.includes(entityId) &&
        (await queryGateway.previewOwnRecordsOnly(
          view as never,
          rests.queryIds[0]!,
          [company],
        ))
        ? [entityId]
        : [];
    }),
  );
  return new Set(own.flat());
}

registerFindPlace({
  placeId: 'northstar.documents:files',
  async find(at, entityIds, text) {
    const own = await ownOnly(at, entityIds);
    const more = new Set<string>();
    const ask = async (
      asked: string,
      types: readonly string[],
      most: number,
    ): Promise<FoundAt[]> => {
      const words = askedWords(asked);
      if (!words || !types.length) return [];
      const { rows } = await withTrustedRequestRead(
        at.pool,
        trustedContextForRequestRuntimeView(at.view),
        (client) =>
          client.query<Row>(
            'SELECT * FROM platform.file_text_find($1,$2,$3,$4,$5)',
            [at.company, types, words.phrase, words.every, most + 1],
          ),
      );
      if (types !== ofOwn)
        for (const { entity_id } of rows.slice(most)) more.add(entity_id);
      return rows.slice(0, most).flatMap((row) => {
        const { page, sheet, heading, line } = row;
        const hit = findInPiece(
          {
            place: { page, sheet, heading, line },
            text: row.said,
            sure: row.sure,
          },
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
      });
    };
    const ofOwn = entityIds.filter((type) => own.has(type));
    const whole = entityIds.filter((type) => !own.has(type));
    const all = async (asked: string) => [
      ...(await ask(asked, whole, TOLD)),
      ...(await ask(asked, ofOwn, ASKED_OF_OWN)),
    ];
    let found = await all(text);
    const codes = found.length ? null : codesOnly(text);
    if (codes) found = await all(codes);
    return { found, more: [...more] };
  },
});
