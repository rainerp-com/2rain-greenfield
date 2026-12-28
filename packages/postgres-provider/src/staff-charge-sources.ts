import { mainLinesOf } from '../../canonical-model/src/main-lines.js';
import { billedReturns } from './supplier-credits-waiting.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  parseNormalizedApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import { chargeSourceView } from '@north-star/customization';
import type { ChargeSourceValues } from '../../canonical-model/src/record-members.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import type { Pool } from 'pg';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { servingPointersSql } from './verified-release-generation.js';

function value(row: SemanticRecordDto, id: string) {
  const cell = row.values[id];
  if (
    typeof cell !== 'string' ||
    !cell.trim() ||
    row.withheldFieldIds?.includes(id)
  )
    throw new Error('CHARGE_SOURCE_UNAVAILABLE');
  return cell;
}
function reference(row: SemanticRecordDto, id: string) {
  const recordId = row.relationLabels?.[id]?.recordId;
  if (!recordId) throw new Error('CHARGE_SOURCE_UNAVAILABLE');
  return recordId;
}

// Only compare an amount visible in both the selection and the authorized
// record read. A hidden field must not reappear in a derived warning.
export function visibleChargeAmount(
  fieldId: string,
  line: Pick<SemanticRecordDto, 'values' | 'withheldFieldIds'>,
  selected: Pick<SemanticRecordDto, 'values' | 'withheldFieldIds'>,
) {
  const amount = line.values[fieldId];
  return typeof amount === 'string' &&
    amount === selected.values[fieldId] &&
    !line.withheldFieldIds?.includes(fieldId) &&
    !selected.withheldFieldIds?.includes(fieldId)
    ? { amount }
    : {};
}

const queryOf = (entityId: string, kind: 'get' | 'list') =>
  entityId.replace(':entity.', ':query.') + '_' + kind;

interface ReceiptBillType {
  readonly entityId: string;
  readonly label: string;
  readonly lineEntityId: string;
  readonly parentRelationId: string;
  readonly receiptRelationId: string;
  readonly stateFieldId: string;
  readonly issuedStates: readonly string[];
  readonly numberFieldId: string;
  /** Absent when the design does not say which fields bill the receipt. */
  readonly quantity?: { readonly fieldId: string; readonly unitId: string };
}

/**
 * OWNER-PURCHASE-2: every type of bill whose lines link to the receipt line
 * `entityId` bills, itself included; a retired link still holds old bills.
 * Null for a charge that is not a bill.
 */
export function billTypesOfReceiptLine(
  model: VersionedNormalizedApplicationPackage,
  entityId: string,
  { deliveryLineEntityId }: { readonly deliveryLineEntityId: string },
): ReceiptBillType[] | null {
  const items = model.languageVersion === 'v6' ? (model.openItems ?? []) : [];
  const own = items.find((item) => item.entityId === entityId);
  if (!own) return null;
  return items.flatMap((item) => {
    if (item.direction !== own.direction || item.side !== own.side) return [];
    const lineEntityId = model.relations.find(
      (r) => r.relationId === item.lines?.relationId,
    )?.sourceEntity.targetId;
    const stateFieldId = model.stateMachines.find(
      (m) => m.machineId === item.states.machineId,
    )?.stateField.fieldId;
    if (!item.lines || !lineEntityId || !stateFieldId) return [];
    const link = chargeSourceView(model, item.entityId)?.terms.link;
    return model.relations
      .filter(
        (r) =>
          r.sourceEntity.targetId === lineEntityId &&
          r.targetEntity.targetId === deliveryLineEntityId,
      )
      .map((r) => ({
        entityId: item.entityId,
        label:
          model.entities.find((e) => e.entityId === item.entityId)?.label ??
          'another type of bill',
        lineEntityId,
        parentRelationId: item.lines!.relationId,
        receiptRelationId: r.relationId,
        stateFieldId,
        issuedStates: [
          item.states.open,
          item.states.partiallySettled,
          item.states.settled,
        ],
        numberFieldId: item.numberFieldId,
        ...(link?.sourceRelation === r.relationId && {
          quantity: { fieldId: link.quantityField, unitId: link.unitField },
        }),
      }));
  });
}

/** The issued bills among `rows`, or null when one cannot be counted. */
export async function issuedOfType(
  type: ReceiptBillType,
  rows: readonly Pick<SemanticRecordDto, 'recordId'>[],
  unit: string,
  thisBill: string,
  get: (
    entityId: string,
    recordId: string,
    relations?: string[],
  ) => Promise<SemanticRecordDto>,
) {
  const issued: { number: string; quantity: string }[] = [];
  for (const row of rows) {
    const line = await get(type.lineEntityId, row.recordId, [
      type.parentRelationId,
    ]);
    const parent = reference(line, type.parentRelationId);
    if (parent === thisBill) continue;
    const bill = await get(type.entityId, parent);
    if (!type.issuedStates.includes(value(bill, type.stateFieldId))) continue;
    if (!type.quantity || value(line, type.quantity.unitId) !== unit)
      return null;
    issued.push({
      number: value(bill, type.numberFieldId),
      quantity: value(line, type.quantity.fieldId),
    });
  }
  return issued;
}

/**
 * The issued bills of every type, and the types that could not be counted
 * whole: by label, or null for one this person may not list.
 */
export async function billedElsewhere(
  types: readonly ReceiptBillType[],
  mayRead: (queryId: string) => Promise<boolean>,
  issuedOf: (
    type: ReceiptBillType,
  ) => Promise<{ number: string; quantity: string }[] | null>,
) {
  const issuedElsewhere: { number: string; quantity: string }[] = [];
  const uncountedBills: (string | null)[] = [];
  for (const type of types) {
    let label: string | null = null;
    try {
      // Asked first, so a person without it leaves no denied read behind.
      if (
        (await mayRead(queryOf(type.lineEntityId, 'list'))) &&
        (await mayRead(queryOf(type.lineEntityId, 'get'))) &&
        (await mayRead(queryOf(type.entityId, 'get')))
      ) {
        label = type.label;
        const issued = await issuedOf(type);
        if (issued) {
          issuedElsewhere.push(...issued);
          continue;
        }
      }
    } catch {
      // Named below: what was not read is never taken for nothing billed.
    }
    uncountedBills.push(label);
  }
  return { issuedElsewhere, uncountedBills };
}

/**
 * BATCH-254: how much of one receipt line's stock went back since, by the
 * movements that undo the one it brought in (a return to the supplier writes
 * such a movement, SUPPLIER-RETURN-1). Read through the person's own movement
 * list. Null when that cannot be told; a line not in stock yet gave none back.
 * SUPPLIER-CREDIT-1: goods the supplier had billed when they went back stay on
 * the bill and are credited, so `billed` takes them out of the count.
 */
export async function goodsSentBack(
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
  view: RequestRuntimeView,
  company: string,
  receiptLine: { readonly entityId: string; readonly recordId: string },
  unit: string,
  billed: () => Promise<string | null> = async () => '0',
): Promise<string | null> {
  const ns = receiptLine.entityId.split(':')[0]!;
  const queryId = queryOf(ns + ':entity.inventory_movement', 'list');
  const field = (name: string) => `${ns}:field.inventory_movement_${name}`;
  const movements = async (fieldId: string, value: string) => {
    const q = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      q?.queryType !== 'list' ||
      q.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      throw new Error('CHARGE_SOURCE_UNAVAILABLE');
    const fieldFilters = [{ fieldId, value }];
    const listed = requireSharedListResult<SemanticRecordDto>(
      await queries.invoke(view, {
        queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        arguments: {
          [q.legalEntityScope.operand.parameterId]: company,
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: q.maximumResultCount,
            search: '',
            sort: [],
            relationLabels: [],
            fieldFilters,
          },
        },
      }),
    );
    if (
      listed.listCoverage.hasMore ||
      JSON.stringify(listed.listCoverage.fieldFilters) !==
        JSON.stringify(fieldFilters)
    )
      throw new Error('CHARGE_SOURCE_UNAVAILABLE');
    return listed.records;
  };
  try {
    // Asked first, so a person without it leaves no denied read behind.
    if (
      (await queries.previewEligibility(view, queryId, company)) !== 'eligible'
    )
      return null;
    // A return of the line may name it too; the arrival undoes nothing.
    const [arrival, ...more] = (
      await movements(field('source_line'), receiptLine.recordId)
    ).filter((one) => !one.values[field('reversal_of_movement_id')]);
    if (more.length) return null;
    if (!arrival) return '0';
    let back = 0n;
    for (const undone of await movements(
      field('reversal_of_movement_id'),
      arrival.recordId,
    )) {
      if (value(undone, field('unit_id')) !== unit) return null;
      back -= fulfillmentQuantity(value(undone, field('quantity_delta')));
    }
    if (back === 0n) return '0';
    const onBill = await billed();
    return onBill === null
      ? null
      : fulfillmentDecimal(back - fulfillmentQuantity(onBill));
  } catch {
    return null;
  }
}

// The page snapshot pins the definition and every governed record read.
// No user cells come from the catalog query. Never call the privileged
// stored evaluation or write its history while rendering a page.
export function staffChargeSources(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
) {
  return async (
    view: RequestRuntimeView,
    company: string,
    header: SemanticRecordDto,
    selected: SemanticRecordDto,
    visibleLines: readonly SemanticRecordDto[],
  ): Promise<ChargeSourceValues | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (
      !isStaffRequest(context) ||
      !company ||
      header.archived ||
      selected.archived ||
      !header.entityId.includes(':entity.custom_') ||
      !selected.entityId.startsWith(header.entityId + '_')
    )
      return null;
    const definition = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (
          !snapshot ||
          currentPolicyVersionOf(snapshot.policyVersion) !==
            view.entryPolicyVersion
        )
          return null;
        const found = await client.query<{ desired_state: Buffer }>(
          `SELECT v.desired_state
        FROM ${servingPointersSql} p
        JOIN platform.tenant_releases r ON
          (r.tenant_id,r.environment_id,r.release_id)=(p.tenant_id,p.environment_id,p.release_id)
        JOIN platform.tenant_release_admissions a ON
          (a.tenant_id,a.environment_id,a.release_id,a.verification_evidence_id)=
          (r.tenant_id,r.environment_id,r.release_id,r.verification_evidence_id)
        JOIN platform.app_package_revisions v ON
          (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
        WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.pointer_id=$3 AND p.fence=$4
          AND p.release_id=$5 AND r.content_hash=$6
          AND p.physical_release_id=p.release_id AND p.physical_fence=p.fence`,
          [
            context.tenantId,
            context.environmentId,
            view.pointer.pointerId,
            view.pointer.fence,
            view.release.releaseId,
            view.release.contentHash,
          ],
        );
        return found.rowCount === 1 ? found.rows[0]!.desired_state : null;
      },
    );
    if (!definition) return null;
    const model = parseNormalizedApplicationPackageJson(definition);
    if (selected.entityId !== mainLinesOf(model, header.entityId)) return null;
    const binding = chargeSourceView(model, header.entityId);
    if (!binding) return null;
    const { terms, requestRelationId } = binding;
    const { link, source, rule, account } = terms;
    const get = async (
      entityId: string,
      recordId: string,
      relations: string[] = [],
    ) => {
      const queryId = entityId.replace(':entity.', ':query.') + '_get';
      const q = registeredSemanticQueryFromPinnedView(view, queryId);
      if (
        !q ||
        q.queryType !== 'get' ||
        q.sourceEntityId !== entityId ||
        q.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        throw new Error('CHARGE_SOURCE_UNAVAILABLE');
      const result = await queries.invoke(view, {
        queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        arguments: {
          recordId,
          [q.legalEntityScope.operand.parameterId]: company,
          ...(relations.length && { relationTargets: relations }),
        },
      });
      const row = result.records[0];
      if (
        result.outcome !== 'exact' ||
        result.records.length !== 1 ||
        !row ||
        row.archived ||
        row.entityId !== entityId ||
        row.recordId !== recordId
      )
        throw new Error('CHARGE_SOURCE_UNAVAILABLE');
      return row;
    };
    const charge = await get(rule.entityId, header.recordId, [account.charge]);
    const line = await get(link.targetLineType, selected.recordId, [
      link.lineParentRelation,
      link.sourceRelation,
      rule.order.relationId,
      ...(terms.productRelationId ? [terms.productRelationId] : []),
    ]);
    if (
      line.revision !== selected.revision ||
      charge.revision !== header.revision ||
      reference(line, link.lineParentRelation) !== header.recordId
    )
      return null;
    const receipt = await get(
      source.deliveryLineEntityId,
      reference(line, link.sourceRelation),
      [
        source.deliveryParentRelationId,
        source.originRelationId,
        source.deliveryItemRelationId,
      ],
    );
    if (
      reference(receipt, source.originRelationId) !==
      reference(line, rule.order.relationId)
    )
      return null;
    const request = await get(
      source.orderLineEntityId,
      reference(line, rule.order.relationId),
      [source.orderParentRelationId, source.orderItemRelationId],
    );
    if (
      reference(request, source.orderItemRelationId) !==
      reference(receipt, source.deliveryItemRelationId)
    )
      return null;
    if (
      terms.productRelationId &&
      reference(line, terms.productRelationId) !==
        reference(receipt, source.deliveryItemRelationId)
    )
      return null;
    const order = await get(
      source.orderEntityId,
      reference(request, source.orderParentRelationId),
      [account.order],
    );
    if (reference(order, account.order) !== reference(charge, account.charge))
      return null;
    const delivery = await get(
      source.deliveryEntityId,
      reference(receipt, source.deliveryParentRelationId),
      [requestRelationId],
    );
    // A saved draft can still name different requests on its header
    // and line. Do not wait for stock confirmation to check this join.
    if (reference(delivery, requestRelationId) !== order.recordId) return null;
    // The record composition supplied a parent-scoped list read under this
    // same snapshot. Sum only visible quantities with both exact joins. The
    // selected record comes from its checked get and counts exactly once.
    const otherQuantities: string[] = [];
    const seen = new Set([line.recordId]);
    for (const sibling of visibleLines) {
      if (
        sibling.archived ||
        sibling.entityId !== line.entityId ||
        seen.has(sibling.recordId) ||
        sibling.relationLabels?.[link.sourceRelation]?.recordId !==
          receipt.recordId ||
        sibling.relationLabels?.[rule.order.relationId]?.recordId !==
          request.recordId ||
        (terms.productRelationId &&
          sibling.relationLabels?.[terms.productRelationId]?.recordId !==
            reference(receipt, source.deliveryItemRelationId)) ||
        sibling.withheldFieldIds?.includes(link.quantityField) ||
        sibling.withheldFieldIds?.includes(link.unitField) ||
        sibling.values[link.unitField] !== value(line, link.unitField)
      )
        continue;
      const quantity = sibling.values[link.quantityField];
      if (typeof quantity !== 'string') continue;
      seen.add(sibling.recordId);
      otherQuantities.push(quantity);
    }
    // OWNER-PURCHASE-2: what other issued bills already bill of this receipt
    // line, by the person's own list and get, over every type of bill.
    const others = billTypesOfReceiptLine(model, rule.entityId, source);
    const mayRead = async (queryId: string) =>
      (await queries.previewEligibility(view, queryId, company)) === 'eligible';
    // One bound for all types together.
    let budget = 100;
    const list = async (type: ReceiptBillType) => {
      const queryId = queryOf(type.lineEntityId, 'list');
      const q = registeredSemanticQueryFromPinnedView(view, queryId);
      if (
        !q ||
        q.queryType !== 'list' ||
        q.sourceEntityId !== type.lineEntityId ||
        q.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        return null;
      const scope = {
        recordId: receipt.recordId,
        relationId: type.receiptRelationId,
      };
      const listed = requireSharedListResult<SemanticRecordDto>(
        await queries.invoke(view, {
          queryId,
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          arguments: {
            [q.legalEntityScope.operand.parameterId]: company,
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              matchMode: 'substring',
              pageSize: q.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: [],
              referenceScope: scope,
            },
          },
        }),
      );
      const applied = listed.listCoverage.referenceScope;
      budget -= listed.records.length;
      return listed.listCoverage.hasMore ||
        budget < 0 ||
        applied?.recordId !== scope.recordId ||
        applied.relationId !== scope.relationId
        ? null
        : listed.records;
    };
    const elsewhere =
      others &&
      (await billedElsewhere(others, mayRead, async (type) => {
        const rows = await list(type);
        return (
          rows &&
          (await issuedOfType(
            type,
            rows,
            value(line, link.unitField),
            header.recordId,
            get,
          ))
        );
      }));
    return {
      otherQuantities,
      ...elsewhere,
      returned: await goodsSentBack(
        queries,
        view,
        company,
        receipt,
        value(receipt, source.deliveryUnitFieldId),
        () => billedReturns(pool, view, company, receipt),
      ),
      order: {
        quantity: value(request, source.orderQuantityFieldId),
        unit: value(request, source.orderUnitFieldId),
        price: value(request, rule.order.unitPriceFieldId),
        currency: value(order, rule.order.currencyFieldId),
      },
      receipt: {
        quantity: value(receipt, source.deliveryQuantityFieldId),
        unit: value(receipt, source.deliveryUnitFieldId),
        currency: value(delivery, source.deliveryCurrencyFieldId),
        price: value(receipt, source.deliveryUnitCostFieldId),
      },
      charge: {
        ...visibleChargeAmount(terms.amountFieldId, line, selected),
        quantity: value(line, link.quantityField),
        unit: value(line, link.unitField),
        currency: value(charge, terms.currencyFieldId),
        price: value(line, rule.line.unitPriceFieldId),
      },
    };
  };
}
