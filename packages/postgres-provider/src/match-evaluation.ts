import type { PoolClient } from 'pg';
import {
  holdBusinessWriteFence,
  type AdmittingGeneration,
} from './write-fence.js';
import {
  matchPostedCharge,
  type PostedChargeTerms as Preview,
} from '@north-star/canonical-model';
import { lockMatchedCredits, verifyMatchedCredits } from './matched-credits.js';
import { chargeBaseDistribution } from './charge-base-distribution.js';
import { readDocumentTolerance } from './document-tolerance-settings.js';

type Cells = Parameters<typeof matchPostedCharge>[1];

interface PreviewRequest
  extends
    AdmittingGeneration,
    Pick<Cells, 'charge' | 'lines' | 'orders' | 'orderLines'> {
  readonly companyId: string;
  readonly recordRevision: number;
  readonly deliveries: readonly {
    readonly deliveryId: string;
    readonly deliveryLineId: string;
    readonly orderId: string;
    readonly orderLineId: string;
    readonly itemId: string;
  }[];
}

interface PostedRow {
  order_id: string;
  movement_id: string;
  clearing_account_id: string;
  original_entry_id: string;
  original_line_number: number;
  order_line_id: string;
  delivery_line_id: string;
  unit_id: string;
  currency: string;
  quantity: string;
  amount_minor: string;
  settled_quantity: string | null;
  settled_minor: string | null;
  unit_cost: string;
  minor_scale: number;
}

// One statement snapshot for all the movements. The order, delivery,
// allocation and item have to agree with the original posted facts.
async function postedSources(
  client: PoolClient,
  { source, link }: Preview,
  { companyId, deliveries, lines }: PreviewRequest,
) {
  const selected = new Set(
    lines.map((line) => line.values[link.sourceRelation]),
  );
  if (
    !deliveries.length ||
    deliveries.length !== selected.size ||
    deliveries.some((d) => !selected.delete(d.deliveryLineId))
  )
    throw new Error('MATCH_DELIVERY_SET_INVALID');

  const { rows } = await client.query<PostedRow>(
    `SELECT d."orderId" AS order_id, posted.*,
            credit.clearing_account_id, credit.original_entry_id, credit.original_line_number,
            live.settled_quantity, live.settled_minor
     FROM jsonb_to_recordset($1::jsonb) AS d(
       "deliveryId" uuid, "deliveryLineId" uuid, "orderId" uuid,
       "orderLineId" uuid, "itemId" uuid)
     CROSS JOIN LATERAL north_star_internal.match_posted_source(
       $2, $3, $4, d."deliveryId", d."deliveryLineId", $5, $6, $7,
       d."orderId", d."orderLineId", d."itemId") AS posted
     JOIN platform.stock_clearing_entitlements credit
       ON (credit.tenant_id,credit.environment_id,credit.company_id,credit.movement_id)=
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
          $2,posted.movement_id)
     CROSS JOIN LATERAL (
       SELECT trim_scale(sum(s.quantity))::text AS settled_quantity,
              sum(s.clearing_minor)::text AS settled_minor
       FROM platform.bill_clearing_settlements s
       WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=
             (credit.tenant_id,credit.environment_id,credit.company_id,credit.movement_id)
         AND s.reversal_of IS NULL
         AND NOT EXISTS (
           SELECT FROM platform.bill_clearing_settlements undo
           WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=
                 (s.tenant_id,s.environment_id,s.company_id,s.settlement_id))
     ) live`,
    [
      JSON.stringify(deliveries),
      companyId,
      source.deliveryEntityId,
      source.deliveryLineEntityId,
      source.measureId,
      source.linkId,
      source.orderEntityId,
    ],
  );
  if (rows.length !== deliveries.length)
    throw new Error('MATCH_DELIVERY_UNAVAILABLE');
  return rows.map((row) => ({
    orderId: row.order_id,
    measureId: source.measureId,
    linkId: source.linkId,
    unitCost: row.unit_cost,
    minorScale: row.minor_scale,
    movementId: row.movement_id,
    clearingAccountId: row.clearing_account_id,
    entryId: row.original_entry_id,
    lineNumber: row.original_line_number,
    orderLineId: row.order_line_id,
    deliveryLineId: row.delivery_line_id,
    unit: row.unit_id,
    currency: row.currency,
    entitlement: {
      quantity: row.quantity,
      amountMinor: BigInt(row.amount_minor),
    },
    // The matcher subtracts both totals once. Even zero-cent settlements
    // take quantity. A void restores the original stored share exactly.
    settlements:
      row.settled_quantity === null
        ? []
        : [
            {
              quantity: row.settled_quantity,
              clearingMinor: BigInt(row.settled_minor!),
              live: true,
            },
          ],
  }));
}

/**
 * Internal, preview only. The caller holds a scoped, privileged READ COMMITTED
 * transaction and supplies the authorized order rows and proposed charge.
 * Record the decision explanation independently of any later issue attempt.
 * No client-provided price tolerance, expected cost or evaluation is accepted.
 * A new issue must evaluate again, with locked sources and live settlements.
 */
export async function recordMatchPreview(
  client: PoolClient,
  preview: Preview,
  request: PreviewRequest,
) {
  return evaluateMatch(client, preview, request, 'preview');
}

// Internal only. The caller already read the installed payable and locked its
// saved header, lines, order and delivery references in this transaction.
export async function recheckMatchedPayable(
  client: PoolClient,
  preview: Preview,
  request: PreviewRequest,
) {
  return evaluateMatch(client, preview, request, 'recheck');
}

async function evaluateMatch(
  client: PoolClient,
  preview: Preview,
  request: PreviewRequest,
  mode: 'preview' | 'recheck',
) {
  const { companyId, releaseId, recordRevision, charge, lines } = request;
  const { rule, link } = preview;
  if (!Number.isSafeInteger(recordRevision) || recordRevision < 1)
    throw new Error('MATCH_REVISION_INVALID');
  // Pin the installed source definitions. Use the tolerance writer's lock,
  // including when no setting exists yet, before reading its latest revision.
  if (!(await holdBusinessWriteFence(client, request)))
    throw new Error('MATCH_RELEASE_STALE');
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(
      'north_star.document_tolerance:' || north_star_internal.trusted_tenant_id()
      || ':' || north_star_internal.trusted_environment_id() || ':' || $1::uuid || ':' || $2::text, 0))`,
    [companyId, rule.toleranceSettingId],
  );
  const tolerance = await readDocumentTolerance(
    client,
    companyId,
    rule.toleranceSettingId,
  );
  const original = await postedSources(client, preview, request);
  const credits =
    mode === 'recheck'
      ? await lockMatchedCredits(client, companyId, original)
      : undefined;
  // A competing writer might have finished while this transaction waited.
  // Re-read posted identity and live shares after acquiring every lock.
  const sources = credits
    ? await postedSources(client, preview, request)
    : original;
  const moneyScale = sources[0]!.minorScale;
  const result = matchPostedCharge(preview, {
    charge,
    lines,
    orders: request.orders,
    orderLines: request.orderLines,
    sources,
    moneyScale,
    tolerance,
    toleranceSettingId: tolerance.settingId,
  });
  if (!result.ok) return result;
  const baseDistribution = {
    currency: sources[0]!.currency,
    minorScale: moneyScale,
    ...chargeBaseDistribution(result, sources),
  };

  if (credits) {
    await verifyMatchedCredits(client, credits, sources, result);
    return { ...result, baseDistribution, lockedCredits: credits };
  }

  // Matching sorts by line identity for residual cents. Preserve the original
  // references by identity even when the supplied rows are in a different order.
  const cells = new Map(lines.map((row) => [row.recordId, row.values]));
  const detail = result.lines.map((line) => {
    const values = cells.get(line.lineId)!;
    return {
      ...line,
      chargedMinor: String(line.chargedMinor),
      expectedMinor: String(line.expectedMinor),
      varianceMinor: String(line.varianceMinor),
      orderLineId: values[rule.order.relationId],
      deliveryLineId: values[link.sourceRelation],
    };
  });
  await client.query(
    `INSERT INTO platform.document_match_evaluations
      (tenant_id, environment_id, principal_id, company_id, release_id,
       entity_id, record_id, record_revision, match_id, match_version, setting_id,
       tolerance_revision, currency, minor_scale, charged_minor, expected_minor,
       total_variance_minor, outcome, variance_digest, lines, document_held)
     VALUES (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
       nullif(current_setting('north_star.principal_id',true),'')::uuid,
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb)`,
    [
      companyId,
      releaseId,
      rule.entityId,
      charge.recordId,
      recordRevision,
      rule.matchId,
      rule.version,
      tolerance.settingId,
      tolerance.revision,
      charge.values[preview.currencyFieldId],
      moneyScale,
      String(result.chargedTotalMinor),
      String(result.expectedTotalMinor),
      String(result.totalVarianceMinor),
      result.outcome,
      result.varianceDigest,
      JSON.stringify(detail),
      JSON.stringify(result.documentHeld),
    ],
  );
  return { ...result, baseDistribution };
}
