/**
 * MONEY-ASKS-1: money held for a record beside what that record bills.
 *
 * What a record bills is only what its release bills at an agreed amount: the
 * lines a "Bill lines" button puts on a customer's invoice, whole or in shares,
 * of the record itself and of the live records linked to it. Nothing else is
 * guessed to be a price: a plain number may be hours, and a money field may be
 * a cost. Where part of the work is billed by time, by what was taken or by a
 * price rule, nobody knows the sum yet, and an invoice that adds sales tax comes
 * to more than the lines. Then nothing is compared, and the review says so.
 *
 * Whether the money is a part of that price or a security is never guessed
 * either. Where the company's design says that this kind of held money is a
 * part of the price (`heldAs`), more than the price is refused. Without that
 * word both figures are shown before a person says yes, nothing is refused, and
 * what went above the price is written down with the hold.
 *
 * Money that was held for the record and is used on a bill of it since counts
 * as held: it is a part of the price that the customer paid ahead.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  documentGenerationSchemas,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import {
  heldForRelationId,
  isHeldMoney,
  isOpenItemTargetIssue,
} from '../../canonical-model/src/open-item.js';
import { isCustomerInvoice } from '../../canonical-model/src/open-item-void.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import {
  readableRecordTypes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { creditAmountText } from '../../canonical-model/src/credit-limit.js';
import { billingPlansIn } from './billing-quote.js';
import { storageOf } from './charge-so-far.js';
import { letGoLines } from './let-go.js';
import { withTrustedRequestRead } from './request-context.js';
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
  tax: 'its invoices add sales tax, which no amount on the record has yet, and a deposit may be with it',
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
/** One type of application: from a payment, to a hold or a bill. */
interface Funding {
  readonly entityId: string;
  readonly sourceRelationId: string;
  readonly targetRelationId: string;
  readonly amountFieldId: string;
}
export interface HeldWorthPlan {
  readonly heldForEntityId: string;
  readonly linkRelationId: string;
  readonly unknown: Unknown | null;
  /** The design says this money is a part of the price. */
  readonly partOfPrice: boolean;
  readonly priced: readonly Priced[];
  /** The hold types of this record type, each with its "Held for". */
  readonly holds: readonly {
    readonly funding: Funding;
    readonly entityId: string;
    readonly relationId: string;
    readonly totalFieldId: string;
    readonly stateFieldId: string;
    readonly live: readonly string[];
    readonly currencyFieldId: string;
  }[];
  /** How a payment that was held is used on a customer's bill. */
  readonly uses: readonly {
    readonly funding: Funding;
    readonly paymentEntityId: string;
    readonly billEntityId: string;
    readonly billLines: {
      readonly entityId: string;
      readonly relationId: string;
    };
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
  const catalog = parsePinnedOperationCatalog(operation);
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
  const all = catalog.flatMap((one) => {
    const binding = 'openItem' in one ? one.openItem : undefined;
    if (!isOpenItemTargetIssue(binding) || !isHeldMoney(binding.issue.item))
      return [];
    const { item } = binding.issue;
    const relationId = heldForRelationId(item.entityId);
    return relationTo(relationId)?.targetEntityId === heldForEntityId
      ? [
          {
            funding: binding.apply.application,
            entityId: item.entityId,
            relationId,
            totalFieldId: item.totalFieldId,
            stateFieldId: item.stateFieldId,
            currencyFieldId: item.currencyFieldId,
            partOfPrice: item.heldAs === 'partOfPrice',
            live: [
              item.states.open,
              item.states.partiallySettled,
              item.states.settled,
            ],
          },
        ]
      : [];
  });
  const partOfPrice = all.some(
    (one) => one.entityId === holdEntityId && one.partOfPrice,
  );
  // Against the price only what is a part of it counts, never a security.
  const holds = partOfPrice ? all.filter((one) => one.partOfPrice) : all;
  const paid = new Set(
    catalog.flatMap((one) => {
      const binding = 'openItem' in one ? one.openItem : undefined;
      return isOpenItemTargetIssue(binding) && isHeldMoney(binding.issue.item)
        ? [binding.apply.source.entityId]
        : [];
    }),
  );
  const uses = catalog.flatMap((one) => {
    const binding = 'openItem' in one ? one.openItem : undefined;
    return binding?.bindingVersion === 'openItem.apply/v1' &&
      paid.has(binding.source.entityId) &&
      isCustomerInvoice(binding.target)
      ? [
          {
            funding: binding.application,
            paymentEntityId: binding.source.entityId,
            billEntityId: binding.target.entityId,
            billLines: binding.target.lines!,
          },
        ]
      : [];
  });
  return {
    heldForEntityId,
    linkRelationId,
    unknown: open ? 'open' : !priced.length ? 'noAmount' : taxed ? 'tax' : null,
    partOfPrice,
    uses,
    priced,
    holds: holds.filter(
      (one, k) => holds.findIndex((o) => o.entityId === one.entityId) === k,
    ),
    reads: [
      ...new Set([
        ...priced.flatMap((one) => [one.sourceEntityId, one.lineEntityId]),
        ...holds.map((one) => one.entityId),
        ...uses.flatMap((one) => [one.paymentEntityId, one.billEntityId]),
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
  /** The figures, where it goes above the price and the design does not forbid
   * that: written down with the hold, and told on its page. */
  readonly above: string | null;
}

/** Where a hold above the price keeps those figures: in what its issue says of
 * itself. */
export const HELD_ABOVE_WORTH = 'heldAboveWorth';

/** What was said when a hold went above what its record billed, for one who
 * already read the hold; without figures for whoever may not read them all. */
export async function heldAboveWorth(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  view: View,
  company: string,
  hold: { readonly entityId: string; readonly recordId: string },
): Promise<string | null> {
  const { rows } = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      client.query<{ said: string }>(
        `SELECT i.metadata->$3->>'value' AS said FROM platform.trust_business_change_documents d
           JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
          WHERE d.record_type=$1 AND d.record_id=$2 AND d.invocation_outcome='SUCCEEDED'
            AND i.metadata ? $3 AND i.metadata#>>'{legalEntityId,value}'=$4 ORDER BY d.revision LIMIT 1`,
        [hold.entityId, hold.recordId, HELD_ABOVE_WORTH, company],
      ),
  );
  if (!rows[0]) return null;
  const about =
    heldWorthPlan(view, await storageOf(pool, view), hold.entityId)?.reads ??
    [];
  const told = await readableRecordTypes(view, queries, company, about);
  return about.length && about.every((one) => told.has(one))
    ? rows[0].said
    : 'More was held for that record than it billed. You may not read all of those amounts; ask someone who may.';
}

/** What the record this draft names bills, beside what is held for it with
 * this, and whether that is refused. Read as the module's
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
    return {
      refused: null,
      said: { text: said, plain: said, about: [] },
      above: null,
    };
  };
  if (plan.unknown) return notCompared(plan.unknown);
  if (ask.lock)
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended(
         'northstar.openitem:heldFor:' || $1::text || ':' || $2::text || ':' || $3::text, 0))`,
      [...at, target],
    );
  let worth = 0n;
  const lines: { entityId: string; id: string; amount: bigint }[] = [];
  for (const one of plan.priced) {
    const source = entityOf(one.sourceEntityId);
    const line = entityOf(one.lineEntityId);
    const { rows } = await client.query<{
      id: string;
      amount: string | null;
      currency: string | null;
    }>(
      `SELECT l.record_id::text AS id, l.${column(line, one.amountFieldId)}::text AS amount,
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
      const amount = units(row.amount);
      worth += amount;
      lines.push({ entityId: one.lineEntityId, id: row.id, amount });
    }
  }
  if (!lines.length) return notCompared('noAmount');
  // What of them stands on issued invoices, kept lines of voided ones too.
  const { rows: billed } = await client.query<{ source: string; id: string }>(
    `SELECT DISTINCT l.id::text AS source, v.line_id::text AS id FROM unnest($1::text[],$2::uuid[]) l(entity,id)
      CROSS JOIN LATERAL north_star_internal.open_item_line_invoiced(l.entity,l.id) v WHERE v.issued`,
    [lines.map((one) => one.entityId), lines.map((one) => one.id)],
  );
  // Work that a void left as not to be billed is worth nothing here.
  const waived = await letGoLines(
    client,
    billed.map((row) => row.id),
  );
  let letGo = 0n;
  for (const { source, id } of billed) {
    const share = waived.get(id);
    if (share)
      letGo +=
        share.shareMinor === null
          ? lines.find((one) => one.id === source)!.amount
          : share.shareMinor * 10n ** BigInt(SCALE - 2);
  }
  worth -= letGo;
  /** Of each payment that was once held for this record: what of it stands on
   * bills of its work now, and never more than was held of it. */
  const usedOnBills = async (): Promise<bigint> => {
    const once = new Map<string, bigint>();
    for (const one of plan.holds) {
      const entity = entityOf(one.entityId);
      const funding = entityOf(one.funding.entityId);
      const { rows } = await client.query<{ payment: string; total: string }>(
        `SELECT p.payment, sum(h.${column(entity, one.totalFieldId)})::text AS total
           FROM ${fulfillmentTable(entity)} h
          CROSS JOIN LATERAL (SELECT a.${column(funding, one.funding.sourceRelationId)}::text AS payment
              FROM ${fulfillmentTable(funding)} a
             WHERE (a.tenant_id,a.environment_id,a.${column(funding, one.funding.targetRelationId)})=(h.tenant_id,h.environment_id,h.record_id)
             LIMIT 1) p
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${column(entity, one.relationId)}=$3 AND h.archived_at IS NULL
            AND h.${column(entity, one.stateFieldId)}::text <> ALL($4::text[]) AND h.${column(entity, one.currencyFieldId)}::text=$5
            AND h.record_id<>$6
          GROUP BY 1`,
        [...at, target, [...one.live], ask.currency, ask.holdId],
      );
      for (const { payment, total } of rows)
        once.set(payment, (once.get(payment) ?? 0n) + units(total));
    }
    if (!once.size) return 0n;
    if (!billed.length) return 0n;
    const paid = new Map<string, bigint>();
    for (const one of plan.uses) {
      const funding = entityOf(one.funding.entityId);
      const line = entityOf(one.billLines.entityId);
      const { rows } = await client.query<{ payment: string; amount: string }>(
        `SELECT a.${column(funding, one.funding.sourceRelationId)}::text AS payment,
                sum(a.${column(funding, one.funding.amountFieldId)})::text AS amount
           FROM ${fulfillmentTable(funding)} a
          WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.archived_at IS NULL
            AND a.${column(funding, one.funding.sourceRelationId)} = ANY($3::uuid[])
            AND EXISTS (SELECT FROM ${fulfillmentTable(line)} b
              WHERE (b.tenant_id,b.environment_id,b.${column(line, one.billLines.relationId)})
                   =(a.tenant_id,a.environment_id,a.${column(funding, one.funding.targetRelationId)})
                AND b.record_id = ANY($4::uuid[]))
          GROUP BY 1`,
        [...at, [...once.keys()], billed.map((row) => row.id)],
      );
      for (const { payment, amount } of rows)
        paid.set(payment, (paid.get(payment) ?? 0n) + units(amount));
    }
    let sum = 0n;
    for (const [payment, amount] of paid) {
      const most = once.get(payment)!;
      sum += amount < most ? amount : most;
    }
    return sum;
  };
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
  const used = await usedOnBills();
  const now = units(ask.amount);
  const possible = worth - held - used;
  const money = (amount: bigint) => `${ask.currency} ${text(amount)}`;
  const about = plan.reads;
  const bills = `What that record bills comes to ${money(worth)}${letGo ? `, without ${money(letGo)} that is marked as not to be billed` : ''}`;
  const already =
    (held ? `, and ${money(held)} is held for it already` : '') +
    (used
      ? `${held ? ' and' : ', and'} ${money(used)} that was held for it is used on its bills`
      : '');
  if (now > possible && !plan.partOfPrice) {
    const above = `${bills}${already}. With this ${money(held + used + now)} is held for it, ${money(now - possible)} more than it bills.`;
    return {
      refused: null,
      said: {
        text: `${above} If that is not meant, change the amount first.`,
        plain:
          'With this, more is held for that record than it bills. You may not read all of those amounts; ask someone who may.',
        about,
      },
      above,
    };
  }
  if (now > possible)
    return {
      refused: {
        text:
          `${bills}${already}. ` +
          (possible > 0n
            ? `So at most ${money(possible)}${held + used ? ' more' : ''} can be held for it, not ${money(now)}.`
            : 'So nothing more can be held for it.') +
          ' If a line is still missing on that record, add it first. Nothing was held.',
        plain:
          'That is more than the record it is held for is worth, together with what is held for it already. You may not read all of those amounts; ask someone who may. Nothing was held.',
        about,
      },
      said: { text: '', plain: '', about: [] },
      above: null,
    };
  return {
    refused: null,
    said: {
      text:
        `${bills}${already}. ` +
        (plan.partOfPrice
          ? `After this at most ${money(possible - now)} more can be held for it.`
          : `With this ${money(held + used + now)} is held for it.`),
      plain:
        'This is within what the record it is held for is worth; you may not read all of those amounts.',
      about,
    },
    above: null,
  };
}
