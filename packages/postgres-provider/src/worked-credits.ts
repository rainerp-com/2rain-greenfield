/**
 * TIME-PRICE-1: a credit of invoice lines takes back the part of a line that
 * was worked out from them (`worked-line.ts`). What is due of such a line is
 * what it kept of how it was made, less what that comes to without everything
 * credited, all issued credits together. A credit button adds it to its draft;
 * Issue, and its review, refuse a credit that leaves it out.
 */
import type { PoolClient } from 'pg';

import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import { isWriteOff } from '../../canonical-model/src/write-off.js';
import {
  WORKED_WORDS,
  workedCreditDue,
  type WorkedMade,
} from '../../canonical-model/src/worked-line.js';
import { sayFor } from '../../runtime/src/press-notes.js';
import { columnOf, entityOf, HERE } from './billed-stands.js';
import { creditLinesOn, type CreditReads } from './billing-credited.js';
import { fulfillmentTable } from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { amountCents, centsText } from './return-credit-plan.js';

type Credits = NonNullable<OpenItemTypeBinding['credits']>;

/** What is still to be credited of one worked-out line. */
export interface WorkedCredit {
  readonly invoiceLineId: string;
  readonly name: string;
  readonly cents: bigint;
}

/** What a credit of `adds` (cents by invoice line) leaves out, by worked-out
 * line of the invoice. The invoice is locked, so no other credit comes between. */
export async function workedCreditsLeft(
  client: PoolClient,
  reads: CreditReads,
  credits: Pick<Credits, 'invoice'>,
  invoiceId: string,
  adds: ReadonlyMap<string, bigint>,
): Promise<readonly WorkedCredit[]> {
  const { rows } = await client.query<{ line: string; worked: WorkedMade }>(
    `SELECT line_id::text AS line, sources->0->'worked' AS worked
       FROM platform.open_item_supplied_of($1)
      WHERE NOT released AND sources->0 ? 'worked' ORDER BY 1`,
    [invoiceId],
  );
  if (!rows.length) return [];
  const ids = [
    ...new Set(
      rows.flatMap(({ line, worked }) => [line, ...Object.keys(worked.of)]),
    ),
  ];
  const { invoice } = credits;
  const table = entityOf(reads.storage, invoice.lines.entityId);
  const billed = new Map(
    (
      await withModuleRuntimeRole(client, () =>
        client.query<{ id: string; amount: string | null }>(
          `SELECT record_id::text AS id, ${columnOf(reads.storage, table, invoice.lines.amountFieldId)}::text AS amount
             FROM ${fulfillmentTable(table)} WHERE ${HERE} AND record_id = ANY($1::uuid[])`,
          [ids],
        ),
      )
    ).rows.map(({ id, amount }) => [id, amountCents(amount)]),
  );
  const credited = new Map(adds);
  const more = (id: string, cents: bigint) =>
    credited.set(id, (credited.get(id) ?? 0n) + cents);
  // What a customer never pays is written off, not taken back.
  const writesOff = new Set(
    (
      reads.operations as readonly {
        readonly openItem?: { readonly item?: OpenItemTypeBinding };
      }[]
    ).flatMap(({ openItem }) =>
      openItem?.item && isWriteOff(openItem.item)
        ? [openItem.item.entityId]
        : [],
    ),
  );
  for (const note of await creditLinesOn(client, reads, invoice.entityId, ids))
    if (!writesOff.has(note.entityId)) more(note.lineId, note.cents);
  const lines = new Map(
    ids.map((id) => [
      id,
      { billed: billed.get(id) ?? 0n, credited: credited.get(id) ?? 0n },
    ]),
  );
  return rows.flatMap(({ line, worked }) => {
    const left = workedCreditDue(worked, lines) - (credited.get(line) ?? 0n);
    return left > 0n
      ? [{ invoiceLineId: line, name: worked.name, cents: left }]
      : [];
  });
}

/** Before a credit is issued, and at its review: why it cannot be, in words
 * this person may read; null: it takes back all it has to. */
export async function workedCreditProblem(
  client: PoolClient,
  reads: CreditReads,
  item: OpenItemTypeBinding,
  creditId: string,
  told: ReadonlySet<string>,
): Promise<string | null> {
  const { credits, lines } = item;
  if (!credits || !lines || isWriteOff(item)) return null;
  const own = credits.creditors.find((one) => one.entityId === item.entityId);
  if (!own) return null;
  const header = entityOf(reads.storage, item.entityId);
  const table = entityOf(reads.storage, lines.entityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      invoice: string | null;
      currency: string;
      line: string | null;
      amount: string | null;
    }>(
      `SELECT h.${columnOf(reads.storage, header, credits.invoiceRelationId)}::text AS invoice,
              h.${columnOf(reads.storage, header, item.currencyFieldId)}::text AS currency,
              l.${columnOf(reads.storage, table, own.lineRelationId)}::text AS line,
              l.${columnOf(reads.storage, table, lines.amountFieldId)}::text AS amount
         FROM ${fulfillmentTable(header)} h JOIN ${fulfillmentTable(table)} l
           ON (l.tenant_id, l.environment_id, l.${columnOf(reads.storage, table, lines.relationId)}) = (h.tenant_id, h.environment_id, h.record_id)
        WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3) AND l.archived_at IS NULL`,
      [reads.scope.tenantId, reads.scope.environmentId, creditId],
    ),
  );
  const adds = new Map<string, bigint>();
  for (const { line, amount } of rows)
    if (line) adds.set(line, (adds.get(line) ?? 0n) + amountCents(amount));
  const [first] = rows;
  if (!first?.invoice || !adds.size) return null;
  const left = await workedCreditsLeft(
    client,
    reads,
    credits,
    first.invoice,
    adds,
  );
  if (!left.length) return null;
  return sayFor(
    [
      {
        text: WORKED_WORDS.creditLeft(
          left.map(
            ({ name, cents }) =>
              `${first.currency} ${centsText(cents)} of “${name}”`,
          ),
        ),
        plain: WORKED_WORDS.creditLeftPlain,
        about: [credits.invoice.entityId, credits.invoice.lines.entityId],
      },
    ],
    told,
  )[0]!.text;
}
