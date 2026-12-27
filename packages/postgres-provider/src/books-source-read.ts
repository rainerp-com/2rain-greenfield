/**
 * BOOKS-REPORT-1: the ledger's own read of what it lists (0378): the lines it
 * posted and what its accounts hold. Who may read the statements of a company
 * may read these there, and the database asks that gate again. It writes
 * nothing, and it knows no report.
 */
import { z } from 'zod';

import {
  ACCOUNT_KINDS,
  BOOKS_BALANCES_SOURCE,
  BOOKS_LINES_SOURCE,
  NOT_SHOWN,
  OTHER_RECORD,
} from '../../canonical-model/src/books-sources.js';
import type { SourceRow } from '../../canonical-model/src/source-report-read.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { storageOf } from './charge-so-far.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { groupOf } from './ledger-groups.js';
import { formatMinor } from './ledger-statement-read.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import {
  registerSourceRead,
  type SourceAnswer,
  type SourceContext,
} from './report-source-reads.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

const units = z.string().regex(/^\d+$/u);
const day = z.iso.date();
const account = {
  code: z.string(),
  label: z.string(),
  role: z.string(),
  class: z.enum(['asset', 'liability', 'equity', 'income', 'expense']),
  currency: z.string(),
  minorUnit: z.int().min(0).max(4),
};
const behind = z
  .union([z.literal('hidden'), z.tuple([z.string(), z.uuid().nullable()])])
  .nullable();
const narrow = z.object({ kind: z.literal('narrow') });
const lineAnswer = z.discriminatedUnion('kind', [
  narrow,
  z.object({
    kind: z.literal('lines'),
    rows: z.array(
      z.object({
        ...account,
        entry: units,
        day,
        side: z.enum(['D', 'C']),
        amount: units,
        how: z.string(),
        back: z.boolean(),
        from: behind,
        job: behind,
      }),
    ),
  }),
]);
const balanceAnswer = z.discriminatedUnion('kind', [
  narrow,
  z.object({
    kind: z.literal('balances'),
    today: day,
    booksStart: day,
    closedThrough: day.nullable(),
    rows: z.array(z.object({ ...account, debit: units, credit: units })),
  }),
]);
type Behind = z.infer<typeof behind>;

const ask = async (
  { pool, view, company }: SourceContext,
  call: string,
  values: readonly unknown[],
): Promise<unknown> =>
  (
    await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ answer: unknown }>(`SELECT platform.${call} AS answer`, [
          company,
          view.release.releaseId,
          view.pointer.fence,
          view.entryPolicyVersion,
          ...values,
        ]),
    )
  ).rows[0]?.answer ?? null;

const kindOf = (role: string) => role.split(':role.')[1] ?? role;
const amounts = (
  row: Pick<
    z.infer<(typeof lineAnswer.options)[1]>['rows'][number],
    'minorUnit'
  >,
  debit: bigint,
  credit: bigint,
) => {
  const text = (value: bigint) =>
    formatMinor(value.toString(), row.minorUnit).replaceAll(',', '');
  return {
    debit: text(debit),
    credit: text(credit),
    net: text(debit - credit),
  };
};
const accountColumns = (row: z.infer<z.ZodObject<typeof account>>) => ({
  account: row.code,
  accountName: `${row.code} ${row.label}`,
  accountKind: kindOf(row.role),
  accountGroup: groupOf({ class: row.class, group: row.role }),
  currency: row.currency,
});

/** Names that one report may ask for; each is read as this person. */
const MOST_NAMES = 500;
/**
 * The customer or supplier and the job of each row, under this person's own
 * reads. A name they may not read says so; it is never left out in silence.
 */
async function namesOf(
  context: SourceContext,
  rows: readonly { readonly from: Behind; readonly job: Behind }[],
  wanted: ReadonlySet<string>,
): Promise<((of: 'party' | 'job', one: Behind) => string | null) | null> {
  const { pool, view, company, queries } = context;
  const names = new Map<string, string>();
  const parties = new Map<string, string>();
  const byType = (of: 'from' | 'job') => {
    const found = new Map<string, Set<string>>();
    for (const row of rows) {
      const one = row[of];
      if (one === null || one === 'hidden' || one[1] === null) continue;
      found.set(one[0], (found.get(one[0]) ?? new Set()).add(one[1]));
    }
    return found;
  };
  const wantedNames = new Map<string, Set<string>>();
  const add = (type: string, id: string) =>
    wantedNames.set(type, (wantedNames.get(type) ?? new Set()).add(id));
  if (wanted.has('job'))
    for (const [type, ids] of byType('job'))
      for (const id of ids) add(type, id);
  if (wanted.has('party')) {
    const storage = await storageOf(pool, view);
    const links = new Map(
      parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
        (op) => {
          const item =
            'openItem' in op
              ? (
                  op.openItem as
                    | {
                        item?: {
                          entityId?: string;
                          counterpartyRelationId?: string;
                        };
                      }
                    | undefined
                )?.item
              : undefined;
          return item?.entityId && item.counterpartyRelationId
            ? [[item.entityId, item.counterpartyRelationId] as const]
            : [];
        },
      ),
    );
    for (const [type, ids] of byType('from')) {
      const relation = storage.relations.find(
        (r) => r.relationId === links.get(type),
      );
      const entity = storage.entities.find((one) => one.entityId === type);
      if (!relation || !entity?.legalEntity) continue;
      const found = await moduleRead(pool, view, (client) =>
        client.query<{ id: string; party: string }>(
          `SELECT record_id::text AS id,${q(relation.relationColumn.physicalName)}::text AS party
             FROM north_star_module.${q(entity.physicalTableName)}
            WHERE tenant_id=north_star_internal.trusted_tenant_id()
              AND environment_id=north_star_internal.trusted_environment_id()
              AND ${q(entity.legalEntity!.column)}=$1::uuid AND record_id=ANY($2::uuid[])
              AND ${q(relation.relationColumn.physicalName)} IS NOT NULL`,
          [company, [...ids]],
        ),
      );
      for (const { id, party } of found.rows) {
        parties.set(id, `${relation.targetEntityId} ${party}`);
        add(relation.targetEntityId, party);
      }
    }
  }
  let count = 0;
  for (const ids of wantedNames.values()) count += ids.size;
  if (count > MOST_NAMES) return null;
  for (const [type, ids] of wantedNames)
    for (const [id, label] of await readRecordLabels(
      queries,
      view,
      type,
      [...ids],
      company,
      true,
    ))
      names.set(
        `${type} ${id}`,
        label === UNOPENABLE_RECORD ? 'Not shown to you' : label,
      );
  return (of, one) => {
    if (one === null) return null;
    if (one === 'hidden') return 'Not shown to you';
    if (one[1] === null) return null;
    const key = of === 'job' ? `${one[0]} ${one[1]}` : parties.get(one[1]);
    return key === undefined ? null : (names.get(key) ?? null);
  };
}

registerSourceRead({
  sourceId: BOOKS_BALANCES_SOURCE,
  days,
  async read(context, { at }): Promise<SourceAnswer> {
    const answer = balanceAnswer.safeParse(
      await ask(context, 'ledger_source_balances($1,$2,$3,$4,$5::date,$6)', [
        at ?? null,
        context.most,
      ]),
    );
    if (!answer.success) return { kind: 'hidden' };
    if (answer.data.kind === 'narrow') return { kind: 'narrow' };
    return {
      kind: 'rows',
      rows: answer.data.rows.map((row) => ({
        ...accountColumns(row),
        ...amounts(row, BigInt(row.debit), BigInt(row.credit)),
      })),
    };
  },
});

async function days(context: SourceContext) {
  const answer = balanceAnswer.safeParse(
    await ask(context, 'ledger_source_balances($1,$2,$3,$4,NULL,0)', []),
  );
  if (!answer.success || answer.data.kind === 'narrow') return null;
  const { today, booksStart, closedThrough } = answer.data;
  return {
    today,
    said: [
      `Books start ${booksStart}, closed through ${closedThrough ?? 'no day yet'}.`,
    ],
  };
}

registerSourceRead({
  sourceId: BOOKS_LINES_SOURCE,
  days,
  async read(context, asked): Promise<SourceAnswer> {
    const { from, through, touching, wanted } = asked;
    if (from === undefined || through === undefined) return { kind: 'narrow' };
    // Only the kind of an account is asked of the database; any other
    // condition reads every entry of the days.
    const kinds =
      touching?.columnId === 'accountKind' &&
      touching.values.every((kind) => kind in ACCOUNT_KINDS)
        ? touching.values
        : null;
    const answer = lineAnswer.safeParse(
      await ask(
        context,
        'ledger_source_lines($1,$2,$3,$4,$5::date,$6::date,$7::text[],$8)',
        [from, through, kinds, context.most],
      ),
    );
    if (!answer.success) return { kind: 'hidden' };
    if (answer.data.kind === 'narrow') return { kind: 'narrow' };
    const { rows } = answer.data;
    const name = await namesOf(context, rows, wanted);
    if (!name) return { kind: 'narrow' };
    const papers = new Set(
      context.source.columns
        .find((column) => column.columnId === 'from')
        ?.options?.map(({ id }) => id),
    );
    return {
      kind: 'rows',
      rows: rows.map((row): SourceRow => {
        const amount = BigInt(row.amount);
        return {
          ...accountColumns(row),
          ...amounts(
            row,
            row.side === 'D' ? amount : 0n,
            row.side === 'C' ? amount : 0n,
          ),
          day: row.day,
          entry: row.entry,
          journal: row.how,
          from:
            row.from === null
              ? null
              : row.from === 'hidden'
                ? NOT_SHOWN
                : papers.has(row.from[0])
                  ? row.from[0]
                  : OTHER_RECORD,
          party: wanted.has('party') ? name('party', row.from) : null,
          job: wanted.has('job') ? name('job', row.job) : null,
          takenBack: row.back ? 'yes' : 'no',
        };
      }),
    };
  },
});
