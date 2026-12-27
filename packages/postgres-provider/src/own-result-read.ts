import type { Pool } from 'pg';
import { z } from 'zod';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * ONE-SHOP-ROLE-1: the result of the one shop, department or place that names
 * the signed-in person. The database decides which one that is at every
 * question (migration 0365) and never puts anything of another one, of what is
 * not marked or of the whole company in its answer; there is nothing here to
 * take out of it. The names of papers are read with this person's own rights.
 */
const amount = z.string().regex(/^-?\d+$/u);
const whose = {
  id: z.string(),
  label: z.string(),
};
const own = { ...whose, state: z.literal('own'), name: z.string() };
const none = z.object({
  ...whose,
  state: z.enum(['nobody', 'several', 'decides']),
});
const offers = z.array(
  z.object({
    company: z.uuid(),
    kind: z.discriminatedUnion('state', [z.object(own), none]),
  }),
);
const page = z.discriminatedUnion('state', [
  none,
  z.object({
    ...own,
    from: z.iso.date(),
    through: z.iso.date(),
    rows: z.array(
      z.object({
        currency: z.string(),
        minorUnit: z.int().min(0).max(4),
        class: z.enum(['income', 'expense']),
        account: z.uuid(),
        code: z.string(),
        label: z.string(),
        /** Null: what items cost stands in it, and this person may not see it. */
        amount: amount.nullable(),
      }),
    ),
  }),
]);
const entry = z.object({
  day: z.iso.date(),
  entry: z.uuid(),
  kind: z.string(),
  amount,
  others: z.boolean(),
  source: z
    .object({ source_type_id: z.string(), record_id: z.uuid() })
    .nullable(),
});
const entries = z.union([
  none,
  z.object({
    ...own,
    code: z.string(),
    accountLabel: z.string(),
    costHidden: z.literal(true),
  }),
  z.object({
    ...own,
    code: z.string(),
    accountLabel: z.string(),
    minorUnit: z.int().min(0).max(4),
    total: amount,
    rows: z.array(entry).max(51),
  }),
  /** Nothing of theirs on that account in the period. */
  z.object({ ...own, rows: z.tuple([]) }),
]);
export type OwnResultOffer = z.infer<typeof offers>[number];
export type OwnResultPage = z.infer<typeof page>;
export type OwnResultEntry = Omit<z.infer<typeof entry>, 'source'> & {
  /** The paper's name; null where there is none this person may read. */
  readonly paper: string | null;
};
export type OwnResultEntries =
  | Exclude<z.infer<typeof entries>, { total: string }>
  | (Omit<Extract<z.infer<typeof entries>, { total: string }>, 'rows'> & {
      readonly rows: readonly OwnResultEntry[];
      /** Where the next page begins. */
      readonly next: string | null;
    });

export interface OwnResultPeriod {
  readonly from?: string | undefined;
  readonly through?: string | undefined;
}
export interface OwnResultGateway {
  offered(view: RequestRuntimeView): Promise<readonly OwnResultOffer[]>;
  read(
    view: RequestRuntimeView,
    company: string,
    kind: string,
    period: OwnResultPeriod,
  ): Promise<OwnResultPage | null>;
  entries(
    view: RequestRuntimeView,
    company: string,
    kind: string,
    ask: {
      readonly from: string;
      readonly through: string;
      readonly account: string;
      readonly currency: string;
      readonly after?: string | undefined;
    },
  ): Promise<OwnResultEntries | null>;
}

export const OWN_RESULT_PAGE = 50;
const AFTER = /^(\d{4}-\d{2}-\d{2})_([0-9a-f-]{36})$/u;

/** Whether the release names a person for any kind: without, nothing is read. */
export function namesOwnResults(view: RequestRuntimeView): boolean {
  const { ledgerDimensions } = view.projections.query.payload as {
    readonly ledgerDimensions?: {
      readonly kinds: readonly { readonly person?: unknown }[];
    };
  };
  return (ledgerDimensions?.kinds ?? []).some(
    ({ person }) => person !== undefined,
  );
}

export function createOwnResultGateway(
  pool: Pool,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
): OwnResultGateway {
  const ask = async (
    view: RequestRuntimeView,
    sql: string,
    before: readonly unknown[],
    after: readonly unknown[],
  ) => {
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ answer: unknown }>(sql, [
          ...before,
          view.release.releaseId,
          view.pointer.fence,
          view.entryPolicyVersion,
          ...after,
        ]),
    );
    return rows[0]?.answer ?? null;
  };
  // One request asks twice, for its menu and for its page. What is kept says only which
  // door to show: `read` and `entries` ask the database for the right again.
  const asked = new WeakMap<
    RequestRuntimeView,
    Promise<readonly OwnResultOffer[]>
  >();
  return {
    async offered(view) {
      if (!namesOwnResults(view)) return [];
      const before = asked.get(view);
      if (before) return before;
      const found = ask(
        view,
        'SELECT platform.ledger_own_results($1,$2,$3) AS answer',
        [],
        [],
      ).then((answer) => offers.parse(answer));
      asked.set(view, found);
      // A fault is not an answer: the next one asks again.
      found.catch(() => asked.delete(view));
      return found;
    },
    async read(view, company, kind, period) {
      if (!namesOwnResults(view)) return null;
      const answer = await ask(
        view,
        'SELECT platform.ledger_own_result_page($1,$2,$3,$4,$5,$6::date,$7::date) AS answer',
        [company],
        [kind, period.through ?? null, period.from ?? null],
      );
      return answer === null ? null : page.parse(answer);
    },
    async entries(view, company, kind, request) {
      if (!namesOwnResults(view)) return null;
      const after = request.after ? AFTER.exec(request.after) : null;
      if (request.after && !after) return null;
      const answer = await ask(
        view,
        `SELECT platform.ledger_own_result_entries($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9::uuid,$10::date,$11::uuid,$12) AS answer`,
        [company],
        [
          kind,
          request.through,
          request.from,
          request.currency,
          request.account,
          after?.[1] ?? null,
          after?.[2] ?? null,
          OWN_RESULT_PAGE,
        ],
      );
      if (answer === null) return null;
      const found = entries.parse(answer);
      if (!('total' in found)) return found;
      const shown = found.rows.slice(0, OWN_RESULT_PAGE);
      const names = new Map<string, string>();
      for (const [type, rows] of Map.groupBy(
        shown.flatMap(({ source }) => (source ? [source] : [])),
        (source) => source.source_type_id,
      ))
        for (const [id, name] of await readRecordLabels(
          gateway,
          view as Parameters<typeof readRecordLabels>[1],
          type,
          rows.map((row) => row.record_id),
          company,
          true,
        ))
          if (name !== UNOPENABLE_RECORD) names.set(id, name);
      const last = shown.at(-1);
      return {
        ...found,
        rows: shown.map(({ source, ...row }) => ({
          ...row,
          paper: source ? (names.get(source.record_id) ?? null) : null,
        })),
        next:
          last && found.rows.length > shown.length
            ? `${last.day}_${last.entry}`
            : null,
      };
    },
  };
}
