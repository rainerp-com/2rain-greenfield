import { currentPolicyVersionOf } from './current-policy.js';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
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

// The page snapshot pins the definition and every governed record read.
// No user cells come from the catalog query. Never call the privileged
// stored evaluation or write its history while rendering a page.
export function staffChargeSources(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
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
      selected.entityId !== header.entityId + '_lines'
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
    const binding = chargeSourceView(
      parseNormalizedApplicationPackageJson(definition),
      header.entityId,
    );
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
    return {
      otherQuantities,
      order: {
        quantity: value(request, source.orderQuantityFieldId),
        unit: value(request, source.orderUnitFieldId),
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
