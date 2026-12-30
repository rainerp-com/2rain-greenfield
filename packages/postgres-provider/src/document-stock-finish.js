/**
 * MAKE-STOCK-1: what an order cost, for the goods made on it. The database
 * works the figures out from the journal (`stock_finish_review`); this asks it
 * in the review and again under the locks, and says its refusals in words.
 */
import { escapeIdentifier } from 'pg';
import { MAXIMUM_FINISH_LINES, stockFinishSentence, } from '../../canonical-model/src/stock-finish.js';
import { unavailable } from './document-stock.js';
import { InventoryPostingError } from './inventory-posting-error.js';
/** Said to everybody: a type that says what goods cost is not there now. */
const sourceGone = () => new InventoryPostingError('INVENTORY_STOCK_ACCOUNTING_REFUSED', stockFinishSentence('stockFinish.sourceGone'), { missing: 'costSource' });
const refused = (message, piece) => {
    const said = stockFinishSentence(message) ??
        stockFinishSentence('stockFinish.unavailable');
    throw new InventoryPostingError('INVENTORY_STOCK_ACCOUNTING_REFUSED', piece ? `${piece} stays in stock. ${said}` : said);
};
/** The lines of a finish as one cost, or the reason they are not. */
export async function readGatheredCost(client, binding, company, releaseId, proposed, lines, original, 
/** The document that finishes, or takes out again. */
document) {
    const [line] = lines;
    const [movement] = proposed;
    if (!line ||
        !movement ||
        lines.some((one) => one.itemId !== line.itemId || one.unitId !== line.unitId))
        return refused('stockFinish.oneLine');
    if (lines.length > MAXIMUM_FINISH_LINES)
        return refused('stockFinish.tooManyLines');
    if (binding.gathered === 'undo' && !original)
        return unavailable();
    // A refusal inside a confirmed list, or a review, must leave the
    // transaction usable: the read stands in a savepoint of its own.
    await client.query('SAVEPOINT stock_finish_read');
    try {
        const { rows } = await client.query('SELECT north_star_internal.stock_finish_review($1,$2,$3,$4,$5,$6,$7,$8,$9) AS plan', [
            binding.dependencies.operationId,
            company,
            releaseId,
            binding.gathered === 'undo' ? original : null,
            document,
            line.costId,
            line.itemId,
            JSON.stringify(lines.map((one) => ({
                id: one.id,
                quantity: one.quantity,
                ...(one.trackingNumber !== undefined && {
                    trackingNumber: one.trackingNumber,
                }),
                ...(one.originalMovementId !== undefined && {
                    movement: one.originalMovementId,
                }),
            }))),
            movement.effectiveAt,
        ]);
        await client.query('RELEASE SAVEPOINT stock_finish_read');
        // Who presses holds every read of a cost (`readCostBook` asked first), so
        // no plan means that nobody can be told one: a type that brought goods in
        // at a cost was taken out.
        const plan = rows[0]?.plan;
        if (!plan)
            throw sourceGone();
        return plan;
    }
    catch (error) {
        if (error instanceof InventoryPostingError)
            throw error;
        const message = error instanceof Error ? error.message : '';
        if (!stockFinishSentence(message))
            throw error;
        await client.query('ROLLBACK TO SAVEPOINT stock_finish_read');
        // MADE-UNIT-1: the piece whose finish is not undone, by its number.
        return refused(message, binding.gathered === 'undo' && lines.length === 1
            ? line.trackingNumber
            : undefined);
    }
}
/**
 * The record finished goods are made on, before the item rows: its link to
 * what it makes and how many stay as read, and an entry that names it meets
 * no lock of this transaction. Shared, because every entry that names a record
 * takes it so, without waiting.
 */
export async function lockFinishedRecord(client, binding, scope, company, lines) {
    if (!binding.gathered || !lines[0])
        return;
    await client.query(`SELECT 1 FROM north_star_module.${escapeIdentifier(binding.cost.target.physicalTableName)}
      WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) FOR SHARE`, [scope.tenantId, scope.environmentId, company, lines[0].costId]);
}
