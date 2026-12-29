/**
 * The reading half of `program-source.ts` (DOOR-1). Both reads ask in the
 * database who may be told (0404): anybody else gets no row.
 */
import {
  APP,
  APP_STANDS,
  appState,
  CALL_REFUSED,
  callRefused,
  PROGRAM_PROVIDER,
  PROGRAM_SOURCES,
  REFUSED_CALL,
} from '../../canonical-model/src/program-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { kitRelation, refusalsRelation } from './program-kit-read.js';
import { sqlOptions } from './engine-typed-rows.js';

const byKey = <K extends string>(
  words: Readonly<Record<K, string>>,
  id: (key: K) => string,
) =>
  Object.fromEntries((Object.keys(words) as K[]).map((key) => [key, id(key)]));

registerEngineSourceReader({
  provider: PROGRAM_PROVIDER,
  source: async (at, sourceId, _partIds, only): Promise<EngineRelation> => {
    if (
      sourceId === PROGRAM_SOURCES.kit ||
      sourceId === PROGRAM_SOURCES.answers
    ) {
      const all =
        sourceId === PROGRAM_SOURCES.kit
          ? await kitRelation(at)
          : refusalsRelation();
      return all.kind === 'rows' && only?.rowIds
        ? {
            ...all,
            rows: all.rows.filter(({ rowId }) => only.rowIds!.includes(rowId)),
          }
        : all;
    }
    const values = [at.companies[0]!.company, only?.rowIds ?? null];
    return Promise.resolve(
      sourceId === PROGRAM_SOURCES.apps
        ? {
            kind: 'statement',
            versioned: true,
            text: `SELECT a.connection_id::text AS row_id, a.revision::text AS version, a.name, ${sqlOptions('a.stands', byKey(APP_STANDS, appState))} AS stands,
                          a.since, a.key_made_at, a.key_used_at, a.old_key_ends_at, a.made_by, a.data_goes, a.reads, a.does, a.asks, a.waits
                     FROM north_star_internal.program_apps_read($1::uuid) a WHERE $2::text[] IS NULL OR a.connection_id::text = ANY($2::text[])`,
            values,
            columns: {
              name: APP.name,
              stands: APP.stands,
              since: APP.since,
              key_made_at: APP.keyMade,
              key_used_at: APP.keyUsed,
              old_key_ends_at: APP.oldKeyEnds,
              made_by: APP.madeBy,
              data_goes: APP.dataGoes,
              reads: APP.reads,
              does: APP.does,
              asks: APP.asks,
              waits: APP.waits,
            },
          }
        : {
            kind: 'statement',
            text: `SELECT r.row_id, r.name, ${sqlOptions('r.code', byKey(CALL_REFUSED, callRefused))} AS why, r.refused, r.last_at, r.last_asked
                     FROM north_star_internal.program_refusals_read($1::uuid) r WHERE $2::text[] IS NULL OR r.row_id = ANY($2::text[])`,
            values,
            columns: {
              name: REFUSED_CALL.app,
              why: REFUSED_CALL.why,
              refused: REFUSED_CALL.times,
              last_at: REFUSED_CALL.last,
              last_asked: REFUSED_CALL.asked,
            },
          },
    );
  },
});
