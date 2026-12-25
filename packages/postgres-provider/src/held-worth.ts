/**
 * MONEY-ASKS-1: money held for a record is at most what that record is worth.
 *
 * What a record is worth is only what its release bills at an agreed amount:
 * the lines a "Bill lines" button puts on a customer's invoice, whole or in
 * shares, of the record itself and of the live records linked to it. Nothing
 * else is guessed to be a price: a plain number may be hours, and a money
 * field may be a cost. Where part of the work is billed by time, by what was
 * taken or by a price rule, nobody knows the sum yet; where the invoice adds
 * sales tax, a deposit may rightly be more than the amounts before it. Then
 * nothing is compared, and the review says so.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  documentGenerationSchemas,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import {
  heldForRelationId,
  holdsMoney,
  isOpenItemTargetIssue,
} from '../../canonical-model/src/open-item.js';
import { isCustomerInvoice } from '../../canonical-model/src/open-item-void.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { PressSentence } from '../../runtime/src/press-notes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { creditAmountText } from '../../canonical-model/src/credit-limit.js';
import { billingPlansIn } from './billing-quote.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';

type View = RequestRuntimeView;
type Entity = StorageTargetPayloadV1['entities'][number];
type Bill = Extract<DocumentGenerationDeclaration['target'], { kind: 'bill' }>;

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();

/** Why nothing is compared, as the review says it. */
const UNKNOWN = {
  noAmount: 'it has no amount that is billed as agreed',
  open: 'part of it is billed by time, by what was taken or by a price rule, and that sum is not known yet',
  tax: 'its amounts are before sales tax, and a deposit may be with it',
  unfilled: 'an amount on it is not filled in',
  currency: 'its amounts are in another currency',
} as const;
type Unknown = keyof typeof UNKNOWN;

/** One line table that is billed at an agreed amount. */
interface Priced {
  readonly sourceEntityId: string;
  /** From that record to the one money is held for; null: it is that one. */
  readonly linkRelationId: string | null;
  readonly lineRelationId: string;
  readonly lineEntityId: string;
  readonly amountFieldId: string;
  readonly currency: Bill['currency'];
}
export interface HeldWorthPlan {
  readonly heldForEntityId: string;
  readonly linkRelationId: string;
  readonly unknown: Unknown | null;
  readonly priced: readonly Priced[];
  /** The hold types of this record type, each with its "Held for". */
  readonly holds: readonly {
    readonly entityId: string;
    readonly relationId: string;
    readonly totalFieldId: string;
    readonly stateFieldId: string;
    readonly live: readonly string[];
    readonly currencyFieldId: string;
  }[];
  /** What a person has to be able to read to be told the figures. */
  readonly reads: readonly string[];
}

/** What this release says about the worth of the records a hold type is for. */
export function heldWorthPlan(
  view: View,
  storage: StorageTargetPayloadV1,
  holdEntityId: string,
): HeldWorthPlan | null {
  const relationTo = (id: string) =>
    storage.relations.find((one) => one.relationId === id);
  const linkRelationId = heldForRelationId(holdEntityId);
  const heldForEntityId = relationTo(linkRelationId)?.targetEntityId;
  if (!heldForEntityId) return null;
  const operation = view.projections.operation.payload;
  const surface = view.projections.surface.payload as {
    readonly documentGenerations?: unknown;
  };
  const invoices = new Map(
    invoiceTypesOf(operation, '')
      .filter(({ item }) => isCustomerInvoice(item))
      .map((issue) => [issue.item.entityId, issue]),
  );
  const generations =
    surface.documentGenerations === undefined
      ? []
      : GenerationsSchema.parse(surface.documentGenerations);
  const priced: Priced[] = [];
  let open = false;
  let taxed = false;
  const from = (sourceEntityId: string, link: string | null) => {
    for (const { sourceEntityId: source, target } of generations) {
      if (target.kind === 'collect') {
        open ||= target.sources.some(
          ({ entityId }) => entityId === sourceEntityId,
        );
        continue;
      }
      if (source !== sourceEntityId || target.kind !== 'bill') continue;
      const invoice = invoices.get(target.documentEntityId);
      // A supplier's bill made from it is no price of it.
      if (!invoice) continue;
      taxed ||= invoice.tax !== undefined;
      if (target.lines.kind !== 'relation') {
        open = true;
        continue;
      }
      const { relationId, amountFieldId } = target.lines;
      const lineEntityId = relationTo(relationId)?.sourceEntityId;
      if (!lineEntityId)
        throw new Error(`held worth: storage is missing ${relationId}`);
      if (
        !priced.some(
          (one) =>
            one.lineRelationId === relationId &&
            one.linkRelationId === link &&
            one.amountFieldId === amountFieldId,
        )
      )
        priced.push({
          sourceEntityId,
          linkRelationId: link,
          lineRelationId: relationId,
          lineEntityId,
          amountFieldId,
          currency: target.currency,
        });
    }
    open ||= billingPlansIn(surface).some(
      ({ bindings }) =>
        !!bindings &&
        registeredSemanticQueryFromPinnedView(view, bindings.quoteQueryId)
          ?.sourceEntityId === sourceEntityId,
    );
  };
  from(heldForEntityId, null);
  for (const relation of storage.relations)
    if (
      relation.targetEntityId === heldForEntityId &&
      relation.sourceEntityId !== heldForEntityId
    )
      from(relation.sourceEntityId, relation.relationId);
  const holds = parsePinnedOperationCatalog(operation).flatMap((one) => {
    const binding = 'openItem' in one ? one.openItem : undefined;
    if (!isOpenItemTargetIssue(binding) || !holdsMoney(binding)) return [];
    const { item } = binding.issue;
    const relationId = heldForRelationId(item.entityId);
    return relationTo(relationId)?.targetEntityId === heldForEntityId
      ? [
          {
            entityId: item.entityId,
            relationId,
            totalFieldId: item.totalFieldId,
            stateFieldId: item.stateFieldId,
            currencyFieldId: item.currencyFieldId,
            live: [
              item.states.open,
              item.states.partiallySettled,
              item.states.settled,
            ],
          },
        ]
      : [];
  });
  return {
    heldForEntityId,
    linkRelationId,
    unknown: open ? 'open' : !priced.length ? 'noAmount' : taxed ? 'tax' : null,
    priced,
    holds: holds.filter(
      (one, k) => holds.findIndex((o) => o.entityId === one.entityId) === k,
    ),
    reads: [
      ...new Set([
        ...priced.flatMap((one) => [one.sourceEntityId, one.lineEntityId]),
        ...holds.map((one) => one.entityId),
      ]),
    ],
  };
}

const SCALE = 18;
const units = (value: string): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match || (match[3]?.length ?? 0) > SCALE)
    throw new Error('held worth: an amount is not an exact decimal');
  const all = BigInt(match[2]! + (match[3] ?? '').padEnd(SCALE, '0'));
  return match[1] ? -all : all;
};
const text = (value: bigint) => {
  const abs = value < 0n ? -value : value;
  const fraction = String(abs % 10n ** BigInt(SCALE))
    .padStart(SCALE, '0')
    .replace(/0+$/u, '')
    .padEnd(2, '0');
  return creditAmountText(
    `${value < 0n ? '-' : ''}${String(abs / 10n ** BigInt(SCALE))}.${fraction}`,
  );
};

export interface HeldWorthAsk {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly company: string;
  readonly holdId: string;
  readonly currency: string;
  readonly amount: string;
  /** Under the one lock of the record it is for, to the end of the write. */
  readonly lock: boolean;
}
export interface HeldWorthAnswer {
  /** The refusal, or null when so much may be held. */
  readonly refused: PressSentence | null;
  /** What the review says when it may. */
  readonly said: PressSentence;
}

/** May so much be held for the record this draft names? Read as the module's
 * own role, inside the caller's transaction. */
export async function heldWorth(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  plan: HeldWorthPlan,
  ask: HeldWorthAsk,
): Promise<HeldWorthAnswer | null> {
  const entityOf = (id: string): Entity => {
    const found = storage.entities.find((one) => one.entityId === id);
    if (!found) throw new Error(`held worth: storage is missing ${id}`);
    return found;
  };
  const column = (entity: Entity, id: string) => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === id)?.physicalName ??
      storage.relations.find(
        (r) => r.relationId === id && r.sourceEntityId === entity.entityId,
      )?.relationColumn.physicalName;
    if (!name) throw new Error(`held worth: storage is missing ${id}`);
    return identifier(name);
  };
  const at = [ask.tenantId, ask.environmentId];
  const hold = entityOf(
    plan.linkRelationId
      .replace(':relation.', ':entity.')
      .replace(/_held_for$/u, ''),
  );
  const target = (
    await client.query<{ id: string | null }>(
      `SELECT ${column(hold, plan.linkRelationId)}::text AS id FROM ${fulfillmentTable(hold)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
      [...at, ask.holdId],
    )
  ).rows[0]?.id;
  if (!target) return null;
  const notCompared = (why: Unknown): HeldWorthAnswer => {
    const said = `This amount is not compared with what that record is worth: ${UNKNOWN[why]}.`;
    return { refused: null, said: { text: said, plain: said, about: [] } };
  };
  if (plan.unknown) return notCompared(plan.unknown);
  if (ask.lock)
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended(
         'northstar.openitem:heldFor:' || $1::text || ':' || $2::text || ':' || $3::text, 0))`,
      [...at, target],
    );
  let worth = 0n;
  let lines = 0;
  for (const one of plan.priced) {
    const source = entityOf(one.sourceEntityId);
    const line = entityOf(one.lineEntityId);
    const { rows } = await client.query<{
      amount: string | null;
      currency: string | null;
    }>(
      `SELECT l.${column(line, one.amountFieldId)}::text AS amount,
              ${'code' in one.currency ? '$4::text' : `h.${column(source, one.currency.fieldId)}::text`} AS currency
         FROM ${fulfillmentTable(source)} h
         JOIN ${fulfillmentTable(line)} l
           ON (l.tenant_id,l.environment_id,l.${column(line, one.lineRelationId)})=(h.tenant_id,h.environment_id,h.record_id)
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${one.linkRelationId ? column(source, one.linkRelationId) : 'record_id'}=$3
          AND h.archived_at IS NULL AND l.archived_at IS NULL`,
      [...at, target, ...('code' in one.currency ? [one.currency.code] : [])],
    );
    for (const row of rows) {
      if (row.amount === null || row.amount === '')
        return notCompared('unfilled');
      if (row.currency !== ask.currency) return notCompared('currency');
      worth += units(row.amount);
      lines += 1;
    }
  }
  if (!lines) return notCompared('noAmount');
  let held = 0n;
  for (const one of plan.holds) {
    const entity = entityOf(one.entityId);
    const { rows } = await client.query<{ total: string | null }>(
      `SELECT ${column(entity, one.totalFieldId)}::text AS total FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${column(entity, one.relationId)}=$3 AND archived_at IS NULL
          AND ${column(entity, one.stateFieldId)}::text = ANY($4::text[])
          AND ${column(entity, one.currencyFieldId)}::text=$5 AND record_id<>$6`,
      [...at, target, [...one.live], ask.currency, ask.holdId],
    );
    for (const { total } of rows) held += units(total ?? '0');
  }
  const now = units(ask.amount);
  const possible = worth - held;
  const money = (amount: bigint) => `${ask.currency} ${text(amount)}`;
  const about = plan.reads;
  const already = held ? `, and ${money(held)} is held for it already` : '';
  if (now > possible)
    return {
      refused: {
        text:
          `What that record bills comes to ${money(worth)}${already}. ` +
          (possible > 0n
            ? `So at most ${money(possible)}${held ? ' more' : ''} can be held for it, not ${money(now)}.`
            : 'So nothing more can be held for it.') +
          ' Nothing was held.',
        plain:
          'That is more than the record it is held for is worth, together with what is held for it already. You may not read all of those amounts; ask someone who may. Nothing was held.',
        about,
      },
      said: { text: '', plain: '', about: [] },
    };
  return {
    refused: null,
    said: {
      text: `What that record bills comes to ${money(worth)}${already}. After this at most ${money(possible - now)} more can be held for it.`,
      plain:
        'This is within what the record it is held for is worth; you may not read all of those amounts.',
      about,
    },
  };
}
