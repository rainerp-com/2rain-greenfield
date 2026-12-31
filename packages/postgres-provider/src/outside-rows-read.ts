/**
 * The reading half of `outside-rows-source.ts` (BANK-LINK-1): two statements over the
 * functions of 0433, which ask themselves who may be told.
 */
import {
  OUTSIDE_FEED_WHY,
  OUTSIDE_FEEDS,
  OUTSIDE_ROWS,
} from '../../canonical-model/src/outside-rows-source.js';
import {
  OUTSIDE_FEEDS_SOURCE,
  OUTSIDE_PROVIDER,
} from '../../canonical-model/src/outside-source-ids.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';
import { sqlOptions } from './engine-typed-rows.js';

const FEED = `SELECT f.row_id, f.label, f.service, f.account_there, f.fills, f.from_day, f.stands,
    concat_ws(' ', ${sqlOptions('f.why', OUTSIDE_FEED_WHY)}, 'It came in ' || CASE WHEN f.why = 'otherCurrency' THEN f.detail END || '.',
      CASE WHEN f.why IS NOT NULL THEN 'Bring lines in by file meanwhile.' END) AS why,
    f.broken_since, f.last_good, f.missing, f.first_missing, f.lacks, f.currency, f.waits, f.waits_amount, f.not_shown,
    CASE WHEN f.key_left = 'yes' THEN f.key_ends END AS key_left, f.made_by, f.mine
  FROM north_star_internal.outside_source_feeds($1, $2, $3, false) f`;
const ROW = `SELECT r.row_id, r.label, r.day, r.words, r.amount, r.currency, r.quantity, r.unit, r.state,
    r.stand || coalesce('_' || r.why, '') AS became, r.here_day, r.here_amount, r.here_words,
    CASE WHEN r.not_shown = 'yes' THEN 'It shows this day without it.' END AS not_shown, r.left_by, r.changed_on
  FROM north_star_internal.outside_source_rows($1, $2, $3, false) r`;

registerEngineSourceReader({
  provider: OUTSIDE_PROVIDER,
  // A break is told once, to who made the connection: one row for as long as it lasts.
  tells: ({ view, company, pool }) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const values = [company, view.release.releaseId, view.pointer.fence];
          const { rows: may } = await client.query(
            'SELECT FROM north_star_internal.outside_source_feeds($1, $2, $3, true)',
            values,
          );
          if (!may.length) return null;
          const { rows } = await client.query<{
            row_id: string;
            label: string;
            why: string;
            broken_since: Date;
          }>(
            `SELECT t.* FROM (${FEED}) t WHERE t.mine = 'yes' AND t.stands = 'broken'`,
            values,
          );
          return rows.map((row) => ({
            rowId: row.row_id,
            title: row.label,
            words: row.why,
            since: row.broken_since.toISOString(),
          }));
        }),
    ),
  source: async (at, sourceId): Promise<EngineRelation> => {
    const feeds = sourceId === OUTSIDE_FEEDS_SOURCE;
    const values = [
      at.companies[0]!.company,
      at.view.release.releaseId,
      at.view.pointer.fence,
    ];
    const { rows } = await at.client.query(
      `SELECT FROM north_star_internal.${feeds ? 'outside_source_feeds' : 'outside_source_rows'}($1, $2, $3, true)`,
      values,
    );
    if (!rows.length) return { kind: 'refused' };
    return feeds
      ? {
          kind: 'statement',
          text: FEED,
          values,
          columns: {
            label: OUTSIDE_FEEDS.label,
            service: OUTSIDE_FEEDS.service,
            account_there: OUTSIDE_FEEDS.there,
            fills: OUTSIDE_FEEDS.fills,
            from_day: OUTSIDE_FEEDS.from,
            stands: OUTSIDE_FEEDS.stands,
            why: OUTSIDE_FEEDS.why,
            broken_since: OUTSIDE_FEEDS.since,
            last_good: OUTSIDE_FEEDS.good,
            missing: OUTSIDE_FEEDS.missing,
            first_missing: OUTSIDE_FEEDS.firstMissing,
            lacks: OUTSIDE_FEEDS.lacks,
            currency: OUTSIDE_FEEDS.currency,
            waits: OUTSIDE_FEEDS.waits,
            waits_amount: OUTSIDE_FEEDS.waitsAmount,
            not_shown: OUTSIDE_FEEDS.notShown,
            key_left: OUTSIDE_FEEDS.key,
            made_by: OUTSIDE_FEEDS.by,
            mine: OUTSIDE_FEEDS.mine,
          },
        }
      : {
          kind: 'statement',
          text: ROW,
          values,
          columns: {
            label: OUTSIDE_ROWS.feed,
            day: OUTSIDE_ROWS.day,
            words: OUTSIDE_ROWS.words,
            amount: OUTSIDE_ROWS.amount,
            currency: OUTSIDE_ROWS.currency,
            quantity: OUTSIDE_ROWS.quantity,
            unit: OUTSIDE_ROWS.unit,
            state: OUTSIDE_ROWS.state,
            became: OUTSIDE_ROWS.became,
            here_day: OUTSIDE_ROWS.hereDay,
            here_amount: OUTSIDE_ROWS.hereAmount,
            here_words: OUTSIDE_ROWS.hereWords,
            not_shown: OUTSIDE_ROWS.shown,
            left_by: OUTSIDE_ROWS.by,
            changed_on: OUTSIDE_ROWS.changed,
          },
        };
  },
});
