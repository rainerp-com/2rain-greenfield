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
import { billingPlansIn } from './billing-quote.js';
import { storageOf } from './charge-so-far.js';
import { withTrustedRequestRead } from './request-context.js';
import { invoiceTypesOf, suppliedBills } from './docgen-open-drafts.js';
import { asTrustedRuntimeLogin } from './module-runtime-interpreter.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  moneyText,
  trimmedText,
} from '../../canonical-model/src/money-text.js';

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
  readonly billTypes: ReturnType<typeof invoiceTypesOf>;
  readonly heldForEntityId: string;
  readonly linkRelationId: string;
  readonly unknown: Unknown | null;
  /** The design says this money is a part of the price. */
  readonly partOfPrice: boolean;
  readonly priced: readonly Priced[];
  /** The hold types of this record type, each with its "Held for". */
  readonly holds: readonly {
    readonly funding: Funding;
    readonly paymentEntityId: string;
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
  const billTypes = invoiceTypesOf(operation, '');
  const invoices = new Map(
    billTypes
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
            paymentEntityId: binding.apply.source.entityId,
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
          },
        ]
      : [];
  });
  return {
    billTypes,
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
const text = (value: bigint) => moneyText(trimmedText(value, SCALE));

export interface HeldWorthAsk {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly company: string;
  readonly entityId: string;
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
  const companyOf = (entity: Entity) => {
    if (!entity.legalEntity) throw new Error('The record needs a company.');
    return identifier(entity.legalEntity.column);
  };
  const hold = entityOf(ask.entityId);
  if (plan.linkRelationId !== heldForRelationId(hold.entityId))
    throw new Error('The hold has a different type.');
  const target = (
    await client.query<{ id: string | null }>(
      `SELECT ${column(hold, plan.linkRelationId)}::text AS id FROM ${fulfillmentTable(hold)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${companyOf(hold)}=$4`,
      [...at, ask.holdId, ask.company],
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
              ${'code' in one.currency ? '$5::text' : `h.${column(source, one.currency.fieldId)}::text`} AS currency
         FROM ${fulfillmentTable(source)} h
         JOIN ${fulfillmentTable(line)} l
           ON (l.tenant_id,l.environment_id,l.${column(line, one.lineRelationId)})=(h.tenant_id,h.environment_id,h.record_id)
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${one.linkRelationId ? column(source, one.linkRelationId) : 'record_id'}=$3
          AND h.${companyOf(source)}=$4 AND l.${companyOf(line)}=$4
          AND h.archived_at IS NULL AND l.archived_at IS NULL`,
      [
        ...at,
        target,
        ask.company,
        ...('code' in one.currency ? [one.currency.code] : []),
      ],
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
  // Identify each priced source by type as well as ID. A supply row names
  // the company, bill and line, but older supplies do not name a bill type.
  const { rows: billed } = await asTrustedRuntimeLogin(client, () =>
    client.query<{ entity: string; source: string; id: string; bill: string }>(
      `WITH claimed AS (
          SELECT DISTINCT l.entity, l.id AS source, v.line_id, v.item_id
            FROM unnest($1::text[],$2::uuid[]) l(entity,id)
           CROSS JOIN LATERAL platform.open_item_supplied_by_source(l.entity,l.id) v
           WHERE v.issued
        )
        SELECT c.entity,c.source::text,c.line_id::text AS id,c.item_id::text AS bill
          FROM claimed c
          JOIN platform.open_item_supplied_state(ARRAY(SELECT line_id FROM claimed)) s
            USING(line_id,item_id)
         WHERE s.legal_entity_id=$3 AND s.issued AND NOT s.released`,
      [
        lines.map((one) => one.entityId),
        lines.map((one) => one.id),
        ask.company,
      ],
    ),
  );
  const supplied = await suppliedBills(
    client,
    storage,
    plan.billTypes,
    ask.company,
    billed.map((row) => row.id),
  );
  const documents = new Map<string, Set<string>>();
  const billLines: string[] = [];
  const billTypes: string[] = [];
  for (const { id, bill } of billed) {
    const actual = supplied.get(id);
    if (!actual || actual.itemId !== bill) {
      const problem =
        'A bill for this work cannot be identified. Check the bill before holding money for it. Nothing was held.';
      return {
        refused: { text: problem, plain: problem, about: [] },
        said: { text: '', plain: '', about: [] },
        above: null,
      };
    }
    if (!isCustomerInvoice(actual.binding.item)) continue;
    const type = actual.binding.item.entityId;
    const ids = documents.get(type) ?? new Set<string>();
    ids.add(bill);
    documents.set(type, ids);
    billLines.push(id);
    billTypes.push(type);
  }
  // The share belongs to the unique supply line. Its bill alone, of the
  // exact type in this company, decides if that amount was left unbilled.
  const waived = new Map<string, string | null>();
  if (billLines.length) {
    const { rows } = await asTrustedRuntimeLogin(client, () =>
      client.query<{ id: string; share: string | null }>(
        `SELECT DISTINCT s.line_id::text AS id,s.share_minor::text AS share
           FROM unnest($1::uuid[],$2::text[]) b(id,entity)
           JOIN north_star_internal.open_item_lines_let_go($1::uuid[]) s ON s.line_id=b.id
          CROSS JOIN LATERAL platform.open_item_voids_of(b.entity,ARRAY[$3::uuid],ARRAY[s.item_id]) v
          WHERE NOT v.bill_again AND v.undone_on IS NULL`,
        [billLines, billTypes, ask.company],
      ),
    );
    for (const { id, share } of rows) waived.set(id, share);
  }
  let letGo = 0n;
  for (const { entity, source, id } of billed) {
    const share = waived.get(id);
    if (share !== undefined)
      letGo +=
        share === null
          ? lines.find((one) => one.entityId === entity && one.id === source)!
              .amount
          : BigInt(share) * 10n ** BigInt(SCALE - 2);
  }
  worth -= letGo;
  /** Of each payment that was once held for this record: what of it stands on
   * bills of its work now, and never more than was held of it. */
  const usedOnBills = async (): Promise<bigint> => {
    if (!documents.size) return 0n;
    const once = new Map<string, Map<string, bigint>>();
    for (const one of plan.holds) {
      const entity = entityOf(one.entityId);
      const funding = entityOf(one.funding.entityId);
      const { rows } = await client.query<{ payment: string; total: string }>(
        `SELECT p.payment, sum(h.${column(entity, one.totalFieldId)})::text AS total
           FROM ${fulfillmentTable(entity)} h
          CROSS JOIN LATERAL (SELECT a.${column(funding, one.funding.sourceRelationId)}::text AS payment
              FROM ${fulfillmentTable(funding)} a
             WHERE (a.tenant_id,a.environment_id,a.${column(funding, one.funding.targetRelationId)})=(h.tenant_id,h.environment_id,h.record_id)
               AND a.${companyOf(funding)}=$7
             LIMIT 1) p
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${column(entity, one.relationId)}=$3 AND h.archived_at IS NULL
            AND h.${column(entity, one.stateFieldId)}::text <> ALL($4::text[]) AND h.${column(entity, one.currencyFieldId)}::text=$5
            AND h.record_id IS DISTINCT FROM $6::uuid AND h.${companyOf(entity)}=$7
          GROUP BY 1`,
        [
          ...at,
          target,
          [...one.live],
          ask.currency,
          one.entityId === ask.entityId ? ask.holdId : null,
          ask.company,
        ],
      );
      const previous =
        once.get(one.paymentEntityId) ?? new Map<string, bigint>();
      for (const { payment, total } of rows)
        previous.set(payment, (previous.get(payment) ?? 0n) + units(total));
      if (previous.size) once.set(one.paymentEntityId, previous);
    }
    if (!once.size) return 0n;
    const paid = new Map<string, Map<string, bigint>>();
    for (const one of plan.uses) {
      const previous = once.get(one.paymentEntityId);
      const invoices = documents.get(one.billEntityId);
      if (!previous || !invoices) continue;
      const funding = entityOf(one.funding.entityId);
      const { rows } = await client.query<{ payment: string; amount: string }>(
        `SELECT a.${column(funding, one.funding.sourceRelationId)}::text AS payment,
                sum(a.${column(funding, one.funding.amountFieldId)})::text AS amount
           FROM ${fulfillmentTable(funding)} a
          WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.archived_at IS NULL
            AND a.${column(funding, one.funding.sourceRelationId)} = ANY($3::uuid[])
            AND a.${column(funding, one.funding.targetRelationId)} = ANY($4::uuid[])
            AND a.${companyOf(funding)}=$5
          GROUP BY 1`,
        [...at, [...previous.keys()], [...invoices], ask.company],
      );
      const amounts =
        paid.get(one.paymentEntityId) ?? new Map<string, bigint>();
      for (const { payment, amount } of rows)
        amounts.set(payment, (amounts.get(payment) ?? 0n) + units(amount));
      paid.set(one.paymentEntityId, amounts);
    }
    let sum = 0n;
    for (const [type, amounts] of paid) {
      for (const [payment, amount] of amounts) {
        const most = once.get(type)!.get(payment)!;
        sum += amount < most ? amount : most;
      }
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
          AND ${column(entity, one.currencyFieldId)}::text=$5 AND record_id IS DISTINCT FROM $6::uuid
          AND ${companyOf(entity)}=$7`,
      [
        ...at,
        target,
        [...one.live],
        ask.currency,
        one.entityId === ask.entityId ? ask.holdId : null,
        ask.company,
      ],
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
