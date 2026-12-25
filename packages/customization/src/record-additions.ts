import {
  billStagesOf,
  type BillStage,
} from '../../canonical-model/src/bill-stages.js';
import { stageLabelsOf } from './bill-stage-words.js';
import { isDeepStrictEqual } from 'node:util';
import type { V6AuthoredApplicationPackage } from '@north-star/canonical-model';
import type { StaffInvoiceReceipt } from '../../canonical-model/src/record-members.js';
import { applyCustomizationPatches } from './apply.js';
import { isLineEntity, linkTarget } from './apply/editor.js';
import {
  directAddresses,
  directArrival,
  hasPartReturns,
  LINE_STOCK_SENTENCES,
  orderLineEntity,
  recordedLineStock,
} from './apply/line-stock.js';
import { orderedOnDerived } from './apply/ordered-on.js';
import { directSentence, orderedOnSentence } from './ordered-on-words.js';
import {
  billingCautions,
  stockAccountsCaution,
} from './existing-record-cautions.js';
import { deriveLineStockIds } from './line-stock.js';
import { isTenantId } from './apply/shared.js';
import {
  matchesPostedChange,
  receiptChoice,
  costObjectMember,
  timeMembers,
  withInvoiceReceipt,
  withLineInvoice,
} from './linked-document-draft.js';
import {
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationPatch,
} from './patch.js';
import { relationLabels } from './relation-labels.js';
import { returnCreditMembers } from './return-credit-draft.js';
import { oncePerRelease } from './release-authored.js';
import {
  draftFinishedGoods,
  finishedGoodsSource,
  NOTHING_MADE,
  savedFinishedGoods,
  type FinishedGoodsBox,
} from './finished-goods-draft.js';
import {
  draftGoodsBack,
  goodsBackSource,
  NO_COSTED_ARRIVAL,
  savedGoodsBack,
  type GoodsBackChoice,
} from './supplier-return-draft.js';
import { timeClockMessage, timeEntriesTargets } from './time-clock.js';

/**
 * BUILDER-EXISTING-1: what "New record with lines" can tick while a record
 * type is made, added to a record type that already exists: people clock in
 * and out on it, the cost of taken stock is recorded on it, part of a slip can
 * come back (RETURN-PART-2), what its lines are short of can be ordered for
 * them (PART-FOR-JOB-1), a credit for billed goods that came back is drafted
 * for a person to read (RETURN-CREDIT-1), and its lines are billed on a customer invoice, with or without the payment. The members are
 * the ones the new-record form drafts, built by the same functions.
 */
export interface RecordAdditions {
  readonly timeEntries?: true;
  readonly recordCost?: true;
  /** RETURN-PART-2: part of a slip of its lines can come back. */
  readonly partReturns?: true;
  /** RETURN-CREDIT-1: billed goods that came back offer a filled-in credit. */
  readonly returnCredit?: true;
  /** PART-FOR-JOB-1: what its lines are short of can be ordered for them on
   * this record type, with a date the order is expected on. */
  readonly orderedOn?: {
    readonly recordType: string;
    readonly expected?: true;
  };
  /** DROP-SHIP-1: the supplier can deliver what is ordered for its lines to
   * the customer, at the address this text field holds; alone in its change. */
  readonly direct?: { readonly address: string };
  /** SUPPLIER-CREDIT-1: goods of an arrival can go back; alone in its change. */
  readonly goodsBack?: GoodsBackChoice;
  /** MAKE-STOCK-1: what it makes goes into stock; alone in its change. */
  readonly finishedGoods?: FinishedGoodsBox;
  readonly invoice?: {
    readonly label: string;
    readonly prefix: string;
    /** The money field of the lines to bill, and the customer link. */
    readonly amount: string;
    readonly customer: string;
    /** BILL-LINES-STAGE-1: the labels of the stages it is billed in. */
    readonly stages?: readonly string[];
    readonly receipt?: StaffInvoiceReceipt;
  };
}

/**
 * One box: offered, already there, or not possible and why. An offered box
 * with a `why` can only be ticked together with one that has none.
 */
export interface RecordAdditionOffer {
  readonly state: 'offered' | 'present' | 'unavailable';
  readonly why?: string;
}
/** The boxes and the record type they are for, as the form sends them. */
export interface StaffRecordAdditions {
  readonly target: string;
  readonly boxes: RecordAdditions;
}
export interface RecordAdditionOffers {
  readonly entityId: string;
  readonly label: string;
  readonly timeEntries: RecordAdditionOffer;
  readonly recordCost: RecordAdditionOffer;
  /** Only on a type whose lines take stock. */
  readonly partReturns?: RecordAdditionOffer;
  /** Only where part of a slip can come back and a credit note takes back
   * lines of the invoice its lines are billed on. */
  readonly returnCredit?: RecordAdditionOffer;
  /** PART-FOR-JOB-1: only on such a type, where there is something to choose
   * or it is there already. */
  readonly orderedOn?: RecordAdditionOffer & {
    readonly choices: readonly {
      readonly recordType: string;
      readonly label: string;
      /** What the author and the approver read for this choice. */
      readonly sentence: string;
    }[];
  };
  /** DROP-SHIP-1: only on a type whose lines can be ordered for. */
  readonly direct?: RecordAdditionOffer & {
    readonly choices: readonly {
      readonly address: string;
      readonly label: string;
      /** What the author and the approver read for this choice. */
      readonly sentence: string;
    }[];
  };
  /** Only on a record type that receives stock at its own cost. */
  readonly goodsBack?: RecordAdditionOffer;
  /** MAKE-STOCK-1: only on a record type whose parts are taken at cost. */
  readonly finishedGoods?: RecordAdditionOffer & {
    /** Its own item link and number, when it has both already. */
    readonly choices: readonly {
      readonly item: string;
      readonly quantity: string;
      readonly itemLabel: string;
      readonly quantityLabel: string;
    }[];
  };
  /** What else to know before billing here; `stockCaution` goes with the
   * box `recordCost` alone. */
  readonly billingCautions: readonly string[];
  readonly stockCaution?: string;
  readonly invoice: RecordAdditionOffer & {
    /** BILL-LINES-STAGE-1: the stages it can be billed in, when it has any. */
    readonly stages?: readonly BillStage[];
    readonly choices: readonly {
      readonly amount: string;
      readonly customer: string;
      readonly amountLabel: string;
      readonly customerLabel: string;
      /** The customer's record type, which the author must be able to read. */
      readonly party: string;
    }[];
  };
}

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const targetOf = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const no = (why: string) => ({ state: 'unavailable' as const, why });
const OFFERED = { state: 'offered' as const };

/** The type's own line tables: the parent relation and the line type. */
function lineTables(authored: unknown, entityId: string) {
  return rows(authored, 'relations')
    .filter(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === entityId,
    )
    .map((r) => ({
      relation: String(r.relationId),
      line: String(targetOf(r.sourceEntity)),
    }));
}

/** The lines of this type that take stock, with their two operations. */
const takesOf = (authored: unknown, entityId: string) =>
  lineTables(authored, entityId).flatMap(({ relation }) => {
    const recorded = recordedLineStock(authored as Row, relation);
    return recorded ? [{ relation, ...recorded }] : [];
  });

/** A take member that repeats every recorded choice and adds one thing. */
function repeated(
  entityId: string,
  { relation, take, issue }: ReturnType<typeof takesOf>[number],
  adds: Row,
) {
  const host = (take.lineStock as Row).host as Row;
  const location = host.location as Row;
  return {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: entityId,
    lines: relation,
    item: host.item,
    quantity: host.quantity,
    ...(host.unit !== undefined && { unit: host.unit }),
    ...(host.limitPerSlip !== undefined && { limitPerSlip: host.limitPerSlip }),
    location: { on: location.on, link: location.relation },
    take: { when: 'button' },
    costing:
      (issue.documentPosting as Row).costing === 'movingAverage'
        ? 'withCost'
        : 'quantityOnly',
    ...adds,
  };
}

/** RETURN-PART-2: the members that let part of a slip come back; `null` when
 * no line of this type takes stock, none when each already can. */
function partReturnMembers(authored: unknown, entityId: string) {
  const takes = takesOf(authored, entityId);
  return takes.length === 0
    ? null
    : takes
        .filter((found) => !hasPartReturns(authored as Row, found))
        .map((found) =>
          repeated(entityId, found, {
            ...((found.issue.documentPosting as Row).costObjectLink !==
              undefined && { costObjectLink: 'record' }),
            partReturns: true,
          }),
        );
}

/**
 * PART-FOR-JOB-1: the member that lets this type's lines be ordered for on
 * `orderedOn`; `null` when no lines of it take stock, none when they already
 * can. A record type holds stock for one lines table, so the first that takes
 * stock is the one.
 */
function orderedOnMembers(
  authored: unknown,
  entityId: string,
  orderedOn: NonNullable<RecordAdditions['orderedOn']>,
) {
  const takes = takesOf(authored, entityId);
  const host = (found: (typeof takes)[number]) =>
    (found.take.lineStock as Row).host as Row;
  if (!takes.length) return null;
  if (takes.some((found) => host(found).orderedOn !== undefined)) return [];
  const [found] = [
    ...takes.filter((t) => host(t).hold !== undefined),
    ...takes,
  ];
  return [
    repeated(entityId, found!, {
      ...((found!.issue.documentPosting as Row).costObjectLink !==
        undefined && { costObjectLink: 'record' }),
      orderedOn: {
        recordType: orderedOn.recordType,
        ...(orderedOn.expected && { expected: true }),
      },
    }),
  ];
}

/** DROP-SHIP-1: the member that lets the supplier deliver what these lines
 * need to the customer; `null` when nothing can be ordered for them, none when
 * it is there already. */
function directMembers(authored: unknown, entityId: string, address: string) {
  const found = takesOf(authored, entityId).find(
    (t) => ((t.take.lineStock as Row).host as Row).orderedOn !== undefined,
  );
  if (!found) return null;
  const on = ((found.take.lineStock as Row).host as Row).orderedOn as Row;
  if (on.direct !== undefined) return [];
  return [
    repeated(entityId, found, {
      ...((found.issue.documentPosting as Row).costObjectLink !== undefined && {
        costObjectLink: 'record',
      }),
      direct: { address },
    }),
  ];
}

/** The names its sentence uses, or nothing where its order has no arrival. */
export function directNames(
  authored: unknown,
  entityId: string,
  on: { readonly relation: string },
  addressFieldId: string,
) {
  const label = (id: unknown) =>
    String(
      rows(authored, 'entities').find((e) => e.entityId === id)?.label ?? id,
    );
  const line = targetOf(
    rows(authored, 'relations').find((r) => r.relationId === on.relation)
      ?.sourceEntity,
  );
  const order = targetOf(
    rows(authored, 'relations').find(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        targetOf(r.sourceEntity) === line,
    )?.targetEntity,
  );
  const arrival = directArrival(authored as Row, on.relation);
  return arrival
    ? {
        record: label(entityId),
        address: String(
          rows(authored, 'fields').find((f) => f.fieldId === addressFieldId)
            ?.label ?? addressFieldId,
        ),
        order: label(order),
        arrival: label(arrival.entityId),
      }
    : null;
}

function directOffer(
  authored: unknown,
  entityId: string,
  judged: (patches: readonly unknown[]) => RecordAdditionOffer,
): RecordAdditionOffers['direct'] {
  const first = directMembers(authored, entityId, '');
  if (!first) return undefined;
  if (!first.length) return { state: 'present', choices: [] };
  const on = (
    (
      recordedLineStock(authored as Row, String(first[0]!.lines))!.take
        .lineStock as Row
    ).host as Row
  ).orderedOn as { relation: string };
  const tried = directAddresses(authored as Row, entityId).map((f) => {
    const address = String(f.fieldId);
    return {
      address,
      label: String(f.label),
      offer: judged(directMembers(authored, entityId, address)!),
    };
  });
  const names = (address: string) =>
    directNames(authored, entityId, on, address);
  const choices = tried.flatMap(({ address, label, offer }) => {
    const said = offer.state === 'offered' ? names(address) : null;
    return said ? [{ address, label, sentence: directSentence(said) }] : [];
  });
  return choices.length
    ? { ...OFFERED, choices }
    : {
        ...(tried[0]?.offer ??
          no(
            LINE_STOCK_SENTENCES.directAddress(
              String(
                rows(authored, 'entities').find((e) => e.entityId === entityId)
                  ?.label ?? entityId,
              ),
            ),
          )),
        choices,
      };
}

/** The take members that add the record's cost link, every choice repeated. */
function costLinkMembers(authored: unknown, entityId: string) {
  const found = takesOf(authored, entityId);
  const valued = found.filter(
    ({ issue }) => (issue.documentPosting as Row).costing === 'movingAverage',
  );
  const open = valued.filter(
    ({ issue }) => (issue.documentPosting as Row).costObjectLink === undefined,
  );
  return {
    takes: found.length > 0,
    valued: valued.length > 0,
    members: open.map((take) =>
      repeated(entityId, take, { costObjectLink: 'record' }),
    ),
  };
}

function costMembers(authored: unknown, entityId: string): unknown[] | string {
  const { takes, valued, members } = costLinkMembers(authored, entityId);
  if (!takes)
    return 'Its lines do not take stock, so there is no cost to record.';
  if (!valued)
    return 'Its lines take stock by quantity only, so there is no cost to record.';
  if (!members.length) return [];
  const objects = rows(authored, 'costObjects');
  if (objects.some((c) => c.entityId === entityId)) return members;
  return [costObjectMember(authored, entityId), ...members];
}

/**
 * A review without a storage change is admitted for a composed role only
 * (ROLE-PUBLISH-SIGNED-1). These members bring one; clocked time, and the
 * cost link of a type that already collects costs, do not.
 */
const changesStorage = (patches: readonly unknown[]) =>
  patches.some((m) =>
    (m as Row).kind === 'declareJournalCostObject'
      ? // Only a journal's new link is stored.
        (m as Row).relationId !== undefined
      : ['addRecordType', 'addField'].includes(String((m as Row).kind)) ||
        (m as Row).partReturns === true ||
        (m as Row).orderedOn !== undefined,
  );
const ALONE =
  'It changes no storage, and such a change cannot be sent for review by itself yet.';

/**
 * Whether a button already bills this record type's lines. Another way to
 * charge for them (a posting rule, a rate plan, a raised record) does not
 * refuse the invoice; `billingCautions` names it to the author and approver.
 */
function billed(authored: unknown, entityId: string) {
  const own = new Set([
    entityId,
    ...lineTables(authored, entityId).flatMap((t) => [t.relation, t.line]),
  ]);
  const names = (value: unknown): boolean =>
    typeof value === 'string'
      ? own.has(value)
      : typeof value === 'object' &&
        value !== null &&
        Object.values(value).some(names);
  return rows(authored, 'documentGenerations').some(
    (d) =>
      ['bill', 'collect'].includes(String((d.target as Row).kind)) && names(d),
  );
}

function invoiceChoices(authored: unknown, entityId: string) {
  const entities = rows(authored, 'entities');
  const fields = rows(authored, 'fields').filter(active);
  const namespace = entityId.split(':')[0]!;
  const linkLabel = relationLabels(authored);
  const amounts = lineTables(authored, entityId).flatMap(({ line }) =>
    rows(
      entities.find((e) => e.entityId === line)?.reportSource,
      'amounts',
    ).flatMap((entry) => {
      const currency = entry.currency as Row | undefined;
      const amount = fields.find(
        (f) => f.fieldId === entry.fieldId && targetOf(f.entity) === line,
      );
      return amount &&
        currency?.kind === 'stored' &&
        fields.some(
          (f) =>
            f.fieldId === currency.fieldId && targetOf(f.entity) === entityId,
        )
        ? [{ id: String(amount.fieldId), label: String(amount.label) }]
        : [];
    }),
  );
  const customers = rows(authored, 'relations').filter(
    (r) =>
      active(r) &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne' &&
      r.required === true &&
      targetOf(r.sourceEntity) === entityId &&
      ![
        namespace + ':entity.location',
        namespace + ':entity.item',
        entityId,
      ].includes(String(targetOf(r.targetEntity))) &&
      !!linkTarget(
        authored as Parameters<typeof linkTarget>[0],
        String(targetOf(r.targetEntity)),
      ),
  );
  return {
    amounts,
    customers,
    choices: amounts.flatMap((amount) =>
      customers.map((r) => ({
        amount: amount.id,
        customer: String(r.relationId),
        party: String(targetOf(r.targetEntity)),
        amountLabel: amount.label,
        customerLabel: linkLabel(String(r.relationId)),
      })),
    ),
  };
}

/**
 * What can still be added to one record type the owner built. `null` for a
 * built-in type, a line table, a slip, an invoice or a payment, or a type no
 * company owns. Every reason is the sentence the form shows.
 */
export function recordAdditionOffers(
  authored: unknown,
  entityId: string,
): RecordAdditionOffers | null {
  return oncePerRelease(authored, 'additionOffers ' + entityId, () =>
    additionOffersOf(authored, entityId),
  );
}

function additionOffersOf(
  authored: unknown,
  entityId: string,
): RecordAdditionOffers | null {
  const base = authored as V6AuthoredApplicationPackage | null;
  const entity = rows(base, 'entities').find((e) => e.entityId === entityId);
  // Records the platform makes for another: a slip or its return, an invoice
  // or payment, its application. They are not where work is done.
  const made =
    rows(base, 'openItems').some((i) => i.entityId === entityId) ||
    rows(base, 'openItemApplications').some((i) => i.entityId === entityId) ||
    rows(base, 'relations').some((r) => {
      if (r.ownership !== 'parentScopedChild') return false;
      const ids = deriveLineStockIds(String(targetOf(r.sourceEntity)));
      return [ids.slipEntityId, ids.returnEntityId].some(
        (id) => String(id) === entityId,
      );
    });
  if (
    !base ||
    !active(entity) ||
    made ||
    !isTenantId(entityId) ||
    entity.companyOwnership !== 'entityOwned' ||
    isLineEntity(base as unknown as Parameters<typeof linkTarget>[0], entityId)
  )
    return null;
  // Apply is the judge: a page that is full, a name already taken.
  const judged = (patches: readonly unknown[]): RecordAdditionOffer => {
    const parsed = parseCustomizationPatch({ kind: 'changeSet', patches });
    if (parsed.status !== 'parsed') return no('This cannot be added here.');
    const applied = applyCustomizationPatches(
      base as unknown as Row,
      [parsed.patch],
      undefined,
      true,
    );
    return applied.status === 'applied' ? OFFERED : no(applied.message);
  };
  const clock = timeEntriesTargets(
    base as unknown as Parameters<typeof timeEntriesTargets>[0],
  ).find((t) => t.entityId === entityId);
  const cost = costMembers(base, entityId);
  const { amounts, customers, choices } = invoiceChoices(base, entityId);
  const stages = billStagesOf(base, entityId);
  const billable = !billed(base, entityId) && choices.length > 0;
  // What it could travel with decides whether a storage-free box is offered.
  const carried = (offer: RecordAdditionOffer, partner: boolean) =>
    offer.state !== 'offered'
      ? offer
      : partner
        ? { ...offer, why: ALONE }
        : no(ALONE);
  const linked: RecordAdditionOffer =
    typeof cost === 'string'
      ? no(cost)
      : cost.length
        ? judged(cost)
        : { state: 'present' };
  const costBrings = typeof cost !== 'string' && changesStorage(cost);
  const parts = partReturnMembers(base, entityId);
  const partReturns: RecordAdditionOffer | undefined =
    parts === null
      ? undefined
      : parts.length
        ? judged(parts)
        : { state: 'present' };
  const orderedOn = orderedOnOffer(base, entityId, judged);
  const direct = directOffer(base, entityId, judged);
  // Either brings a storage change, so a box without one can go with it.
  const partsOffered =
    partReturns?.state === 'offered' || orderedOn?.state === 'offered';
  const back = returnCreditMembers(base, entityId);
  const backBrings = !!back && changesStorage(back);
  const returnCredit: RecordAdditionOffer | undefined =
    back === null
      ? undefined
      : !back.length
        ? { state: 'present' }
        : backBrings
          ? judged(back)
          : carried(
              { ...OFFERED },
              billable ||
                orderedOn?.state === 'offered' ||
                (linked.state === 'offered' && costBrings),
            );
  const creditOffered = returnCredit?.state === 'offered' && backBrings;
  const stockCaution = stockAccountsCaution(base);
  const goods = goodsBackSource(base, entityId);
  const goodsBack: RecordAdditionOffer | undefined =
    goods === 'present'
      ? { state: 'present' }
      : typeof goods !== 'string'
        ? OFFERED
        : goods === NO_COSTED_ARRIVAL
          ? undefined
          : no(goods);
  const making = finishedGoodsSource(base, entityId);
  // Its parts' cost must stand on the record: the change brings that too.
  const makingCost = typeof cost === 'string' ? cost : null;
  const linkLabel = relationLabels(base);
  const finishedGoods: RecordAdditionOffers['finishedGoods'] =
    making === 'present'
      ? { state: 'present', choices: [] }
      : typeof making !== 'string'
        ? makingCost
          ? { ...no(makingCost), choices: [] }
          : {
              ...OFFERED,
              choices: making.choices.map((c) => ({
                ...c,
                itemLabel: linkLabel(c.item),
              })),
            }
        : making === NOTHING_MADE
          ? undefined
          : { ...no(making), choices: [] };
  return {
    entityId,
    label: String(entity.label),
    billingCautions: billingCautions(base, entityId),
    ...(stockCaution && { stockCaution }),
    timeEntries: !clock
      ? no('Its page or permissions were changed, so time cannot be added.')
      : clock.declared
        ? { state: 'present' }
        : clock.counted
          ? no(timeClockMessage('counted', { Type: String(entity.label) }))
          : carried(
              judged(timeMembers(base, entityId)),
              billable ||
                partsOffered ||
                creditOffered ||
                (linked.state === 'offered' && costBrings),
            ),
    recordCost: costBrings
      ? linked
      : carried(linked, billable || partsOffered || creditOffered),
    ...(partReturns && { partReturns }),
    ...(returnCredit && { returnCredit }),
    ...(orderedOn && { orderedOn }),
    ...(direct && { direct }),
    ...(goodsBack && { goodsBack }),
    ...(finishedGoods && { finishedGoods }),
    invoice: billed(base, entityId)
      ? { state: 'present', choices: [] }
      : !amounts.length
        ? {
            ...no(
              'Its lines have no money field in the record’s currency to bill.',
            ),
            choices: [],
          }
        : !customers.length
          ? {
              ...no(
                'It has no required link to a customer to send an invoice to.',
              ),
              choices: [],
            }
          : { ...OFFERED, choices, ...(stages.length && { stages }) },
  };
}

/** PART-FOR-JOB-1: the record types an order for these lines can be made on:
 * the owner's own whose lines count as On order. Nothing to say when the lines
 * take no stock, or no such type exists. */
function orderedOnOffer(
  authored: unknown,
  entityId: string,
  judged: (patches: readonly unknown[]) => RecordAdditionOffer,
): RecordAdditionOffers['orderedOn'] {
  const first = orderedOnMembers(authored, entityId, { recordType: '' });
  if (!first) return undefined;
  if (!first.length) return { state: 'present', choices: [] };
  const entities = rows(authored, 'entities');
  const label = (id: string) =>
    String(entities.find((e) => e.entityId === id)?.label ?? id);
  const orders = entities
    .filter(active)
    .map((e) => String(e.entityId))
    .filter(
      (id) =>
        id !== entityId &&
        isTenantId(id) &&
        orderLineEntity(authored as Row, id) !== null,
    );
  if (!orders.length) return undefined;
  const host = (
    recordedLineStock(authored as Row, String(first[0]!.lines))!.take
      .lineStock as Row
  ).host as Row;
  const tried = orders.map((recordType) => ({
    recordType,
    offer: judged(
      orderedOnMembers(authored, entityId, { recordType, expected: true })!,
    ),
  }));
  const choices = tried
    .filter(({ offer }) => offer.state === 'offered')
    .map(({ recordType }) => ({
      recordType,
      label: label(recordType),
      sentence: orderedOnSentence(
        authored,
        entityId,
        recordType,
        orderedOnDerived(authored as Row, entityId, host)!,
        host.hold !== undefined,
      ),
    }));
  return choices.length
    ? { ...OFFERED, choices }
    : { ...tried[0]!.offer, choices };
}

/** The offers with only the customers this author can read now. */
export function readableAdditionOffers(
  given: RecordAdditionOffers | null,
  readable: readonly { readonly target: string }[],
): RecordAdditionOffers | null {
  if (!given) return given;
  // PART-FOR-JOB-1: an order type is named only to an author who can read it.
  const orders = given.orderedOn?.choices.filter((c) =>
    readable.some((r) => r.target === c.recordType),
  );
  const { orderedOn, ...others } = given;
  const offers: RecordAdditionOffers =
    orderedOn?.state !== 'offered' ||
    orders?.length === orderedOn.choices.length
      ? given
      : orders?.length
        ? { ...others, orderedOn: { ...orderedOn, choices: orders } }
        : others;
  if (offers.invoice.state !== 'offered') return offers;
  const choices = offers.invoice.choices.filter((c) =>
    readable.some((r) => r.target === c.party),
  );
  return {
    ...offers,
    invoice: choices.length
      ? { ...offers.invoice, choices }
      : {
          ...no('You cannot open the customer records it would bill.'),
          choices,
        },
  };
}

/** The boxes without choices of their own. */
export const ADDITION_BOXES = [
  'timeEntries',
  'recordCost',
  'partReturns',
  'returnCredit',
] as const;
const keysOf = (value: object, allowed: readonly string[]) =>
  Object.keys(value).every((key) => allowed.includes(key));
const named = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && value.length <= 80;
const prefixed = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z][A-Z0-9]{0,7}$/u.test(value);

/**
 * The whole change from the ticked boxes, or `null`: a box that is already
 * there, not possible or not a listed choice is refused, never dropped.
 */
export function draftRecordAdditions(
  authored: unknown,
  entityId: string,
  choice: RecordAdditions,
): { kind: string; patches: unknown[] } | null {
  const offers = recordAdditionOffers(authored, entityId);
  if (
    !offers ||
    !choice ||
    !keysOf(choice, [
      ...ADDITION_BOXES,
      'orderedOn',
      'direct',
      'goodsBack',
      'finishedGoods',
      'invoice',
    ]) ||
    (ADDITION_BOXES.every((box) => choice[box] === undefined) &&
      choice.orderedOn === undefined &&
      choice.direct === undefined &&
      choice.goodsBack === undefined &&
      choice.finishedGoods === undefined &&
      choice.invoice === undefined)
  )
    return null;
  const { direct } = choice;
  if (direct !== undefined)
    return Object.keys(choice).length === 1 &&
      keysOf(direct, ['address']) &&
      offers.direct?.state === 'offered' &&
      offers.direct.choices.some((c) => c.address === direct.address)
      ? {
          kind: 'changeSet',
          patches: directMembers(authored, entityId, direct.address)!,
        }
      : null;
  if (choice.goodsBack !== undefined)
    return Object.keys(choice).length === 1 &&
      offers.goodsBack?.state === 'offered'
      ? draftGoodsBack(authored, entityId, choice.goodsBack)
      : null;
  if (choice.finishedGoods !== undefined) {
    const cost = costMembers(authored, entityId);
    return Object.keys(choice).length === 1 &&
      offers.finishedGoods?.state === 'offered' &&
      typeof cost !== 'string'
      ? draftFinishedGoods(authored, entityId, choice.finishedGoods, cost)
      : null;
  }
  for (const box of ADDITION_BOXES)
    if (
      choice[box] !== undefined &&
      (choice[box] !== true || offers[box]?.state !== 'offered')
    )
      return null;
  let change: { kind: string; patches: unknown[] } | null = {
    kind: 'changeSet',
    patches: [],
  };
  // Before the cost link: each member repeats what is recorded before it.
  if (choice.partReturns)
    change.patches.push(...(partReturnMembers(authored, entityId) ?? []));
  const { orderedOn } = choice;
  if (orderedOn !== undefined) {
    if (
      !keysOf(orderedOn, ['recordType', 'expected']) ||
      (orderedOn.expected !== undefined && orderedOn.expected !== true) ||
      offers.orderedOn?.state !== 'offered' ||
      !offers.orderedOn.choices.some(
        (c) => c.recordType === orderedOn.recordType,
      )
    )
      return null;
    change.patches.push(
      ...(orderedOnMembers(authored, entityId, orderedOn) ?? []),
    );
  }
  if (choice.recordCost) {
    const cost = costMembers(authored, entityId);
    if (typeof cost === 'string') return null;
    change.patches.push(...cost);
  }
  if (choice.returnCredit)
    change.patches.push(...(returnCreditMembers(authored, entityId) ?? []));
  const { invoice } = choice;
  if (invoice !== undefined) {
    const picked = offers.invoice.choices.find(
      (c) => c.amount === invoice?.amount && c.customer === invoice.customer,
    );
    if (
      !picked ||
      offers.invoice.state !== 'offered' ||
      !keysOf(invoice, [
        'label',
        'prefix',
        'amount',
        'customer',
        'stages',
        'receipt',
      ]) ||
      !named(invoice.label) ||
      !prefixed(invoice.prefix)
    )
      return null;
    change = withLineInvoice(
      authored,
      change,
      {
        entity: entityId,
        party: picked.party,
        customer: picked.customer,
        amount: picked.amount,
      },
      invoice,
    );
    if (change && invoice.receipt !== undefined)
      change = withInvoiceReceipt(authored, change, invoice, invoice.receipt);
    if (!change) return null;
  }
  if (choice.timeEntries)
    change.patches.push(...timeMembers(authored, entityId));
  return changesStorage(change.patches) ? change : null;
}

/**
 * The boxes a stored change came from, or `undefined`. They are read from its
 * members only to rebuild it; the whole stored change, posting pins included,
 * must equal what those boxes draft on the same base today.
 */
export function savedRecordAdditions(
  authored: unknown,
  patch: unknown,
): StaffRecordAdditions | undefined {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return undefined;
  const members = parsed.patch.patches;
  const making = savedFinishedGoods(members);
  if (making) {
    const boxes = { finishedGoods: making.box };
    const again = parseCustomizationPatch(
      draftRecordAdditions(authored, making.target, boxes),
    );
    return again.status === 'parsed' &&
      isDeepStrictEqual(preparePatchForRecording(again.patch), patch)
      ? { target: making.target, boxes }
      : undefined;
  }
  const goods = savedGoodsBack(members);
  if (goods) {
    const boxes = { goodsBack: goods.choice };
    const again = parseCustomizationPatch(
      draftRecordAdditions(authored, goods.target, boxes),
    );
    return again.status === 'parsed' &&
      isDeepStrictEqual(preparePatchForRecording(again.patch), patch)
      ? { target: goods.target, boxes }
      : undefined;
  }
  const time = members.find((m) => m.kind === 'addTimeEntries');
  const parts = members.find(
    (m) => m.kind === 'declareLineStock' && m.partReturns === true,
  );
  const ordered = members.find(
    (m) => m.kind === 'declareLineStock' && m.orderedOn !== undefined,
  );
  const delivered = members.find(
    (m) => m.kind === 'declareLineStock' && m.direct !== undefined,
  );
  const cost = members.find(
    (m) =>
      m.kind === 'declareLineStock' &&
      m.partReturns !== true &&
      m.direct === undefined &&
      m.orderedOn === undefined,
  );
  const back = members.find(
    (m) => m.kind === 'declareDocumentGeneration' && m.target.kind === 'credit',
  );
  const at = members.findIndex(
    (m) => m.kind === 'declareDocumentGeneration' && m.target.kind !== 'credit',
  );
  const bill = members[at];
  let invoice: RecordAdditions['invoice'];
  if (bill?.kind === 'declareDocumentGeneration') {
    const made = members.find((m) => m.kind === 'addRecordType');
    const item = members.find((m) => m.kind === 'declareOpenItem');
    if (
      made?.kind !== 'addRecordType' ||
      item?.kind !== 'declareOpenItem' ||
      bill.target.kind !== 'bill' ||
      bill.target.lines.kind !== 'relation'
    )
      return undefined;
    const receipt = receiptChoice(members.slice(at + 1));
    invoice = {
      label: made.label,
      prefix: item.numbering.prefix,
      amount: bill.target.lines.amount,
      customer: bill.target.counterparty,
      ...(bill.gate && {
        stages: stageLabelsOf(
          billStagesOf(authored, bill.source),
          bill.gate.states,
        ),
      }),
      ...(receipt && { receipt }),
    };
  }
  const entityId =
    time?.kind === 'addTimeEntries'
      ? time.entityId
      : cost?.kind === 'declareLineStock'
        ? cost.recordType
        : parts?.kind === 'declareLineStock'
          ? parts.recordType
          : ordered?.kind === 'declareLineStock'
            ? ordered.recordType
            : delivered?.kind === 'declareLineStock'
              ? delivered.recordType
              : bill?.kind === 'declareDocumentGeneration'
                ? bill.source
                : back?.kind === 'declareDocumentGeneration'
                  ? back.source
                  : undefined;
  if (!entityId) return undefined;
  const boxes: RecordAdditions = {
    ...(time && { timeEntries: true as const }),
    ...(cost && { recordCost: true as const }),
    ...(parts && { partReturns: true as const }),
    ...(back && { returnCredit: true as const }),
    ...(ordered?.kind === 'declareLineStock' && {
      orderedOn: {
        recordType: ordered.orderedOn!.recordType,
        ...(ordered.orderedOn!.expected && { expected: true as const }),
      },
    }),
    ...(delivered?.kind === 'declareLineStock' && {
      direct: { address: delivered.direct!.address },
    }),
    ...(invoice && { invoice }),
  };
  const rebuilt = parseCustomizationPatch(
    draftRecordAdditions(authored, entityId, boxes),
  );
  if (rebuilt.status !== 'parsed') return undefined;
  const expected: CustomizationPatch = preparePatchForRecording(rebuilt.patch);
  const same = invoice
    ? matchesPostedChange(authored, expected, patch)
    : isDeepStrictEqual(expected, patch);
  return same ? { target: entityId, boxes } : undefined;
}
