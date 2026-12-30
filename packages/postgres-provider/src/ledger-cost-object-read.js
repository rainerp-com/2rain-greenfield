export async function readCostObjectProfitAndLoss(client, queryId, record, company, releaseId, catalog) {
    // Admission compared this catalog member with the re-derived definition.
    const types = catalog.ledgerCostObjects?.types;
    if (!types?.some((t) => t.entityId === record.entityId && t.read?.queryId === queryId))
        return record;
    const { rows: [row], } = await client.query('SELECT north_star_internal.ledger_record_pl($1,$2,$3,$4,$5) AS pl', [
        releaseId,
        company,
        record.entityId,
        record.recordId,
        queryId,
    ]);
    const withPl = row?.pl
        ? { ...record, costObjectProfitAndLoss: row.pl }
        : record;
    // LABOUR-COST-2: labour beside the posted figures, from the time clocked on
    // the record and the rates in force. SQL answers figures only to a viewer
    // who may read the rate of every entry; otherwise "withheld" and nothing
    // else; NULL when the record type has no pay rates.
    const { rows: [labour], } = await client.query(
    // MAKE-STOCK-1: beside it, what the record makes and what still stands on it.
    // MADE-PLAN-1: and what it was planned to cost when it was opened.
    // PARTS-BY-SECTION-1: and its parts by what each line names.
    'SELECT north_star_internal.labour_cost_for_record($1,$2,$3,$4) AS labour,north_star_internal.stock_finish_standing($1,$2,$3,$4) AS finished,north_star_internal.cost_plan_read($1,$2,$3,$4) AS planned,north_star_internal.line_cost_read($1,$2,$3,$4) AS parts', [releaseId, record.entityId, record.recordId, company]);
    return {
        ...withPl,
        ...(labour?.labour && { labourCost: labour.labour }),
        ...(labour?.finished && { finishedGoods: labour.finished }),
        ...(labour?.planned && { costPlan: labour.planned }),
        ...(labour?.parts && { partsFor: labour.parts }),
    };
}
