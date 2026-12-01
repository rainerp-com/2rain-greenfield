import type { PoolClient } from 'pg';
import type { SemanticRecordDto } from '../../runtime/src/semantic-query-gateway.js';
import type { ledgerCostObjectCatalog } from '../../canonical-model/src/ledger-cost-object.js';

export async function readCostObjectProfitAndLoss(
  client: PoolClient,
  queryId: string,
  record: SemanticRecordDto,
  company: string,
  releaseId: string,
  catalog: unknown,
): Promise<SemanticRecordDto> {
  // Admission compared this catalog member with the re-derived definition.
  const types = (
    catalog as {
      ledgerCostObjects?: ReturnType<typeof ledgerCostObjectCatalog>;
    }
  ).ledgerCostObjects?.types;
  if (
    !types?.some(
      (t) => t.entityId === record.entityId && t.read?.queryId === queryId,
    )
  )
    return record;
  const {
    rows: [row],
  } = await client.query<{
    pl: SemanticRecordDto['costObjectProfitAndLoss'] | null;
  }>('SELECT north_star_internal.ledger_record_pl($1,$2,$3,$4,$5) AS pl', [
    releaseId,
    company,
    record.entityId,
    record.recordId,
    queryId,
  ]);
  return row?.pl ? { ...record, costObjectProfitAndLoss: row.pl } : record;
}
