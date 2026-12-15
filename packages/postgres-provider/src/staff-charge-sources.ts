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
  const cell = row.values[id]; console.log('CR-H cell',typeof cell);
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
  ): Promise<ChargeSourceValues | null> => {
    console.log('CR-A ingress'); const context = trustedContextForRequestRuntimeView(view);
    if (
      !isStaffRequest(context) ||
      !company ||
      header.archived ||
      selected.archived ||
      !header.entityId.includes(':entity.custom_') ||
      selected.entityId !== header.entityId + '_lines'
    )
      return null;
    console.log('CR-B staff'); const definition = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        console.log('CR-C snapshot',!!snapshot,snapshot?.policyVersion===view.entryPolicyVersion); if (!snapshot || snapshot.policyVersion !== view.entryPolicyVersion)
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
    console.log('CR-D catalog',!!definition); if (!definition) return null;
    const terms = chargeSourceView(
      parseNormalizedApplicationPackageJson(definition),
      header.entityId,
    );
    console.log('CR-E bound',!!terms); if (!terms) return null;
    const { link, source, rule, account } = terms;
    const get = async (
      entityId: string,
      recordId: string,
      relations: string[] = [],
    ) => {
      const queryId = entityId.replace(':entity.', ':query.') + '_get';
      console.log('CR-F role',entityId.split('.').at(-1)); const q = registeredSemanticQueryFromPinnedView(view, queryId);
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
      const row = result.records[0]; console.log('CR-G exact',result.outcome,!!row,Object.keys(row?.relationLabels??{}).length);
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
    const order = await get(
      source.orderEntityId,
      reference(request, source.orderParentRelationId),
      [account.order],
    );
    if (reference(order, account.order) !== reference(charge, account.charge))
      return null;
    console.log('CR-I delivery'); const delivery = await get(
      source.deliveryEntityId,
      reference(receipt, source.deliveryParentRelationId),
    );
    return {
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
        quantity: value(line, link.quantityField),
        unit: value(line, link.unitField),
        currency: value(charge, terms.currencyFieldId),
        price: value(line, rule.line.unitPriceFieldId),
      },
    };
  };
}
