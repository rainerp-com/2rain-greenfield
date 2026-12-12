/**
 * LIST-SEARCH-TYPO slice T1: the search vocabulary's runner and its lookup.
 * Design: docs/design-notes/LIST-SEARCH-TYPO.md §2.1-§2.2, §3 (on
 * packet/LIST-SEARCH-TYPO-DESIGN).
 *
 * The runner is the vocabulary's only writer. Each pass, per (tenant,
 * environment) and under a session advisory lock (one pass per scope at a
 * time across processes): it drains the append-only log, then sweeps every
 * keyed table whose last sweep is over a day old or covered another segment
 * set (the backfill after a key is built). Every step is a short transaction.
 *
 * The lookup turns typed tokens into near words of the reader's vocabulary:
 * one indexed statement over (record type, company set, readable tags,
 * deletions), one branch per searched record type. T2 wires it into lists.
 */
import type { Pool, PoolClient } from 'pg';

import {
  SEARCH_CORRECTION_PER_SEARCH,
  SEARCH_CORRECTION_PER_TOKEN,
  correctableSearchToken,
  optimalStringAlignmentDistance,
  searchVocabularyDeletes,
} from '../../canonical-model/src/search-key.js';
import type { ScheduledWorker } from './worker-scheduler.js';
import { workerScopes, type WorkflowScope } from './workflow-consumer.js';

/** Ceilings (design §2.1): numbers, not doors; they change with a deploy. */
export const SEARCH_VOCABULARY_SCOPE_CEILING = 100_000;
export const SEARCH_VOCABULARY_SCOPE_ALARM = 80_000;
export const SEARCH_VOCABULARY_TENANT_CEILING = 250_000;
export const SEARCH_VOCABULARY_TENANT_ALARM = 200_000;
/** Words per transaction, drain and sweep (design §2.1). */
export const SEARCH_VOCABULARY_BATCH = 5_000;
export const SEARCH_VOCABULARY_SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const NIL_COMPANY = '00000000-0000-0000-0000-000000000000';

export interface SearchVocabularyLimits {
  readonly batch: number;
  readonly scopeAlarm: number;
  readonly scopeCeiling: number;
  readonly tenantAlarm: number;
  readonly tenantCeiling: number;
}

export const SEARCH_VOCABULARY_LIMITS: SearchVocabularyLimits = Object.freeze({
  batch: SEARCH_VOCABULARY_BATCH,
  scopeAlarm: SEARCH_VOCABULARY_SCOPE_ALARM,
  scopeCeiling: SEARCH_VOCABULARY_SCOPE_CEILING,
  tenantAlarm: SEARCH_VOCABULARY_TENANT_ALARM,
  tenantCeiling: SEARCH_VOCABULARY_TENANT_CEILING,
});

export interface SearchVocabularyRunnerOptions {
  readonly limits?: SearchVocabularyLimits;
  /** The sweep clock (injected by timing tests, rule §5). */
  readonly now?: () => Date;
  /** Worker log lines: SEARCH_VOCAB_CEILING and SEARCH_VOCAB_ALARM. */
  readonly report?: (line: string) => void;
}

export interface SearchVocabularyPassResult {
  promoted: number;
  refused: number;
  swept: string[];
}

/** The registration `startWorkflowScheduler` takes (composition root). */
export function registerSearchVocabularyWork(
  pool: Pool,
  options: SearchVocabularyRunnerOptions = {},
): ScheduledWorker {
  return {
    async poll() {
      const failures: unknown[] = [];
      for (const scope of await workerScopes(pool)) {
        try {
          await runSearchVocabularyPass(pool, scope, options);
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length)
        throw new AggregateError(failures, 'Search vocabulary poll failed');
    },
  };
}

/** One pass over one scope; skipped (null) while another process holds it. */
export async function runSearchVocabularyPass(
  pool: Pool,
  scope: WorkflowScope,
  options: SearchVocabularyRunnerOptions = {},
): Promise<SearchVocabularyPassResult | null> {
  const limits = options.limits ?? SEARCH_VOCABULARY_LIMITS;
  const now = options.now ?? (() => new Date());
  const report =
    options.report ?? ((line: string) => process.stderr.write(`${line}\n`));
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    const locked = await client.query<{ locked: boolean }>(
      `SELECT pg_try_advisory_lock(hashtext('north-star/search-vocab'),
                hashtext($1 || '/' || $2)) AS locked`,
      [scope.tenant_id, scope.environment_id],
    );
    if (locked.rows[0]?.locked !== true) return null;
    try {
      const result: SearchVocabularyPassResult = {
        promoted: 0,
        refused: 0,
        swept: [],
      };
      const alarms = new Set<string>();
      const observe = (row: {
        company_id: string;
        entity: string;
        refused: number;
        tenant_words: number;
        words: number;
      }) => {
        const where = `tenant=${scope.tenant_id} environment=${scope.environment_id} entity=${row.entity} company=${row.company_id}`;
        if (row.refused > 0)
          alarms.add(
            `SEARCH_VOCAB_CEILING ${where} refused=${String(row.refused)}`,
          );
        else if (row.words >= limits.scopeAlarm)
          alarms.add(`SEARCH_VOCAB_ALARM ${where} words=${String(row.words)}`);
        if (row.tenant_words >= limits.tenantAlarm)
          alarms.add(
            `SEARCH_VOCAB_ALARM tenant=${scope.tenant_id} environment=${scope.environment_id} words=${String(row.tenant_words)}`,
          );
      };
      // 1. Drain the log.
      for (;;) {
        const drained = await inScope(client, scope, (tx) =>
          tx.query<{
            company_id: string;
            entity: string;
            promoted: number;
            refused: number;
            tenant_words: number;
            words: number;
          }>('SELECT * FROM platform.search_vocab_drain($1, $2, $3)', [
            limits.batch,
            limits.scopeCeiling,
            limits.tenantCeiling,
          ]),
        );
        if (drained.rows.length === 0) break;
        for (const row of drained.rows) {
          result.promoted += row.promoted;
          result.refused += row.refused;
          observe(row);
        }
      }
      // 2. Sweep what is due: never swept, another segment set, or a day old.
      const state = await inScope(client, scope, (tx) =>
        tx.query<{
          segments: string;
          swept_at: Date | null;
          swept_segments: string | null;
          table_name: string;
        }>('SELECT * FROM platform.search_vocab_sweep_state()'),
      );
      const at = now();
      for (const table of state.rows) {
        if (
          table.swept_at !== null &&
          table.swept_segments === table.segments &&
          at.getTime() - table.swept_at.getTime() <
            SEARCH_VOCABULARY_SWEEP_INTERVAL_MS
        )
          continue;
        await inScope(client, scope, (tx) =>
          tx.query('SELECT platform.search_vocab_sweep_collect($1)', [
            table.table_name,
          ]),
        );
        let after: string | null = null;
        for (;;) {
          const applied: { rows: Array<{ last: string | null }> } =
            await inScope(client, scope, (tx) =>
              tx.query<{ last: string | null }>(
                'SELECT platform.search_vocab_sweep_apply($1, $2, $3, $4, $5) AS last',
                [
                  table.table_name,
                  after,
                  limits.batch,
                  limits.scopeCeiling,
                  limits.tenantCeiling,
                ],
              ),
            );
          after = applied.rows[0]?.last ?? null;
          if (after === null) break;
        }
        for (;;) {
          const pruned = await inScope(client, scope, (tx) =>
            tx.query<{ removed: number }>(
              'SELECT platform.search_vocab_sweep_prune($1, $2) AS removed',
              [table.table_name, limits.batch],
            ),
          );
          if ((pruned.rows[0]?.removed ?? 0) < limits.batch) break;
        }
        await inScope(client, scope, (tx) =>
          tx.query('SELECT platform.search_vocab_sweep_finish($1, $2, $3)', [
            table.table_name,
            table.segments,
            at,
          ]),
        );
        result.swept.push(table.table_name);
      }
      for (const line of alarms) report(line);
      return result;
    } finally {
      await client.query(
        `SELECT pg_advisory_unlock(hashtext('north-star/search-vocab'),
                  hashtext($1 || '/' || $2))`,
        [scope.tenant_id, scope.environment_id],
      );
    }
  } catch (error) {
    broken = error instanceof Error ? error : new Error(String(error));
    throw error;
  } finally {
    client.release(broken);
  }
}

async function inScope<T>(
  client: PoolClient,
  scope: WorkflowScope,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [scope.tenant_id, scope.environment_id],
    );
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

/** One searched record type: its table, the read-scope company set, its readable tags. */
export interface SearchVocabularyBranch {
  /** `legalEntityReadScope.legalEntityIds`, or empty for an unscoped type (the nil company). */
  readonly companyIds: readonly string[];
  readonly entity: string;
  readonly tags: readonly string[];
}

export interface SearchCorrection {
  readonly candidates: readonly string[];
  readonly token: string;
}

interface Queryable {
  query<R extends object>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[] }>;
}

/**
 * The near words of each correctable token, read as the request's own role in
 * its trusted scope (`search_vocab_candidates`). A token that is
 * itself a word of any branch is the user's own spelling and is not corrected.
 * Distance 1 (OSA), ranked by rows holding the word, then the word; at most 3
 * per token and 4 per search, each corrected token keeping its best first.
 */
export async function lookupSearchCorrections(
  client: Queryable,
  branches: readonly SearchVocabularyBranch[],
  tokens: readonly string[],
): Promise<SearchCorrection[]> {
  const correctable = [...new Set(tokens)].filter(correctableSearchToken);
  const usable = branches.filter((branch) => branch.tags.length > 0);
  if (correctable.length === 0 || usable.length === 0) return [];
  const deletes = [
    ...new Set(correctable.flatMap((token) => searchVocabularyDeletes(token))),
  ];
  const values: unknown[] = [deletes];
  const statements = usable.map((branch) => {
    values.push(
      branch.entity,
      branch.companyIds.length > 0 ? [...branch.companyIds] : [NIL_COMPANY],
      [...branch.tags],
    );
    const [entity, companies, tags] = [3, 2, 1].map(
      (back) => `$${String(values.length - back + 1)}`,
    );
    // The definer function applies the trusted tenant and environment, the
    // company set and the readable tags (migration 0142).
    return `SELECT c.word, c.n FROM north_star_internal.search_vocab_candidates(
               ${entity}, ${companies}::uuid[], ${tags}::text[], $1::text[]) AS c`;
  });
  const { rows } = await client.query<{ n: number; word: string }>(
    statements.join('\n UNION ALL \n'),
    values,
  );
  const rowsByWord = new Map<string, number>();
  for (const row of rows)
    rowsByWord.set(row.word, Math.max(rowsByWord.get(row.word) ?? 0, row.n));
  const ranked = correctable
    .filter((token) => !rowsByWord.has(token))
    .map((token) => ({
      candidates: [...rowsByWord]
        .filter(([word]) => optimalStringAlignmentDistance(token, word) === 1)
        .sort(
          ([leftWord, leftRows], [rightWord, rightRows]) =>
            rightRows - leftRows ||
            (leftWord < rightWord ? -1 : leftWord > rightWord ? 1 : 0),
        )
        .slice(0, SEARCH_CORRECTION_PER_TOKEN)
        .map(([word]) => word),
      token,
    }))
    .filter((correction) => correction.candidates.length > 0);
  const kept = new Map<string, string[]>(
    ranked.map((correction) => [correction.token, []]),
  );
  let budget = SEARCH_CORRECTION_PER_SEARCH;
  for (let round = 0; budget > 0; round += 1) {
    let added = false;
    for (const correction of ranked) {
      const candidate = correction.candidates[round];
      if (candidate === undefined || budget === 0) continue;
      kept.get(correction.token)!.push(candidate);
      budget -= 1;
      added = true;
    }
    if (!added) break;
  }
  return ranked.map((correction) => ({
    candidates: kept.get(correction.token)!,
    token: correction.token,
  }));
}
