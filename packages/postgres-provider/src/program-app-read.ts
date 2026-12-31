/**
 * The reading half of `program-source.ts` (DOOR-1). Both reads ask in the
 * database who may be told (0469): anybody else gets no row.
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
  UNUSUAL,
  YES,
  YES_STANDS,
  yesState,
} from '../../canonical-model/src/program-source.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { didRelation } from './program-app-did.js';
import { kitRelation, refusalsRelation } from './program-kit-read.js';
import { PROGRAMS_CLOSED_LIST } from './programs-here.js';
import { sqlOptions } from './engine-typed-rows.js';

const byKey = <K extends string>(
  words: Readonly<Record<K, string>>,
  id: (key: K) => string,
) =>
  Object.fromEntries((Object.keys(words) as K[]).map((key) => [key, id(key)]));

registerEngineSourceReader({
  provider: PROGRAM_PROVIDER,
  /** How many call for the person looking: said on every page. */
  count: ({ view, company, pool, sourceId }) =>
    sourceId === PROGRAM_SOURCES.unusual ||
    sourceId === PROGRAM_SOURCES.yesesNeed
      ? withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            withModuleRuntimeRole(
              client,
              async () =>
                (
                  await client.query<{ n: number }>(
                    sourceId === PROGRAM_SOURCES.unusual
                      ? 'SELECT count(*)::int AS n FROM north_star_internal.program_unusual_read($1)'
                      : 'SELECT count(*)::int AS n FROM north_star_internal.standing_yes_list($1) WHERE needs',
                    [company],
                  )
                ).rows[0]!.n,
            ),
        )
      : Promise.resolve(null),
  source: async (at, sourceId, _partIds, only): Promise<EngineRelation> => {
    // Where programs are closed the list says so. A company that has apps from
    // before still sees them, or its owner could end none.
    if (
      (sourceId === PROGRAM_SOURCES.apps || sourceId === PROGRAM_SOURCES.kit) &&
      !(
        await at.client.query<{ open: boolean }>(
          'SELECT north_star_internal.programs_open() AS open',
        )
      ).rows[0]!.open &&
      (sourceId === PROGRAM_SOURCES.kit ||
        !(
          await at.client.query(
            'SELECT FROM north_star_internal.program_apps_read($1::uuid) LIMIT 1',
            [at.companies[0]!.company],
          )
        ).rowCount)
    )
      return PROGRAMS_CLOSED_LIST;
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
    if (sourceId === PROGRAM_SOURCES.did)
      return didRelation(at, only?.rowIds ?? null);
    const values = [at.companies[0]!.company, only?.rowIds ?? null];
    if (
      sourceId === PROGRAM_SOURCES.yeses ||
      sourceId === PROGRAM_SOURCES.yesesNeed
    )
      return {
        kind: 'statement',
        text: `SELECT y.authority_id::text AS row_id, y.program, y.may_do, y.counts, ${sqlOptions('y.stands', byKey(YES_STANDS, yesState))} AS stands,
                      y.used, y.used_sum, y.ordinary, y.waiting, y.holder, y.signed_at, y.last_day, y.changed
                 FROM north_star_internal.standing_yes_list($1::uuid) y WHERE ($2::text[] IS NULL OR y.authority_id::text = ANY($2::text[]))${sourceId === PROGRAM_SOURCES.yesesNeed ? ' AND y.needs' : ''}`,
        values,
        columns: {
          program: YES.program,
          may_do: YES.mayDo,
          counts: YES.upTo,
          stands: YES.stands,
          used: YES.used,
          used_sum: YES.cameTo,
          ordinary: YES.ordinary,
          waiting: YES.waiting,
          holder: YES.signedBy,
          signed_at: YES.signedAt,
          last_day: YES.lastDay,
          changed: YES.changed,
        },
      };
    if (sourceId === PROGRAM_SOURCES.unusual)
      return {
        kind: 'statement',
        versioned: true,
        text: `SELECT u.connection_id::text AS row_id, u.revision::text AS version, u.name, u.today, u.ordinary
                 FROM north_star_internal.program_unusual_read($1::uuid) u WHERE $2::text[] IS NULL OR u.connection_id::text = ANY($2::text[])`,
        values,
        columns: {
          name: UNUSUAL.app,
          today: UNUSUAL.today,
          ordinary: UNUSUAL.ordinary,
        },
      };
    return Promise.resolve(
      sourceId === PROGRAM_SOURCES.apps
        ? {
            kind: 'statement',
            versioned: true,
            text: `SELECT a.connection_id::text AS row_id, a.revision::text AS version, a.name, ${sqlOptions('a.stands', byKey(APP_STANDS, appState))} AS stands,
                          a.since, a.key_made_at, a.key_used_at, a.old_key_ends_at, a.made_by, a.data_goes, a.reads, a.does, a.asks, a.waits, CASE WHEN a.does IS NOT NULL THEN coalesce('At most ' || a.a_day || ' a day', 'No limit') END AS a_day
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
              a_day: APP.aDay,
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
